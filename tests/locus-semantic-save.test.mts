import assert from "node:assert/strict";
import { fork } from "node:child_process";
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
      button: { kind: "document", document: '<button hson:part @:root event:click "Read"/>',
        css: { padding: "3px" }, events: { click: "<hson:event on:click host:SAVED_EVENT <>>" } },
    } },
    page: { document: '<html <head/> <body <hson-part @:first lib="parts" at="button"/>/>/>' },
  } as const;
  const source = hsonLiveMap.locus.create(definitions);
  const entered = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
  const app = hsonLiveHost.create({ name: "semantic-cut", actions: {
    annotate: { target: "locus", async handler({ stage }: LocusActionContext) {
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
    const { page: _missing, ...missing } = replacement;
    assert.throws(() => hsonLiveMap.locus.create(missing, { restore: direct }), /library|definition|missing/i);
    assert.throws(() => hsonLiveMap.locus.create({ ...replacement, notes: { json: [] } }, { restore: direct }), /incompatible|mode|schema|contract/i);
  } finally { release.resolve(); await app.dispose(); source.dispose(); }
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
