import assert from "node:assert/strict";

/** An observation of strong reachability, excluding the temporary diagnostic
 * root and V8's synthetic weak-map edge descriptions. */
export async function receivingRetainingPath(command, events) {
  const chunks = [];
  events.set("HeapProfiler.addHeapSnapshotChunk", chunks);
  try { await command("HeapProfiler.takeHeapSnapshot", { reportProgress: false }); }
  finally { events.delete("HeapProfiler.addHeapSnapshotChunk"); }
  const { snapshot: { meta }, nodes, edges, strings } = JSON.parse(chunks.map(chunk => chunk.chunk).join(""));
  const nw = meta.node_fields.length, ew = meta.edge_fields.length;
  const edgeCount = meta.node_fields.indexOf("edge_count"), nodeName = meta.node_fields.indexOf("name");
  const edgeType = meta.edge_fields.indexOf("type"), edgeName = meta.edge_fields.indexOf("name_or_index");
  const edgeTarget = meta.edge_fields.indexOf("to_node"), types = meta.edge_types[edgeType];
  const offsets = [0];
  for (let index = 0; index < nodes.length; index += nw) offsets.push(offsets.at(-1) + nodes[index + edgeCount] * ew);
  let target, mount;
  for (let index = 0; index < edges.length; index += ew) {
    if (types[edges[index + edgeType]] !== "property") continue;
    const name = strings[edges[index + edgeName]];
    if (name === "__m3ReceivingRoot") target = edges[index + edgeTarget] / nw;
    if (name === "nativePlacementMount") mount = edges[index + edgeTarget] / nw;
  }
  assert.notEqual(target, undefined, "Heap root observation is absent");
  assert.notEqual(mount, undefined, "Heap mount observation is absent");
  const queue = [mount], visited = new Map([[mount, undefined]]);
  for (let index = 0; index < queue.length && !visited.has(target); index++) {
    const parent = queue[index];
    for (let edge = offsets[parent]; edge < offsets[parent + 1]; edge += ew) {
      const type = types[edges[edge + edgeType]];
      const key = type === "element" || type === "hidden" ? edges[edge + edgeName] : strings[edges[edge + edgeName]];
      const next = edges[edge + edgeTarget] / nw;
      if (next === target && (key !== "root" || type !== "property")) continue;
      if (visited.has(next) || type === "weak" || typeof key === "string"
        && (key.startsWith("__m3") || key.includes("part of key") || key.includes("WeakRef"))) continue;
      visited.set(next, { parent, type, key, name: strings[nodes[next * nw + nodeName]] });
      queue.push(next);
    }
  }
  assert.ok(visited.has(target), "The installed semantic root has no observed strong mount retainer");
  const path = [];
  for (let index = target; index !== mount;) {
    const { parent, ...edge } = visited.get(index);
    path.push(edge);
    index = parent;
  }
  return path.reverse();
}
