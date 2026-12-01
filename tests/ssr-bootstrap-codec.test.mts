import { HsonSchema as SchemaHandle } from "../src/api/schema/hson-schema.js";
import { require_livemap_library_internal } from "../src/api/livemap/livemap.libraries.js";
import assert from "node:assert/strict";
import { corrupt_tagged_payload } from "./helpers/tagged-codec-fixture.mts";
import {
  Hson, decode_ssr_bootstrap, encode_ssr_bootstrap, hsonLiveMap,
  SsrBootstrapCodecError,
} from "../src/index.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { ViewStateSnapshotCodecError } from "../src/api/livemap/livemap.document.view-state-codec.error.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../src/internal/interaction-storage.ts";
import { test } from "node:test";

await test("SSR bootstrap codec round trips and rejects malformed or unsupported payloads", async () => {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const utf8 = new TextEncoder();
  const base64url = (bytes: Uint8Array): string => {
    let output = "";
    for (let index = 0; index < bytes.length; index += 3) {
      const a = bytes[index]!; const b = bytes[index + 1]; const c = bytes[index + 2];
      output += alphabet[a >>> 2]! + alphabet[((a & 3) << 4) | ((b ?? 0) >>> 4)]!;
      if (b !== undefined) output += alphabet[((b & 15) << 2) | ((c ?? 0) >>> 6)]!;
      if (c !== undefined) output += alphabet[c & 63]!;
    }
    return output;
  };
  const encodeText = (value: string): string => base64url(utf8.encode(value));
  const decodeText = (value: string): string => {
    const bytes: number[] = [];
    for (let index = 0; index < value.length; index += 4) {
      const a = alphabet.indexOf(value[index]!); const b = alphabet.indexOf(value[index + 1]!);
      const c = index + 2 < value.length ? alphabet.indexOf(value[index + 2]!) : 0;
      const d = index + 3 < value.length ? alphabet.indexOf(value[index + 3]!) : 0;
      bytes.push((a << 2) | (b >>> 4));
      if (index + 2 < value.length) bytes.push(((b & 15) << 4) | (c >>> 2));
      if (index + 3 < value.length) bytes.push(((c & 3) << 6) | d);
    }
    return new TextDecoder().decode(new Uint8Array(bytes));
  };
  const expectCode = (value: string, code: SsrBootstrapCodecError["code"]): void => {
    assert.throws(() => decode_ssr_bootstrap(value), (cause) => cause instanceof SsrBootstrapCodecError
      && cause.phase === "decode" && cause.code === code);
  };

  const DataSchema = Hson.schema`<hson:schema:data <object <'value' <number>>>>`;
  const PageSchema = SchemaHandle.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content "string">]>>]>>`);
  const map = hsonLiveMap.fromLibraries({
    state: { json: { value: -0 }, schema: DataSchema },
    page: { document: `<main "ready"/>`, schema: PageSchema },
  });
  const bootstrap = map.cut({ html: "page" }).libs;
  const encoded = encode_ssr_bootstrap(bootstrap);
  assert.match(encoded, /^[A-Za-z0-9_-]+$/);
  assert.equal(encoded.includes("="), false);
  assert.equal(encode_ssr_bootstrap(bootstrap), encoded);
  const decoded = decode_ssr_bootstrap(encoded);
  assert.equal(decoded.kind, "libraries");
  if (decoded.kind !== "libraries") throw new Error("Expected Libraries bootstrap.");
  assert.deepEqual(decoded.bootstrap, bootstrap);
  assert.deepEqual(install_libraries_snapshot(decoded.bootstrap).map.capture(), bootstrap);
  const equivalentSource = { ...bootstrap,
    registry: { ...bootstrap.registry, libraries: bootstrap.registry.libraries.map(entry => ({ ...entry,
      schema: `// presentation\n ${entry.schema} ` as typeof entry.schema })) },
    libraries: bootstrap.libraries.map(entry => ({ ...entry,
      schema: ` ${entry.schema} // presentation` as typeof entry.schema })),
  };
  assert.deepEqual(install_libraries_snapshot(equivalentSource).map.capture(), bootstrap);
  assert.equal(encode_ssr_bootstrap(equivalentSource), encoded);
  assert.deepEqual(decode_ssr_bootstrap(encode_ssr_bootstrap(equivalentSource)), decoded);
  assert.throws(() => encode_ssr_bootstrap({ ...bootstrap,
    libraries: bootstrap.libraries.map(entry => entry.name === "state"
      ? { ...entry, schema: '<hson:schema:data <object <\'value\' <number>>>>' as typeof entry.schema } : entry) }),
    { code: "SSR_BOOTSTRAP_INPUT_INVALID" });
  assert.throws(() => encode_ssr_bootstrap({ ...equivalentSource,
    libraries: equivalentSource.libraries.map(entry => ({ ...entry, schemaDigest: "0".repeat(64) })) }),
    (cause) => cause instanceof SsrBootstrapCodecError && cause.code === "SSR_BOOTSTRAP_INPUT_INVALID");
  assert.equal(decoded.bootstrap.revision, 0);
  assert.deepEqual(decoded.bootstrap.libraries.map(library => library.name), [
    "state", "page", INTERACTION_RESERVED_LIBRARY_KEY,
  ]);
  assert.equal(decoded.bootstrap.registry.libraries[2]?.scope, "hson-internal");
  const installedState = install_libraries_snapshot(decoded.bootstrap).map.data.must("state");
  if (String(installedState.mode) === "document") throw new Error("Expected data library.");
  assert.equal(Object.is((installedState.snap() as { value: number }).value, -0), true);

  const canonicalJson = decodeText(encoded);
  const parsed = JSON.parse(canonicalJson) as Record<string, unknown>;
  const beforeMalformed = map.capture();
  const existingLibraries = bootstrap.libraries
    .filter(entry => entry.name !== INTERACTION_RESERVED_LIBRARY_KEY)
    .map(entry => ({ name: entry.name, handle: require_livemap_library_internal(map, entry.name) }));
  let malformedPublications = 0;
  const stopMalformed = map.commits.observe(() => { malformedPublications += 1; });
  for (const name of ["state", "page"]) {
    for (const kind of ["empty metadata", "nested empty metadata"] as const) {
      const wire = JSON.parse(canonicalJson);
      assert.deepEqual(decode_ssr_bootstrap(encodeText(JSON.stringify(wire))), decoded);
      const entry = wire.payload.libraries.find((library: { name: string }) => library.name === name);
      assert.ok(entry);
      const originalPayload = entry.rootPayload;
      entry.rootPayload = corrupt_tagged_payload(originalPayload, kind);
      assert.notEqual(entry.rootPayload, originalPayload);
      const invalidPayload = entry.rootPayload;
      entry.rootPayload = originalPayload;
      assert.deepEqual(wire, parsed); // Every outer field and other library is unchanged.
      entry.rootPayload = invalidPayload;
      assert.throws(() => decode_ssr_bootstrap(encodeText(JSON.stringify(wire))), cause =>
        cause instanceof SsrBootstrapCodecError && cause.phase === "decode"
        && cause.code === "SSR_BOOTSTRAP_PAYLOAD_INVALID"
        && cause.cause instanceof ViewStateSnapshotCodecError
        && cause.cause.code === "VIEW_STATE_SNAPSHOT_GRAPH_INVALID"
        && cause.cause.cause instanceof Error && "code" in cause.cause.cause
        && cause.cause.cause.code === "HSON_EMPTY_METADATA");
      const malformed = { ...bootstrap, libraries: bootstrap.libraries.map(library => library.name === name
        ? { ...library, root: { ...library.root, payload: invalidPayload } } : library) };
      assert.throws(() => encode_ssr_bootstrap(malformed), cause => cause instanceof SsrBootstrapCodecError
        && cause.code === "SSR_BOOTSTRAP_INPUT_INVALID");
      assert.throws(() => install_libraries_snapshot(malformed));
      assert.deepEqual(map.capture(), beforeMalformed);
      existingLibraries.forEach(({ name, handle }) => assert.equal(require_livemap_library_internal(map, name), handle));
      assert.equal(malformedPublications, 0);
    }
  }
  stopMalformed();
  assert.equal(canonicalJson.includes("identityEpoch"), false);
  assert.equal(canonicalJson.includes("issuedQuids"), false);
  expectCode(encodeText(` ${canonicalJson}`), "SSR_BOOTSTRAP_NON_CANONICAL");
  expectCode(encodeText(canonicalJson.replace('"format"', '"\\u0066ormat"')), "SSR_BOOTSTRAP_NON_CANONICAL");
  expectCode(encodeText(canonicalJson.replace('{', '{"format":"duplicate",')), "SSR_BOOTSTRAP_MALFORMED");
  expectCode(encoded + "=", "SSR_BOOTSTRAP_MALFORMED");
  expectCode(encoded + " ", "SSR_BOOTSTRAP_MALFORMED");
  expectCode("A", "SSR_BOOTSTRAP_MALFORMED");
  expectCode(base64url(new Uint8Array([0xff])), "SSR_BOOTSTRAP_MALFORMED");
  expectCode(encodeText("{"), "SSR_BOOTSTRAP_MALFORMED");
  expectCode(encodeText(JSON.stringify({ ...parsed, format: "wrong" })), "SSR_BOOTSTRAP_FORMAT_UNSUPPORTED");
  expectCode(encodeText(JSON.stringify({ ...parsed, kind: "wrong" })), "SSR_BOOTSTRAP_KIND_UNSUPPORTED");
  const { payload: _missing, ...missing } = parsed;
  expectCode(encodeText(JSON.stringify(missing)), "SSR_BOOTSTRAP_PAYLOAD_INVALID");
  expectCode(encodeText(JSON.stringify({ ...parsed, extra: true })), "SSR_BOOTSTRAP_PAYLOAD_INVALID");
  expectCode(encodeText(JSON.stringify({ ...parsed, payload: [] })), "SSR_BOOTSTRAP_PAYLOAD_INVALID");
  assert.throws(() => decode_ssr_bootstrap(encoded, { maxEncodedBytes: encoded.length - 1 }),
    (cause) => cause instanceof SsrBootstrapCodecError && cause.code === "SSR_BOOTSTRAP_TOO_LARGE");
  assert.throws(() => encode_ssr_bootstrap(bootstrap, { maxEncodedBytes: encoded.length - 1 }),
    (cause) => cause instanceof SsrBootstrapCodecError && cause.code === "SSR_BOOTSTRAP_TOO_LARGE");

  // Removed solo and complete-hosted formats cannot be encoded as local SSR state.
  const oldSolo = { kind: "hson-document", mode: "document", rev: 0, root: map.doc.must("page").root() };
  // @ts-expect-error Solo document captures are not SSR bootstrap input.
  assert.throws(() => encode_ssr_bootstrap(oldSolo), (cause) => cause instanceof SsrBootstrapCodecError && cause.code === "SSR_BOOTSTRAP_INPUT_INVALID");

  process.stdout.write("SSR bootstrap codec acceptance passed.\n");
});

await test("local SSR round trips every Data root mode", () => {
  const cases = [
    { value: { x: 1 }, rule: '<object <x "number">>', mode: "data-object" },
    { value: [1], rule: '<array "number">', mode: "data-array" },
    { value: '<p "source"/>', rule: '"string"', mode: "data-string" },
    { value: -0, rule: '"number"', mode: "data-number" },
    { value: true, rule: '"boolean"', mode: "data-boolean" },
    { value: null, rule: '"null"', mode: "data-null" },
  ] as const;
  for (const { value, rule, mode } of cases) {
    const schema = SchemaHandle.fromHson(`<schema "hson:schema" type "data" root ${rule}>`);
    const capture = hsonLiveMap.fromLibraries({ state: { json: value, schema } }).capture();
    assert.equal(capture.libraries.find(entry => entry.name === "state")?.mode, mode);
    const decoded = decode_ssr_bootstrap(encode_ssr_bootstrap(capture));
    assert.equal(decoded.kind, "libraries");
    if (decoded.kind !== "libraries") throw new Error("Expected Libraries bootstrap.");
    const restored = install_libraries_snapshot(decoded.bootstrap).map.data.must("state");
    assert.equal(restored.mode, mode);
    assert.deepStrictEqual(restored.snap(), value);
    assert.deepEqual(decoded.bootstrap, capture);

    const badMode = { ...capture, libraries: capture.libraries.map(entry => entry.name === "state"
      ? { ...entry, mode: "data-unknown" } : entry) };
    // @ts-expect-error Deliberately malformed mode tests the runtime boundary.
    assert.throws(() => encode_ssr_bootstrap(badMode), { code: "SSR_BOOTSTRAP_INPUT_INVALID" });
    const mismatch: typeof capture = { ...capture, libraries: capture.libraries.map(entry => entry.name === "state"
      ? { ...entry, mode: mode === "data-string" ? "data-number" : "data-string" } : entry) };
    const mismatched = decode_ssr_bootstrap(encode_ssr_bootstrap(mismatch));
    if (mismatched.kind !== "libraries") throw new Error("Expected Libraries bootstrap.");
    assert.throws(() => install_libraries_snapshot(mismatched.bootstrap));
  }
});
