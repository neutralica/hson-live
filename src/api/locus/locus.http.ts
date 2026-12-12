import { await_hosted_authorization } from "../../internal/ordinary-hosted-locus.js";
import type { LocusConnectionContext } from "../../types/locus.types.js";
import type { LocusAttachmentNotice } from "./locus.transport.internal.js";
import type { LocusFiniteOperationRequest, LocusSemanticAttachment } from "./locus.transport.internal.js";
import {
  attach_locus_semantic_transport_internal,
  LocusSynchronizationInvalidation,
  locus_publication_byte_limit_internal,
  authorize_locus_action_settlement,
  locus_action_settlement_current,
  unavailable_locus_action_settlement,
} from "./locus.transport.internal.js";
import { decode_request, encode_downstream_message } from "./locus.semantic-codec.internal.js";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES } from "./locus.aggregate.protocol.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../livemap/livemap.hosted-limits.internal.js";

const CAPABILITY_HEADER = "x-hson-attachment";
const JSON_TYPE = "application/json";
const STREAM_TYPE = "application/x-ndjson";
const IDLE_MS = 120_000;
const HEARTBEAT_MS = 30_000;
const NO_STORE = "no-store";
const encoder = new TextEncoder();

type Entry = {
  token: string;
  attachment: LocusSemanticAttachment;
  limit: number;
  principalId: string | undefined;
  sessionId: string;
  epoch: number;
  credential?: string;
  lastActivity: number;
  leaseGeneration: number;
  currentStream?: () => void;
  notices: Set<(notice: LocusAttachmentNotice) => void>;
  timer?: ReturnType<typeof setTimeout>;
};

export type LocusHttpBinding = Readonly<{
  handle(request: Request, context: LocusConnectionContext): Promise<Response>;
  dispose(): void;
}>;

/** Bind Web Request/Response to the existing Locus semantic attachment authority. */
export function bind_locus_http(locus: object, options: Readonly<{ endpoint: string }>): LocusHttpBinding {
  return bind_locus_http_internal(locus, options.endpoint);
}

/** A hosted dispatch supplies the current request's route authorization on every use. */
type HostedRouteAccess = (credential: string, refresh: boolean) => Promise<boolean | "gone">;

export function bind_locus_http_internal(locus: object, endpoint: string, deliveryScope?: object, admission?: AbortSignal) {
  return make_http_binding({ locus }, endpoint, deliveryScope, admission);
}

export function bind_selected_locus_http_internal(resolve: (credential: string) => object | undefined,
  endpoint: string, deliveryScope: object, admission: AbortSignal) {
  return make_http_binding({ resolve }, endpoint, deliveryScope, admission);
}

type Issuer = Readonly<{ locus: object }> | Readonly<{ resolve(credential: string): object | undefined }>;

function make_http_binding(issuer: Issuer, endpoint: string, deliveryScope?: object, admission?: AbortSignal) {
  const configured = new URL(endpoint, "http://localhost");
  if (configured.search !== "" || configured.hash !== "") throw new TypeError("HTTP Locus endpoint must not contain query or fragment.");
  const path = configured.pathname.replace(/\/$/u, "") || "/";
  const syncPath = path === "/" ? "/sync" : `${path}/sync`;
  const fixedLimit = "locus" in issuer ? locus_publication_byte_limit_internal(issuer.locus) : undefined;
  const entries = new Map<string, Entry>();
  let disposed = false;
  let binderGeneration = 0;

  const reject = (status: number): Response => new Response(null, { status, headers: { "cache-control": NO_STORE } });
  const rejectCapability = (): Response => new Response(null, { status: 403,
    headers: { "cache-control": NO_STORE, "x-hson-attachment-state": "invalid" } });
  const close = (entry: Entry): void => {
    if (entries.get(entry.token) !== entry) return;
    entries.delete(entry.token);
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    entry.currentStream?.();
    entry.attachment.close();
  };
  const fence = (entry: Entry): void => {
    if (entries.get(entry.token) !== entry) return;
    entries.delete(entry.token);
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    entry.currentStream?.();
    // Session reattachment fences the old attachment before committing the new
    // epoch. Closing the old semantic attachment inside that callback would
    // reenter the session manager and abort the atomic transition.
    queueMicrotask(() => entry.attachment.close());
  };
  const schedule = (entry: Entry): void => {
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    const leaseGeneration = ++entry.leaseGeneration;
    entry.timer = setTimeout(() => {
      if (disposed || entries.get(entry.token) !== entry || entry.leaseGeneration !== leaseGeneration) return;
      const remaining = IDLE_MS - (Date.now() - entry.lastActivity);
      if (remaining > 0) { schedule(entry); return; }
      close(entry);
    }, IDLE_MS);
  };
  const current = (token: string | null, context: LocusConnectionContext): Entry | undefined => {
    const entry = token === null ? undefined : entries.get(token);
    if (entry === undefined) return undefined;
    if (entry.principalId !== context.principalId) return undefined;
    if (!entry.attachment.binding.attached
      || entry.attachment.binding.sessionId !== entry.sessionId
      || entry.attachment.binding.attachmentEpoch !== entry.epoch) {
      close(entry);
      return undefined;
    }
    return entry;
  };
  const body = async (request: Request, limit: number) => {
    if (request.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase() !== JSON_TYPE) {
      throw new Error("Unsupported content type.");
    }
    const reader = request.body?.getReader();
    if (reader === undefined) throw new Error("Missing body.");
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
      while (true) {
        const next = await reader.read();
        if (next.done) break;
        size += next.value.byteLength;
        if (size > limit) throw new Error("Request exceeds limit.");
        chunks.push(next.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return { raw: new TextDecoder("utf-8", { fatal: true }).decode(bytes), size };
  };

  async function handle(request: Request, context: LocusConnectionContext, access?: HostedRouteAccess,
    credentialGone?: (credential: string) => boolean): Promise<Response> {
    if (disposed || admission?.aborted) return reject(503);
    const signal = admission === undefined ? request.signal : AbortSignal.any([request.signal, admission]);
    const url = new URL(request.url);
    if (url.search !== "") return reject(404);
    const pathname = url.pathname;
    if (pathname !== path && pathname !== syncPath) return reject(404);
    if (request.method !== "POST") return reject(405);
    const token = request.headers.get(CAPABILITY_HEADER);
    const entered = current(token, context);
    const limit = entered?.limit ?? fixedLimit ?? DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES;
    let received: Awaited<ReturnType<typeof body>>;
    try { received = await body(request, limit); }
    catch { return reject(400); }
    if (disposed || signal.aborted) return reject(503);
    const { raw, size } = received;
    const entry = current(token, context) === entered ? entered : undefined;
    const permission = async (credential?: string, refresh = false): Promise<boolean | "gone"> => {
      if (!credential || !access) return false;
      const decision = await access(credential, refresh);
      return !disposed && !signal.aborted && decision;
    };
    if (token !== null) {
      if (entry === undefined) return rejectCapability();
      if (deliveryScope !== undefined && (await permission(entry.credential) !== true || current(token, context) !== entry)) {
        return rejectCapability();
      }
      entry.lastActivity = Date.now();
      schedule(entry);
    }
    if (pathname === syncPath) {
      let recovery: Extract<ReturnType<typeof decode_request>, { type: "recover" }> | undefined;
      if (raw !== '{"type":"observe"}') {
        try {
          const decoded = decode_request(raw, limit);
          if (decoded.type !== "recover") return reject(400);
          recovery = decoded;
        } catch { return reject(400); }
      }
      if (entry === undefined) return rejectCapability();
      return stream(entry, recovery, signal, context, deliveryScope === undefined ? undefined : async () => await permission(entry.credential, true) === true);
    }
    if (raw === '{"type":"heartbeat"}') {
      return entry === undefined ? rejectCapability() : new Response(null, { status: 204,
        headers: { "cache-control": NO_STORE } });
    }
    let decoded: ReturnType<typeof decode_request>;
    try { decoded = decode_request(raw, limit); }
    catch { return reject(400); }
    if (decoded.type === "recover") return reject(400);
    let attachment: LocusSemanticAttachment;
    const establishing = decoded.type === "session-create" || decoded.type === "session-attach";
    if (establishing) {
      if (request.headers.has(CAPABILITY_HEADER)) return reject(400);
      const credential = decoded.type === "session-attach" && typeof decoded.credential === "string" ? decoded.credential : undefined;
      const terminal = () => response({
        type: "session-rejected", id: decoded.id, code: "LOCUS_SESSION_ALREADY_GONE", message: "Locus session is already gone.",
      }, limit);
      const gone = () => !disposed && !signal.aborted && credential !== undefined && credentialGone?.(credential) === true;
      if (deliveryScope !== undefined) {
        const decision = await permission(credential);
        if (decision === "gone") return terminal();
        if (!decision) return rejectCapability();
      }
      // Only the route can resolve the admitted credential to an issuing Locus.
      const issuingLocus = "locus" in issuer ? issuer.locus
        : credential === undefined ? undefined : issuer.resolve(credential);
      if (issuingLocus === undefined) return gone() ? terminal() : rejectCapability();
      const issuerLimit = fixedLimit ?? locus_publication_byte_limit_internal(issuingLocus);
      if (size > issuerLimit) return reject(400);
      const admittedGeneration = binderGeneration;
      let created: Entry | undefined;
      attachment = attach_locus_semantic_transport_internal(issuingLocus, {
        connection: context, deliveryScope,
        notice: (notice) => {
          if (created === undefined) return;
          try { for (const listener of [...created.notices]) listener(notice); }
          finally { fence(created); }
        },
        onClose: () => { if (created !== undefined) close(created); },
      });
      try {
        // Installing the semantic transport notifies authority activity observers synchronously.
        if (disposed || admittedGeneration !== binderGeneration || signal.aborted) {
          attachment.close();
          return reject(503);
        }
        const outcome = await await_hosted_authorization(attachment.operations.submit(decoded as LocusFiniteOperationRequest), signal);
        if (disposed || admittedGeneration !== binderGeneration || signal.aborted) {
          attachment.close();
          return reject(503);
        }
        if (outcome.type !== "session-created" && outcome.type !== "session-attached") {
          attachment.close();
          return gone() ? terminal() : response(outcome, issuerLimit);
        }
        if (!attachment.binding.attached || attachment.binding.sessionId !== outcome.sessionId
          || attachment.binding.attachmentEpoch !== outcome.epoch) {
          attachment.close();
          return gone() ? terminal() : reject(409);
        }
        const token = capability();
        const result = response(outcome, issuerLimit, token);
        if (!result.ok) { attachment.close(); return result; }
        created = { token, attachment, limit: issuerLimit, credential: deliveryScope === undefined ? undefined : credential,
          principalId: context.principalId,
          sessionId: outcome.sessionId, epoch: outcome.epoch, lastActivity: Date.now(),
          leaseGeneration: 0,
          notices: new Set() };
        entries.set(token, created);
        schedule(created);
        return result;
      } catch { attachment.close(); return gone() ? terminal() : reject(503); }
    }
    if (entry === undefined) return rejectCapability();
    attachment = entry.attachment;
    try {
      const operation = attachment.operations.submit(decoded as LocusFiniteOperationRequest).then(outcome => {
        // Closing is part of the authority transition, even if the finite reply was canceled.
        if (outcome.type === "session-detached" || outcome.type === "session-ended") close(entry);
        return outcome;
      });
      const outcome = await await_hosted_authorization(operation, signal);
      if (deliveryScope !== undefined && (decoded.type === "action" || decoded.type === "action-status")) {
        const authorized = await await_hosted_authorization(authorize_locus_action_settlement(outcome), signal);
        if (signal.aborted || current(token, context) !== entry) return rejectCapability();
        if (await permission(entry.credential, true) !== true || current(token, context) !== entry) return rejectCapability();
        if (!authorized || !locus_action_settlement_current(outcome)) {
          return response(unavailable_locus_action_settlement(decoded.id), limit);
        }
      }
      return response(outcome, limit);
    } catch { return reject(503); }
  }

  function response(outcome: unknown, limit: number, token?: string): Response {
    try {
      return new Response(encode_downstream_message(outcome, limit), {
        status: 200, headers: { "content-type": JSON_TYPE, "cache-control": NO_STORE,
          ...(token === undefined ? {} : { [CAPABILITY_HEADER]: token }) },
      });
    } catch { return reject(503); }
  }

  function stream(entry: Entry, recovery: Extract<ReturnType<typeof decode_request>, { type: "recover" }> | undefined,
    signal: AbortSignal, context: LocusConnectionContext, access?: () => Promise<boolean>): Response {
    entry.currentStream?.();
    const { limit } = entry;
    const queue: Uint8Array[] = [];
    const queueLimit = HOSTED_MAX_SNAPSHOT_BYTES + limit;
    let queuedBytes = 0;
    let waitingForChunk = false;
    let stopSubscription: (() => void) | undefined;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
    const terminate = (terminal?: unknown): void => {
      if (stopped) return;
      stopped = true;
      queue.length = 0;
      queuedBytes = 0;
      if (entry.currentStream === stop) entry.currentStream = undefined;
      entry.notices.delete(notice);
      signal.removeEventListener("abort", stop);
      if (heartbeat !== undefined) clearInterval(heartbeat);
      stopSubscription?.();
      try {
        if (terminal !== undefined) controller?.enqueue(encoder.encode(encode_downstream_message(terminal, limit) + "\n"));
      } catch { /* The terminal record may be undeliverable. Unread graph work is already discarded. */ }
      try { controller?.close(); } catch { /* Already closed or cancelled. */ }
    };
    const stop = (): void => terminate();
    const invalidate = (cause: LocusSynchronizationInvalidation): void => {
      if (recovery === undefined) { stop(); return; }
      terminate({ type: "synchronization-failure", id: recovery.id,
        error: { code: cause.code, message: cause.message } });
    };
    const push = (value: string): void => {
      if (stopped || controller === undefined) return;
      const encoded = encoder.encode(value + "\n");
      if (waitingForChunk) {
        waitingForChunk = false;
        controller.enqueue(encoded);
        return;
      }
      if (queuedBytes + encoded.byteLength > queueLimit) {
        invalidate(new LocusSynchronizationInvalidation("LOCUS_SYNC_FEED_OVERFLOW"));
        return;
      }
      queuedBytes += encoded.byteLength;
      queue.push(encoded);
    };
    const notice = (event: LocusAttachmentNotice): void => {
      terminate(event);
    };
    const readable = new ReadableStream<Uint8Array>({
      start(target) {
        controller = target;
        entry.currentStream = stop;
        entry.notices.add(notice);
        signal.addEventListener("abort", stop, { once: true });
        target.enqueue(encoder.encode('{"type":"ready"}\n'));
        if (signal.aborted || stopped) { stop(); return; }
        if (recovery !== undefined) {
          try {
            stopSubscription = entry.attachment.synchronization.open(recovery, async (output) => {
              if (stopped || entries.get(entry.token) !== entry || !entry.attachment.binding.attached) { stop(); return; }
              if (access !== undefined && !await access()) { stop(); return; }
              if (stopped || entries.get(entry.token) !== entry || !entry.attachment.binding.attached) return;
              const bound = output.type === "recovery-snapshot" || output.type === "closed-cut" || (output.type === "projection-change" && output.reconciliation !== undefined)
                ? HOSTED_MAX_SNAPSHOT_BYTES : limit;
              push(encode_downstream_message(output, bound));
            }, (cause) => cause instanceof LocusSynchronizationInvalidation ? invalidate(cause) : stop(), context);
          } catch (cause) { stop(); throw cause; }
          if (stopped) stopSubscription();
        }
        if (!stopped) heartbeat = setInterval(() => {
          if (queue.length === 0) push('{"type":"heartbeat"}');
        }, HEARTBEAT_MS);
      },
      async pull(target) {
        const chunk = queue.shift();
        if (chunk === undefined) { waitingForChunk = true; return; }
        queuedBytes -= chunk.byteLength;
        if (access !== undefined && !await access()) { stop(); return; }
        if (!stopped) target.enqueue(chunk);
      },
      cancel: stop,
      // Keep unread graph records here so fencing can drop them before pull.
    }, { highWaterMark: 0 });
    return new Response(readable, { headers: { "content-type": STREAM_TYPE, "cache-control": NO_STORE,
      "x-content-type-options": "nosniff" } });
  }

  return Object.freeze({ handle, dispose() {
    if (disposed) return;
    disposed = true;
    binderGeneration += 1;
    for (const entry of [...entries.values()]) close(entry);
  } });
}

function capability(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}
