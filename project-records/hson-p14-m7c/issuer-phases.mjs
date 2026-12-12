import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { Session } from "node:inspector";
import { host } from "../hson-p14-m7/host.mjs";

const turns = Number(process.env.P14_M7C_CPU_TURNS ?? 8);
assert(Number.isSafeInteger(turns) && turns >= 2 && turns <= 20);
const processMs = mark => { const n = process.cpuUsage(mark); return (n.user + n.system) / 1000; };

function categorize(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const parents = new Map(profile.nodes.flatMap(node => (node.children ?? []).map(id => [id, node.id])));
  const rules = [
    ["exactValues", /encode_(?:exact_hson|qualified_document_fingerprint|view_state)|validate_exact_graph_content/],
    ["publication", /publishClosedTransition|project_prepared_locus_live_transition|serialize_downstream_message|encode_downstream_message|prepare_closed_graph_record/],
    ["authorizationAndSettlement", /external_action|action_authori|action_settlement|settle_|locus\.action-dedupe|action_status/],
    ["authorityPreparation", /accept_prepared|prepareHostedPublication|prepareAuthority|prepare_locus_live_representation|apply_prepared|prepare_document_graph/],
    ["relay", /\/hson-p14-m7\/host\.mjs/],
  ];
  const summary = {};
  for (const node of profile.nodes) {
    if (!node.hitCount) continue;
    let stack = "";
    for (let id = node.id; id !== undefined; id = parents.get(id)) {
      const { callFrame: frame } = nodes.get(id);
      stack += frame.functionName + " " + frame.url + "\n";
    }
    const category = rules.find(([, rule]) => rule.test(stack))?.[0] ?? "other";
    summary[category] = (summary[category] ?? 0) + node.hitCount;
  }
  return summary;
}

async function phase(mode, path, order) {
  const app = await host("deck", mode);
  const url = path === "direct" ? app.upstreamUrl : app.url;
  const controller = new AbortController();
  let reader;
  try {
    const html = await (await fetch(url)).text();
    const carrier = html.match(/data-(?:hson|p14)-ignition="([^"]+)"/)[1];
    const ignition = JSON.parse(Buffer.from(carrier, "base64url"));
    const endpoint = new URL(ignition.endpoint, url);
    const headers = { "content-type": "application/json" };
    const send = (message, sync = false) => fetch(endpoint.href + (sync ? "/sync" : ""), {
      method: "POST", signal: controller.signal, headers, body: JSON.stringify(message),
    });
    const attached = await send({ type: "session-attach", id: "attach", credential: ignition.credential });
    assert.equal(attached.status, 200);
    const { logicalMapId } = await attached.json();
    headers["x-hson-attachment"] = attached.headers.get("x-hson-attachment");
    const streamed = await send({ type: "recover", id: "recovery", logicalMapId }, true);
    assert.equal(streamed.status, 200);
    reader = streamed.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = "";
    async function receive(type) {
      for (;;) {
        const end = pending.indexOf("\n");
        if (end === -1) {
          const part = await reader.read();
          assert(!part.done);
          pending += part.value;
          continue;
        }
        const raw = pending.slice(0, end);
        pending = pending.slice(end + 1);
        const value = JSON.parse(raw);
        if (value.type === type) return Buffer.byteLength(raw);
        assert.notEqual(value.type, "error", raw);
      }
    }
    await receive("recovery-caught-up");
    const liveType = mode === "canonical" ? "closed-update" : "commit";
    const setSlide = value => app.locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(value));
    const clientId = randomUUID();
    const action = async name => {
      const requestId = randomUUID();
      const response = await send({ type: "action", id: requestId, clientId, requestId, name });
      assert.equal(response.status, 200);
      const outcome = await response.json();
      assert.equal(outcome.type, "ack", JSON.stringify(outcome));
      assert.equal(outcome.delivery, "executed");
      return requestId;
    };
    const status = async requestId => {
      const received = await send({ type: "action-status", id: randomUUID(), clientId, requestId });
      assert.equal(received.status, 200);
      const receipt = await received.json();
      assert.equal(receipt.state, "succeeded");
    };
    const samples = [];
    const runTurn = async () => {
      const beforeStage = process.cpuUsage();
      await setSlide(1);
      await receive(liveType);
      const stagedWithPublicationMs = processMs(beforeStage);
      await setSlide(0);
      await receive(liveType);
      const beforeAction = process.cpuUsage();
      const id = await action("NEXT_SLIDE");
      const liveBytes = await receive(liveType);
      const actionWithPublicationMs = processMs(beforeAction);
      const beforeStatus = process.cpuUsage();
      await status(id);
      const statusReceiptMs = processMs(beforeStatus);
      const beforeNoop = process.cpuUsage();
      await action("READ_BLOCK");
      const noOpActionMs = processMs(beforeNoop);
      await setSlide(0);
      await receive(liveType);
      return { stagedWithPublicationMs, actionWithPublicationMs, statusReceiptMs, noOpActionMs, liveBytes };
    };
    for (let i = 0; i < 2; i++) await runTurn();
    if (mode === "canonical") app.publications.length = 0;
    for (let i = 0; i < turns; i++) samples.push(await runTurn());
    const publications = app.publications.filter(row => row.name === "direct authorized transition")
      .map(row => row.cpuMs);
    const inspector = new Session();
    inspector.connect();
    const call = name => new Promise((resolve, reject) => inspector.post("Profiler." + name, (error, result) =>
      error ? reject(error) : resolve(result)));
    let profile;
    try {
      await call("enable");
      await call("start");
      for (let i = 0; i < 4; i++) await runTurn();
      ({ profile } = await call("stop"));
    } finally { inspector.disconnect(); }
    const counts = { canonicalStringify: 0, byteCharges: 0, httpUtf8: 0 };
    const stringify = JSON.stringify;
    const utf8 = TextEncoder.prototype.encode;
    const beforeProbe = app.locus.rev;
    let wireBytes;
    try {
      JSON.stringify = function(value, ...args) {
        if (value?.type === "closed-update" && typeof value.format === "string") counts.canonicalStringify++;
        return stringify.call(this, value, ...args);
      };
      TextEncoder.prototype.encode = function(value) {
        if (typeof value === "string" && value.startsWith('{"type":"closed-update",')) {
          if (value.endsWith("\n")) counts.httpUtf8++;
          else counts.byteCharges++;
        }
        return utf8.call(this, value);
      };
      await action("NEXT_SLIDE");
      wireBytes = await receive(liveType);
    } finally {
      JSON.stringify = stringify;
      TextEncoder.prototype.encode = utf8;
    }
    assert.equal(app.locus.rev, beforeProbe + 1);
    if (mode === "canonical") assert(counts.canonicalStringify > 0 && counts.byteCharges > 0);
    return { mode, path, order, samples, publications, profileSamples: categorize(profile), wireProbe: { counts, wireBytes } };
  } finally {
    controller.abort();
    if (reader) await reader.cancel().catch(() => {});
    await app.close();
  }
}
const results = [];
const cases = [["control","direct"],["canonical","relay"],["canonical","direct"],["control","relay"]];
if (process.env.P14_CPU_REVERSE === "1") cases.reverse();
for (const [i, [mode, path]] of cases.entries()) results.push(await phase(mode, path, i));
await writeFile(process.argv[2], JSON.stringify({ turns, node: process.version, results }, null, 2) + "\n");
