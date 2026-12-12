import type { EchoReplicaTransport } from "../../types/echo.transport.types.js";
import { create_echo_http_transport_internal } from "./echo.http.internal.js";

export type EchoHttpTransportOptions = Readonly<{
  endpoint: string;
  fetch?: typeof globalThis.fetch;
  credentials?: "include" | "omit" | "same-origin";
}>;
export type EchoHttpTransport = EchoReplicaTransport & Readonly<{ dispose(): void }>;

/** One stateful Fetch transport. Its attachment capability is private to this instance. */
export function create_echo_http_transport(options: EchoHttpTransportOptions): EchoHttpTransport {
  return create_echo_http_transport_internal(options, async () => {
    const codec = await import("./echo.aggregate-semantic-codec.internal.js");
    return {
      encode: codec.encode_echo_hosted_aggregate_request_frame_internal,
      decode: codec.decode_echo_hosted_aggregate_synchronization_frame_internal,
    };
  });
}
