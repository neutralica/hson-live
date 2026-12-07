import { hsonTransform } from "../src/api/transform/index.ts";
import { create_circuit_transform_boundary } from "../src/diagnostics/circuit-transform-boundary.ts";
import type { CircuitTransformBoundary } from "../src/diagnostics/circuit-engine.ts";
import type { HsonNode } from "../src/core/types.ts";

export const universalCircuitBoundary = create_circuit_transform_boundary(
  "universal-html-xml",
  {
    parseJson: (text) => hsonTransform.fromJson(text).toNode(),
    parseHtml: (text) => hsonTransform.fromTrustedHtml(text).toNode(),
    parseHson: (text) => hsonTransform.fromHson(text).toNode(),
    serializeJson: (node) => hsonTransform.fromNode(node).toJson().serialize(),
    serializeHtml: (node) => hsonTransform.fromNode(node).toHtml().serialize(),
    serializeHson: (node) => hsonTransform.fromNode(node).toHson().serialize(),
  },
);

export function boundary_with_hooks(hooks: Readonly<{
  beforeParse?: (ordinal: number, format: "json" | "html" | "hson", text: string) => void;
  afterParse?: (ordinal: number, format: "json" | "html" | "hson", node: HsonNode) => HsonNode;
  beforeSerialize?: (ordinal: number, format: "json" | "html" | "hson", node: HsonNode) => void;
}>): CircuitTransformBoundary {
  let parses = 0;
  let serializations = 0;
  return Object.freeze({
    identity: "instrumented-universal",
    parse(format: "json" | "html" | "hson", text: string): HsonNode {
      parses += 1;
      hooks.beforeParse?.(parses, format, text);
      const node = universalCircuitBoundary.parse(format, text);
      return hooks.afterParse?.(parses, format, node) ?? node;
    },
    serialize(format: "json" | "html" | "hson", node: HsonNode): string {
      serializations += 1;
      hooks.beforeSerialize?.(serializations, format, node);
      return universalCircuitBoundary.serialize(format, node);
    },
  });
}

export function json_graph(source = '{"a":1,"b":2}'): HsonNode {
  return hsonTransform.fromJson(source).toNode();
}

export function first_scalar(root: HsonNode): HsonNode {
  const pending: HsonNode[] = [root];
  while (pending.length > 0) {
    const node = pending.shift()!;
    if (node.$_tag === "_hson_val" || node.$_tag === "_hson_str") return node;
    for (const value of node.$_content) {
      if (typeof value === "object" && value !== null && "$_tag" in value) pending.push(value);
    }
  }
  throw new Error("fixture contains no scalar node");
}
