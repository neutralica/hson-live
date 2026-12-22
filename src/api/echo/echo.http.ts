import type { EchoReplicaTransport } from "../../types/echo.transport.types.js";
import { create_echo_http_transport_internal } from "./echo.http.internal.js";

/** Resolve the host's exact Fetch type in environments that declare it. */
type HostFetch = typeof globalThis extends { fetch: infer TFetch } ? TFetch : never;

export type EchoHttpTransportOptions = Readonly<{
  endpoint: string;
  fetch?: HostFetch;
  credentials?: "include" | "omit" | "same-origin";
}>;
export type EchoHttpTransport = EchoReplicaTransport & Readonly<{ dispose(): void }>;

/** One stateful Fetch transport. Its attachment capability is private to this instance. */
export function create_echo_http_transport(options: EchoHttpTransportOptions): EchoHttpTransport {
  return create_echo_http_replica_transport_internal(options, false);
}

/** @internal Automatic receivers own their semantic synchronization and control schedule. */
export function create_echo_http_replica_transport_internal(options: EchoHttpTransportOptions, managed: boolean): EchoHttpTransport {
  return create_echo_http_transport_internal(options, async () => {
    const codec = await import("./echo.aggregate-semantic-codec.internal.js");
    return {
      encode: codec.encode_echo_hosted_aggregate_request_frame_internal,
      decode: codec.decode_echo_hosted_aggregate_synchronization_frame_internal,
    };
  }, managed);
}
