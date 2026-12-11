import { ARR_TAG, OBJ_TAG, ROOT_TAG, STR_TAG, VAL_TAG } from "../../core/constants.js";
import { assert_invariants } from "../../core/assert-invariants.js";
import { is_Node } from "../../core/node-guards.js";
import type { HsonNode } from "../../core/types.js";
import { compiled_hson_schema_of } from "../../internal/hson-schema/compiled-handle.js";
import { validate_hson_schema_graph } from "../../internal/schema-hson-validation/validate-canonical-hson.js";
import type { DataLiveMapMode } from "../../types/livemap.types.js";
import type { QualifiedHsonSchema } from "../../internal/hson-schema/compiled-handle.js";
import { admit_owned_livemap_root, admit_public_livemap_root } from "./livemap.node-admission.js";
import { build_livemap_projected_identity_overlay, type LiveMapProjectedIdentityOverlay } from "./livemap.projected.identity.js";

type QualifiedData = Readonly<{
  root: HsonNode;
  mode: DataLiveMapMode;
  projectedOverlay: LiveMapProjectedIdentityOverlay;
  schema: QualifiedHsonSchema;
}>;

declare const data_material: unique symbol;
export type QualifiedDataMaterial = Readonly<{ [data_material]: never }>;
const pending = new WeakMap<object, QualifiedData>();

/** Own and qualify the initial material before handing it to the graph installer. */
export function qualify_data_material(
  input: unknown, schema: QualifiedHsonSchema, operation: string, portable: boolean,
): QualifiedDataMaterial {
  const root = (portable ? admit_public_livemap_root : admit_owned_livemap_root)(input, "data", operation);
  const mode = classify_data_root_mode(root);
  const projectedOverlay = build_livemap_projected_identity_overlay(root);
  const kind = compiled_hson_schema_of(schema).semantic.kind;
  if (kind === "document" || kind === "document-element") throw new Error("LiveMap data Library requires a data Schema.");
  validate_hson_schema_graph(schema, root);
  const material = Object.freeze({}) as QualifiedDataMaterial;
  pending.set(material, { root, mode, projectedOverlay, schema });
  return material;
}

/** An installation transfers the owned root to exactly one registry. */
export function take_qualified_data_material(material: QualifiedDataMaterial): QualifiedData {
  const graph = pending.get(material);
  if (graph === undefined) throw new TypeError("LiveMap Data material requires an unused qualification.");
  pending.delete(material);
  return graph;
}

export function classify_data_root_mode(root: HsonNode): DataLiveMapMode {
  try { assert_invariants(root, "classify_live_root_mode"); }
  catch (cause) { throw new Error("LiveMap cannot own a malformed canonical Hson root.", { cause }); }
  const mode = data_root_shape(root, true);
  if (mode === undefined) throw new Error("LiveMap data root has an incompatible semantic family.");
  return mode;
}

export function data_root_shape(root: HsonNode, primitive: boolean): DataLiveMapMode | undefined {
  const value = root.$_tag === ROOT_TAG ? root.$_content[0] : root;
  if (is_Node(value)) {
    switch (value.$_tag) {
      case OBJ_TAG: return "data-object";
      case ARR_TAG: return "data-array";
      case STR_TAG: return primitive ? "data-string" : undefined;
      case VAL_TAG: {
        if (!primitive) return undefined;
        const scalar = value.$_content[0];
        if (scalar === null) return "data-null";
        if (typeof scalar === "boolean") return "data-boolean";
        if (typeof scalar === "number") return "data-number";
        throw new Error("LiveMap primitive data root is malformed.");
      }
    }
  }
  return undefined;
}
