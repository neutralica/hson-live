import { ARR_TAG, OBJ_TAG, STR_TAG, VAL_TAG } from "../../core/constants.js";
import { maintained_data_path_node } from "../../api/livemap/livemap.editor.js";
import { projected_hson_value_node, projected_relationship_value_node } from "../../core/projected-value-graph.js";
import type { HsonNode } from "../../core/types.js";
import type { PartLibrarySource, PartSourceLocation } from "../hson-schema/part-source.js";
import type { HsonSourceProvenance, HsonSourceRange } from "../hson-source-provenance/hson-source-provenance.js";

/** A canonical, admitted initial graph paired with the parser's physical paths. */
export type AuthoredDataSource = Readonly<{
  root: HsonNode;
  provenance: HsonSourceProvenance;
  map: (range: HsonSourceRange) => PartSourceLocation | undefined;
}>;

type InitialDataKind = "object" | "array" | "string" | "number" | "boolean" | "null";
export type MaintainedDataMember = Readonly<{
  selector: string | number;
  initialKind: InitialDataKind;
  authored?: PartSourceLocation;
  validation: "canonical-data";
  occurrencePresence: "unknown";
}>;

const paths = new WeakMap<PartLibrarySource, Map<string, readonly MaintainedDataMember[]>>();

export function maintained_data_path(library: PartLibrarySource, selectors: readonly (string | number)[]): readonly MaintainedDataMember[] {
  let cached = paths.get(library);
  if (cached === undefined) paths.set(library, cached = new Map());
  const key = JSON.stringify(selectors);
  const previous = cached.get(key);
  if (previous !== undefined) return previous;
  const members: MaintainedDataMember[] = [];
  const authored = library.authoredData;
  const root = authored?.root ?? library.initialRoot;
  let remaining = 128_000;
  if (root !== undefined) {
    try {
      maintained_data_path_node(root, selectors, work => {
        remaining -= work;
        if (remaining < 0) throw new RangeError("Editor maintained path work limit.");
      }, (selector, wrapper, physical) => {
        const range = authored?.provenance.range({kind: "node", path: physical, role: typeof selector === "string" ? "name" : "coverage"});
        const target = range === undefined ? undefined : authored?.map(range);
        const payload = projected_hson_value_node(projected_relationship_value_node(wrapper, typeof selector === "number" ? selector : undefined));
        const scalar = payload.$_content[0];
        const initialKind = payload.$_tag === OBJ_TAG ? "object" : payload.$_tag === ARR_TAG ? "array"
          : payload.$_tag === STR_TAG ? "string" : payload.$_tag === VAL_TAG && scalar === null ? "null"
            : typeof scalar === "number" ? "number" : "boolean";
        members.push({selector, initialKind, validation: "canonical-data", occurrencePresence: "unknown", authored: target});
      });
    } catch {
      // Earlier reached members remain exact. A traversal failure or budget
      // boundary gives no evidence about the remaining selectors.
    }
  }
  if (cached.size < 512) cached.set(key, members);
  return members;
}
