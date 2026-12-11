import { own_data_library_validation } from "../livemap/livemap.parts.js";
import { decode_document_quads, own_document_quads } from "../livemap/livemap.document.quad.js";
import type {
  LiveMapSnapshot,
  LiveMapRootMode,
  PortableDocumentQuads,
} from "../../types/livemap.types.js";
import type { LocusSessionNow } from "../../types/locus.core.types.js";
import { admit_locus_session_now } from "../locus/locus.local-initializer.js";
import type { HsonSchemaData } from "../transform/transform.types.js";
import { is_Node } from "../../core/node-guards.js";
import { hson_schema_digest } from "../../internal/hson-schema/compiled-handle.js";
import { qualify_portable_schema } from "../../internal/hson-schema/qualified-definition.js";
import { BoundedStringWriter } from "../../core/bounded-string-writer.js";
import {
  assert_libraries_snapshot_bound,
  assert_libraries_snapshot_shape,
  HOSTED_MAX_SNAPSHOT_BYTES,
  decode_hosted_root,
} from "../livemap/livemap.hosted.js";
import { SsrBootstrapCodecError } from "./ssr-bootstrap.error.js";
import { decode_portable_document_stylesheet } from "../../internal/css/portable-document-stylesheet.js";
import type {
  DecodedSsrBootstrap,
  EncodedSsrBootstrap,
  SsrBootstrapCodecOptions,
  SsrBootstrapKind,
} from "./ssr-bootstrap.types.js";

const ordinaryHostedBuild: boolean = false;

const FORMAT = "hson-ssr-bootstrap" as const;
const DEFAULT_MAX_ENCODED_BYTES = 96 * 1_024 * 1_024;
const BASE64URL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BASE64URL_INPUT_CHUNK_BYTES = 24 * 1_024;
const encoder = new TextEncoder();
const asciiDecoder = new TextDecoder();

type WireRegistryEntry = Readonly<{
  name: string;
  scope: null | "hson-internal";
  mode: LiveMapRootMode;
  schema: string;
  schemaDigest: string;
  rootCodec: "hson-exact-value";
}>;
type WireLibrary = Readonly<{
  quads?: PortableDocumentQuads;
  name: string;
  mode: LiveMapRootMode;
  schema: string;
  schemaDigest: string;
  rootFormat: "hson-exact-value";
  rootPayload: string;
  css?: import("../../types/document-css.types.js").DocumentCssRecord;
}>;
type LibrariesPayload = Readonly<{
  snapshotFormat: "hson-livemap-libraries-snapshot";
  revision: number;
  registryFormat: "hson-hosted-registry";
  registry: readonly WireRegistryEntry[];
  registryDigest: string;
  snapshotRegistryDigest: string;
  libraries: readonly WireLibrary[];
}>;

export function encode_ssr_bootstrap(
  bootstrap: LocusSessionNow,
  options?: SsrBootstrapCodecOptions,
): EncodedSsrBootstrap<"hosted-projection">;
export function encode_ssr_bootstrap(
  bootstrap: LiveMapSnapshot,
  options?: SsrBootstrapCodecOptions,
): EncodedSsrBootstrap<"libraries">;
export function encode_ssr_bootstrap(
  bootstrap: LiveMapSnapshot | LocusSessionNow,
  options?: SsrBootstrapCodecOptions,
): EncodedSsrBootstrap {
  const maximum = max_encoded_bytes(options, "encode");
  try {
    const normalized = normalize_bootstrap(bootstrap);
    const json = canonical_json({
      format: FORMAT,
      kind: normalized.kind,
      payload: normalized.payload,
    });
    const bytes = encoder.encode(json);
    if (base64url_length(bytes.length) > maximum) throw error("encode", "SSR_BOOTSTRAP_TOO_LARGE", "SSR bootstrap exceeds the encoded-size limit.");
    const encoded = encode_base64url(bytes);
    return encoded as EncodedSsrBootstrap;
  } catch (cause) {
    if (cause instanceof SsrBootstrapCodecError) throw cause;
    throw error("encode", "SSR_BOOTSTRAP_INPUT_INVALID", "SSR bootstrap input is invalid.", cause);
  }
}

export function decode_ssr_bootstrap<TKind extends SsrBootstrapKind>(
  encoded: EncodedSsrBootstrap<TKind>,
  options?: SsrBootstrapCodecOptions,
): Extract<DecodedSsrBootstrap, { kind: TKind }>;
export function decode_ssr_bootstrap(
  encoded: string,
  options?: SsrBootstrapCodecOptions,
): DecodedSsrBootstrap;
export function decode_ssr_bootstrap(
  encoded: string,
  options?: SsrBootstrapCodecOptions,
): DecodedSsrBootstrap {
  const maximum = max_encoded_bytes(options, "decode");
  if (typeof encoded !== "string") throw error("decode", "SSR_BOOTSTRAP_MALFORMED", "Encoded SSR bootstrap must be a string.");
  if (encoded.length > maximum) throw error("decode", "SSR_BOOTSTRAP_TOO_LARGE", "Encoded SSR bootstrap exceeds the size limit.");
  if (!/^[A-Za-z0-9_-]*$/.test(encoded) || encoded.includes("=") || encoded.length % 4 === 1) {
    throw error("decode", "SSR_BOOTSTRAP_MALFORMED", "Encoded SSR bootstrap is not strict unpadded base64url.");
  }

  let bytes: Uint8Array | undefined;
  let json: string;
  try {
    bytes = decode_base64url(encoded);
    if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
      throw error("decode", "SSR_BOOTSTRAP_NON_CANONICAL", "SSR bootstrap encoding is not canonical.");
    }
    json = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (cause) {
    if (cause instanceof SsrBootstrapCodecError) throw cause;
    throw error("decode", "SSR_BOOTSTRAP_MALFORMED", "Encoded SSR bootstrap bytes are malformed.", cause);
  }
  if (!base64url_equals(bytes, encoded)) {
    throw error("decode", "SSR_BOOTSTRAP_NON_CANONICAL", "SSR bootstrap encoding is not canonical.");
  }
  bytes = undefined;

  try {
    assert_no_duplicate_json_keys(json);
  } catch (cause) {
    throw error("decode", "SSR_BOOTSTRAP_MALFORMED", "SSR bootstrap JSON is malformed or contains duplicate fields.", cause);
  }
  let parsed: unknown;
  try { parsed = JSON.parse(json); }
  catch (cause) { throw error("decode", "SSR_BOOTSTRAP_MALFORMED", "SSR bootstrap JSON is malformed.", cause); }

  let envelope: Record<string, unknown>;
  try {
    envelope = record(parsed);
    exact_keys(envelope, ["format", "kind", "payload"]);
  } catch (cause) {
    throw error("decode", "SSR_BOOTSTRAP_PAYLOAD_INVALID", "SSR bootstrap envelope fields are invalid.", cause);
  }
  if (envelope.format !== FORMAT) throw error("decode", "SSR_BOOTSTRAP_FORMAT_UNSUPPORTED", "SSR bootstrap format is unsupported.");
  if (!is_kind(envelope.kind)) throw error("decode", "SSR_BOOTSTRAP_KIND_UNSUPPORTED", "SSR bootstrap kind is unsupported.");

  let decoded: DecodedSsrBootstrap;
  try { decoded = decode_payload(envelope.kind, envelope.payload); }
  catch (cause) {
    if (cause instanceof SsrBootstrapCodecError) throw cause;
    throw error("decode", "SSR_BOOTSTRAP_PAYLOAD_INVALID", "SSR bootstrap payload is invalid.", cause);
  }
  let canonical: boolean;
  try {
    canonical = compare_canonical_json_text({
      format: FORMAT,
      kind: decoded.kind,
      payload: ordinaryHostedBuild || decoded.kind === "hosted-projection"
        ? decoded.bootstrap : normalize_bootstrap(decoded.bootstrap).payload,
    }, json);
  }
  catch (cause) { throw error("decode", "SSR_BOOTSTRAP_PAYLOAD_INVALID", "SSR bootstrap payload is invalid.", cause); }
  if (!canonical) throw error("decode", "SSR_BOOTSTRAP_NON_CANONICAL", "SSR bootstrap encoding is not canonical.");
  return decoded;
}

function normalize_bootstrap(bootstrap: unknown): Readonly<{ kind: SsrBootstrapKind; payload: unknown }> {
  if (!is_record(bootstrap)) throw new TypeError("Bootstrap must be an object.");
  if (bootstrap.format === "hson-locus-session-now") {
    return { kind: "hosted-projection", payload: admit_locus_session_now(bootstrap) };
  }
  if (bootstrap.format === "hson-livemap-libraries-snapshot") {
    if (Object.hasOwn(bootstrap, "authority")) {
      throw new TypeError("Local Libraries continuation state must not include authority state.");
    }
    const local = bootstrap as LiveMapSnapshot;
    assert_libraries_snapshot_shape(local);
    // Temporarily unsupported at this local bootstrap boundary: its existing
    // payload cannot carry the Part validator. Inspect only the selected transfer;
    // source-free document cuts that exclude definition Libraries remain supported.
    if (local.registry.libraries.some(entry => own_data_library_validation(entry) !== undefined)) {
      throw new TypeError("Local SSR bootstrap transfer of Part collections is temporarily unsupported.");
    }
    assert_local_libraries_roots_portable(local);
    assert_libraries_snapshot_bound(local);
    return { kind: "libraries", payload: libraries_payload(local) };
  }
  throw new TypeError("Bootstrap family is unsupported.");
}

function libraries_payload(snapshot: LiveMapSnapshot): LibrariesPayload {
  if (snapshot.format !== "hson-livemap-libraries-snapshot" || snapshot.registry.format !== "hson-hosted-registry"
    || !safe_nonnegative_integer(snapshot.revision)) throw new TypeError("Libraries scalar fields are malformed.");
  return {
    snapshotFormat: snapshot.format,
    revision: snapshot.revision,
    registryFormat: snapshot.registry.format,
    registry: snapshot.registry.libraries.map((entry) => ({
      name: require_string(entry.name),
      scope: entry.scope ?? null,
      mode: require_mode(entry.mode),
      schema: normalized_schema(entry.schema, entry.schemaDigest),
      schemaDigest: require_string(entry.schemaDigest),
      rootCodec: require_root_format(entry.rootCodec),
    })),
    registryDigest: require_string(snapshot.registry.digest),
    snapshotRegistryDigest: require_string(snapshot.registryDigest),
    libraries: snapshot.libraries.map((entry) => ({
      name: require_string(entry.name),
      mode: require_mode(entry.mode),
      schema: normalized_schema(entry.schema, entry.schemaDigest),
      schemaDigest: require_string(entry.schemaDigest),
      rootFormat: require_root_format(entry.root.format),
      rootPayload: require_string(entry.root.payload),
      ...(own_document_quads(entry) === undefined ? {} : { quads: decode_document_quads(own_document_quads(entry), decode_hosted_root(entry.root, HOSTED_MAX_SNAPSHOT_BYTES), entry.mode) }),
      ...(entry.mode === "document" ? { css: decode_portable_document_stylesheet(entry.css) } : {}),
    })),
  };
}

function decode_payload(kind: SsrBootstrapKind, input: unknown): DecodedSsrBootstrap {
  if (kind === "hosted-projection") {
    return Object.freeze({ kind, bootstrap: admit_locus_session_now(input) });
  }
  if (ordinaryHostedBuild) throw new TypeError("Hosted ignition requires hosted state.");
  else return decode_libraries_payload(input);
}

function decode_libraries_payload(input: unknown): Extract<DecodedSsrBootstrap, { kind: "libraries" }> {
  const payload = record(input);
  exact_keys(payload, ["snapshotFormat", "revision", "registryFormat", "registry", "registryDigest", "snapshotRegistryDigest", "libraries"]);
  if (payload.snapshotFormat !== "hson-livemap-libraries-snapshot" || payload.registryFormat !== "hson-hosted-registry"
    || !safe_nonnegative_integer(payload.revision)
    || !Array.isArray(payload.registry) || !Array.isArray(payload.libraries)
    || typeof payload.registryDigest !== "string" || typeof payload.snapshotRegistryDigest !== "string") throw new TypeError("Libraries payload is malformed.");
  const registryEntries = payload.registry.map(decode_registry_entry);
  const libraryEntries = payload.libraries.map(decode_library_entry);
  const local: LiveMapSnapshot = Object.freeze({
    format: "hson-livemap-libraries-snapshot", revision: payload.revision,
    registry: Object.freeze({ format: "hson-hosted-registry", libraries: Object.freeze(registryEntries), digest: payload.registryDigest }),
    registryDigest: payload.snapshotRegistryDigest, libraries: Object.freeze(libraryEntries),
  });
  assert_libraries_snapshot_shape(local);
  assert_local_libraries_roots_portable(local);
  return Object.freeze({ kind: "libraries", bootstrap: local });
}

function assert_local_libraries_roots_portable(snapshot: LiveMapSnapshot): void {
  for (const library of snapshot.libraries) {
    const stack = [decode_hosted_root(library.root, HOSTED_MAX_SNAPSHOT_BYTES)];
    while (stack.length > 0) {
      const node = stack.pop();
      if (node === undefined) continue;
      if (node.$_meta !== undefined && Object.hasOwn(node.$_meta, "quid")) {
        throw new TypeError("Local Libraries bootstrap contains runtime QUID metadata.");
      }
      for (const child of node.$_content) if (is_Node(child)) stack.push(child);
    }
  }
}

function decode_registry_entry(input: unknown): LiveMapSnapshot["registry"]["libraries"][number] {
  const entry = record(input); exact_keys(entry, ["name", "scope", "mode", "schema", "schemaDigest", "rootCodec"]);
  if (typeof entry.name !== "string" || (entry.scope !== null && entry.scope !== "hson-internal")
    || !is_mode(entry.mode) || typeof entry.schema !== "string" || typeof entry.schemaDigest !== "string"
    || entry.rootCodec !== "hson-exact-value") throw new TypeError("Registry entry is malformed.");
  return Object.freeze(entry.scope === null
    ? { name: entry.name, mode: entry.mode, schema: normalized_schema(entry.schema, entry.schemaDigest), schemaDigest: entry.schemaDigest, rootCodec: entry.rootCodec }
    : { name: entry.name, scope: entry.scope, mode: entry.mode, schema: normalized_schema(entry.schema, entry.schemaDigest), schemaDigest: entry.schemaDigest, rootCodec: entry.rootCodec });
}

function decode_library_entry(input: unknown): LiveMapSnapshot["libraries"][number] {
  const entry = record(input); exact_keys(entry, entry.mode === "document"
    ? ["name", "mode", "schema", "schemaDigest", "rootFormat", "rootPayload", "css", ...(Object.hasOwn(entry, "quads") ? ["quads"] : [])]
    : ["name", "mode", "schema", "schemaDigest", "rootFormat", "rootPayload"]);
  if (typeof entry.name !== "string" || !is_mode(entry.mode) || typeof entry.schema !== "string"
    || typeof entry.schemaDigest !== "string" || entry.rootFormat !== "hson-exact-value" || typeof entry.rootPayload !== "string") throw new TypeError("Library entry is malformed.");
  return Object.freeze({ name: entry.name, mode: entry.mode, schema: normalized_schema(entry.schema, entry.schemaDigest), schemaDigest: entry.schemaDigest,
    root: Object.freeze({ format: entry.rootFormat, payload: entry.rootPayload }),
    ...(own_document_quads(entry) === undefined ? {} : { quads: decode_document_quads(own_document_quads(entry), decode_hosted_root({ format: entry.rootFormat, payload: entry.rootPayload }, HOSTED_MAX_SNAPSHOT_BYTES), entry.mode) }),
    ...(entry.mode === "document" ? { css: decode_portable_document_stylesheet(entry.css) } : {}) });
}

function canonical_json(value: unknown): string {
  const writer = new BoundedStringWriter();
  emit_canonical_json(value, (fragment) => writer.write(fragment));
  return writer.finish();
}

function emit_canonical_json(value: unknown, write: (fragment: string) => void): void {
  if (value === null) { write("null"); return; }
  if (typeof value === "string") { emit_quoted_string(value, write); return; }
  if (typeof value === "boolean") { write(value ? "true" : "false"); return; }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new TypeError("Wire number must be finite.");
    write(Object.is(value, -0) ? "-0" : String(value));
    return;
  }
  if (Array.isArray(value)) {
    write("[");
    for (let index = 0; index < value.length; index += 1) {
      if (index !== 0) write(",");
      emit_canonical_json(value[index], write);
    }
    write("]");
    return;
  }
  if (!is_record(value)) throw new TypeError("Wire value is unsupported.");
  write("{");
  const keys = Object.keys(value);
  for (let index = 0; index < keys.length; index += 1) {
    if (index !== 0) write(",");
    const key = keys[index]!;
    emit_quoted_string(key, write);
    write(":");
    emit_canonical_json(value[key], write);
  }
  write("}");
}

function emit_quoted_string(value: string, write: (fragment: string) => void): void {
  write(`"`);
  let spanStart = 0;
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    let escape: string | undefined;
    if (code === 0x22) escape = `\\"`;
    else if (code === 0x5c) escape = `\\\\`;
    else if (code === 0x08) escape = `\\b`;
    else if (code === 0x09) escape = `\\t`;
    else if (code === 0x0a) escape = `\\n`;
    else if (code === 0x0c) escape = `\\f`;
    else if (code === 0x0d) escape = `\\r`;
    else if (code < 0x20 || (code >= 0xd800 && code <= 0xdfff
      && !(code <= 0xdbff && index + 1 < value.length && value.charCodeAt(index + 1) >= 0xdc00 && value.charCodeAt(index + 1) <= 0xdfff))) {
      escape = `\\u${code.toString(16).padStart(4, "0")}`;
    } else if (code >= 0xd800 && code <= 0xdbff) {
      index += 1;
    }
    if (escape !== undefined) {
      write(value.slice(spanStart, index));
      write(escape);
      spanStart = index + 1;
    }
  }
  write(value.slice(spanStart));
  write(`"`);
}

/** @internal Shared transport encoding. */
export function encode_base64url(bytes: Uint8Array): string {
  const chunks: string[] = [];
  for (let start = 0; start < bytes.length; start += BASE64URL_INPUT_CHUNK_BYTES) {
    const end = Math.min(start + BASE64URL_INPUT_CHUNK_BYTES, bytes.length);
    const output = new Uint8Array(base64url_length(end - start));
    let offset = 0;
    for (let index = start; index < end; index += 3) {
      const a = bytes[index]!;
      const b = index + 1 < end ? bytes[index + 1]! : 0;
      const c = index + 2 < end ? bytes[index + 2]! : 0;
      output[offset++] = BASE64URL.charCodeAt(a >>> 2);
      output[offset++] = BASE64URL.charCodeAt(((a & 3) << 4) | (b >>> 4));
      if (index + 1 < end) output[offset++] = BASE64URL.charCodeAt(((b & 15) << 2) | (c >>> 6));
      if (index + 2 < end) output[offset++] = BASE64URL.charCodeAt(c & 63);
    }
    // This input quantum is divisible by three, so only the final chunk can
    // carry a remainder. Conversion is bounded and never spreads an array.
    chunks.push(asciiDecoder.decode(output));
  }
  return chunks.join("");
}

/** @internal Shared transport encoding. */
export function base64url_equals(bytes: Uint8Array, expected: string): boolean {
  if (expected.length !== base64url_length(bytes.length)) return false;
  let offset = 0;
  for (let index = 0; index < bytes.length; index += 3) {
    const a = bytes[index]!;
    const b = index + 1 < bytes.length ? bytes[index + 1]! : 0;
    const c = index + 2 < bytes.length ? bytes[index + 2]! : 0;
    if (expected.charCodeAt(offset++) !== BASE64URL.charCodeAt(a >>> 2)
      || expected.charCodeAt(offset++) !== BASE64URL.charCodeAt(((a & 3) << 4) | (b >>> 4))) return false;
    if (index + 1 < bytes.length && expected.charCodeAt(offset++) !== BASE64URL.charCodeAt(((b & 15) << 2) | (c >>> 6))) return false;
    if (index + 2 < bytes.length && expected.charCodeAt(offset++) !== BASE64URL.charCodeAt(c & 63)) return false;
  }
  return true;
}

function base64url_length(byteLength: number): number {
  return Math.ceil(byteLength * 4 / 3);
}

/** Detect duplicate object keys without materializing a second large JSON graph. */
function assert_no_duplicate_json_keys(source: string): void {
  let index = 0;
  const skipWhitespace = (): void => {
    while (index < source.length && /[ \t\r\n]/.test(source[index]!)) index += 1;
  };
  const stringEnd = (): number => {
    if (source[index] !== '"') throw new SyntaxError("Expected JSON string.");
    const start = index++;
    while (index < source.length) {
      const unit = source[index++]!;
      if (unit === '"') return start;
      if (unit === "\\") index += 1;
    }
    throw new SyntaxError("Unterminated JSON string.");
  };
  const scanValue = (): void => {
    skipWhitespace();
    if (source[index] === '"') { stringEnd(); return; }
    if (source[index] === "{") {
      index += 1;
      skipWhitespace();
      const keys = new Set<string>();
      if (source[index] === "}") { index += 1; return; }
      while (index < source.length) {
        const start = stringEnd();
        const key: string = JSON.parse(source.slice(start, index));
        if (keys.has(key)) throw new SyntaxError("Duplicate JSON property.");
        keys.add(key);
        skipWhitespace();
        if (source[index++] !== ":") throw new SyntaxError("Expected JSON property separator.");
        scanValue();
        skipWhitespace();
        const next = source[index++];
        if (next === "}") return;
        if (next !== ",") throw new SyntaxError("Expected JSON object separator.");
        skipWhitespace();
      }
      throw new SyntaxError("Unterminated JSON object.");
    }
    if (source[index] === "[") {
      index += 1;
      skipWhitespace();
      if (source[index] === "]") { index += 1; return; }
      while (index < source.length) {
        scanValue();
        skipWhitespace();
        const next = source[index++];
        if (next === "]") return;
        if (next !== ",") throw new SyntaxError("Expected JSON array separator.");
      }
      throw new SyntaxError("Unterminated JSON array.");
    }
    const start = index;
    while (index < source.length && !/[ \t\r\n,\]}]/.test(source[index]!)) index += 1;
    if (index === start) throw new SyntaxError("Expected JSON value.");
  };
  scanValue();
  skipWhitespace();
  if (index !== source.length) throw new SyntaxError("Trailing JSON source.");
}

function compare_canonical_json_text(value: unknown, expected: string): boolean {
  let equal = true;
  let offset = 0;
  emit_canonical_json(value, (fragment) => {
    for (let index = 0; index < fragment.length; index += 1) {
      if (equal && expected.charCodeAt(offset) !== fragment.charCodeAt(index)) equal = false;
      offset += 1;
    }
  });
  return equal && offset === expected.length;
}

/** @internal Shared transport encoding. */
export function decode_base64url(value: string): Uint8Array {
  const length = Math.floor(value.length * 3 / 4);
  const output = new Uint8Array(length);
  let offset = 0;
  for (let index = 0; index < value.length; index += 4) {
    const a = BASE64URL.indexOf(value[index]!); const b = BASE64URL.indexOf(value[index + 1]!);
    const c = index + 2 < value.length ? BASE64URL.indexOf(value[index + 2]!) : 0;
    const d = index + 3 < value.length ? BASE64URL.indexOf(value[index + 3]!) : 0;
    output[offset++] = (a << 2) | (b >>> 4);
    if (offset < length + 1 && index + 2 < value.length) output[offset++] = ((b & 15) << 4) | (c >>> 2);
    if (index + 3 < value.length) output[offset++] = ((c & 3) << 6) | d;
  }
  return output;
}

function max_encoded_bytes(options: SsrBootstrapCodecOptions | undefined, phase: "encode" | "decode"): number {
  if (options === undefined) return DEFAULT_MAX_ENCODED_BYTES;
  if (!is_record(options) || Object.keys(options).some((key) => key !== "maxEncodedBytes")) {
    throw error(phase, "SSR_BOOTSTRAP_INPUT_INVALID", "SSR bootstrap codec options are invalid.");
  }
  const value = options.maxEncodedBytes;
  if (value === undefined) return DEFAULT_MAX_ENCODED_BYTES;
  if (!Number.isSafeInteger(value) || value <= 0) throw error(phase, "SSR_BOOTSTRAP_INPUT_INVALID", "maxEncodedBytes must be a positive safe integer.");
  return value;
}

function record(value: unknown): Record<string, unknown> {
  if (!is_record(value)) throw new TypeError("Expected an object.");
  return value;
}
function is_record(value: unknown): value is Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function exact_keys(value: Readonly<Record<string, unknown>>, keys: readonly string[]): void {
  const actual = Object.keys(value);
  if (actual.length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) throw new TypeError("Object fields are not exact.");
}
function safe_nonnegative_integer(value: unknown): value is number { return typeof value === "number" && Number.isSafeInteger(value) && value >= 0; }
function is_string_array(value: unknown): value is string[] { return Array.isArray(value) && value.every((item) => typeof item === "string"); }
function is_mode(value: unknown): value is LiveMapRootMode {
  return value === "document" || value === "data-object" || value === "data-array"
    || value === "data-string" || value === "data-number" || value === "data-boolean" || value === "data-null";
}
function require_mode(value: unknown): LiveMapRootMode { if (!is_mode(value)) throw new TypeError("Root mode is malformed."); return value; }
function require_string(value: unknown): string { if (typeof value !== "string") throw new TypeError("String field is malformed."); return value; }
function require_root_format(value: unknown): "hson-exact-value" { if (value !== "hson-exact-value") throw new TypeError("Root codec is malformed."); return value; }
function normalized_schema(value: string, digest: string): HsonSchemaData {
  const schema = qualify_portable_schema(value);
  if (hson_schema_digest(schema) !== digest) throw new TypeError("Schema identity disagrees with its definition.");
  return schema.toHson();
}
function is_kind(value: unknown): value is SsrBootstrapKind { return value === "libraries" || value === "hosted-projection"; }
function error(phase: "encode" | "decode", code: ConstructorParameters<typeof SsrBootstrapCodecError>[1], message: string, cause?: unknown): SsrBootstrapCodecError {
  return new SsrBootstrapCodecError(phase, code, message, cause);
}
