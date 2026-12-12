import { is_Node } from "../../../core/node-guards.js";

export const createMetrics = () => ({
  operandBytes: 0, graphOperations: 0, pathNodeVisits: 0, clonedNodes: 0, edgeArrays: 0,
  copiedEdges: 0, displacedEdges: 0, wrapperNodes: 0, lineagePairs: 0,
  fingerprintCalls: 0, fingerprintUtf8Bytes: 0, structuralChecks: 0, completeChecks: 0,
  schemaChecks: 0, resourceReconciliations: 0, identityVisits: 0, issued: 0, mintAttempts: 0,
  copiedLedgerEntries: 0, copiedIdentityEntries: 0, demandVisits: 0
});
export function requireFact(test, message) { if (!test) throw new TypeError(message); }
export function resolveAt(root, path) {
  let value = root;
  for (const i of path) {
    requireFact(is_Node(value) && i >= 0 && i < value.$_content.length, "absent path");
    value = value.$_content[i];
  }
  return value;
}
