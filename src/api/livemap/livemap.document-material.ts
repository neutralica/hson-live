import type { QualifiedHsonSchema } from "../../internal/hson-schema/compiled-handle.js";
import type { HsonNode } from "../../core/types.js";
import { is_ordinary_element_node } from "../../core/node-guards.js";
import { capture_plain_instruction } from "../../internal/capture-instruction.js";
import { assert_complete_document } from "../../internal/complete-document-validation.js";
import { document_css_subject_identities, remap_portable_document_css_identities } from "../../internal/css/css-identity-translation.js";
import { decode_portable_document_stylesheet, encode_portable_document_stylesheet,
  render_portable_document_stylesheet_carriers, type PortableDocumentStylesheet, type PortableDocumentStylesheetRecord } from "../../internal/css/portable-document-stylesheet.js";
import { compiled_hson_schema_of } from "../../internal/hson-schema/compiled-handle.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import type { LiveMapDocumentPath, PortableDocumentQuads } from "../../types/livemap.types.js";
import type { DocumentCompositionStyle, DocumentTextRecipe } from "./livemap.document.composition.js";
import { build_livemap_document_identity_overlay, type LiveMapDocumentIdentityOverlay } from "./livemap.document.identity.js";
import { resolve_document_path, validate_document_path } from "./livemap.document.path.js";
import { assert_document_css_subjects, decode_document_quads, own_document_quads } from "./livemap.document.quad.js";
import { assert_scoped_stylesheet_owners, own_document_scopes, qualify_document_scoped_companions, type PortableDocumentScopedLibrary } from "./livemap.document.scoped-portable.js";
import { decode_document_scoped_quads, type DocumentScopedQuadRecord } from "./livemap.document.scoped-quad-codec.js";
import { prepare_captured_livemap_root } from "./livemap.document.js";
import { admit_owned_livemap_root, admit_public_livemap_root, own_livemap_document_occurrences, record_complete_livemap_document, seal_livemap_graph } from "./livemap.node-admission.js";

export type FlatDocumentCompanions = Readonly<{
  quads: PortableDocumentQuads | undefined;
  css: PortableDocumentStylesheetRecord | undefined;
  stylesheet: PortableDocumentStylesheet | undefined;
}>;

export type QualifiedDocument = Readonly<{
  graph: Readonly<{ root: HsonNode; mode: "document"; documentOverlay: LiveMapDocumentIdentityOverlay }>;
  schema: QualifiedHsonSchema | undefined;
  eventReceivers: readonly LiveMapDocumentPath[];
  companions:
    | Readonly<{ kind: "flat"; flat: FlatDocumentCompanions }>
    | Readonly<{ kind: "authored-scoped"; flat: FlatDocumentCompanions; scopes: DocumentScopedQuadRecord; styles: readonly DocumentCompositionStyle[] }>
    | Readonly<{ kind: "portable-scoped"; portable: PortableDocumentScopedLibrary }>;
}>;

declare const document_material: unique symbol;
export type QualifiedDocumentMaterial = Readonly<{ [document_material]: never }>;
const pending = new WeakMap<object, QualifiedDocument>();

type DocumentMaterialInput = Readonly<{
  root: HsonNode;
  hsonSchema?: QualifiedHsonSchema;
  quads?: PortableDocumentQuads;
  scopes?: DocumentScopedQuadRecord;
  compositionScopes?: DocumentScopedQuadRecord;
  compositionStyles?: readonly DocumentCompositionStyle[];
  compositionText?: readonly DocumentTextRecipe[];
  css?: unknown;
}>;

/** Capture complete graph and companion data before destination identity is bound. @internal */
export function qualify_document_material(input: DocumentMaterialInput, operation: string,
  admission: "portable" | "owned", stylesheetInput?: Readonly<{ css: unknown }>): QualifiedDocumentMaterial {
  const { hsonSchema: schema } = input;
  const root = (admission === "portable" ? admit_public_livemap_root : admit_owned_livemap_root)(input.root, "document", operation);
  const prepared = prepare_captured_livemap_root(root, "document");
  if (admission === "portable" && prepared.root !== root) {
    throw new Error("Portable Document material requires an exact canonical root.");
  }
  if (prepared.mode !== "document" || prepared.documentOverlay === undefined) {
    throw new Error("LiveMap Document material requires a Document root.");
  }
  const graph = { root: prepared.root, mode: prepared.mode, documentOverlay: prepared.documentOverlay } as const;
  if (schema !== undefined) {
    const kind = compiled_hson_schema_of(schema).semantic.kind;
    if (kind !== "document" && kind !== "document-element") throw new Error("LiveMap document Library requires a document Schema.");
    validate_hson_schema_graph(schema, graph.root);
  }
  const scopes = own_document_scopes(input);
  const authoredScopes = Object.hasOwn(input, "compositionScopes") ? input.compositionScopes : undefined;
  const authoredStyles = Object.hasOwn(input, "compositionStyles") ? input.compositionStyles : undefined;
  const css = stylesheetInput === undefined ? (Object.hasOwn(input, "css") ? input.css : undefined) : stylesheetInput.css;
  const quads = own_document_quads(input);
  let companions: QualifiedDocument["companions"];
  if (scopes !== undefined) {
    if (authoredScopes !== undefined || authoredStyles !== undefined) throw new Error("Scoped material cannot mix receiving and authored evidence.");
    const portable = qualify_document_scoped_companions(graph.root, scopes, css);
    assert_complete_document(graph.root, render_portable_document_stylesheet_carriers(decode_portable_document_stylesheet(portable.css)));
    companions = { kind: "portable-scoped", portable };
  } else {
    const flat = qualify_flat_document_companions(graph.root, quads, css);
    if (authoredScopes === undefined) {
      if (authoredStyles !== undefined) throw new Error("Part styles require complete scoped topology evidence.");
      companions = { kind: "flat", flat };
    } else {
      const scoped = decode_document_scoped_quads(authoredScopes, graph.root);
      if (scoped.subjects.length !== 0) throw new Error("Authored scopes cannot claim transport subjects.");
      const styles = capture_plain_instruction(authoredStyles ?? []);
      for (const style of styles) {
        const names = new Set(document_css_subject_identities(style.css, "inbound"));
        const paths = new Set<string>();
        for (const subject of style.subjects) {
          const path = validate_document_path(subject.path), coordinate = JSON.stringify(path);
          if (!names.delete(subject.name) || paths.has(coordinate)
            || !is_ordinary_element_node(resolve_document_path(graph.root, "document", path))) {
            throw new Error("Scoped Part CSS requires exact destination correspondence.");
          }
          paths.add(coordinate);
        }
        if (names.size !== 0) throw new Error("Unresolved scoped Part CSS subject.");
        const canonicalCss = remap_portable_document_css_identities(style.css,
          new Map(style.subjects.map(({ name }) => [name, name])));
        assert_scoped_stylesheet_owners(scoped.occurrences, style.subjects, canonicalCss);
      }
      const records = [...(flat.css === undefined ? [] : [flat.css]), ...styles.map(item => item.css)];
      assert_complete_document(graph.root, records.flatMap(sheet => render_portable_document_stylesheet_carriers(sheet)));
      companions = { kind: "authored-scoped", flat, scopes: scoped, styles };
    }
  }
  const eventReceivers = (input.compositionText ?? []).flatMap(recipe => (recipe.eventSources ?? []).map(({ path }) => {
    const coordinate = validate_document_path(path);
    if (companions.kind === "flat" || !is_ordinary_element_node(resolve_document_path(graph.root, "document", coordinate))) {
      throw new Error("Maintained Event receivers require exact scoped Document correspondence.");
    }
    return coordinate;
  }));
  const material = Object.freeze({}) as QualifiedDocumentMaterial;
  // Association validation must see source sharing before a fresh owner
  // splits occurrences. Splitting cannot qualify an ambiguous subject.
  const owned = own_livemap_document_occurrences(graph.root);
  const installed = owned === graph.root ? graph : {
    root: seal_livemap_graph(owned),
    mode: graph.mode,
    documentOverlay: build_livemap_document_identity_overlay(owned, graph.mode),
  };
  // A captured ROOT has the same exact roles in source and retained form.
  // Do not transfer that evidence through normalization or occurrence splitting.
  if (installed.root === root) record_complete_livemap_document(root);
  pending.set(material, { graph: installed, schema, eventReceivers, companions });
  return material;
}

/** Cook only canonical flat companion records. Destination identity is bound separately. @internal */
export function qualify_flat_document_companions(root: HsonNode, input: unknown, css: unknown): FlatDocumentCompanions {
  const quads = decode_document_quads(input, root, "document");
  if (css === undefined) return { quads, css: undefined, stylesheet: undefined };
  const stylesheet = decode_portable_document_stylesheet(css);
  const record = encode_portable_document_stylesheet(stylesheet);
  assert_document_css_subjects(quads, record);
  assert_complete_document(root, render_portable_document_stylesheet_carriers(stylesheet));
  return { quads, css: record, stylesheet };
}

/** Take an owned admission once. The destination still supplies identity and cross-Library authority. @internal */
export function take_qualified_document_material(material: QualifiedDocumentMaterial): QualifiedDocument {
  const qualified = pending.get(material);
  if (qualified === undefined) throw new TypeError("LiveMap Document material requires an unused qualification.");
  pending.delete(material);
  return qualified;
}
