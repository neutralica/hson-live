import { EchoSessionError } from "./echo.error.js";
import type {
  EchoAttachmentEvent, EchoCancellationSignal, EchoFiniteOperationOutcome, EchoFiniteOperationRequest,
  EchoSubmission, EchoSynchronizationEnd, EchoSynchronizationSubscription,
} from "../../types/echo.transport.types.js";
import { encodeEndpointMessage, decodeEndpointMessage } from "./echo.semantic-codec.internal.js";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES,
  LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../locus/locus.aggregate.protocol.js";
import { DEFAULT_HOSTED_HTTP_REQUEST_MS, HOSTED_MAX_SNAPSHOT_BYTES } from "../livemap/livemap.hosted-limits.internal.js";
import { EchoHttpRecordError, EchoHttpTruncatedRecordError, read_echo_http_records_internal } from "./echo.http-framing.internal.js";
import { register_echo_transport_owner_release_internal } from "./echo.transport-owner.internal.js";

const CAPABILITY_HEADER = "x-hson-attachment";
const HEARTBEAT_MS = 30_000;
const HEARTBEAT_TIMEOUT_MS = 10_000;
const encoder = new TextEncoder();
const FRAME_LIMIT = HOSTED_MAX_SNAPSHOT_BYTES;

type Invocation = Readonly<{ id: string }>;
type SynchronizationCodec<SyncRequest, Output> = Readonly<{
  encode: (request: SyncRequest) => string;
  decode: (raw: string) => Output | undefined;
  isGraphRecord?: (raw: string) => boolean;
}>;
type Observer<Output> = Readonly<{
  onOutput: (output: Output) => void | Promise<void>;
  onEnd: (end: EchoSynchronizationEnd) => void;
}>;

type Physical<Output> = {
  controller: AbortController;
  generation: number;
  observer?: Observer<Output>;
  ended: boolean;
};

/** HTTP attachment, framing and lease ownership shared by the receiving profiles. */
export function create_echo_http_transport_internal<SyncRequest extends Invocation, Output extends Invocation>(
  options: import("./echo.http.js").EchoHttpTransportOptions,
  loadCodec: () => Promise<SynchronizationCodec<SyncRequest, Output>>,
  managedSynchronization = false,
) {
  const fetcher = options.fetch ?? globalThis.fetch;
  if (typeof fetcher !== "function" || typeof options.endpoint !== "string" || options.endpoint.length === 0
    || options.endpoint.includes("?") || options.endpoint.includes("#")) {
    throw new TypeError("HTTP Echo requires a Fetch implementation and an endpoint without query or fragment.");
  }
  const endpoint = options.endpoint.replace(/\/$/u, "") || "/";
  const syncEndpoint = endpoint === "/" ? "/sync" : `${endpoint}/sync`;
  const listeners = new Set<(event: EchoAttachmentEvent) => void>();
  const requests = new Set<AbortController>();
  let detachRequest: Readonly<{
    controller: AbortController; generation: number; stopDeadline: () => void; startDeadline: () => void;
  }> | undefined;
  let capability: string | undefined;
  let sessionId: string | undefined;
  let epoch: number | undefined;
  let physical: Physical<Output> | undefined;
  let generation = 0;
  let attachmentGeneration = 0;
  let disposed = false;
  let ownerReleased = false;
  let controlRetry: ReturnType<typeof setTimeout> | undefined;
  let heartbeatTimer: ReturnType<typeof setInterval> | undefined;
  let heartbeatInFlight = false;
  let aggregateCodec: SynchronizationCodec<SyncRequest, Output> | undefined;

  const emit = (event: EchoAttachmentEvent): void => {
    for (const listener of [...listeners]) {
      try { listener(event); } catch { /* One listener cannot prevent other notices. */ }
    }
  };
  const currentAttachment = (token: string, expectedGeneration: number): boolean =>
    !disposed && !ownerReleased && capability === token && attachmentGeneration === expectedGeneration;
  const retireAttachment = (): void => {
    capability = undefined;
    attachmentGeneration += 1;
    stopHeartbeat();
    stopPhysical(Object.freeze({ kind: "cancelled" }));
  };
  const fence = (explicit = false): void => {
    if (capability === undefined) return;
    const fencedSession = sessionId, fencedEpoch = epoch;
    retireAttachment();
    if (explicit && fencedSession !== undefined && fencedEpoch !== undefined) {
      emit(Object.freeze({ kind: "fenced", sessionId: fencedSession, epoch: fencedEpoch }));
    } else {
      const cause = new EchoSessionError("LOCUS_SESSION_NOT_ATTACHED",
        "The HTTP Echo attachment is unavailable. Reattach the session to establish current authorization.");
      emit(Object.freeze({ kind: "observation-interrupted", cause }));
    }
  };
  const stopPhysical = (end: EchoSynchronizationEnd): void => {
    const active = physical;
    if (active === undefined) return;
    physical = undefined;
    active.controller.abort();
    if (!active.ended) {
      active.ended = true;
      try { active.observer?.onEnd(end); } catch { /* Teardown is independent of observer exceptions. */ }
    }
    if ((end.kind === "interrupted" || end.kind === "invalid") && capability !== undefined && !disposed) {
      scheduleControl();
    }
  };

  function scheduleControl(): void {
    if (managedSynchronization || controlRetry !== undefined || disposed || capability === undefined) return;
    controlRetry = setTimeout(() => {
      controlRetry = undefined;
      if (physical === undefined) void startControl();
    }, 1000);
  }

  function stopHeartbeat(): void {
    if (heartbeatTimer !== undefined) { clearInterval(heartbeatTimer); heartbeatTimer = undefined; }
  }

  function startHeartbeat(): void {
    stopHeartbeat();
    heartbeatTimer = setInterval(() => { void ping(); }, HEARTBEAT_MS);
  }

  async function ping(): Promise<void> {
    const token = capability;
    const sentGeneration = attachmentGeneration;
    if (token === undefined || heartbeatInFlight || disposed || ownerReleased
      || managedSynchronization && physical === undefined) return;
    heartbeatInFlight = true;
    const controller = new AbortController();
    requests.add(controller);
    const timeout = setTimeout(() => controller.abort(), HEARTBEAT_TIMEOUT_MS);
    try {
      const response = await fetcher(endpoint, { method: "POST", body: '{"type":"heartbeat"}',
        headers: { "content-type": "application/json", [CAPABILITY_HEADER]: token },
        credentials: options.credentials ?? "same-origin", signal: controller.signal, cache: "no-store", redirect: "error" });
      if (currentAttachment(token, sentGeneration) && response.status === 403
        && response.headers.get("x-hson-attachment-state") === "invalid") fence();
    } catch { /* The lease expires if the client cannot reach the authority. */ }
    finally { clearTimeout(timeout); requests.delete(controller); heartbeatInFlight = false; }
  }

  async function boundedText(response: Response): Promise<string> {
    const reader = response.body?.getReader();
    if (reader === undefined) throw new Error("HTTP Echo response has no body.");
    const chunks: Uint8Array[] = [];
    let total = 0;
    try {
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        total += result.value.byteLength;
        if (total > DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES) {
          await reader.cancel();
          throw new Error("HTTP Echo finite response exceeds its byte limit.");
        }
        chunks.push(result.value);
      }
    } finally { reader.releaseLock(); }
    const bytes = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  }

  function responseType(response: Response): string | undefined {
    return response.headers.get("content-type")?.split(";", 1)[0]?.trim().toLowerCase();
  }

  function releaseOwner(): void {
    if (ownerReleased || disposed) return;
    ownerReleased = true;
    stopPhysical(Object.freeze({ kind: "cancelled" }));
    if (controlRetry !== undefined) { clearTimeout(controlRetry); controlRetry = undefined; }
    detachRequest?.stopDeadline();
    for (const controller of requests) controller.abort();
    requests.clear();
    capability = undefined;
    attachmentGeneration += 1;
    stopHeartbeat();
    listeners.clear();
  }

  function suspendOwner(): void {
    retireAttachment();
    if (controlRetry !== undefined) { clearTimeout(controlRetry); controlRetry = undefined; }
    // A finite detach can finish sending the Session into its disconnection
    // grace period. It cannot revive the suspended transport's attachment.
    for (const controller of requests) if (controller !== detachRequest?.controller) controller.abort();
    detachRequest?.startDeadline();
  }

  async function submit(request: EchoFiniteOperationRequest,
    operationOptions?: Readonly<{ signal?: EchoCancellationSignal }>): Promise<EchoSubmission<EchoFiniteOperationOutcome>> {
    if (disposed || ownerReleased || operationOptions?.signal?.aborted) {
      return Object.freeze({ kind: "not-submitted", cause: operationOptions?.signal?.reason });
    }
    const establishing = request.type === "session-create" || request.type === "session-attach";
    if (!establishing && capability === undefined) return Object.freeze({ kind: "not-submitted" });
    const sentToken = capability;
    let sentGeneration = attachmentGeneration;
    let body: string;
    try {
      body = encodeEndpointMessage(request);
      if (encoder.encode(body).byteLength > DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES) throw new Error("HTTP Echo request exceeds its byte limit.");
    } catch (cause) { return Object.freeze({ kind: "not-submitted", cause }); }
    const controller = new AbortController();
    const abort = (): void => controller.abort(operationOptions?.signal?.reason);
    operationOptions?.signal?.addEventListener("abort", abort, { once: true });
    if (operationOptions?.signal?.aborted || disposed || ownerReleased) {
      operationOptions?.signal?.removeEventListener("abort", abort);
      return Object.freeze({ kind: "not-submitted", cause: operationOptions?.signal?.reason });
    }
    const init: RequestInit = { method: "POST", body,
      headers: { "content-type": "application/json", ...(establishing ? {} : { [CAPABILITY_HEADER]: sentToken! }) },
      credentials: options.credentials ?? "same-origin", signal: controller.signal, cache: "no-store", redirect: "error" };
    try { new Request(endpoint, init); }
    catch (cause) {
      operationOptions?.signal?.removeEventListener("abort", abort);
      return Object.freeze({ kind: "not-submitted", cause });
    }
    if (operationOptions?.signal?.aborted || disposed || ownerReleased) {
      operationOptions?.signal?.removeEventListener("abort", abort);
      return Object.freeze({ kind: "not-submitted", cause: operationOptions?.signal?.reason });
    }
    if (request.type === "session-attach" && sentToken !== undefined && detachRequest?.generation === sentGeneration
      && currentAttachment(sentToken, sentGeneration)) {
      // A caller can reuse this transport after starting an earlier detach.
      // Retire the exact previous capability before sending the new attach,
      // so neither a late acknowledgment nor a rejection can fence the retry.
      sentGeneration += 1;
      retireAttachment();
      if (disposed || ownerReleased || controller.signal.aborted || attachmentGeneration !== sentGeneration) {
        operationOptions?.signal?.removeEventListener("abort", abort);
        return Object.freeze({ kind: "not-submitted", cause: controller.signal.reason });
      }
    }
    requests.add(controller);
    const deadline = managedSynchronization && request.type !== "action"
      ? setTimeout(() => controller.abort(), DEFAULT_HOSTED_HTTP_REQUEST_MS) : undefined;
    let detachDeadline: ReturnType<typeof setTimeout> | undefined;
    if (request.type === "session-detach") detachRequest = {
      controller,
      generation: sentGeneration,
      stopDeadline: () => { clearTimeout(detachDeadline); },
      startDeadline: () => { detachDeadline ??= setTimeout(() => controller.abort(), HEARTBEAT_TIMEOUT_MS); },
    };
    try {
      const response = await fetcher(endpoint, init);
      if (controller.signal.aborted) throw controller.signal.reason;
      if (response.status === 403) {
        if (!establishing && sentToken !== undefined && currentAttachment(sentToken, sentGeneration)
          && response.headers.get("x-hson-attachment-state") === "invalid") fence();
        return Object.freeze({ kind: "uncertain", cause: new Error("HTTP Echo attachment was rejected.") });
      }
      if (response.status !== 200) return Object.freeze({ kind: "uncertain",
        cause: new Error(`HTTP Echo request failed (${response.status}).`) });
      if (responseType(response) !== "application/json") throw new Error("HTTP Echo finite response has an invalid content type.");
      const raw = await boundedText(response);
      if (controller.signal.aborted) throw controller.signal.reason;
      const outcome = decodeEndpointMessage(raw, LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT);
      if (outcome === undefined || outcome.type === "session-fenced" || outcome.id !== request.id) {
        throw new Error("HTTP Echo finite response is malformed.");
      }
      if (outcome.type === "session-created" || outcome.type === "session-attached") {
        if (disposed || ownerReleased || attachmentGeneration !== sentGeneration) {
          throw new Error("HTTP Echo attachment response is no longer current.");
        }
        const token = response.headers.get(CAPABILITY_HEADER);
        if (token === null || !/^[a-f0-9]{64}$/u.test(token)) throw new Error("HTTP Echo attachment capability is missing.");
        stopPhysical(Object.freeze({ kind: "cancelled" }));
        if (disposed || ownerReleased || controller.signal.aborted || attachmentGeneration !== sentGeneration) {
          throw new Error("HTTP Echo attachment was displaced while releasing its previous stream.");
        }
        capability = token;
        attachmentGeneration += 1;
        sessionId = outcome.sessionId;
        epoch = outcome.epoch;
        emit(Object.freeze({ kind: "available" }));
        startHeartbeat();
        if (!managedSynchronization) void startControl();
      } else if (outcome.type === "session-detached" || outcome.type === "session-ended") {
        if (sentToken !== undefined && currentAttachment(sentToken, sentGeneration)) {
          const expectedRequest = outcome.type === "session-detached" ? "session-detach" : "session-goodbye";
          if (request.type !== expectedRequest || outcome.sessionId !== sessionId || outcome.epoch !== epoch) {
            throw new Error("HTTP Echo attachment release response is incompatible.");
          }
          retireAttachment();
        }
      }
      return Object.freeze({ kind: "response", outcome });
    } catch (cause) {
      return Object.freeze({ kind: "uncertain", cause });
    } finally {
      requests.delete(controller);
      clearTimeout(deadline);
      clearTimeout(detachDeadline);
      if (detachRequest?.controller === controller) detachRequest = undefined;
      operationOptions?.signal?.removeEventListener("abort", abort);
    }
  }

  async function startControl(): Promise<void> {
    if (disposed || ownerReleased || capability === undefined || physical !== undefined) return;
    try { await openPhysical(undefined, undefined); }
    catch { if (capability !== undefined) scheduleControl(); }
  }

  async function openPhysical(request: SyncRequest | undefined,
    observer: Observer<Output> | undefined,
    signal?: EchoCancellationSignal): Promise<EchoSynchronizationSubscription> {
    if (disposed || ownerReleased || capability === undefined || signal?.aborted) throw signal?.reason ?? new Error("HTTP Echo stream cannot open.");
    const sentToken = capability;
    const sentGeneration = attachmentGeneration;
    if (controlRetry !== undefined) { clearTimeout(controlRetry); controlRetry = undefined; }
    stopPhysical(Object.freeze({ kind: "cancelled" }));
    const active: Physical<Output> = { controller: new AbortController(), generation: ++generation,
      ...(observer === undefined ? {} : { observer }), ended: false };
    physical = active;
    const abort = (): void => { if (physical === active) stopPhysical(Object.freeze({ kind: "cancelled" })); };
    signal?.addEventListener("abort", abort, { once: true });
    let body: string;
    try {
      if (request !== undefined) aggregateCodec ??= await loadCodec();
      body = request === undefined ? '{"type":"observe"}' : aggregateCodec!.encode(request);
    } catch (cause) { abort(); throw cause; }
    if (!currentAttachment(sentToken, sentGeneration) || physical !== active || signal?.aborted) {
      abort();
      throw new Error("HTTP Echo stream opening was displaced.");
    }
    try {
      const response = await fetcher(syncEndpoint, { method: "POST", body,
        headers: { "content-type": "application/json", [CAPABILITY_HEADER]: sentToken },
        credentials: options.credentials ?? "same-origin", signal: active.controller.signal, cache: "no-store", redirect: "error" });
      if (physical !== active || signal?.aborted) throw new Error("HTTP Echo stream opening was displaced.");
      if (response.status === 403) {
        if (currentAttachment(sentToken, sentGeneration)
          && response.headers.get("x-hson-attachment-state") === "invalid") fence();
        if (managedSynchronization) throw new EchoSessionError("LOCUS_SESSION_NOT_ATTACHED", "HTTP Echo stream admission was refused.");
        throw new Error("HTTP Echo stream admission failed.");
      }
      if (response.status !== 200) throw new Error("HTTP Echo stream admission failed.");
      if (responseType(response) !== "application/x-ndjson") {
        throw new EchoHttpRecordError("HTTP Echo stream has an invalid content type.");
      }
      if (response.body === null) throw new EchoHttpRecordError("HTTP Echo stream has no body.");
      const reader = response.body.getReader();
      const ready = readStream(active, reader, request?.id);
      await ready;
      if (physical !== active || signal?.aborted) throw new Error("HTTP Echo stream opening was displaced.");
      return Object.freeze({ cancel: () => { if (physical === active) stopPhysical(Object.freeze({ kind: "cancelled" })); } });
    } catch (cause) {
      if (physical === active) stopPhysical(Object.freeze({ kind: cause instanceof EchoHttpRecordError
        ? "invalid" : "interrupted", cause }));
      throw cause;
    } finally { signal?.removeEventListener("abort", abort); }
  }

  function readStream(active: Physical<Output>, reader: ReadableStreamDefaultReader<Uint8Array>, id?: string): Promise<void> {
    let resolveReady!: () => void;
    let rejectReady!: (cause: unknown) => void;
    const ready = new Promise<void>((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
    void (async () => {
      let settled = false;
      const accept = async (raw: string): Promise<void> => {
        if (!settled) {
          if (raw !== '{"type":"ready"}') throw new Error("HTTP Echo stream lacks ready framing.");
          settled = true;
          resolveReady();
          return;
        }
        if (raw === '{"type":"heartbeat"}') return;
        const control = id !== undefined && aggregateCodec?.isGraphRecord?.(raw)
          ? undefined : decodeEndpointMessage(raw, LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT);
        if (control?.type === "session-fenced") {
          if (control.sessionId === sessionId && control.epoch === epoch) fence(true);
          return;
        }
        if (control?.type === "session-ended") {
          emit(Object.freeze({ kind: "ended", sessionId: control.sessionId, epoch: control.epoch }));
          capability = undefined;
          stopHeartbeat();
          stopPhysical(Object.freeze({ kind: "invalid" }));
          return;
        }
        if (control !== undefined) throw new Error("Unexpected HTTP Echo control record.");
        if (id === undefined || active.observer === undefined) throw new Error("Unexpected HTTP Echo synchronization record.");
        const output = aggregateCodec?.decode(raw);
        if (output === undefined || output.id !== id) throw new Error("HTTP Echo synchronization record is malformed.");
        await active.observer.onOutput(output);
      };
      try {
        await read_echo_http_records_internal(reader, FRAME_LIMIT, async (raw) => {
          if (physical === active) await accept(raw);
        });
        throw new Error("HTTP Echo stream ended.");
      } catch (cause) {
        if (!settled) rejectReady(cause);
        if (physical === active) stopPhysical(Object.freeze({ kind: cause instanceof EchoHttpRecordError
          && (!managedSynchronization || !(cause instanceof EchoHttpTruncatedRecordError))
          ? "invalid" : "interrupted", cause }));
      } finally {
        try { await reader.cancel(); } catch { /* Transport was already closed. */ }
        reader.releaseLock();
      }
    })();
    return ready;
  }

  const transport = Object.freeze({
    operations: Object.freeze({ submit }),
    attachment: Object.freeze({ observe(listener: (event: EchoAttachmentEvent) => void) {
      if (disposed || ownerReleased) {
        listener(Object.freeze({ kind: "observation-interrupted" }));
        return () => {};
      }
      listeners.add(listener);
      listener(Object.freeze({ kind: "available" }));
      return () => { listeners.delete(listener); };
    } }),
    synchronization: Object.freeze({ open: (request: SyncRequest, observer: Observer<Output>,
      syncOptions?: Readonly<{ signal?: EchoCancellationSignal }>) => openPhysical(request, observer, syncOptions?.signal) }),
    dispose() {
      if (disposed) return;
      disposed = true;
      stopPhysical(Object.freeze({ kind: "interrupted" }));
      emit(Object.freeze({ kind: "observation-interrupted" }));
      if (controlRetry !== undefined) { clearTimeout(controlRetry); controlRetry = undefined; }
      for (const controller of requests) controller.abort();
      requests.clear();
      capability = undefined;
      attachmentGeneration += 1;
      stopHeartbeat();
      listeners.clear();
    },
  });
  register_echo_transport_owner_release_internal(transport, releaseOwner, suspendOwner);
  return transport;
}
