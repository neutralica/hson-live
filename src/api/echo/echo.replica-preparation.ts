import type { EchoReplicaOptions, LocusActionPayloads } from "../../types/locus.types.js";
import { document_authoring } from "../livemap/livemap.document.authoring.js";
import { prepare_echo_replica_internal as prepare } from "./echo.receiving-replica.js";

/** Prepare an explicit Echo replica with support for authored client-local seeds. @internal */
export function prepare_echo_replica_internal<TActions extends LocusActionPayloads = LocusActionPayloads>(
  options: EchoReplicaOptions,
) {
  return prepare<TActions>(options, document_authoring);
}
