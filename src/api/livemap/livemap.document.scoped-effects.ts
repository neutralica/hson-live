import { is_Node } from "../../core/node-guards.js";
import { clone_hson_graph_without_quids } from "../../core/hson-node-quid.js";
import { reconcile_operation_identity } from "./livemap.document.mutation.js";
import { apply_replacement_lineage, changes_equal_document_subjects, type DocumentGraphOp } from "./livemap.document.lineage.js";
import { map_scoped_css_operation } from "./livemap.document.scoped-css.js";
import { apply_portable_document_css_op, canonical_portable_document_css_op } from "../../internal/css/portable-document-operations.js";
import { sha256_sync } from "../../core/sha256-sync.js";
import { is_document_quad_name } from "../../internal/document-quad-name.js";
import { document_css_subject_identities, normalize_runtime_document_css_subjects, remap_portable_document_css_identities, translate_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { merge_part_stylesheets, retire_part_styles_by_owner } from "../../internal/css/part-stylesheet.js";
import { decode_portable_document_stylesheet, encode_portable_document_stylesheet, portable_document_stylesheet_equal, type PortableDocumentStylesheetRecord } from "../../internal/css/portable-document-stylesheet.js";
import type { LiveMapCssOp, LiveMapDocumentPath } from "../../types/livemap.types.js";
import type { DocumentCompositionStyle } from "./livemap.document.composition.js";
import { document_scoped_quads_equal, materialize_document_scoped_record, prepare_scoped_graph_operation, type DocumentScopedIdentityAuthority } from "./livemap.document.scoped-composition.js";
import type { PreparedDocumentScopedLibrary } from "./livemap.document.scoped-library.js";
import { assert_runtime_scoped_stylesheet, borrow_document_scoped_library, prepare_document_scoped_companion_qualification, qualify_document_scoped_companions, restore_document_scoped_library_styles, type PortableDocumentScopedLibrary } from "./livemap.document.scoped-portable.js";
import { DOCUMENT_SCOPED_QUAD_LIMITS, scoped_disposable_subject_label, type DocumentScopedQuadRecord, type ScopedQuadBindingRecord, type ScopedQuadOccurrenceRecord } from "./livemap.document.scoped-quad-codec.js";
import { append_document_path, resolve_document_path, compare_document_paths, document_path_effect_for_graph_operation, document_path_is_prefix, map_document_operation_path, validate_document_path } from "./livemap.document.path.js";
import { canonical_graph_equal } from "./livemap.document.install.js";
import { replace_livemap_document_identity_overlay_effects, livemap_document_identity_overlay_equal, livemap_document_identity_quids } from "./livemap.document.identity.js";
import { stage_livemap_identity_epoch } from "./livemap.identity-epoch.js";
import { encode_scoped_effect_graph_operation, decode_scoped_effect_graph_operation, HOSTED_MAX_OPERATIONS } from "./livemap.hosted.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "./livemap.hosted-limits.internal.js";
import { encode_qualified_document_fingerprint_graph } from "./livemap.document.view-state-codec.js";

type BindingEffect = Readonly<{ owner: LiveMapDocumentPath | null; binding: ScopedQuadBindingRecord }>;
type StyleEffect = Readonly<{ css: PortableDocumentStylesheetRecord; subjects: DocumentScopedQuadRecord["subjects"] }>;
/** One Library-qualified operation. Retirements are BEFORE coordinates; created,
 * added and CSS subjects are AFTER coordinates. Movement and identity survival
 * use the existing graph path effects and private replacement lineage codec.
 * Digests are semantic pre/postconditions, not versions or authenticity proofs.
 * No extra graph snapshot, runtime owner, issued ledger or occurrence token is transported. */
export type DocumentScopedEffect = Readonly<{
  ordinal: number;
  before: string;
  after: string;
  /** Legacy payload field: discriminated graph or CSS operation, using existing codecs. */
  graph: string;
  retired: readonly ScopedQuadOccurrenceRecord[];
  removed: readonly BindingEffect[];
  created: readonly ScopedQuadOccurrenceRecord[];
  added: readonly BindingEffect[];
  styles: readonly StyleEffect[];
}>;

export type DecodedScopedEffect = Readonly<{ effect: DocumentScopedEffect; operation: DocumentGraphOp | LiveMapCssOp }>;

const key = (value: unknown) => JSON.stringify(value);
const same = (a: unknown, b: unknown) => key(a) === key(b);
function fail(): never { throw new TypeError("Invalid, stale or mismatched scoped document effect."); }
const sortBindings = (items: readonly ScopedQuadBindingRecord[]) => [...items].sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
const sortScopes = (items: readonly ScopedQuadOccurrenceRecord[]) => [...items].sort((a, b) => compare_document_paths(a.root, b.root));

/** Alpha-normalize only disposable CSS labels. Authored namespace names are untouched. */
function fingerprint(value: PortableDocumentScopedLibrary): string {
  return sha256_sync(key({ graph: encode_qualified_document_fingerprint_graph(value.root), ...fingerprint_companions(value) }));
}

function fingerprint_companions(value: PortableDocumentScopedLibrary) {
  const names = new Map(value.scopes.subjects.map((subject, index) => [subject.name, `_${index.toString(36).padStart(9, "0")}`]));
  return { document: value.scopes.document, occurrences: value.scopes.occurrences,
    subjects: value.scopes.subjects.map(s => s.path), css: remap_portable_document_css_identities(value.css, names) };
}

/** Canonical graph movement; replacement survival is precisely the existing
 * private relative lineage, never a synthetic label or a caller QUID claim. */
function graphPathProjection(operation: DocumentGraphOp) {
  const effect = document_path_effect_for_graph_operation(operation);
  const lineage = operation.op === "replace-content" ? operation.lineage : undefined;
  return (path: LiveMapDocumentPath, subject: boolean) => map_document_operation_path(path, effect, subject ? lineage : undefined);
}

/** Pure coordinate projection shared by evidence capture and preflight. It does
 * not mutate graphs or create subject/occurrence identity. */
function retained(scopes: DocumentScopedQuadRecord, operation: DocumentGraphOp) {
  const movePath = graphPathProjection(operation);
  const retired: ScopedQuadOccurrenceRecord[] = [];
  const surviving: { scope: ScopedQuadOccurrenceRecord; root: LiveMapDocumentPath }[] = [];
  for (const scope of scopes.occurrences) {
    const root = movePath(scope.root, false);
    if (root === undefined) retired.push(scope);
    else surviving.push({ scope, root });
  }
  const roots = new Set(retired.map(scope => key(scope.root)));
  const removed: BindingEffect[] = [];
  const bindings = (entries: readonly ScopedQuadBindingRecord[], owner: LiveMapDocumentPath | null) => entries.flatMap(binding => {
    const path = movePath(binding.path, true);
    if (path === undefined || binding.kind === "part" && roots.has(key(binding.path))) {
      removed.push({ owner, binding }); return [];
    }
    return [{ ...binding, path }];
  });
  const document = bindings(scopes.document, null);
  const occurrences = sortScopes(surviving.filter(({ scope }) => roots.size === 0 || !roots.has(key(scope.root))).map(({ scope, root }) => ({
    root, parent: scope.parent === null ? null : movePath(scope.parent, false)!,
    bindings: bindings(scope.bindings, scope.root),
  })));
  return { retired, removed, document, occurrences, movePath };
}

function stylesForStep(styles: readonly DocumentCompositionStyle[], next: PreparedDocumentScopedLibrary): readonly StyleEffect[] {
  return styles.map(style => {
    const names = new Map<string, string>();
    const subjects = style.subjects.map(subject => {
      const path = validate_document_path(subject.path), quid = next.overlay.quidAtPath(path);
      if (quid === undefined || !next.issued.has(quid)) fail();
      const name = `_${quid}`;
      names.set(subject.name, name);
      return { name, path, disposition: "disposable" as const };
    }).sort((a, b) => compare_document_paths(a.path, b.path));
    return { subjects, css: remap_portable_document_css_identities(style.css, names) };
  });
}

/** Called while the operation-local candidate and old lifetime ownership exist.
 * It refuses any transition this bounded representation cannot fully explain. @internal */
export function capture_document_scoped_effect(before: PreparedDocumentScopedLibrary, next: PreparedDocumentScopedLibrary,
  operation: DocumentGraphOp, styles: readonly DocumentCompositionStyle[], ordinal: number, previousDigest?: string): DocumentScopedEffect {
  const a = borrow_document_scoped_library(before), b = borrow_document_scoped_library(next);
  const baseline = retained(a.scopes, operation);
  const survivors = new Set(next.scopes.occurrences.map(s => s.lifetime));
  const actualRetired = before.scopes.occurrences.filter(s => !survivors.has(s.lifetime))
    .map(s => before.overlay.pathForQuid(s.rootQuid)!).sort(compare_document_paths);
  if (!same(actualRetired, baseline.retired.map(s => s.root))) fail();
  const previous = new Set(before.scopes.occurrences.map(s => s.lifetime));
  const newRoots = new Set(next.scopes.occurrences.filter(s => !previous.has(s.lifetime)).map(s => key(next.overlay.pathForQuid(s.rootQuid))));
  const created = b.scopes.occurrences.filter(s => newRoots.has(key(s.root)));
  const added: BindingEffect[] = [];
  const collect = (entries: readonly ScopedQuadBindingRecord[], old: readonly ScopedQuadBindingRecord[], owner: LiveMapDocumentPath | null) => {
    // Existing bindings may move or retire. Arbitrary editing of a surviving
    // binding is not currently a private composition operation.
    if (old.length === 0) {
      for (const binding of entries) added.push({ owner, binding });
      return;
    }
    if (entries.length === 0) fail();
    const offered = entries.map(key);
    const offeredKeys = new Set(offered);
    const previousKeys = new Set(old.map(key));
    for (const binding of previousKeys) if (!offeredKeys.has(binding)) fail();
    for (const [index, binding] of entries.entries()) {
      if (!previousKeys.has(offered[index]!)) added.push({ owner, binding });
    }
  };
  collect(b.scopes.document, baseline.document, null);
  const occurrencesByRoot = new Map<string, ScopedQuadOccurrenceRecord>();
  for (const scope of baseline.occurrences) {
    const root = key(scope.root);
    if (!occurrencesByRoot.has(root)) occurrencesByRoot.set(root, scope);
  }
  for (const scope of b.scopes.occurrences) {
    const root = key(scope.root);
    if (newRoots.has(root)) continue;
    const old = occurrencesByRoot.get(root);
    if (old === undefined || !same(old.parent, scope.parent)) fail();
    collect(scope.bindings, old.bindings, scope.root);
  }
  const result = { ordinal, before: previousDigest ?? fingerprint(a), after: fingerprint(b), graph: encode_scoped_effect_graph_operation(operation),
    retired: baseline.retired, removed: baseline.removed, created, added, styles: stylesForStep(styles, next) };
  // The graph edit is already qualified. Check that its described companion
  // changes account for the actual authority-owned resource state.
  const verified = project_graph_companions(a, result, operation, b.root, baseline);
  if (!same(fingerprint_companions(verified), fingerprint_companions(b))) fail();
  return freeze(result);
}

function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const item of Object.values(value)) freeze(item);
    Object.freeze(value);
  }
  return value;
}

function fields(value: unknown, names: readonly string[]): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) fail();
  const entries = Object.entries(value);
  if (entries.length !== names.length || entries.some(([name]) => !names.includes(name))) fail();
  return Object.fromEntries(entries);
}
function array(value: unknown): readonly unknown[] { if (!Array.isArray(value) || value.length > 100_000) fail(); return value; }
function coordinate(value: unknown): LiveMapDocumentPath {
  const segments = array(value);
  if (segments.length > DOCUMENT_SCOPED_QUAD_LIMITS.pathDepth || segments.some(segment => Object.is(segment, -0))) fail();
  return validate_document_path(segments);
}
function binding(value: unknown): ScopedQuadBindingRecord {
  const item = fields(value, ["name", "kind", "path"]);
  if (!is_document_quad_name(item.name) || item.kind !== "element" && item.kind !== "part") fail();
  return { name: item.name, kind: item.kind, path: coordinate(item.path) };
}
function occurrence(value: unknown): ScopedQuadOccurrenceRecord {
  const item = fields(value, ["root", "parent", "bindings"]);
  return { root: coordinate(item.root), parent: item.parent === null ? null : coordinate(item.parent), bindings: array(item.bindings).map(binding) };
}
function bindingEffect(value: unknown): BindingEffect {
  const item = fields(value, ["owner", "binding"]);
  return { owner: item.owner === null ? null : coordinate(item.owner), binding: binding(item.binding) };
}

/** String envelope shares the existing portable graph codec (including exact
 * content values). JSON data has no accessors or prototypes to execute. @internal */
export function encode_document_scoped_effects(effects: readonly DocumentScopedEffect[]): string {
  return JSON.stringify({ count: effects.length, after: effects.at(-1)?.after ?? null, effects });
}
/** Strict private producer validation; not receipt or replay authority. @internal */
export function decode_document_scoped_effects(input: unknown, startOrdinal = 0): readonly DecodedScopedEffect[] {
  if (typeof input !== "string" || input.length > HOSTED_MAX_SNAPSHOT_BYTES) fail();
  const envelope = fields(JSON.parse(input), ["count", "after", "effects"]), items = array(envelope.effects);
  if (Object.is(envelope.count, -0) || envelope.count !== items.length || (items.length === 0 ? envelope.after !== null
    : fields(items.at(-1), ["ordinal", "before", "after", "graph", "retired", "removed", "created", "added", "styles"]).after !== envelope.after)) fail();
  if (items.length > HOSTED_MAX_OPERATIONS) fail();
  return freeze(items.map((value, ordinal) => {
    const item = fields(value, ["ordinal", "before", "after", "graph", "retired", "removed", "created", "added", "styles"]);
    if (Object.is(item.ordinal, -0) || item.ordinal !== startOrdinal + ordinal || typeof item.graph !== "string" || typeof item.before !== "string"
      || typeof item.after !== "string" || !/^[a-f0-9]{64}$/.test(item.before) || !/^[a-f0-9]{64}$/.test(item.after)) fail();
    const operation = decode_document_scoped_operation(item.graph);
    const styles = array(item.styles).map(value => {
      const style = fields(value, ["css", "subjects"]);
      const subjects = array(style.subjects).map(value => {
        const subject = fields(value, ["name", "path", "disposition"]);
        if (typeof subject.name !== "string" || subject.disposition !== "disposable") fail();
        return { name: subject.name, path: coordinate(subject.path), disposition: "disposable" as const };
      });
      return { css: decode_portable_document_stylesheet(style.css), subjects };
    });
    return { operation, effect: { ordinal: item.ordinal, before: item.before, after: item.after, graph: item.graph, retired: array(item.retired).map(occurrence),
      removed: array(item.removed).map(bindingEffect), created: array(item.created).map(occurrence), added: array(item.added).map(bindingEffect), styles } };
  }));
}

function project_graph_companions(before: PortableDocumentScopedLibrary, effect: DocumentScopedEffect,
  operation: DocumentGraphOp, root: PortableDocumentScopedLibrary["root"], baseline = retained(before.scopes, operation)): PortableDocumentScopedLibrary {
  if (!same(baseline.retired, effect.retired) || !same(baseline.removed, effect.removed)) fail();
  const prefix = operation.op === "replace-root" ? validate_document_path([]) : operation.op === "insert-content" || operation.op === "replace-content"
    ? validate_document_path([...operation.target.path, operation.index]) : undefined;
  const incoming = (path: LiveMapDocumentPath) => { if (prefix === undefined || !document_path_is_prefix(prefix, path)) fail(); };
  for (const scope of effect.created) incoming(scope.root);
  for (const entry of effect.added) incoming(entry.binding.path);
  const additions = new Map<string, ScopedQuadBindingRecord[]>();
  const pendingOwners = new Set<string>();
  for (const { owner, binding } of effect.added) {
    const ownerKey = key(owner);
    if (owner !== null) pendingOwners.add(ownerKey);
    const entries = additions.get(ownerKey) ?? [];
    entries.push(binding);
    additions.set(ownerKey, entries);
  }
  const extendBindings = (bindings: readonly ScopedQuadBindingRecord[], owner: string) => {
    const incoming = additions.get(owner);
    if (incoming === undefined) return bindings;
    return sortBindings([...bindings, ...incoming]);
  };
  const document = extendBindings(baseline.document, key(null));
  const occurrences = additions.size === 0 ? baseline.occurrences : baseline.occurrences.map(scope => {
    const owner = key(scope.root);
    pendingOwners.delete(owner);
    const bindings = extendBindings(scope.bindings, owner);
    return bindings === scope.bindings ? scope : { ...scope, bindings };
  });
  const qualifyCompanions = prepare_document_scoped_companion_qualification(root, document,
    effect.created.length === 0 ? occurrences : sortScopes([...occurrences, ...effect.created]));
  if (pendingOwners.size !== 0) fail();

  const retiredRoots = new Set(effect.retired.map(scope => key(scope.root)));
  const activeOwners = new Set(before.scopes.subjects.filter(subject => !retiredRoots.has(key(subject.path))
    && baseline.movePath(subject.path, true) !== undefined).map(subject => subject.name));
  const css = encode_portable_document_stylesheet(retire_part_styles_by_owner(decode_portable_document_stylesheet(before.css), owner => activeOwners.has(owner)));
  const needed = new Set(document_css_subject_identities(css, "inbound"));
  const oldSubjects = before.scopes.subjects.filter(subject => needed.has(subject.name)).map(subject => {
    const path = baseline.movePath(subject.path, true); if (path === undefined) fail();
    return { ...subject, path };
  });
  const contributions: StyleEffect[] = [{ css, subjects: oldSubjects }];
  const createdRoots = new Set(effect.created.map(scope => key(scope.root)));
  for (const style of effect.styles) {
    // The existing complete codec validates exact CSS demands and ownership;
    // it is used here only to validate an incremental contribution.
    qualifyCompanions(style.subjects, style.css);
    const owners = new Set(style.subjects.filter(subject => createdRoots.has(key(subject.path))).map(subject => subject.name));
    if (style.css.entries.some(entry => entry.owner === undefined || !owners.has(entry.owner.name))) fail();
    contributions.push(style);
  }
  const paths = new Map(contributions.flatMap(style => style.subjects.map(subject => [key(subject.path), subject.path] as const)));
  const subjects = [...paths.values()].sort(compare_document_paths).map((path, index) => ({ path, name: scoped_disposable_subject_label(index), disposition: "disposable" as const }));
  const labels = new Map(subjects.map(subject => [key(subject.path), subject.name]));
  const merged = merge_part_stylesheets(contributions.map(style => remap_portable_document_css_identities(style.css,
    new Map(style.subjects.map(subject => [subject.name, labels.get(key(subject.path))!])))));
  return qualifyCompanions(subjects, encode_portable_document_stylesheet(merged));
}

/** Entire-batch preflight precedes the shared sparse issuer. No prefix is
 * returned/published on failure. This is an unpublished candidate computation,
 * not a transport receipt or cross-message replay/durability authority. @internal */
export function replay_document_scoped_effects(before: PreparedDocumentScopedLibrary, inputs: readonly DecodedScopedEffect[],
  authority: DocumentScopedIdentityAuthority, previousDigest?: string, validateRoot?: (root: PreparedDocumentScopedLibrary["root"]) => void): PreparedDocumentScopedLibrary {
  authority.assertCurrent();
  let portable = borrow_document_scoped_library(before);
  let root = before.root, overlay = before.overlay;
  let digest = inputs.length === 0 ? undefined : previousDigest ?? fingerprint(portable);
  const checked = inputs.map(({ effect, operation }) => {
    if (digest !== effect.before) fail();
    const sourceOverlay = overlay;
    const planned = operation.domain === "css" ? undefined : prepare_scoped_graph_operation({ root, overlay }, operation);
    if (operation.domain === "css") {
      portable = applyPortableCss(portable, effect, operation);
    } else {
      if (planned === undefined) fail();
      root = planned.root;
      overlay = planned.overlay;
      portable = project_graph_companions(portable, effect, operation, root);
    }
    digest = fingerprint(portable);
    if (digest !== effect.after) fail();
    authority.assertCurrent();
    return { effect, operation, planned, sourceOverlay, state: portable };
  });
  // Match the owning aggregate boundary: schema constrains the completed
  // transaction, not temporary graphs between two valid ordered operations.
  if (validateRoot !== undefined) validateRoot(clone_hson_graph_without_quids(portable.root));
  authority.assertCurrent();
  // Labels are excluded from issuance even when independently renamed on wire.
  const foreign = new Set(inputs.flatMap(({ effect }) => effect.styles.flatMap(style => style.subjects.map(s => s.name.slice(1)))));
  let current = before, changed = false;
  const identityEffects = [], steps = [];
  const replayedEffects: DocumentScopedEffect[] = [];
  for (const { effect, operation, planned, sourceOverlay, state } of checked) {
    if (operation.domain === "css") {
      // CSS cannot mint subjects or replace occurrence lifetimes.
      const next = restore_document_scoped_library_styles({ ...current, identityEffects: [], steps: [], initialStyles: [],
        changed: true, assertCurrent: authority.assertCurrent }, state);
      let styleIndex = 0;
      const local = map_scoped_css_operation(operation, css => {
        const style = effect.styles[styleIndex++]; if (style === undefined) fail();
        const associations = style.subjects.map(subject => {
          const quid = current.overlay.quidAtPath(subject.path);
          if (quid === undefined || !current.issued.has(quid)) fail();
          return { ...subject, quid };
        });
        return translate_document_css_identities(css, "inbound", { associations, assertCurrent: authority.assertCurrent }, true);
      });
      const { graph, styles } = encode_local_css_operand(current, local);
      replayedEffects.push(freeze({ ...effect, graph, styles }));
      changed ||= !portable_document_stylesheet_equal(current.stylesheet, next.stylesheet);
      current = next; authority.assertCurrent(); continue;
    }
    replayedEffects.push(effect);
    if (planned === undefined) fail();
    let localOperation = planned.operation, overlay = planned.overlay, localEffects = planned.identityEffects;
    // A prior step in this batch may have reserved additional local subjects
    // after graph preflight. Carry those claims through the checked operation.
    if (sourceOverlay !== current.overlay) {
      if (operation.op === "replace-root") {
        localEffects = replace_livemap_document_identity_overlay_effects(current.overlay, overlay);
      } else {
        if (localOperation.op === "replace-content") {
          const path = append_document_path(localOperation.target.path, localOperation.index);
          const replacement = is_Node(localOperation.replacement)
            ? clone_hson_graph_without_quids(localOperation.replacement) : localOperation.replacement;
          apply_replacement_lineage(resolve_document_path(current.root, "document", path),
            replacement, localOperation.lineage ?? [], { overlay: current.overlay, path });
          localOperation = { ...localOperation, replacement };
        }
        const rebound = reconcile_operation_identity(current.overlay, localOperation);
        overlay = rebound.overlay;
        localEffects = rebound.effects;
      }
    }
    const context = { owner: current.owner, root: planned.root, overlay,
      issued: stage_livemap_identity_epoch(current.issued, livemap_document_identity_quids(current.overlay), livemap_document_identity_quids(overlay)) };
    const retired = new Set(effect.retired.map(scope => key(scope.root)));
    const surviving = current.scopes.occurrences.filter(scope => !retired.has(key(current.overlay.pathForQuid(scope.rootQuid))));
    const materialized = materialize_document_scoped_record(context, surviving, state.scopes, state.scopes.subjects.map(s => s.path), authority, foreign);
    identityEffects.push(...localEffects, ...materialized.effects);
    const step = Object.freeze({ operation: localOperation, context: Object.freeze(materialized), scopes: materialized.scopes, styles: Object.freeze([]) });
    steps.push(step);
    const next = restore_document_scoped_library_styles({ ...materialized, identityEffects, steps, initialStyles: [],
      changed: true, assertCurrent: authority.assertCurrent }, state);
    changed ||= !canonical_graph_equal(current.root, next.root) || changes_equal_document_subjects(current.root, localOperation)
      || !livemap_document_identity_overlay_equal(current.overlay, next.overlay)
      || !document_scoped_quads_equal(current.scopes, next.scopes) || !portable_document_stylesheet_equal(current.stylesheet, next.stylesheet);
    current = next;
    authority.assertCurrent();
  }
  return Object.freeze({ ...current, identityEffects: Object.freeze(identityEffects), steps: Object.freeze(steps), effects: Object.freeze(replayedEffects),
    changed, assertCurrent: authority.assertCurrent });
}

/** The existing effect envelope retains its field spelling for B2 records. */
export function decode_document_scoped_operation(payload: string): DocumentGraphOp | LiveMapCssOp {
  const value: unknown = JSON.parse(payload);
  if (value !== null && typeof value === "object" && "domain" in value && value.domain === "css") {
    const css = canonical_portable_document_css_op(value);
    if (JSON.stringify(css) !== payload) fail();
    return css;
  }
  return decode_scoped_effect_graph_operation(payload);
}

function encode_local_css_operand(before: PreparedDocumentScopedLibrary, operation: LiveMapCssOp) {
  const styles: StyleEffect[] = [];
  const portable = map_scoped_css_operation(operation, css => {
    const subjects = document_css_subject_identities(css, "outbound").map(quid => {
      const path = before.overlay.pathForQuid(quid);
      if (path === undefined || !before.issued.has(quid)) fail();
      return { name: `_${quid}`, path, disposition: "disposable" as const };
    }).sort((a, b) => compare_document_paths(a.path, b.path));
    const translated = translate_document_css_identities(css, "outbound", {
      associations: subjects.map(subject => ({ ...subject, quid: subject.name.slice(1) })), assertCurrent: before.assertCurrent,
    }, true);
    styles.push({ css: translated, subjects }); return translated;
  });
  return { portable, graph: JSON.stringify(portable), styles };
}

/** @internal */
export function capture_document_scoped_css_effect(before: PreparedDocumentScopedLibrary, next: PreparedDocumentScopedLibrary,
  operation: LiveMapCssOp, ordinal: number, previousDigest?: string): DocumentScopedEffect {
  const { graph, styles, portable } = encode_local_css_operand(before, operation);
  const a = borrow_document_scoped_library(before), b = borrow_document_scoped_library(next);
  const effect: DocumentScopedEffect = { ordinal, before: previousDigest ?? fingerprint(a), after: fingerprint(b), graph,
    retired: [], removed: [], created: [], added: [], styles };
  if (!same(fingerprint_companions(applyPortableCss(a, effect, portable)), fingerprint_companions(b))) fail();
  return freeze(effect);
}

function applyPortableCss(before: PortableDocumentScopedLibrary, effect: DocumentScopedEffect, operation: LiveMapCssOp): PortableDocumentScopedLibrary {
  if (effect.retired.length || effect.removed.length || effect.created.length || effect.added.length) fail();
  // Union correspondence by destination coordinate; no author names or runtime
  // identity are inferred from labels. Each operation carrier is validated fully.
  for (const style of effect.styles) qualify_document_scoped_companions(before.root,
    { ...before.scopes, subjects: style.subjects }, style.css);
  const paths = new Map([...before.scopes.subjects, ...effect.styles.flatMap(style => style.subjects)]
    .map(subject => [key(subject.path), subject.path]));
  const subjects = [...paths.values()].sort(compare_document_paths).map((path, index) =>
    ({ path, name: scoped_disposable_subject_label(index), disposition: "disposable" as const }));
  const labels = new Map(subjects.map(subject => [key(subject.path), subject.name]));
  const remap = (css: PortableDocumentStylesheetRecord, table: DocumentScopedQuadRecord["subjects"]) =>
    remap_portable_document_css_identities(css, new Map(table.map(subject => [subject.name, labels.get(key(subject.path))!])));
  let index = 0;
  const translated = map_scoped_css_operation(operation, css => {
    const style = effect.styles[index++];
    if (style === undefined || !same(style.css, css)) fail();
    return remap(css, style.subjects);
  });
  if (index !== effect.styles.length) fail();
  const css = encode_portable_document_stylesheet(apply_portable_document_css_op(
    decode_portable_document_stylesheet(remap(before.css, before.scopes.subjects)), translated));
  const demanded = new Set(document_css_subject_identities(css, "inbound"));
  return qualify_document_scoped_companions(before.root, { ...before.scopes,
    subjects: subjects.filter(subject => demanded.has(subject.name)) }, css);
}

/** Own local CSS observation semantics and verify subject references without a transport effect. @internal */
export function describe_local_scoped_css_operation(before: PreparedDocumentScopedLibrary, operation: LiveMapCssOp): LiveMapCssOp {
  return map_scoped_css_operation(operation, css => {
    assert_runtime_scoped_stylesheet(before, css);
    return normalize_runtime_document_css_subjects(css);
  });
}

/** @internal */
export function prepare_document_scoped_css_operation(before: PreparedDocumentScopedLibrary, operation: LiveMapCssOp,
  ordinal: number, captureEffect = true, previousDigest?: string): PreparedDocumentScopedLibrary {
  before.assertCurrent();
  const stylesheet = apply_portable_document_css_op(before.stylesheet, operation);
  const next = { ...before, stylesheet, steps: [], identityEffects: [], initialStyles: [],
    changed: !portable_document_stylesheet_equal(before.stylesheet, stylesheet) };
  return Object.freeze({ ...next, effects: captureEffect
    ? Object.freeze([capture_document_scoped_css_effect(before, next, operation, ordinal, previousDigest)]) : undefined });
}

/** Compare immutable effect evidence with its semantic operation before encoding.
 * CSS reference translation uses evidence only, never current state. */
export function scoped_effect_matches_operation(effect: DocumentScopedEffect, operation: DocumentGraphOp | LiveMapCssOp): boolean {
  if (operation.domain === "graph") return effect.graph === encode_scoped_effect_graph_operation(operation);
  let index = 0;
  const portable = map_scoped_css_operation(operation, css => {
    const style = effect.styles[index++]; if (style === undefined) fail();
    return translate_document_css_identities(css, "outbound", { associations: style.subjects.map(subject =>
      ({ ...subject, quid: subject.name.slice(1) })), assertCurrent() {} }, true);
  });
  return index === effect.styles.length && same(portable, decode_document_scoped_operation(effect.graph));
}

/** Alpha-renaming must cover both the CSS payload and its correspondence carriers. */
export function portable_document_scoped_effect(effect: DocumentScopedEffect): DocumentScopedEffect {
  const styles = effect.styles.map(style => {
    const names = new Map(style.subjects.map((subject, ordinal) => [subject.name, scoped_disposable_subject_label(ordinal)]));
    return { css: remap_portable_document_css_identities(style.css, names),
      subjects: style.subjects.map(subject => ({ ...subject, name: names.get(subject.name)! })) };
  });
  const operation = decode_document_scoped_operation(effect.graph);
  let index = 0;
  const graph = operation.domain === "graph" ? effect.graph : JSON.stringify(map_scoped_css_operation(operation, () => styles[index++]!.css));
  return { ...effect, graph, styles };
}

/** Only for locally captured evidence; portable receipt first resolves paths and recaptures. */
export function local_scoped_css_operation(effect: DocumentScopedEffect): LiveMapCssOp {
  const operation = decode_document_scoped_operation(effect.graph);
  if (operation.domain !== "css") fail();
  let index = 0;
  return map_scoped_css_operation(operation, css => {
    const style = effect.styles[index++]; if (style === undefined) fail();
    return translate_document_css_identities(css, "inbound", { associations: style.subjects.map(subject =>
      ({ ...subject, quid: subject.name.slice(1) })), assertCurrent() {} }, true, true);
  });
}
