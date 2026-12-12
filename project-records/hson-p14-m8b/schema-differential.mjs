import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { build } from "esbuild";
import { Hson, hsonTransform } from "../../dist/index.js";
import * as original from "../../dist/api/livemap/closed/schema-rules.js";
import { schemaOffer } from "../../dist/api/locus/closed/schema-authority.js";
import { encodeProgram } from "../../dist/api/livemap/closed/schema-terms.js";
import { builtinTerms } from "../../dist/api/livemap/closed/schema-builtins.js";
import { admitEventCut, eventCarrier } from "../../dist/api/livemap/closed/events-core.js";
import { decodeEvent } from "../../dist/api/livemap/closed/event-terms.js";
import { unpackTerm } from "../../dist/api/livemap/closed/document-term.js";
import { ordered_projected_array as arr, ordered_projected_object as obj } from "../../dist/core/ordered-projected-value.js";
import { CANONICAL_SCHEMA_FORMAT } from "../../dist/internal/canonical-schema/graph.js";
import { verify_canonical_schema_graph } from "../../dist/internal/canonical-schema/verify.js";
import { closedSchemaImageProfile, offersFromDefinitions } from "../../scripts/closed-schema-images.mjs";

const [transcript] = process.argv.slice(2);
const recorded = gunzipSync(readFileSync(transcript)).toString().trim().split("\n").map(JSON.parse);
const deployment = await offersFromDefinitions("project-records/hson-p14-m8a/definitions.mjs");
const pinsFor = offers => offers.map(({ document, pin }) => ({ document, ...pin }));
const custom = deployment.find(offer => offer.document === "page");
const unrelated = deployment.find(offer => offer.document === "unrelated");
assert.deepEqual(custom.wire, JSON.parse(recorded.find(row => row.workload === "custom").text)[3][1]);

async function bundled(offers) {
  const result = await build({
    stdin: { resolveDir: process.cwd(), contents: `
      export * from "./dist/api/livemap/closed/schema-rules.js";
      export { ordered_projected_array as arr, ordered_projected_object as obj } from "./dist/core/ordered-projected-value.js";
    ` },
    plugins: [closedSchemaImageProfile(pinsFor(offers), offers)],
    format: "esm", bundle: true, minify: true, write: false, metafile: true,
  });
  const inputs = Object.keys(result.metafile.inputs);
  assert(inputs.some(path => path.endsWith("evaluate.js?deployed-schema")));
  assert(!inputs.some(path => /(?:schema-terms|canonical-schema\/verify|canonical-schema\/evaluate)\.js$/.test(path)));
  return import("data:text/javascript;base64," + Buffer.from(result.outputFiles[0].contents).toString("base64"));
}

const images = await bundled(deployment);
const evidence = {};
function observation(run) {
  try { run(); return { accepted: true }; }
  catch (error) { return { accepted: false, ...(error.issues && { issues: error.issues }) }; }
}
function compare(name, target, cases) {
  const row = { comparisons: 0, accepted: 0, refused: 0, resourceRefusals: 0 };
  for (const run of cases) {
    const before = observation(() => run(original, { arr, obj }));
    const after = observation(() => run(target, target));
    assert.deepEqual(after, before, name);
    row.comparisons++;
    if (after.accepted) row.accepted++;
    else row.refused++;
    if (after.issues?.some(issue => issue.evidence.kind === "resource-limit")) row.resourceRefusals++;
  }
  assert(row.accepted > 0 && row.refused > 0, name);
  evidence[name] = row;
}

const { DOCUMENT_DEFINITION: doc, INTERACTION_DEFINITION: event } = original;
const { wire, pin } = custom;
const pinned = [wire, pin.definition, pin];
const tampered = structuredClone(wire);
tampered[1][0][1] = 9999;
const signedZero = structuredClone(wire);
const nodeWithZero = signedZero[0].indexOf(0);
assert(nodeWithZero >= 0);
signedZero[0][nodeWithZero] = -0;
assert.equal(original.programDigest(signedZero), pin.rules);
let nested = [0];
for (let depth = 0; depth < 530; depth++) nested = [nested];
const pressured = [nested, [false]];
const oversizedString = [wire[0], [...wire[1], ["x".repeat(1 << 19)]]];
const oversizedArray = [wire[0], Array(600_000).fill(null)];
const builtinPin = { definition: doc, rules: original.admitRules(0, doc).rules };
const foreign = schemaOffer(Hson.schema.fromHson('<schema "hson:schema" type "document" tag "body">'));
compare("admission", images, [
  [0, doc], [1, event], [0, event], [1, doc], pinned, [wire, pin.definition],
  [wire, pin.definition, unrelated.pin], [wire, pin.definition, { ...pin, rules: unrelated.pin.rules }],
  [tampered, pin.definition, pin], [wire.slice(0, 1), pin.definition, pin], [-0, doc], [42, doc],
  [builtinTerms[0], doc, builtinPin], [signedZero, pin.definition, pin],
  ...[pressured, oversizedString, oversizedArray, { term: wire }, [Infinity, []]].map(term => [term, pin.definition, pin]),
].map(args => library => library.admitRules(...args)));
assert.throws(() => images.admitRules(foreign.wire, foreign.pin.definition, foreign.pin), /Unqualified/);
assert.throws(() => closedSchemaImageProfile([pinsFor(deployment)[0]], deployment), /Mismatched/);
assert.throws(() => closedSchemaImageProfile(pinsFor([{ ...custom, wire: foreign.wire }]), [{ ...custom, wire: foreign.wire }]), /Unqualified/);

const budgets = [undefined, {}, ...[0, 1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024].flatMap(n =>
  ["maxSteps", "maxDepth", "maxUnionWork", "maxContentItems", "maxIssues"].map(name => ({ [name]: n })))];
const roots = recorded.filter(row => row.type === "ignition").map(row => unpackTerm(JSON.parse(row.text)[4]));
const packet = JSON.parse(recorded.find(row => row.workload === "deck").text);
const deck = unpackTerm(packet[4]);
const eventRecords = admitEventCut(packet[6].map(term => decodeEvent(term, "page")), { disclose: true, document: "page" }, deck, {}).records;
assert(evidence.admission.refused > 0);
compare("documents", images, [deck, ...roots].flatMap(root => budgets.flatMap(limits =>
  [[0, doc], pinned].map(args => library => library.admitRules(...args).validate(root, limits)))));
compare("events", images, [
  p => p.obj([["descriptors", p.arr(eventRecords.map(eventCarrier).map(value => {
    function rehome(carrier) {
      if (Array.isArray(carrier)) return p.arr(carrier.map(rehome));
      if (carrier && typeof carrier === "object") return p.obj(carrier.entries.map(([key, child]) => [key, rehome(child)]));
      return carrier;
    }
    return rehome(value);
  }))]]),
  p => p.obj([["descriptors", p.arr([])]]), p => p.obj([["descriptors", p.arr([null])]]),
  p => p.obj([["unknown", -0]]), p => p.obj([["descriptors", p.arr([p.obj([["id", "x"]])])]]),
].flatMap(value => budgets.map(limits => (library, carriers) => library.admitRules(1, event).validateData(value(carriers), limits))));
assert(evidence.documents.resourceRefusals && evidence.events.resourceRefusals);

const recursive = schemaOffer(Hson.schema.fromHson(
  '<schema "hson:schema" type "document" defs <Node <tag "node" content <repeat <ref "Node">>>> tag "main" content <repeat <ref "Node">>>',
));
const ordered = ({ arr, obj }, zero = -0, reordered = false) => obj(reordered
  ? [["2", true], ["10", arr([zero, obj([["__proto__", null]])])]]
  : [["10", arr([zero, obj([["__proto__", null]])])], ["2", true]]);
// Exercise the internal verified graph domain including literal shapes that
// the public authored exact rules currently restrict to primitives.
const literalGraph = verify_canonical_schema_graph({
  format: CANONICAL_SCHEMA_FORMAT,
  capabilities: { projectedRoot: 0 },
  nodes: [{ kind: "projected-literal", values: [ordered({ arr, obj })] }],
  semanticDiagnosticMetadata: { labels: [[0, "ordered literal"]] },
  documentationMetadata: { description: "literal with source order and signed zero" },
});
assert(literalGraph.ok);
const literalWire = encodeProgram(literalGraph.graph);
const literal = { wire: literalWire, pin: { definition: "b".repeat(64), rules: original.programDigest(literalWire) } };
const broader = await bundled([...deployment, { document: "recursive", ...recursive }, { document: "literal-control", ...literal }]);
const forOffer = offer => [offer.wire, offer.pin.definition, offer.pin];
const root = source => hsonTransform.fromHson(source).toNode();
const recursiveRoots = [root("<main <node/> <node <node/>/>/>"), root("<main <node <bad/>/>/>"),
  root("<main " + "<node ".repeat(40) + "<node/>" + "/>".repeat(41))];
compare("recursiveDocuments", broader, recursiveRoots.flatMap(candidate => budgets.map(limits =>
  library => library.admitRules(...forOffer(recursive)).validate(candidate, limits))));
compare("orderedLiterals", broader, [
  p => ordered(p), p => ordered(p, 0), p => ordered(p, -0, true), () => -0, () => 0, () => null,
].flatMap(candidate => budgets.map(limits =>
  (library, carriers) => library.admitRules(...forOffer(literal)).validateData(candidate(carriers), limits))));
const graph = broader.admitRules(...forOffer(literal)).graph;
function assertFrozen(value) {
  if (value === null || typeof value !== "object") return;
  assert(Object.isFrozen(value));
  for (const child of Object.values(value)) assertFrozen(child);
}
assertFrozen(graph);
assert.equal(graph.semanticDiagnosticMetadata.labels[0][1], "ordered literal");
assert.equal(graph.documentationMetadata.description, "literal with source order and signed zero");
assert(Object.is(graph.nodes[0].values[0].entries[0][1][0], -0));
assert(evidence.recursiveDocuments.resourceRefusals && evidence.orderedLiterals.resourceRefusals);

const largeDefinitions = "project-records/hson-p14-m8b/oversized-definitions.mjs";
const pinnedDeployment = await offersFromDefinitions(largeDefinitions);
const oversized = pinnedDeployment.find(offer => offer.document === "oversized");
assert(oversized);
assert.throws(() => original.admitRules(...forOffer(oversized)), /input nesting or slot budget/);
const imageDeployment = await offersFromDefinitions(largeDefinitions, { forImages: true });
assert.deepEqual(imageDeployment, deployment);
evidence.oversizedAuthoredContractRoutesOutsideImages = true;
console.log(JSON.stringify(evidence, null, 2));
