import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { webcrypto } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { Hson, hsonLiveHost, hsonLiveMap, type LocusActionContext } from "../src/index.ts";
import type { Locus } from "../src/types/locus.core.types.ts";
import type { LiveMapCut } from "../src/types/livemap.types.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { validate_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { locus_map_internal } from "../src/internal/governor-maps.ts";
import { encode_hosted_root } from "../src/api/livemap/livemap.hosted.ts";
import { attach_locus_semantic_transport_internal } from "../src/api/locus/locus.transport.internal.ts";
import { parse_hson_exact_runtime } from "../src/internal/exact-runtime-hson-codec.ts";
import { applicationSave } from "./fixtures/application-save.mts";

function occurrenceQuid(locus: Locus) {
  const authority = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const index = authority.hostedRegistry().libraries.findIndex(entry => entry.name === "page");
  const identity = authority.libraries()[index];
  assert.ok(identity);
  const quid = authority.documentOverlay(identity).quidAtPath(validate_document_path([0, 0, 1, 0, 0]));
  assert.ok(quid);
  return quid;
}

test("an application-selected cut restores exact Data and independent scoped Document state", async t => {
  const definitions = {
    notes: { json: Hson.data.fromSource('{"10":1,"2":{"nil":null,"empty":"","object":{},"array":[]}}') },
    omitted: { json: { value: "deployed" } },
    parts: { parts: {
      button: { document: '<button hson:part @:root event:click "Read"/>',
        css: { padding: "3px" }, events: { click: "<hson:event on:click {host:SAVED_EVENT()}>" } },
    } },
    page: { document: '<html <head/> <body <hson-part @:first lib="parts" at="button"/>/>/>' },
  } as const;
  const source = hsonLiveMap.locus.create(definitions);
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const app = hsonLiveHost.create({ name: "semantic-cut", actions: {
    annotate: { target: "host", authority: "locus", async handler({ stage }: LocusActionContext) {
      entered.resolve();
      await release.promise;
      stage.data.must("notes").at(["10"]).set(-0);
      stage.data.must("omitted").at(["value"]).set("ephemeral");
      stage.doc.must("page").at([1, 0]).asElement()!.attrs.set("title", "Saved independently");
    } },
  } });
  app.bind(source);
  const scope = { data: ["notes"], documents: ["page"] } as const;
  try {
    const action = app.actions.invokeOn(source, "annotate");
    await entered.promise;
    assert.equal(source.rev, 0, "a pending staged turn is not an installed cut");
    const before = source.cut(scope);
    release.resolve();
    assert.equal((await action).state, "succeeded");
    const direct = source.cut(scope);
    const htmlCut = source.cut({ ...scope, html: "page" });
    assert.ok("html" in htmlCut);
    assert.match(htmlCut.html, /Saved independently/);
    assert.notDeepEqual(direct.libs, before.libs);
    const bytes = JSON.stringify(htmlCut);
    assert.match(bytes, /Saved independently/);
    assert.match(bytes, /padding/);
    assert.match(bytes, /SAVED_EVENT/);
    assert.doesNotMatch(bytes, /ephemeral|issuedQuids|incarnationId|sessionBinding/);
    const sourceOccurrence = occurrenceQuid(source);
    await source.data.must("notes").at(["10"]).set(9);
    assert.equal(JSON.stringify(htmlCut), bytes);

    const replacement = { ...definitions, page: { document: '<main "New deployment placeholder"/>',
      stylesheet: "main { color: red; }", access: "shared" } } as const;
    const verify = async (saved: LiveMapCut) => {
      const runtime = hsonLiveMap.locus.create(replacement, { restore: saved,
        authorizeProjection: () => ({ libraries: ["page"], systemFeatures: ["interactions"] }),
      });
      try {
        assert.notEqual(runtime.incarnationId, source.incarnationId);
        assert.equal(runtime.rev, 0);
        const notes = runtime.data.must("notes");
        assert.deepEqual(notes.at([]).asObject()!.object.keys(), ["10", "2"]);
        assert.ok(Object.is(notes.snap(["10"]), -0));
        assert.deepEqual(notes.snap(["2"]), { nil: null, empty: "", object: {}, array: [] });
        assert.equal(runtime.data.must("omitted").snap(["value"]), "deployed");
        assert.equal(runtime.doc.must("page").at([1, 0]).asElement()!.attrs.get("title"), "Saved independently");
        assert.notEqual(occurrenceQuid(runtime), sourceOccurrence);
        const session = await runtime.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
        const projected = session.now({ html: "page" });
        assert.match(projected.html, /padding/);
        assert.match(projected.html, /Saved independently/);
        assert.doesNotMatch(projected.html, /color: red/);
        assert.match(JSON.stringify(projected.libs.system), /SAVED_EVENT/);
      } finally { runtime.dispose(); }
    };
    await t.test("restores the direct cut without serialization", () => verify(direct));
    await t.test("restores a serialized HTML-bearing cut", () => verify(JSON.parse(bytes)));
    await t.test("rejects malformed final scoped Document companions and preserves the selected source", async () => {
      const sourceBytes = JSON.stringify(source.cut(scope));
      const portable: LiveMapCut = JSON.parse(JSON.stringify(direct));
      const libraries = portable.libs.libraries;
      assert.deepEqual(libraries.slice(0, -1).map(entry => entry.name), ["notes", "page"]);
      const page = libraries.at(-2), system = libraries.at(-1);
      assert.ok(page?.scopes?.subjects.length && system);
      assert.match(system.root.payload, /SAVED_EVENT/);
      const missingSubject = { ...page, scopes: { ...page.scopes, subjects: [] } };
      const brokenCss = { libs: { ...portable.libs, libraries: [libraries[0]!, missingSubject, system] } };
      assert.throws(() => hsonLiveMap.locus.create(replacement, { restore: brokenCss }), /scoped CSS requires exact transport-subject correspondence/i);
      assert.equal(JSON.stringify(source.cut(scope)), sourceBytes);

      const staleCss = { ...page, css: { rules: [], properties: [], keyframes: [], order: [] } };
      const stale = JSON.parse(JSON.stringify({ libs: { ...portable.libs, libraries: [libraries[0]!, staleCss, system] } }));
      assert.throws(() => hsonLiveMap.locus.create(replacement, { restore: stale }), /stylesheet|incompatible/i);
      assert.equal(JSON.stringify(source.cut(scope)), sourceBytes);

      assert.equal([...system.root.payload.matchAll(/"page"/g)].length, 1);
      const absentDocument = { ...system, root: { ...system.root, payload: system.root.payload.replace('"page"', '"absent"') } };
      const brokenEvent = { libs: { ...portable.libs, libraries: [libraries[0]!, page, absentDocument] } };
      assert.throws(() => hsonLiveMap.locus.create(replacement, { restore: brokenEvent }), /interaction subject must name a document Library/i);
      assert.equal(JSON.stringify(source.cut(scope)), sourceBytes);
      assert.equal(source.data.must("notes").snap(["10"]), 9);
      assert.equal(source.doc.must("page").at([1, 0]).asElement()!.attrs.get("title"), "Saved independently");
      assert.equal(occurrenceQuid(source), sourceOccurrence);
      assert.equal(JSON.stringify(htmlCut), bytes);
      assert.deepEqual(JSON.parse(JSON.stringify(direct)), portable);
      await verify(portable);
    });
    const { page: _missing, ...missing } = replacement;
    assert.throws(() => hsonLiveMap.locus.create(missing, { restore: direct }), /library|definition|missing/i);
    assert.throws(() => hsonLiveMap.locus.create({ ...replacement, notes: { json: [] } }, { restore: direct }), /incompatible|mode|schema|contract/i);
  } finally { release.resolve(); await app.dispose(); source.dispose(); }
});

test("Locus construction rejects retired configuration and restore creates a fresh protocol lineage", async () => {
  const definitions = { notes: { json: { value: 1 } } } as const;
  const options = { logicalMapId: "same-resource" };
  const source = hsonLiveMap.locus.create(definitions, options);
  try {
    const cut = source.cut();
    assert.throws(() => hsonLiveMap.locus.create(definitions, {
      ...options, restore: cut,
      // @ts-expect-error The incarnation is generated by the authority.
      incarnationId: source.incarnationId,
    }), /unsupported field/);
    let schemaReads = 0, validatorCalls = 0;
    const legacy = { get schema() { schemaReads++; return { state() { validatorCalls++; return true; } }; } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, {
      // @ts-expect-error Schemas belong to named Library definitions.
      schema: { state: () => true },
    }), /unsupported field/);
    assert.throws(() => Reflect.apply(hsonLiveMap.locus.create, undefined, [definitions, legacy]), /unsupported field/);
    assert.equal(schemaReads, 0);
    assert.equal(validatorCalls, 0);

    const oldSession = await source.session.create({ libraries: [] });
    const restored = hsonLiveMap.locus.create(definitions, { ...options, restore: cut });
    const connection = attach_locus_semantic_transport_internal(restored, { notice() {} });
    try {
      assert.equal(restored.logicalMapId, source.logicalMapId);
      assert.notEqual(restored.incarnationId, source.incarnationId);
      assert.ok(oldSession.credential);
      const rejected = await connection.operations.submit({ type: "session-attach", id: "old", credential: oldSession.credential });
      assert.ok(rejected.type === "session-rejected" && rejected.code === "LOCUS_SESSION_CREDENTIAL_UNKNOWN");
      const accepted = await connection.operations.submit({ type: "session-create", id: "fresh" });
      assert.ok(accepted.type === "session-created");
      assert.equal(accepted.logicalMapId, source.logicalMapId);
      assert.equal(accepted.incarnationId, restored.incarnationId);
    } finally { connection.close(); restored.dispose(); }
  } finally { source.dispose(); }
});

test("hosted authority identity uses Web Crypto and fails explicitly in its absence", () => {
  const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
  assert.ok(original);
  const use = (value: unknown) => Object.defineProperty(globalThis, "crypto", { configurable: true, value });
  const definitions = { data: { json: { saved: true } } } as const;
  const source = hsonLiveMap.locus.create(definitions);
  try {
    const cut = source.cut();
    for (const unavailable of [undefined, {}]) {
      use(unavailable);
      assert.throws(() => hsonLiveMap.locus.create({}), /authority identity requires Web Crypto randomness/);
      assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: cut }), /authority identity requires Web Crypto randomness/);
    }
    let draws = 0;
    use({ getRandomValues(bytes: Uint8Array) { draws++; return webcrypto.getRandomValues(bytes); } });
    const first = hsonLiveMap.locus.create(definitions, { restore: cut });
    const second = hsonLiveMap.locus.create(definitions);
    try {
      assert.notEqual(first.incarnationId, source.incarnationId);
      assert.notEqual(first.incarnationId, second.incarnationId);
      assert.ok(draws >= 4, "Both authority fences were generated with available random bytes.");
    } finally { first.dispose(); second.dispose(); }
  } finally {
    Object.defineProperty(globalThis, "crypto", original);
    source.dispose();
  }
});

test("an interrupted application save restores its newest published cut and no old Action receipt", { timeout: 20_000 }, async () => {
  const directory = await mkdtemp(join(tmpdir(), "hson-application-save-"));
  const fixture = fileURLToPath(new URL("./fixtures/locus-semantic-save-process.mts", import.meta.url));
  type Signal = Readonly<{ phase: string; requestId?: string; incarnationId: string }>;
  const launch = (mode: "writer" | "reader", requestId?: string) => {
    const child = fork(fixture, [mode, directory, ...(requestId === undefined ? [] : [requestId])], { execArgv: ["--import=tsx"] });
    const notice = Promise.withResolvers<Signal>();
    const exit = Promise.withResolvers<readonly [number | null, string | null]>();
    child.once("message", message => notice.resolve(message as Signal));
    child.once("error", error => { notice.reject(error); exit.reject(error); });
    child.once("exit", (code, signal) => {
      exit.resolve([code, signal]);
      notice.reject(new Error(mode + " exited before sending its state."));
    });
    return { child, message: notice.promise, exit: exit.promise };
  };
  try {
    const writer = launch("writer");
    let original: Signal;
    try {
      original = await writer.message;
      assert.equal(original.phase, "staged");
      assert.ok(original.requestId);
      assert.equal(writer.child.kill("SIGKILL"), true);
      assert.deepEqual(await writer.exit, [null, "SIGKILL"]);
    } finally {
      if (writer.child.exitCode === null && writer.child.signalCode === null) writer.child.kill("SIGKILL");
      await writer.exit.catch(() => {});
    }
    assert.equal((await applicationSave(directory).read())?.generation, 2);
    const reader = launch("reader", original.requestId);
    try {
      const restored = await reader.message;
      assert.equal(restored.phase, "restored");
      assert.notEqual(restored.incarnationId, original.incarnationId);
      assert.deepEqual(await reader.exit, [0, null]);
    } finally {
      if (reader.child.exitCode === null && reader.child.signalCode === null) reader.child.kill("SIGKILL");
      await reader.exit.catch(() => {});
    }
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("restore rejects malformed cut evidence and generated runtime identity", () => {
  const definitions = { notes: { json: { value: 1 } }, page: { document: "<main/>" } } as const;
  const source = hsonLiveMap.locus.create(definitions);
  try {
    const cut = source.cut({ html: "page" });
    let reads = 0;
    const accessor = { get libs() { reads++; return cut.libs; } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: accessor }), /own data fields/i);
    assert.equal(reads, 0);

    const foreign = { ...cut, sessionBinding: "previous-session" };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: foreign }), /Locus cut/i);
    const mislabeled = { ...cut, document: "notes" };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: mislabeled }), /selected Document/i);
    const generated = encode_hosted_root(parse_hson_exact_runtime("<main @000000001/>"));
    const identityClaim = { ...cut, libs: { ...cut.libs,
      libraries: cut.libs.libraries.map(entry => entry.name === "page" ? { ...entry, root: generated } : entry),
    } };
    assert.throws(() => hsonLiveMap.locus.create(definitions, { restore: identityClaim }), /generated runtime QUID/i);

    const restored = hsonLiveMap.locus.create(definitions, { restore: cut });
    assert.equal(restored.data.must("notes").snap(["value"]), 1);
    restored.dispose();
  } finally { source.dispose(); }
});
