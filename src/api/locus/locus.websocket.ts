import type { LocusConnectionContext, LocusDisposer } from "../../types/locus.types.js";
import { locus_client_error_message } from "./locus.client-error.js";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "./locus.aggregate.protocol.js";
import { decode_request, encode_downstream_message } from "./locus.semantic-codec.internal.js";
import {
  attach_locus_semantic_transport_internal,
  LocusSynchronizationInvalidation,
  locus_publication_byte_limit_internal,
} from "./locus.transport.internal.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../livemap/livemap.hosted.js";
import type { LocusFiniteOperationRequest } from "./locus.transport.internal.js";

/** Physical server-side WebSocket interface; it is not the Locus semantic attachment. */
export type LocusWebSocketLike = Readonly<{
  send(message: string): void;
  close(code?: number, reason?: string): void;
  onMessage(listener: (message: string) => void): LocusDisposer | void;
  onClose(listener: () => void): LocusDisposer | void;
}>;

/** Bind one physical WebSocket to one logical Locus attachment. */
export function bind_locus_websocket(
  locus: object, socket: LocusWebSocketLike, context?: LocusConnectionContext,
): LocusDisposer {
  const limit = locus_publication_byte_limit_internal(locus);
  let stopMessage: LocusDisposer | void;
  let stopClose: LocusDisposer | void;
  let stopSync: LocusDisposer | undefined;
  let closed = false;
  let closing = false;
  const stopListeners = (): void => { stopMessage?.(); stopClose?.(); };
  const send = (message: unknown, bound = limit): void => {
    if (closed || closing) return;
    try { socket.send(encode_downstream_message(message, bound)); }
    catch { interrupt(1011, "Locus transport send failed."); }
  };
  const attachment = attach_locus_semantic_transport_internal(locus, {
    notice: (event) => {
      // Sending a notice could flush obsolete messages from the host queue.
      // Convey the interruption through close, which discards that queue.
      interrupt(1012, event.type === "session-fenced" ? "LOCUS_SESSION_FENCED" : "LOCUS_SESSION_ENDED");
    },
    ...(context === undefined ? {} : { connection: context }),
    onClose: () => interrupt(1011, "Locus authority closed the attachment."),
  });
  const close = (): void => {
    if (closed) return;
    closed = true;
    stopSync?.();
    attachment.close();
    stopListeners();
  };
  const interrupt = (code: number, reason: string): void => {
    if (closed || closing) return;
    closing = true;
    // Disconnect after the authority finishes its session transition. Closing
    // the host socket also abandons any messages still queued by the host.
    queueMicrotask(() => {
      if (closed) return;
      try { socket.close(code, reason); }
      catch { /* The host may already have closed the physical connection. */ }
      finally { close(); }
    });
  };
  try {
    stopMessage = socket.onMessage((raw) => {
      if (closed || closing) return;
      let request: ReturnType<typeof decode_request>;
      try { request = decode_request(raw, limit); }
      catch (cause) {
        send(Object.freeze({
          type: "error", format: LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT,
          code: "LOCUS_PROTOCOL_INVALID",
          message: locus_client_error_message(cause, "Malformed hosted protocol message."),
        }));
        return;
      }
      if (request.type === "recover") {
        if (stopSync !== undefined) {
          interrupt(1012, "LOCUS_SYNC_FEED_REPLACED");
          return;
        }
        stopSync = attachment.synchronization.open(request, (output) => send(output,
          output.type === "recovery-snapshot" || (output.type === "projection-change" && output.reconciliation !== undefined)
            ? HOSTED_MAX_SNAPSHOT_BYTES : limit), (cause) => {
          if (cause === undefined) return;
          if (cause instanceof LocusSynchronizationInvalidation) {
            interrupt(cause.code === "LOCUS_SYNC_GRANT_CHANGED" ? 1012 : 1013, cause.code);
          } else {
            interrupt(1011, "Locus synchronization failed.");
          }
        });
      } else {
        void attachment.operations.submit(request as LocusFiniteOperationRequest).then(
          (outcome) => send(outcome),
          () => interrupt(1011, "Locus finite submission failed."),
        );
      }
    });
    stopClose = socket.onClose(close);
  } catch (cause) { close(); throw cause; }
  return close;
}
