import type { HsonNode } from "../../core/types.js";
import { document_css_subject_identities, remap_portable_document_css_identities,
  translate_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { decode_portable_document_stylesheet, encode_portable_document_stylesheet,
  portable_document_stylesheet_equal, type PortableDocumentStylesheetRecord } from "../../internal/css/portable-document-stylesheet.js";
import { HSON_META_QUID } from "../../core/constants.js";
import { is_Node } from "../../core/node-guards.js";
import { canonical_hson_graph_equal as canonical_graph_equal } from "../../core/canonical-hson-equal.js";
import { admit_public_livemap_root } from "./livemap.node-admission.js";
import { decode_document_scoped_quads, document_scoped_quads_semantically_equal, scoped_disposable_subject_label,
  type DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import { encode_document_scoped_quads } from "./livemap.document.scoped-quad.js";
import type { PreparedDocumentScopedLibrary } from "./livemap.document.scoped-library.js";
import type { PreparedDocumentScopedComposition } from "./livemap.document.scoped-composition.js";

/** Portable scoped Document material for capture and reconstruction.
 * No runtime owner, ledger, epoch, or occurrence lifetime crosses this boundary. @internal
 */
export type PortableDocumentScopedLibrary = Readonly<{
  root: HsonNode;
  scopes: DocumentScopedQuadRecord;
  css: PortableDocumentStylesheetRecord;
}>;

/** Validate the complete portable value before requesting any receiving identity. @internal */
export function decode_document_scoped_library(input: unknown): PortableDocumentScopedLibrary {
  if (typeof input !== "object" || input === null
    || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) {
    throw new TypeError("Scoped Library capture requires an exact data record.");
  }
  const keys = Reflect.ownKeys(input), values = new Map<string, unknown>();
  if (keys.length !== 3 || keys.some(key => typeof key !== "string" || !["root", "scopes", "css"].includes(key))) {
    throw new TypeError("Invalid scoped Library capture fields.");
  }
  for (const key of ["root", "scopes", "css"]) {
    const field = Object.getOwnPropertyDescriptor(input, key);
    if (!field?.enumerable || !Object.hasOwn(field, "value")) throw new TypeError("Scoped Library capture requires own data fields.");
    values.set(key, field.value);
  }
  const root = admit_public_livemap_root(values.get("root"), "document", "LiveMap.scoped-restore");
  return qualify_document_scoped_companions(root, values.get("scopes"), values.get("css"));
}

/** Qualify correspondence against a canonical root already owned by admission. @internal */
export function qualify_document_scoped_companions(root: HsonNode, scopeInput: unknown, cssInput: unknown): PortableDocumentScopedLibrary {
  const scopes = decode_document_scoped_quads(scopeInput, root);
  const css = decode_portable_document_stylesheet(cssInput);
  const demanded = new Set(document_css_subject_identities(css, "inbound"));
  if (demanded.size !== scopes.subjects.length || scopes.subjects.some(subject => !demanded.has(subject.name))) {
    throw new TypeError("Scoped CSS requires exact transport-subject correspondence.");
  }
  assert_scoped_stylesheet_owners(scopes.occurrences, scopes.subjects, css);
  return Object.freeze({ root, scopes, css });
}

/** Check explicit stylesheet owners against declared occurrence roots. @internal */
export function assert_scoped_stylesheet_owners(occurrences: DocumentScopedQuadRecord["occurrences"],
  subjects: readonly Readonly<{ path: readonly number[]; name: string }>[], css: PortableDocumentStylesheetRecord): void {
  const roots = new Map(occurrences.map(scope => [JSON.stringify(scope.root), scope]));
  const paths = new Map(subjects.map(subject => [subject.name, subject.path]));
  for (const entry of css.entries) {
    if (entry.owner === undefined) continue;
    const owner = paths.get(entry.owner.name);
    const occurrence = owner === undefined ? undefined : roots.get(JSON.stringify(owner));
    if (occurrence === undefined) throw new TypeError("Part CSS owner must be a declared occurrence root.");
    if (entry.kind !== "rule") continue;
    if (typeof entry.selector === "string") throw new TypeError("A managed Part rule requires a structural subject.");
    const target = entry.selector.subject;
    const path = target === "part-root" ? undefined : paths.get(target.name);
    const coordinate = JSON.stringify(path);
    if (path === undefined || coordinate !== JSON.stringify(occurrence.root)
      && !occurrence.bindings.some(binding => JSON.stringify(binding.path) === coordinate)) {
      throw new TypeError("Part CSS subject must belong to its declared occurrence.");
    }
  }
}

/** Validate installed scoped CSS and active ownership without capturing a portable graph. @internal */
export function assert_runtime_scoped_stylesheet(candidate: PreparedDocumentScopedLibrary,
  css = encode_portable_document_stylesheet(candidate.stylesheet)): void {
  const demanded = document_css_subject_identities(css, "outbound");
  const scopes = encode_document_scoped_quads(candidate.scopes, candidate, demanded);
  const subjects = scopes.subjects.map(subject => {
    const name = candidate.overlay.quidAtPath(subject.path);
    if (name === undefined) throw new TypeError("Unknown runtime CSS subject.");
    return { name, path: subject.path };
  });
  assert_scoped_stylesheet_owners(scopes.occurrences, subjects, css);
}

/** Rename already qualified capture subjects independently of runtime issuance. @internal */
export function normalize_document_scoped_library_subjects(captured: PortableDocumentScopedLibrary): PortableDocumentScopedLibrary {
  const { root, scopes, css } = captured;
  const names = new Map(scopes.subjects.map((subject, index) => [subject.name, scoped_disposable_subject_label(index)]));
  const subjects = Object.freeze(scopes.subjects.map(subject => Object.freeze({ ...subject, name: names.get(subject.name)! })));
  return Object.freeze({ root, scopes: Object.freeze({ ...scopes, subjects }),
    css: remap_portable_document_css_identities(css, names) });
}

/** Borrow the portable meaning of an owner-qualified Document. Most resident
 * graphs already have this shape. Exact same-runtime material can carry local
 * identity, and the established portable writer omits empty attribute bags. */
export function portable_scoped_graph(root: HsonNode): HsonNode {
  let content = root.$_content;
  for (let index = 0; index < content.length; index++) {
    const child = content[index];
    if (!is_Node(child)) continue;
    const projected = portable_scoped_graph(child);
    if (projected === child) continue;
    if (content === root.$_content) content = content.slice();
    content[index] = projected;
  }
  const attrs = root.$_attrs, meta = root.$_meta;
  const emptyAttrs = attrs !== undefined && Object.keys(attrs).length === 0;
  const projectMeta = meta !== undefined && (Object.hasOwn(meta, HSON_META_QUID) || Object.keys(meta).length === 0);
  if (!emptyAttrs && !projectMeta && content === root.$_content) return root;
  const projected = { ...root, $_content: content };
  if (emptyAttrs) delete projected.$_attrs;
  if (projectMeta) {
    const kept = { ...meta };
    delete kept[HSON_META_QUID];
    if (Object.keys(kept).length === 0) delete projected.$_meta;
    else projected.$_meta = kept;
  }
  return projected;
}

/** The Library authority authenticates the candidate before entering this pure capture. @internal */
export function borrow_document_scoped_library(candidate: PreparedDocumentScopedLibrary): PortableDocumentScopedLibrary {
  candidate.assertCurrent();
  const runtimeCss = encode_portable_document_stylesheet(candidate.stylesheet);
  const scopes = encode_document_scoped_quads(candidate.scopes, candidate, document_css_subject_identities(runtimeCss, "outbound"));
  const associations = scopes.subjects.map(subject => {
    const quid = candidate.overlay.quidAtPath(subject.path);
    if (quid === undefined || !candidate.issued.has(quid)) throw new Error("Scoped capture requires an issued active subject.");
    return { ...subject, quid };
  });
  const css = translate_document_css_identities(runtimeCss, "outbound", { associations, assertCurrent: candidate.assertCurrent }, true);
  const result = qualify_document_scoped_companions(portable_scoped_graph(candidate.root), scopes, css);
  candidate.assertCurrent();
  return result;
}

/** Escaping captures own their graph independently of the Library. */
export function capture_document_scoped_library(candidate: PreparedDocumentScopedLibrary): PortableDocumentScopedLibrary {
  const material = borrow_document_scoped_library(candidate);
  const root = admit_public_livemap_root(material.root, "document", "LiveMap.scoped-capture");
  candidate.assertCurrent();
  return Object.freeze({ ...material, root });
}

/** Consume only the separate, prevalidated transport table after staged issuance. @internal */
export function restore_document_scoped_library_styles(candidate: PreparedDocumentScopedComposition,
  portable: PortableDocumentScopedLibrary): PreparedDocumentScopedLibrary {
  candidate.assertCurrent();
  const associations = portable.scopes.subjects.map(subject => {
    const quid = candidate.overlay.quidAtPath(subject.path);
    if (quid === undefined || !candidate.issued.has(quid)) throw new Error("Scoped CSS restoration requires an issued active subject.");
    return { ...subject, quid };
  });
  const css = translate_document_css_identities(portable.css, "inbound", { associations, assertCurrent: candidate.assertCurrent }, true);
  const stylesheet = decode_portable_document_stylesheet(css);
  candidate.assertCurrent();
  return Object.freeze({ ...candidate, stylesheet, effects: undefined });
}

/** Equality of portable meaning after alpha-renaming CSS subject references by
 * path for semantic comparisons of scoped Documents. @internal
 */
export function document_scoped_libraries_semantically_equal(left: unknown, right: unknown): boolean {
  const a = decode_document_scoped_library(left), b = decode_document_scoped_library(right);
  if (!canonical_graph_equal(a.root, b.root) || !document_scoped_quads_semantically_equal(a.scopes, b.scopes)) return false;
  const names = new Map(b.scopes.subjects.map((subject, index) => [subject.name, a.scopes.subjects[index]!.name]));
  return portable_document_stylesheet_equal(decode_portable_document_stylesheet(a.css),
    decode_portable_document_stylesheet(remap_portable_document_css_identities(b.css, names)));
}

/** Exact optional scoped content field; never authorizes a Library. @internal */
export function own_document_scopes(input: Readonly<{ scopes?: DocumentScopedQuadRecord }>): DocumentScopedQuadRecord | undefined;
export function own_document_scopes(input: object): unknown | undefined;
export function own_document_scopes(input: object): unknown | undefined {
  const field = Object.getOwnPropertyDescriptor(input, "scopes");
  if (field === undefined) return undefined;
  if (!field.enumerable || !Object.hasOwn(field, "value") || field.value === undefined) {
    throw new TypeError("Scoped state requires an own defined data field.");
  }
  if (Object.hasOwn(input, "quads")) throw new TypeError("Conflicting flat/scoped correspondence.");
  return field.value;
}

/** The topology operation declares its contract separately from its evidence.
 * Historical flat operations have neither field; scoped evidence is never
 * admitted under that contract, even when its namespace is explicitly empty. @internal
 */
export function own_topology_document_scopes(input: object): unknown | undefined {
  const contract = Object.getOwnPropertyDescriptor(input, "documentContract");
  const scopes = own_document_scopes(input);
  if (contract === undefined) {
    if (scopes !== undefined) throw new TypeError("Scoped topology requires an explicit document contract.");
    return undefined;
  }
  const mode = Object.getOwnPropertyDescriptor(input, "mode");
  const css = Object.getOwnPropertyDescriptor(input, "css");
  if (!contract.enumerable || !Object.hasOwn(contract, "value") || contract.value !== "scoped"
    || mode?.value !== "document" || scopes === undefined
    || !css?.enumerable || !Object.hasOwn(css, "value") || css.value === undefined) {
    throw new TypeError("Scoped topology requires a document and complete scopes/CSS evidence.");
  }
  return scopes;
}
