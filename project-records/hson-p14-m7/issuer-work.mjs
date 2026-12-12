import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { Session } from "node:inspector";
import { host } from "./host.mjs";

const rows = [];
const sampleCount = Number(process.env.M7_ISSUER_TURNS ?? 12);
assert(Number.isSafeInteger(sampleCount) && sampleCount >= 2 && sampleCount <= 48);
for (const mode of ["control", "canonical"]) {
  const app = await host("deck", mode);
  try {
    const html = await (await fetch(app.url)).text();
    const src = html.match(/data-(?:hson|p14)-ignition="([^"]+)"/)[1];
    const cfg = JSON.parse(Buffer.from(src, "base64url"));
    const url = new URL(cfg.endpoint, app.url);
    const attached = await fetch(url, { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ type: "session-attach", id: "initial", credential: cfg.credential }) });
    assert.equal(attached.status, 200);
    const { logicalMapId } = await attached.json();
    const ctrl = new AbortController();
    const response = await fetch(url.href + "/sync", {
      method: "POST", signal: ctrl.signal,
      headers: { "content-type": "application/json", "x-hson-attachment": attached.headers.get("x-hson-attachment") },
      body: JSON.stringify({ type: "recover", id: "profile", logicalMapId }),
    });
    assert.equal(response.status, 200);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "";
    async function untilRecord(type) {
      for (;;) {
        const end = buffer.indexOf("\n");
        if (end < 0) {
          const result = await reader.read();
          assert(!result.done, "Authority ended profile stream");
          buffer += result.value;
        } else {
          const row = JSON.parse(buffer.slice(0, end));
          buffer = buffer.slice(end + 1);
          if (row.type === type) return row;
        }
      }
    }
    await untilRecord("recovery-caught-up");
    const inspector = new Session();
    inspector.connect();
    const call = (name, args = {}) => new Promise((resolve, reject) => inspector.post(name, args,
      (error, result) => error ? reject(error) : resolve(result)));
    const cpuMs = [], recordBytes = [];
    await call("Profiler.enable");
    await call("Profiler.start");
    for (let i = 0; i < sampleCount; i++) {
      const start = process.cpuUsage();
      await app.locus.stage(w => w.data.must("deckState").at(["currentSlide"]).set((i + 1) % 2));
      const record = await untilRecord(mode === "canonical" ? "closed-update" : "commit");
      const cost = process.cpuUsage(start);
      cpuMs.push((cost.user + cost.system) / 1000);
      recordBytes.push(Buffer.byteLength(JSON.stringify(record)));
    }
    const { profile } = await call("Profiler.stop");
    inspector.disconnect();
    const functions = profile.nodes.filter(node => node.hitCount > 0 && node.callFrame.url.includes("/src/"))
      .sort((a, b) => b.hitCount - a.hitCount).slice(0, 25)
      .map(({ hitCount, callFrame: f }) => ({ samples: hitCount, fn: f.functionName, module: f.url.split("/src/").at(-1) }));
    rows.push({ mode, cpuMs, recordBytes, functions,
      publisher: app.publications.filter(entry => entry.name === "direct authorized transition") });
    ctrl.abort();
    await reader.cancel().catch(() => {});
  } finally { await app.close(); }
}
await writeFile(process.argv[2] ?? "issuer-work.json", JSON.stringify({ sampleCount, rows }, null, 2) + "\n");
