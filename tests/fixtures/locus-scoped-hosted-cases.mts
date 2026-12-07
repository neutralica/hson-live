import { Hson } from "hson-live/hson";
import assert from "node:assert/strict";
import { hsonLiveMap, type LiveMap } from "hson-live/livemap";
import { hsonTransform } from "hson-live/transform";
import { bind_locus_http, bind_locus_websocket, type Locus, type LocusSession, type LocusWebSocketLike,
  type LocusSessionNow, type LocusProjectionAuthorizer } from "hson-live/locus";
import type { Echo, EchoReplicaTransport } from "hson-live/echo";
import { test_echo_transport } from "../helpers/public-echo-websocket-transport.mts";

export const parts = { parts: {
  leaf: { kind: "document", document: '<button hson:part @:root <span @:label "Visible"/>/>', stylesheet: '/* opaque Part text */ .native-label { border: 0; }', css: { padding: "3px", '@:label': { border: 0 } } },
  panel: { kind: "document", document: '<section hson:part @:root <hson-part @:child at="leaf"/>/>', css: { margin: "7px" } },
  bare: { kind: "document", document: '<aside hson:part @:root "Bare"/>' },
  secret: { kind: "document", document: '<p hson:part "PRIVATE_TEMPLATE"/>', stylesheet: 'p{--private:PRIVATE_CSS}' },
} } as const;
export const page = { document: '<main @:page <hson-part @:left lib="parts" at="panel"/> <hson-part @:right lib="parts" at="panel"/> <footer @:footer/>/>' };
const authorizeProjection: LocusProjectionAuthorizer = ({ requested, connection }) => ({
  libraries: connection?.principalId === "denied" ? requested.libraries.filter(n => n === "data") : requested.libraries,
  writableDocuments: connection?.principalId === "writer" ? requested.libraries : [],
});
export const definition = [{ "parts": { ...parts, access: "private" }, "hidden": { json: { secret: "PRIVATE_DATA" }, access: "private" }, "page": { ...page, access: "shared" }, "bare": { document: '<main <hson-part lib="parts" at="bare"/>/>', access: "shared" }, "flat": { document: '<html @:flat <head/> <body/>/>', access: "shared" }, "data": { json: { n: 0 }, access: "shared" } }, { local: [{ name: "local", initializer: { json: { n: 0 } } }], authorizeProjection }] as const;
export const names = ["page", "bare", "flat", "data", "local", "parts", "hidden"];
export type Replica = Echo<LiveMap>;
export type Route = "http" | "websocket";
export function document(echo: Replica, name = "page") {
  const value = echo.doc.must(name);
  if (value.mode !== "document" || value.source !== "authority-projected") throw Error(`Expected projected document ${name}`);
  return value;
}
export function node(source: string) {
  const value = hsonTransform.fromHson(source).toNode().$_content[0];
  if (typeof value !== "object" || value === null) throw Error("Expected element");
  return value;
}
export async function until(check: () => boolean, label = "condition") {
  for (let i = 0; i < 300; i++) { if (check()) return; await new Promise(resolve => setTimeout(resolve, 5)); }
  assert.ok(check(), label);
}
export async function caught(echo: Replica, locus: Locus) {
  await until(() => echo.sync.status === "caught_up" && echo.sync.appliedRev === locus.rev,
    `caught up: ${JSON.stringify(echo.sync.debug())}`);
}

/** Exercise the concrete public codecs and binders, using Web Request/Response in Workers too. */
export function route(kind: Route, locus: Locus, principalId: string) {
  const frames: string[] = [];
  const control: { transform?: (raw: string) => readonly string[] } = {};
  const output = (raw: string) => { frames.push(raw); return control.transform?.(raw) ?? [raw]; };
  let dispose: () => void;
  let transport: EchoReplicaTransport & { dispose: () => void };
  if (kind === "http") {
    const binding = bind_locus_http(locus, { endpoint: "/h1" });
    const fetcher: typeof fetch = async (input, init) => {
      const request = new Request(input, init), response = await binding.handle(request, { principalId });
      if (response.body === null) return response;
      const streaming = response.headers.get("content-type")?.includes("ndjson");
      if (!streaming) {
        const raw = await response.text();
        return new Response(output(raw).join(""), { status: response.status, headers: response.headers });
      }
      let pending = "";
      const decoded = response.body.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream<string, string>({
        transform(chunk, controller) {
          pending += chunk;
          for (;;) {
            const end = pending.indexOf("\n"); if (end < 0) break;
            const line = pending.slice(0, end); pending = pending.slice(end + 1);
            if (line) for (const raw of output(line)) controller.enqueue(`${raw}\n`);
          }
        },
        flush(controller) { if (pending) for (const raw of output(pending)) controller.enqueue(raw); },
      })).pipeThrough(new TextEncoderStream());
      return new Response(decoded, { status: response.status, headers: response.headers });
    };
    transport = hsonLiveMap.echo.transport.http({ endpoint: "http://h1.test/h1", fetch: fetcher });
    dispose = () => { transport.dispose(); binding.dispose(); };
  } else {
    const incoming = new Set<(raw: string) => void>(), outgoing = new Set<(raw: string) => void>();
    const serverClose = new Set<() => void>();
    const clientClose = new Set<(code?: number, reason?: string) => void>();
    let binding: (() => void) | undefined;
    const server: LocusWebSocketLike = {
      send(raw) { for (const text of output(raw)) for (const listener of [...incoming]) listener(text); },
      close(code, reason) {
        const closed = binding; binding = undefined;
        for (const listener of [...clientClose]) listener(code, reason);
        closed?.();
      },
      onMessage(listener) { outgoing.add(listener); return () => { outgoing.delete(listener); }; },
      onClose(listener) { serverClose.add(listener); return () => { serverClose.delete(listener); }; },
    };
    const physical: LocusWebSocketLike & {
      onClose(listener: (code?: number, reason?: string) => void): (() => void) | void;
    } = {
      send(raw) { for (const listener of [...outgoing]) listener(raw); },
      close() { for (const listener of [...serverClose]) listener(); binding?.(); binding = undefined; },
      onMessage(listener) {
        incoming.add(listener); binding ??= bind_locus_websocket(locus, server, { principalId });
        return () => { incoming.delete(listener); };
      },
      onClose(listener) { clientClose.add(listener); return () => { clientClose.delete(listener); }; },
    };
    transport = test_echo_transport(physical);
    dispose = () => { transport.dispose(); binding?.(); };
  }
  return { transport, frames, control, dispose };
}
export async function receiver(locus: Locus, kind: Route, requested = names, principal = "reader", now?: LocusSessionNow) {
  const session = await locus.session.create({ libraries: requested }, { connection: { principalId: principal } });
  return receiving(locus, kind, session, principal, now ?? session.now());
}
export async function receiving(locus: Locus, kind: Route, session: LocusSession, principal: string, now = session.now()) {
  const wire = route(kind, locus, principal);
  try {
    const echo = await hsonLiveMap.echo.create({ now: JSON.parse(JSON.stringify(now)), credential: session.credential!, transport: wire.transport });
    return { ...wire, echo, session, dispose() { echo.dispose(); wire.dispose(); } };
  } catch (error) { wire.dispose(); throw error; }
}
function privateAbsent(raw: string) {
  assert.doesNotMatch(raw, /PRIVATE_TEMPLATE|PRIVATE_CSS|PRIVATE_DATA|"name":"parts"|"name":"hidden"|hson-part/);
}
function subjectIds(css: string) { return [...css.matchAll(/hson\\:quid="([^"]+)"/g)].map(match => match[1]!); }

export async function hosted_scoped_cases(check: (name: string, run: () => Promise<void>) => Promise<void>) {
  for (const kind of ["http", "websocket"] as const) await check(`optional Part ${kind}: SSR, atomic omission, source-free replay and restoration`, async () => {
    const input = (value: object) => node(Hson.document`<hson-part lib="parts" at="optional" payload:data="${Reflect.apply(Hson.data.from, Hson.data, [value]).toHson()}"/>`);
    const locus = hsonLiveMap.locus.create({ parts: { access: 'private', parts: {
      optional: { kind: 'document', document: '<article hson:part @:root part:optional data:d="%{payload}" <h1 "^{d.title}"/> <p @:note part:optional "^{d.note}"/>/>', stylesheet: ':scope{color:navy}[hson\\:quad="note"]{color:pink}' },
    } }, count: { access: 'shared', json: { n: 0 } }, flat: { access: 'shared', document: '<main/>' }, page: { access: 'shared', document: '<html <head/> <body <hson-part @:gone lib="parts" at="optional" payload:data="<>"/> <hson-part @:left lib="parts" at="optional" payload:data="<title \\"Left\\">"/> <hson-part @:right lib="parts" at="optional" payload:data="<title \\"Right\\">"/>/>/>' } }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
    const client = await receiver(locus, kind, ['page']);
    try {
      const audit = await locus.session.create({ libraries: ['flat', 'count'] });
      const flatBefore = audit.now().libs.libraries.find(entry => entry.name === 'flat')!;
      await locus.stage(w => {
        w.doc.must('flat').at([1, 0]).asElement().insert(0, input({}));
        w.data.must('count').at(['n']).set(1);
      });
      const flatAfter = audit.now().libs.libraries.find(entry => entry.name === 'flat')!;
      assert.deepEqual(flatAfter.root, flatBefore.root);
      assert.equal(flatAfter.scopes, undefined); assert.deepEqual(flatAfter.css, flatBefore.css);
      await caught(client.echo, locus);
      const before = client.session.now({ html: 'page' });
      assert.match(before.html, /Left/); assert.match(before.html, /Right/);
      assert.doesNotMatch(JSON.stringify(before), /hson:part|part:optional|payload:data|hson-part|%\{|"gone"|"note"/);
      assert.equal(before.libs.libraries[0]!.scopes!.occurrences.length, 2);
      assert.equal(document(client.echo).q('gone'), undefined);
      const left = document(client.echo).q('left')!, right = document(client.echo).q('right')!;
      await locus.stage(w => w.doc.must('page').at([1, 0]).replace(input({})));
      await caught(client.echo, locus);
      assert.equal(left.active, false); assert.equal(right.active, true);
      assert.equal(client.session.now().libs.libraries[0]!.scopes!.occurrences.length, 1);
      assert.equal((document(client.echo).css.snapshot().match(/color:navy/g) ?? []).length, 1);
      const stable = client.session.now();
      await assert.rejects(locus.stage(w => {
        w.doc.must('page').at([1]).asElement().insert(0, input({ title: 'Early' }));
        w.doc.must('page').at([1]).asElement().insert(1, input({ title: {} }));
      }));
      assert.deepEqual(client.session.now(), stable);
      await locus.stage(w => w.doc.must('page').at([1]).asElement().insert(0, input({ title: 'Recovered', note: 'Note' })));
      await caught(client.echo, locus);
      assert.equal(right.active, true);
      const restored = await receiver(locus, kind, ['page']);
      try {
        assert.deepEqual(document(restored.echo).root(), document(client.echo).root());
        assert.throws(() => restored.echo.parts.must('parts'));
        const painted = restored.session.now({ html: 'page' });
        assert.match(painted.html, /Recovered/); assert.match(painted.html, /Note/);
        assert.equal(painted.libs.libraries[0]!.scopes!.occurrences.length, 2);
      } finally { restored.dispose(); }
      for (const frame of client.frames) assert.doesNotMatch(frame, /hson:part|part:optional|payload:data|hson-part|%\{/);
      await locus.stage(w => w.doc.must('page').at([1, 0]).replace(input({})));
      await locus.stage(w => w.doc.must('page').at([1, 0]).replace(input({})));
      await caught(client.echo, locus);
      assert.equal(client.session.now().libs.libraries[0]!.scopes!.occurrences.length, 0);
      assert.doesNotMatch(document(client.echo).css.snapshot(), /color:navy|color:pink/);
    } finally { client.dispose(); locus.dispose(); }
  });

  for (const kind of ["http", "websocket"] as const) await check(`structured Part ${kind}: source-free hosted capture and updates`, async () => {
    const data = Hson.data.parse`<title "Visible" extra "PRIVATE_ARGUMENT">`;
    const control = (data: string) => Hson.document`<hson-part lib="parts" at="y" payload:data="${data}"/>`;
    const locus = hsonLiveMap.locus.create({ parts: {access:'private',parts:{
      x:{kind:'document',document:'<section hson:part doc:control="%{control}" @:root <hson-part @:child ^{control}/>/>'},
      y:{kind:'document',document:'<b hson:part data:payload="%{payload}" @:root "^{payload.title}"/>'},
    }}, page:{access:'shared',document:Hson.document`<main <hson-part @:left lib="parts" at="x" control:doc="${control(data.toHson())}"/>/>`} }, { authorizeProjection: ({requested}) => ({libraries:requested.libraries}) });
    const client = await receiver(locus, kind, ['page']);
    try {
      const now = client.session.now();
      assert.doesNotMatch(JSON.stringify(now), /PRIVATE_ARGUMENT|slide:data|hson-part|%\{slide/);
      assert.throws(() => client.echo.parts.must('parts'));
      assert.deepEqual(document(client.echo).root(), locus.doc.must('page').root());
      await locus.stage(w => w.doc.must('page').at([1, 0, 0]).replace(node(Hson.document`<hson-part lib="parts" at="x" control:doc="${control(Hson.data`<title "Updated">`)}"/>`)));
      await caught(client.echo, locus);
      assert.deepEqual(document(client.echo).root(), locus.doc.must('page').root());
      assert.match(JSON.stringify(document(client.echo).root()), /Updated/);
      for (const raw of client.frames) assert.doesNotMatch(raw, /PRIVATE_ARGUMENT|slide:data|hson-part/);
      const fresh = await receiver(locus, kind, ['page']);
      try { assert.deepEqual(document(fresh.echo).root(), document(client.echo).root()); }
      finally { fresh.dispose(); }
    } finally { client.dispose(); locus.dispose(); }
  });

  for (const kind of ["http", "websocket"] as const) {
    await check(`${kind}: public scoped state, ordered updates, grants, retirement and disposal`, async () => {
      const locus = hsonLiveMap.locus.create(definition[0], definition[1]);
      const a = await receiver(locus, kind), b = await receiver(locus, kind, names, "writer"), denied = await receiver(locus, kind, names, "denied");
      try {
        const now = a.session.now();
        assert.deepEqual(now.libs.libraries.map(e => e.name), ["bare", "data", "flat", "page"]);
        const scopes = now.libs.libraries.find(e => e.name === "page")!.scopes!;
        assert.equal(scopes.occurrences.length, 4);
        assert.deepEqual(scopes.occurrences.map(o => o.parent), [null, [0, 0, 1, 0, 0, 0, 0], null, [0, 0, 1, 0, 0, 0, 1]]);
        assert.equal(now.libs.libraries.find(e => e.name === "bare")!.scopes!.occurrences.length, 1);
        assert.equal(document(a.echo, "bare").css.snapshot(), "");
        assert.ok(document(a.echo, "flat").q("flat"));
        assert.equal(document(a.echo).q("label"), undefined);
        assert.ok(document(a.echo).q("left")); assert.ok(document(a.echo).q("right"));
        assert.deepEqual(document(a.echo).root(), locus.doc.must("page").root());
        assert.throws(() => a.echo.parts.must("parts")); assert.throws(() => a.echo.data.must("hidden")); assert.throws(() => denied.echo.doc.must("page"));
        privateAbsent(JSON.stringify(now));
        // Admission supplies head/body before occurrence CSS is planned.
        assert.match(a.session.now({ html: "page" }).html, /^<!doctype html><html><head><style/);
        assert.match(a.session.now({ html: "bare" }).html, /Bare/);
        assert.match(document(a.echo).render(), /^<!doctype html><html><head><style/);
        const saved = locus.cut({ data: [], documents: ["page"], html: "page" });
        assert.ok("html" in saved);
        assert.match(saved.html, /^<!doctype html><html><head><style/);
        const savedDocument = saved.libs.libraries.find(entry => entry.name === "page");
        assert.equal(savedDocument?.scopes?.occurrences.length, scopes.occurrences.length);
        privateAbsent(JSON.stringify(saved));
        const opaque = '/* opaque Part text */ .native-label { border: 0; }';
        assert.ok(document(a.echo).css.snapshot().includes(opaque));
        assert.ok(document(b.echo).css.snapshot().includes(opaque));
        const idsA = subjectIds(document(a.echo).css.snapshot()), idsB = subjectIds(document(b.echo).css.snapshot());
        assert.ok(idsA.length > 0); for (const id of idsA) assert.ok(!idsB.includes(id));
        const revisions: number[] = [];
        const stop = a.echo.commits.observe(() => { revisions.push(a.echo.sync.appliedRev!); });
        const left = document(a.echo).q("left")!, right = document(a.echo).q("right")!;
        await locus.stage(w => {
          w.doc.must("page").at([1, 0]).asElement().attrs.setMany({ title: "one" });
          w.doc.must("page").at([1, 0, 0, 0]).asElement().flags.set("hidden");
          w.doc.must("page").css.sel("main").setProp("color", "blue");
          w.data.must("data").at(["n"]).set(1);
        });
        await caught(a.echo, locus); await caught(b.echo, locus); await caught(denied.echo, locus);
        assert.equal(document(a.echo).at([1, 0]).asElement()!.attrs.get("title"), "one");
        assert.equal(document(a.echo).at([1, 0, 0, 0]).asElement()!.flags.has("hidden"), true);
        assert.match(document(a.echo).css.snapshot(), /color:blue/);
        assert.equal(left.active, true); assert.equal(right.active, true);
        const rev = locus.rev;
        await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "one");
        assert.equal(locus.rev, rev);
        const unchanged = { graph: document(a.echo).root(), css: document(a.echo).css.snapshot(), rev: a.echo.sync.appliedRev, observations: revisions.length };
        await assert.rejects(locus.stage(w => { w.doc.must("page").css.clearAll(); w.doc.must("page").at([1, 0, 99]).asElement().attrs.set("bad", true); }));
        await assert.rejects(document(a.echo).at([1, 0]).asElement()!.attrs.set("title", "denied"));
        assert.deepEqual({ graph: document(a.echo).root(), css: document(a.echo).css.snapshot(), rev: a.echo.sync.appliedRev, observations: revisions.length }, unchanged);
        const data = a.echo.data.must("data"); assert.ok(String(data.mode) !== "document" && data.source === "authority-projected"); assert.equal("set" in data.at(["n"]), false);
        await document(b.echo).at([1, 0]).asElement()!.attrs.set("title", "remote");
        await caught(a.echo, locus);
        await locus.doc.must("page").at([1, 0, 0]).delete();
        await caught(a.echo, locus);
        assert.equal(left.active, false); assert.equal(right.active, true); assert.deepEqual(right.path(), [1, 0, 0]);
        assert.equal((document(a.echo).css.snapshot().match(/margin:7px/g) ?? []).length, 1);
        assert.equal(a.session.now().libs.libraries.find(e => e.name === "page")!.scopes!.occurrences.length, 2);
        const survivingIds = subjectIds(document(a.echo).css.snapshot());
        const retiredId = idsA.find(id => !survivingIds.includes(id)); assert.ok(retiredId);
        const beforeClaims = { graph: document(a.echo).root(), css: document(a.echo).css.snapshot(), rev: a.echo.sync.appliedRev, observations: revisions.length };
        for (const id of [survivingIds[0]!, retiredId]) {
          await assert.rejects(document(b.echo).at([1, 0]).asElement()!.attrs.setMany({ "$_quid": id }));
        }
        assert.equal(locus.rev, 3); assert.equal(left.active, false); assert.equal(right.active, true);
        assert.deepEqual({ graph: document(a.echo).root(), css: document(a.echo).css.snapshot(), rev: a.echo.sync.appliedRev, observations: revisions.length }, beforeClaims);
        assert.deepEqual(revisions, [1, 2, 3]); stop();
        await locus.admit({ "later": { ...page, access: "shared" }, "privateLater": { ...page, access: "private" } });
        await caught(a.echo, locus); assert.throws(() => a.echo.doc.must("later"));
        await a.session.update({ libraries: ["page", "later", "data", "local", "privateLater"] });
        await until(() => { if (a.echo.sync.failure) throw a.echo.sync.failure.cause ?? Error(a.echo.sync.failure.message); try { return document(a.echo, "later").q("left") !== undefined; } catch { return false; } }, "dynamic scoped grant");
        assert.throws(() => a.echo.data.must("privateLater")); assert.throws(() => b.echo.doc.must("later"));
        const added = locus.doc.must("later"); assert.equal(added.mode, "document");
        if (added.mode === "document") await added.at([]).asElement()!.attrs.set("title", "dynamic");
        await caught(a.echo, locus); assert.equal(document(a.echo, "later").at([]).asElement()!.attrs.get("title"), "dynamic");
        const retained = document(a.echo, "later").q("left")!;
        await a.session.update({ libraries: ["data", "local"] });
        await until(() => { try { a.echo.doc.must("later"); return false; } catch { return true; } }, "reduced visibility");
        assert.equal(retained.active, false); assert.throws(() => a.echo.doc.must("page"));
        for (const raw of [...a.frames, ...denied.frames]) privateAbsent(raw);
        for (const raw of denied.frames) assert.doesNotMatch(raw, /"name":"page"|padding:3px|margin:7px/);
        const revokedPage = document(b.echo);
        const revokedNow = b.session.now(), revokedCredential = b.session.credential!, beforeRevocation = locus.rev;
        assert.equal(b.session.revoke(), true);
        const rejected = revokedPage.at([1, 0]).asElement()!.attrs.set("title", "revoked");
        const rejection = assert.rejects(rejected);
        await new Promise<void>(resolve => setImmediate(resolve)); assert.equal(locus.rev, beforeRevocation);
        b.echo.dispose(); await rejection;
        const staleRoute = route(kind, locus, "writer");
        try { await assert.rejects(hsonLiveMap.echo.create({ now: revokedNow, credential: revokedCredential, transport: staleRoute.transport })); }
        finally { staleRoute.dispose(); }
        await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "after-revoke");
        assert.throws(() => revokedPage.root());
        assert.throws(() => b.session.now());
        const beforeDispose = a.echo.sync.appliedRev; a.echo.dispose();
        await locus.data.must("data").at(["n"]).set(2); assert.equal(a.echo.sync.appliedRev, beforeDispose);
      } finally { a.dispose(); b.dispose(); denied.dispose(); locus.dispose(); }
    });

    await check(`${kind}: flat delivery stays flat until an authored Part is inserted`, async () => {
      const locus = hsonLiveMap.locus.create(definition[0], definition[1]), active = await receiver(locus, kind, ["flat", "data"]);
      try {
        const subject = document(active.echo, "flat").q("flat")!;
        await locus.stage(w => {
          w.doc.must("flat").at([]).asElement().attrs.set("title", "flat");
          w.doc.must("flat").at([]).asElement().flags.set("hidden");
          w.doc.must("flat").css.sel("main").setProp("color", "navy");
        });
        await caught(active.echo, locus);
        assert.equal(active.session.now().libs.libraries.find(e => e.name === "flat")!.scopes, undefined);
        assert.match(active.session.now({ html: "flat" }).html, /navy/);
        assert.equal(subject.active, true);
        await locus.doc.must("flat").at([1]).asElement()!.insert(0, node('<hson-part lib="parts" at="panel"/>'));
        await caught(active.echo, locus);
        assert.equal(active.session.now().libs.libraries.find(e => e.name === "flat")!.scopes!.occurrences.length, 2);
        assert.equal(subject.active, true); assert.match(document(active.echo, "flat").css.snapshot(), /padding:3px/);
        const rendered = active.session.now({ html: "flat" });
        assert.deepEqual(rendered.libs, active.session.now().libs);
        assert.match(rendered.html, /padding:3px/);
        assert.doesNotMatch(rendered.html, /hson-part/);
      } finally { active.dispose(); locus.dispose(); }
    });

    await check(`${kind}: missed-tail replacement, stale initialization and fresh session isolation`, async () => {
      const locus = hsonLiveMap.locus.create(definition[0], definition[1]), a = await receiver(locus, kind);
      try {
        const local = a.echo.data.must("local"); assert.ok(String(local.mode) !== "document" && local.source === "client-local"); local.at(["n"]).set(42);
        const left = document(a.echo).q("left")!, right = document(a.echo).q("right")!;
        const oldIds = subjectIds(document(a.echo).css.snapshot());
        const oldFrameCount = a.frames.length;
        a.echo.disconnect();
        await locus.doc.must("page").at([1, 0, 0]).replace(node('<hson-part lib="parts" at="panel"/>'));
        await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "missed");
        assert.equal(a.echo.sync.appliedRev, 0);
        await new Promise<void>(resolve => setImmediate(resolve)); a.echo.connect(); await caught(a.echo, locus);
        assert.ok(a.frames.slice(oldFrameCount).some(raw => JSON.parse(raw).type === "recovery-snapshot"));
        assert.equal(left.active, false); assert.equal(right.active, false);
        assert.equal(document(a.echo).q("right")?.active, true);
        assert.equal(local.snap(["n"]), 42);
        const session = await locus.session.create({ libraries: names }, { connection: { principalId: "reader" } });
        const stale = session.now();
        await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "current");
        const fresh = await receiving(locus, kind, session, "reader", stale);
        try {
          assert.ok(fresh.frames.some(raw => JSON.parse(raw).type === "recovery-snapshot"));
          assert.deepEqual(document(fresh.echo).root(), locus.doc.must("page").root());
          for (const id of subjectIds(document(fresh.echo).css.snapshot())) assert.ok(!oldIds.includes(id));
        } finally { fresh.dispose(); }
        const divergentSession = await locus.session.create({ libraries: names }, { connection: { principalId: "reader" } });
        const divergent = structuredClone(divergentSession.now());
        const scoped = divergent.libs.libraries.find(e => e.name === "page")!.scopes!;
        Object.assign(scoped.document[0]!, { name: "aFooter" });
        const reconciled = await receiving(locus, kind, divergentSession, "reader", divergent);
        try {
          assert.ok(reconciled.frames.some(raw => JSON.parse(raw).type === "recovery-snapshot"));
          assert.ok(document(reconciled.echo).q("page")); assert.equal(document(reconciled.echo).q("aFooter"), undefined);
        } finally { reconciled.dispose(); }
        a.echo.disconnect(); await new Promise<void>(resolve => setImmediate(resolve));
        await a.session.update({ libraries: ["data", "local"] });
        a.echo.connect(); await caught(a.echo, locus); assert.throws(() => a.echo.doc.must("page")); assert.equal(right.active, false);
      } finally { a.dispose(); locus.dispose(); }
    });
  }
}

export async function hosted_scoped_rejection_cases(check: (name: string, run: () => Promise<void>) => Promise<void>) {
  for (const kind of ["http", "websocket"] as const) {
    await check(`${kind}: corrupt initial scoped evidence and cross-session state fail atomically`, async () => {
      const locus = hsonLiveMap.locus.create(definition[0], definition[1]), active = await receiver(locus, kind);
      try {
        const graph = document(active.echo).root(), css = document(active.echo).css.snapshot();
        let observations = 0; const stop = active.echo.commits.observe(() => observations++);
        const corruptions: ((entry: any) => void)[] = [
          e => { delete e.scopes.occurrences; },
          e => { e.scopes.occurrences[1].parent = [99]; },
          e => { e.scopes.subjects.push(e.scopes.subjects[0]); },
          e => { e.scopes.subjects.pop(); },
          e => { e.scopes.document.push(e.scopes.document[0]); },
          e => { e.css.entries[0].owner = '[hson\\:quad="_999999999"]'; },
          e => { delete e.scopes; },
        ];
        for (const corrupt of corruptions) {
          const session = await locus.session.create({ libraries: names }, { connection: { principalId: "reader" } });
          const input = structuredClone(session.now()); corrupt(input.libs.libraries.find(e => e.name === "page"));
          await assert.rejects(receiving(locus, kind, session, "reader", input)); session.revoke();
        }
        const other = await locus.session.create({ libraries: ["data"] }, { connection: { principalId: "reader" } });
        await assert.rejects(receiving(locus, kind, other, "reader", active.session.now())); other.revoke();
        assert.deepEqual(document(active.echo).root(), graph); assert.equal(document(active.echo).css.snapshot(), css);
        assert.equal(active.echo.sync.appliedRev, 0); assert.equal(locus.rev, 0); assert.equal(observations, 0); stop();
      } finally { active.dispose(); locus.dispose(); }
    });
    await check(`${kind}: corrupt projection reconciliation cannot install a partial Library grant`, async () => {
      const locus = hsonLiveMap.locus.create(definition[0], definition[1]);
      const active = await receiver(locus, kind, ["page", "data", "local"]);
      try {
        await locus.admit({ "later": { ...page, access: "shared" } }); await caught(active.echo, locus);
        const graph = document(active.echo).root(), css = document(active.echo).css.snapshot();
        const subject = document(active.echo).q("left")!; let observations = 0;
        const stop = active.echo.commits.observe(() => observations++);
        active.control.transform = raw => {
          const message = JSON.parse(raw);
          if (message.type === "projection-change") delete message.reconciliation.libraries.find((entry: any) => entry.name === "later").scopes.occurrences;
          return [JSON.stringify(message)];
        };
        await active.session.update({ libraries: ["page", "later", "data", "local"] });
        await until(() => active.echo.sync.status === "failed", "corrupt reconciliation rejected");
        assert.throws(() => active.echo.doc.must("later")); assert.equal(subject.active, true);
        assert.deepEqual(document(active.echo).root(), graph); assert.equal(document(active.echo).css.snapshot(), css);
        assert.equal(observations, 0); assert.equal(active.echo.sync.appliedRev, 1); stop();
        delete active.control.transform; active.echo.disconnect(); await new Promise<void>(resolve => setImmediate(resolve));
        active.echo.connect(); await caught(active.echo, locus);
        assert.ok(document(active.echo, "later").q("left"));
      } finally { active.dispose(); locus.dispose(); }
    });
    await check(`${kind}: invalid scoped effects reject without partial graph CSS progress or observations`, async () => {
      for (const corruption of ["before", "ordinal", "created", "missing"] as const) {
        const locus = hsonLiveMap.locus.create(definition[0], definition[1]), active = await receiver(locus, kind);
        try {
          const graph = document(active.echo).root(), css = document(active.echo).css.snapshot(), subject = document(active.echo).q("left")!;
          let observations = 0; const stop = active.echo.commits.observe(() => observations++);
          active.control.transform = raw => {
            const message = JSON.parse(raw);
            if (message.type === "commit") {
              const effect = message.commit.commit.operations.find((op: any) => op.domain === "document").effect;
              if (corruption === "before") effect.before = "0".repeat(64);
              if (corruption === "ordinal") effect.ordinal = 7;
              if (corruption === "created") effect.created.push(effect.created[0]);
              if (corruption === "missing") delete effect.removed;
            }
            return [JSON.stringify(message)];
          };
          await locus.stage(w => {
            w.doc.must("page").at([1, 0, 0]).replace(node('<hson-part lib="parts" at="panel"/>'));
            w.doc.must("page").css.sel("main").setProp("color", "green");
            w.data.must("data").at(["n"]).set(9);
          });
          await until(() => active.echo.sync.status === "failed", "corrupt effect rejected");
          assert.deepEqual(document(active.echo).root(), graph); assert.equal(document(active.echo).css.snapshot(), css);
          assert.equal(subject.active, true); assert.equal(active.echo.sync.appliedRev, 0); assert.equal(observations, 0);
          const data = active.echo.data.must("data"); assert.ok(String(data.mode) !== "document"); assert.equal(data.snap(["n"]), 0);
          stop(); delete active.control.transform; active.echo.disconnect(); await new Promise<void>(resolve => setImmediate(resolve)); active.echo.connect(); await caught(active.echo, locus);
          assert.ok(active.frames.some(raw => JSON.parse(raw).type === "recovery-snapshot"));
          assert.equal(subject.active, false);
          assert.deepEqual(document(active.echo).root(), locus.doc.must("page").root());
        } finally { active.dispose(); locus.dispose(); }
      }
    });
  }
  for (const kind of ["http", "websocket"] as const) await check(`${kind}: duplicate and out-of-order scoped revisions use existing recovery fences`, async () => {
    const locus = hsonLiveMap.locus.create(definition[0], definition[1]), active = await receiver(locus, kind);
    try {
      let observations = 0; const stop = active.echo.commits.observe(() => observations++);
      active.control.transform = raw => JSON.parse(raw).type === "commit" ? [raw, raw] : [raw];
      await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "one");
      await until(() => active.echo.sync.status === "failed", "duplicate fences the stream");
      const graph = document(active.echo).root();
      assert.deepEqual(graph, locus.doc.must("page").root());
      assert.equal(active.echo.sync.appliedRev, 1); assert.equal(observations, 1); stop();
      delete active.control.transform;
      active.echo.disconnect(); await new Promise<void>(resolve => setImmediate(resolve)); active.echo.connect(); await caught(active.echo, locus);
      let dropped = false;
      active.control.transform = raw => {
        if (!dropped && JSON.parse(raw).type === "commit") { dropped = true; return []; }
        return [raw];
      };
      await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "two");
      await locus.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "three");
      await until(() => active.echo.sync.status === "failed", "out-of-order rejection");
      assert.equal(active.echo.sync.appliedRev, 1); assert.deepEqual(document(active.echo).root(), graph);
      delete active.control.transform; active.echo.disconnect(); await new Promise<void>(resolve => setImmediate(resolve)); active.echo.connect(); await caught(active.echo, locus);
      assert.ok(active.frames.some(raw => JSON.parse(raw).type === "recovery-snapshot"));
      assert.equal(document(active.echo).at([1, 0]).asElement()!.attrs.get("title"), "three");
    } finally { active.dispose(); locus.dispose(); }
  });
}
