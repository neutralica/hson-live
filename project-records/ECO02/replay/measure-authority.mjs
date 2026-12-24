import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { createHash } from "node:crypto";

const [root, pass] = process.argv.slice(2);
const load = file => import(pathToFileURL(resolve(root, "dist", file)));
const { hsonLiveMap } = await load("index.js");
const { openCanonical } = await load("api/livemap/closed/canonical-receiver.js");
const { createDocumentMetrics } = await load("api/livemap/closed/semantic-document.js");
const { encode_closed_exact_hson_value: encode } = await load("api/livemap/livemap.document.view-state-codec.js");
const { publishClosedCut, publishClosedTransition } = await load("api/locus/closed/authority-publication.js");
const { make_locus_hosted_projection_policy, normalize_locus_effective_projection } = await load("api/locus/locus.projection.js");
const { projected_registry_digest, prepare_locus_live_representation } = await load("api/locus/locus.live-projection.js");
const { internal_livemap_aggregate_authority } = await load("api/livemap/livemap.internal.js");
const { make_livemap_staged_writer } = await load("api/livemap/livemap.staged.js");
const { canonical_hson_graph_equal } = await load("core/canonical-hson-equal.js");
const { decodeCompatibilityValue } = await load("api/continuation/closed/compatibility-decoder.js");
const results = [];

const findText = (node, path = []) => {
  if (node?.$_tag === "_hson_str" && node.$_content[0] === "direct") return path;
  for (const [index, child] of (node?.$_content ?? []).entries()) {
    const found = findText(child, [...path, index]);
    if (found) return found;
  }
};
for (const width of (pass === "smoke" ? [0] : [0, 192, 500, 1000])) for (const profile of ["compact", "exact"]) {
  const map = hsonLiveMap.create({
    data: { json: { title: "before", noise: 0 } },
    parts: { parts: { view: { document: '<output hson:part "?{data «title»}"/>' } } },
    page: { document: '<main <output "direct"/> <hson-part @:view at=parts/view/> ' + '<p "other"/>'.repeat(width) + '/>' },
  });
  const a = internal_livemap_aggregate_authority(map);
  const registry = a.hostedRegistry(), fence = a.hostedPosition().authority;
  const requested = { libraries: ["page"] };
  const policy = make_locus_hosted_projection_policy(registry, fence, registry.libraries.filter(e => !e.scope)
    .map(({ name }) => ({ name, ownership: name === "page" ? "shared" : "private" })), requested, () => requested);
  const effective = await normalize_locus_effective_projection(policy, requested);
  const registryDigest = projected_registry_digest(effective);
  const ordinary = { document: "page" };
  const id = "eco02-authority";
  const system = () => a.systemRoot(a.interactionSystem());
  const cut = () => publishClosedCut(a, effective, ordinary, registryDigest, id, 0, undefined, profile);
  let position = cut();
  const options = profile === "exact" ? { profile, decodeValue: decodeCompatibilityValue } : { profile };
  const receiver = openCanonical(position.cut, position.grant, position.opening, undefined, undefined, options);
  const textPath = findText(receiver.read().doc.root);
  assert.ok(textPath);
  const trace = { width, profile, changing: [], maintained: [], hidden: [], equal: [] };
  try {
    for (let turn = 0; turn < (pass === "smoke" ? 12 : 36); turn++) {
      const old = receiver.read();
      const beforeSystem = system();
      const kind = ["hidden", "changing", "equal", "maintained"][turn % 4];
      const stageStart = performance.now();
      const stage = make_livemap_staged_writer(a);
      const previous = map.data.must("data").snap(["title"]);
      if (kind === "hidden") stage.writer.data.must("data").at(["noise"]).set(turn + 1);
      else if (kind === "changing") stage.writer.doc.must("page").content.replace(
        { kind: "path", path: textPath }, 0, turn % 8 === 1 ? "長い 🎺" : "visible");
      else stage.writer.data.must("data").at(["title"]).set(kind === "equal" ? previous
        : turn % 8 === 3 ? "source after" : "source changed");
      stage.close();
      const owner = Object.freeze({});
      a.claimManagement(owner);
      let hosted, revision;
      try {
        const transition = a.prepareManaged(owner, stage.writes(), true);
        hosted = a.prepareHostedPublication(transition);
        if (hosted) prepare_locus_live_representation(hosted);
        const release = a.reserve(transition);
        try { revision = a.accept(transition).commit.rev; } finally { release(); }
      } finally { a.releaseManagement(owner); }
      const stageMs = performance.now() - stageStart;
      if (kind === "equal") {
        assert.equal(revision, old.revision);
        assert.equal(receiver.read(), old);
        if (turn >= 8) trace.equal.push({ stageMs });
        continue;
      }
      const publishStart = performance.now();
      const next = publishClosedTransition({ aggregate: a, effective, ordinary, registryDigest, id, sequence: 0,
        prior: position, commit: hosted, beforeSystem, afterSystem: system() });
      const publishMs = performance.now() - publishStart;
      assert.equal(JSON.parse(next.frame)[0], kind !== "hidden" ? 1 : 2);
      const metrics = createDocumentMetrics();
      const competing = turn === 1 ? receiver.prepare(next.frame, createDocumentMetrics(), options) : undefined;
      const receiveStart = performance.now();
      const proposal = receiver.prepare(next.frame, metrics, options);
      const receipt = proposal.install();
      const receiveMs = performance.now() - receiveStart;
      assert.equal(receipt.successor.revision, revision);
      assert.equal(receipt.steps.length, Number(kind !== "hidden"));
      assert.deepEqual(receipt.successor.doc.occurrenceLives, old.doc.occurrenceLives);
      assert(canonical_hson_graph_equal(receipt.successor.doc.root, map.doc.must("page").root()));
      assert.throws(() => proposal.install(), /already installed/);
      if (competing) assert.throws(() => competing.install(), /obsolete/);
      assert.equal(receiver.read(), receipt.successor);
      if (turn >= 8) {
        const bytes = Buffer.from(next.frame);
        const wire = [bytes.length, gzipSync(bytes, { level: 9 }).length, brotliCompressSync(bytes).length];
        trace[kind].push({ stageMs, publishMs, receiveMs, metrics, wire,
          exactBytes: Buffer.byteLength(encode(receipt.successor.doc.root)),
          root: createHash("sha256").update(encode(receipt.successor.doc.root)).digest("hex") });
      }
      position = { ...next.next, cut: position.cut };
    }
    const beforeRecovery = receiver.read();
    const fresh = cut();
    const recoveryMetrics = createDocumentMetrics();
    const installed = receiver.installCut(fresh.cut, fresh.grant, fresh.opening, recoveryMetrics, options);
    assert.notEqual(installed.successor.generation, beforeRecovery.generation);
    assert(canonical_hson_graph_equal(installed.successor.doc.root, beforeRecovery.doc.root));
    trace.recovery = recoveryMetrics;
    results.push(trace);
  } finally {
    receiver.withdraw();
  }
}
console.log("ECO02_AUTHORITY " + JSON.stringify({ arm: root.split("/").at(-1), pass, results }));
