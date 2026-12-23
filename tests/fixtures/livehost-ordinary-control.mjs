import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { hsonLiveMap } from "hson-live/livemap";
import { hsonLiveHost } from "hson-live/livehost";
import { hsonTransform } from "hson-live/transform";
import { start_node_application_host } from "hson-live/livehost/node";
import { decode_ssr_bootstrap } from "hson-live/ssr";
import { ordinaryApplication } from "./livehost-ordinary-app.mjs";

const broad = ["home", "news", "details", "controls", "draft"];
const pendingLeases = new Set();
const { app, locus } = ordinaryApplication({
  logicalMapId: "newsroom",
  sessions: { schedule(delay, expire) {
    assert.equal(delay, 30_000);
    pendingLeases.add(expire);
    return () => pendingLeases.delete(expire);
  } },
  local: [{ name: "draft", initializer: { json: { value: "local draft" } } }],
  authorizeProjection: ({ connection }) => ({
    libraries: connection?.principalId === "reader" ? broad : [],
    systemFeatures: ["interactions"],
  }),
}, ({ connection }) => connection?.principalId === "reader");
const second = hsonLiveMap.locus.create({
  news: { document: '<html <head/> <body "Another newsroom"/>/>', access: "shared" },
}, { logicalMapId: "newsroom", authorizeProjection: () => ({ libraries: ["news"] }) });
const companion = hsonLiveHost.create({ name: "independent-newsroom" });
companion.GET("/other/reader", async () => second.doc.must("news"));
const standalone = hsonLiveMap.create({ print: { document: '<html <head/> <body "Standalone"/>/>' } });
app.GET("/mounted/standalone", standalone.doc.must("print"));
let hasWorkspaceRole = true;
const ok = value => ({ ok: true, value });
const policy = {
  origin: ctx => ctx.origin.kind === "missing" || ctx.origin.value === ctx.effectiveOrigin
    ? ok() : { ok: false, status: 403, code: "ORIGIN" },
  authenticate: ctx => ctx.headers.get("x-principal")
    ? ok({ id: ctx.headers.get("x-principal"), anonymous: false, value: { workspace: hasWorkspaceRole } })
    : { ok: false, status: 401, code: "AUTH_REQUIRED" },
  authorize: (ctx, principal) => ctx.url.pathname === "/mounted/workspace" && (!principal.value.workspace || ctx.url.searchParams.get("team") !== "a")
    ? { ok: false, status: 403, code: "WORKSPACE_ACCESS" } : ok(),
};
const security = new Map([[app.name, policy], [companion.name, policy]]);
const diagnostics = [];
const host = await start_node_application_host({
  applications: [app, companion], port: 0, host: "127.0.0.1",
  deployment: { mode: "production" }, security,
  log(event) { if (event.type === "hosted-document-diagnostic") diagnostics.push(event); },
});
let createdSessions = 0;
const stopCounting = locus.session.onChange(event => {
  if (event.kind === "attached" && event.attachment === "created") createdSessions++;
});

function request(path, init = {}, principal = "reader") {
  return fetch(host.httpUrl + path, {
    ...init, headers: { ...init.headers, "x-principal": principal }, signal: AbortSignal.timeout(10_000),
  });
}
function post(path, body, capability, principal) {
  return request(path, { method: "POST", body: JSON.stringify(body), headers: {
    "content-type": "application/json", ...(capability && { "x-hson-attachment": capability }),
  } }, principal);
}
function assertScope(snapshot, name) {
  assert.deepEqual(snapshot.libraries.map(lib => [lib.name, lib.mode]), [[name, "document"]]);
  assert.deepEqual(snapshot.writableDocuments, []);
  assert.doesNotMatch(JSON.stringify(snapshot), /hson-part-collection-v1|unrelated Data|Withheld document/);
}
// Inspect the installed producer's exact-value wire encoding, including complete listener records.
const livemapEntry = import.meta.resolve("hson-live/livemap");
const { decode_hosted_root } = await import(new URL("./livemap.hosted.js", livemapEntry));
const { decode_livemap_replay_payload, materialize_livemap_projected_op } = await import(new URL("./livemap.transport.js", livemapEntry));
function descriptors(snapshot) {
  const encoded = snapshot.system?.interactions;
  if (!encoded) return [];
  const root = decode_hosted_root(encoded);
  return JSON.parse(hsonTransform.fromNode(root.$_content[0]).toJson().serialize()).descriptors;
}
function assertHostEvents(list, keys) {
  assert.deepEqual(list.map(d => [d.kind, d.key]), keys.map(key => ["locus", key]));
  assert.doesNotMatch(JSON.stringify(list), /PREVIEW_PRINT|LIVE_ONLY_LOCAL|preview-argument|connected-argument/);
}
async function page(path, name) {
  const res = await request(path);
  assert.equal(res.status, 200, path);
  assert.equal(res.headers.get("cache-control"), "private, no-store");
  const html = await res.text();
  const match = html.match(/<script type="module" src="([^"]+)" data-hson-ignition="([^"]+)"/);
  assert.ok(match, path);
  const record = JSON.parse(Buffer.from(match[2], "base64url").toString());
  const cut = decode_ssr_bootstrap(record.state);
  assert.equal(cut.kind, "hosted-projection");
  assert.equal(record.document, name);
  assertScope(cut.bootstrap.libs, name);
  assert.deepEqual(cut.bootstrap.local, []);
  assertHostEvents(descriptors(cut.bootstrap.libs), name === "home" ? ["CONFIRM"] : []);
  assert.doesNotMatch(JSON.stringify(cut.bootstrap), /LIVEHOST_LOCAL_ACTION_OMITTED|PREVIEW_PRINT|preview-argument/);
  return { endpoint: record.endpoint, credential: record.credential, asset: match[1], authority: cut.bootstrap.libs.authority };
}

function readFeed(response) {
  assert.equal(response.status, 200);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  return {
    async until(type) {
      const records = [];
      for (;;) {
        const newline = buffer.indexOf("\n");
        if (newline !== -1) {
          const record = JSON.parse(buffer.slice(0, newline));
          buffer = buffer.slice(newline + 1);
          records.push(record);
          if (type === undefined) assert.ok(["heartbeat", "error"].includes(record.type), "Graph material after role withdrawal: " + record.type);
          if (record.type === type) return records;
        } else {
          const next = await reader.read();
          if (next.done) {
            assert.equal(buffer, "", "Feed ended in a partial record");
            assert.equal(type, undefined, "feed ended before " + type);
            return records;
          }
          buffer += next.value;
        }
      }
    },
    cancel() { return reader.cancel(); },
  };
}
try {
  await locus.doc.withheld.listen.event("<hson:event on:click {local:UNDISCLOSED()}>");
  for (const targets of ["{host:CONFIRM()} {local:PREVIEW_PRINT()}", "{local:PREVIEW_PRINT()} {host:CONFIRM()}"]) {
    await assert.rejects(async () => locus.doc.home.listen.event('<hson:event on:click ' + targets + '>'), /Event outcome member/);
  }
  assert.equal(locus.session.debug().activeSessionCount, 0);
  assert.equal((await fetch(host.httpUrl + "/mounted/live")).status, 401);
  assert.equal((await request("/mounted/workspace")).status, 403);
  assert.equal((await request("/mounted/withheld")).ok, false);
  for (const [path, content] of [["/mounted/print", "Welcome"], ["/mounted/standalone", "Standalone"]]) {
    const html = await (await request(path)).text();
    assert.ok(html.includes(content));
    assert.doesNotMatch(html, /data-hson-ignition/);
  }
  assert.equal(locus.session.debug().activeSessionCount, 0);
  assert.equal(createdSessions, 0, "Denied and static deliveries never created a Session");
  assert.deepEqual(diagnostics, []);
  assert.match(await (await request("/mounted/confirm", { method: "POST" })).text(), /data-confirmed="1"/);
  const unread = await request("/mounted/live");
  assert.equal(unread.status, 200);
  assert.equal(pendingLeases.size, 1);
  for (const expire of [...pendingLeases]) expire();
  assert.equal(locus.session.debug().activeSessionCount, 0);
  await unread.body.cancel();
  const live = await page("/mounted/live", "home");
  const selected = await page("/mounted/workspace?team=a", "news");
  await page("/mounted/today", "news");
  const outside = await page("/other/reader", "news");
  const emitted = key => diagnostics.filter(event => event.code === "LIVEHOST_LOCAL_ACTION_OMITTED"
    && event.application === app.name && event.message.includes(key));
  assert.equal(emitted("PREVIEW_PRINT").length, 1);
  assert.ok(emitted("PREVIEW_PRINT")[0].route.includes("/mounted/live"));
  const explicit = await locus.session.create({ libraries: ["home"], systemFeatures: ["interactions"] },
    { connection: { principalId: "reader" } });
  try {
    const retained = descriptors(explicit.now({ html: "home" }).libs);
    const local = retained.find(entry => entry.kind === "browser" && entry.key === "PREVIEW_PRINT");
    assert.ok(local);
    assert.equal(local.listener.event, "click");
    assert.equal(local.listener.target, "element");
    assert.deepEqual(local.eventArgs, [
      ["@effect", "once"], ["@effect", "preventDefault"], ["@effect", "stopImmediateProp"],
      ["@bind", ["arg_0", "data", { detail: "preview-argument" }]], ["@apply", ["arg_0"]],
    ]);
  } finally { explicit.revoke(); }
  assert.equal(outside.authority.logicalMapId, selected.authority.logicalMapId);
  assert.notEqual(outside.authority.incarnationId, selected.authority.incarnationId);
  assert.match(selected.asset, /^\/mounted\//);
  assert.match(selected.endpoint, /^\/mounted\//);
  const asset = await request(selected.asset);
  assert.match(asset.headers.get("content-type"), /javascript/);
  assert.match(asset.headers.get("cache-control"), /max-age=/);
  assert.deepEqual(Buffer.from(await asset.arrayBuffer()), await readFile(new URL("./hosted-document-ordinary.js", import.meta.resolve("hson-live/hosted-document/bootstrap"))));
  const count = locus.session.debug().activeSessionCount;
  const created = await post(selected.endpoint, { type: "session-create", id: "create" });
  assert.equal(created.headers.get("x-hson-attachment"), null);
  assert.equal(locus.session.debug().activeSessionCount, count);
  const attach = { type: "session-attach", id: "attach", credential: selected.credential };
  const attached = await post(selected.endpoint, attach);
  const capability = attached.headers.get("x-hson-attachment");
  assert.ok(capability);
  const receipt = await attached.json();
  assert.equal(receipt.type, "session-attached");
  const session = locus.session.get(receipt.sessionId);
  await session.update({ libraries: broad, systemFeatures: ["interactions"] });
  for (const [destination, principal] of [[outside.endpoint, "reader"], [live.endpoint, "reader"], [selected.endpoint, "editor"]]) {
    const denied = await post(destination, attach, undefined, principal);
    assert.equal(denied.headers.get("x-hson-attachment"), null);
  }
  const recover = { type: "recover", id: "view", logicalMapId: locus.logicalMapId };
  const feed = readFeed(await post(selected.endpoint + "/sync", recover, capability));
  try {
    const initial = await feed.until("recovery-caught-up");
    const snapshot = initial.find(r => r.type === "recovery-snapshot");
    assertScope(snapshot.snapshot, "news");
    assert.deepEqual(snapshot.local, []);
    await locus.stage(w => {
      w.doc.home.at([]).asElement().attrs.set("title", "another library");
      w.doc.news.at([]).asElement().attrs.set("title", "new headline");
    });
    const frames = await feed.until("commit");
    assert.deepEqual(frames.at(-1).commit.commit.operations.map(op => op.library), ["news"]);
    assert.doesNotMatch(JSON.stringify(frames), /another library/);
    await locus.doc.news.listen.event("<hson:event on:click preventDefault str:argument_data=\"connected-argument\" {local:LIVE_ONLY_LOCAL(<'data' ^{argument_data}>)}>");
    const hidden = await feed.until("progress");
    assert.deepEqual(hidden.map(r => r.type), ["progress"]);
    assert.equal(emitted("LIVE_ONLY_LOCAL").length, 1);
    await locus.doc.news.listen.event("<hson:event on:click {host:CONFIRM()}>");
    const visible = (await feed.until("commit")).at(-1).commit.commit.operations;
    assert.equal(visible.length, 1);
    const [replace] = decode_livemap_replay_payload(visible[0].payload).map(materialize_livemap_projected_op);
    assertHostEvents(replace.prev.descriptors, []);
    assertHostEvents(replace.next.descriptors, ["CONFIRM"]);
    const updated = await session.update({ libraries: broad, systemFeatures: [] });
    assert.equal(updated.changed, true);
    assert.equal((await feed.until("error")).at(-1).code, "LOCUS_SYNC_GRANT_CHANGED");
  } finally { await feed.cancel(); }
  const reattached = await post(selected.endpoint, attach);
  assert.equal((await reattached.json()).type, "session-attached");
  const renewed = reattached.headers.get("x-hson-attachment");
  assert.ok(renewed);
  let fresh = readFeed(await post(selected.endpoint + "/sync", recover, renewed));
  try {
    const snapshot = (await fresh.until("recovery-caught-up")).find(r => r.type === "recovery-snapshot");
    assertScope(snapshot.snapshot, "news");
    assert.deepEqual(snapshot.snapshot.systemFeatures, []);
    assertHostEvents(descriptors(snapshot.snapshot), []);
    assert.deepEqual(snapshot.local, []);
    await session.update({ libraries: broad, systemFeatures: ["interactions"] });
    const change = (await fresh.until("projection-change")).at(-1);
    assertScope(change, "news");
    assertScope(change.reconciliation, "news");
    assertHostEvents(descriptors(change.reconciliation), ["CONFIRM"]);
    assert.deepEqual(change.systemFeatures, ["interactions"]);
    assert.deepEqual(change.local, []);
    await fresh.cancel();
    fresh = readFeed(await post(selected.endpoint + "/sync", recover, renewed));
    const current = (await fresh.until("recovery-caught-up")).find(r => r.type === "recovery-snapshot");
    assertHostEvents(descriptors(current.snapshot), ["CONFIRM"]);
    // The same authenticated ID now lacks the role needed at the original URL.
    hasWorkspaceRole = false;
    await locus.stage(w => w.doc.news.at([]).asElement().attrs.set("title", "after-role-withdrawal"));
    const retired = await fresh.until();
    assert.doesNotMatch(JSON.stringify(retired), /after-role-withdrawal/);
  } finally { await fresh.cancel(); }
  assert.equal((await post(selected.endpoint, { type: "heartbeat" }, renewed)).ok, false);
  assert.equal((await post(selected.endpoint, attach)).headers.get("x-hson-attachment"), null);
  security.delete(app.name);
  const missingPolicy = await fetch(host.httpUrl + "/mounted/print");
  assert.equal(missingPolicy.ok, false);
  assert.doesNotMatch(await missingPolicy.text(), /Welcome/);
  assert.doesNotMatch(JSON.stringify(diagnostics), /UNDISCLOSED|connected-argument|preview-argument/);
  const conflict = hsonLiveHost.create({ name: app.name });
  conflict.GET("/mounted/workspace", () => second.doc.must("news"));
  conflict.POST(selected.endpoint, () => new Response());
  await assert.rejects(start_node_application_host({ applications: [conflict], port: 0 }), /overlap|conflict|reserved/i);
  console.log("Matched module " + selected.asset);
  console.log("Installed ordinary delivery passed. Direct, sync and async selection, static HTML, independent authority, scoped ignition, commit and fresh cut verified.");
} finally {
  stopCounting();
  await host.dispose();
  locus.dispose();
  second.dispose();
}
