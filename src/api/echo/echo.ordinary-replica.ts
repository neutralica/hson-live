import { acquire_echo_map_management_internal } from "../../internal/echo-map-capability.js";
import type { EchoReplicaOptions, LocusActionPayloads } from "../../types/locus.types.js";
import { assert_ordinary_document_projection, install_ordinary_document, ordinaryDocumentInstallation, type OrdinaryDocumentReceiver } from "../livemap/livemap.ordinary-receiving.js";
import {
  authority_projection_state_fingerprint_internal, bind_client_projection_identity_internal,
  client_projection_identity_internal, client_projection_installation_internal,
} from "../locus/locus.authority-projection-snapshot.js";
import { admit_locus_session_now } from "../locus/locus.local-initializer.js";
import { create_echo_aggregate_receiver } from "./echo.aggregate-replica.js";
import type { ReceivingDocumentHandoffOwner } from "../livemap/livemap.internal.js";
import { create_echo_replica_shell, type EchoShell } from "./echo.lazy.js";
import { make_registry_echo_strategy } from "./echo.registry.js";

type OrdinaryEchoShell = EchoShell<object, LocusActionPayloads>;
type PreparedOrdinaryEcho = Pick<OrdinaryEchoShell, "echo" | "grantInvalidated" | "onAttachmentLost"> & Readonly<{
  receiver: OrdinaryDocumentReceiver;
  handoff: ReceivingDocumentHandoffOwner;
  attach: () => Promise<void>;
  complete: () => Promise<void>;
  completeFresh: () => Promise<void>;
}>;

export function prepare_ordinary_echo_replica(
  { now: input, transport, credential }: EchoReplicaOptions, name: string,
): PreparedOrdinaryEcho {
  const now = admit_locus_session_now(input);
  if (now.local.length !== 0) throw new Error("Ordinary LiveHost delivery cannot contain independent Library seeds.");
  const installation = client_projection_installation_internal(now.libs, true);
  const receiver = install_ordinary_document(installation, name);
  const { aggregate } = receiver;
  bind_client_projection_identity_internal(receiver, now.libs, true);
  const management = acquire_echo_map_management_internal(receiver);
  try {
    const digest = now.libs.projectionDigest;
    const handoff = aggregate.claimClientDocumentHandoff(management.owner, {
      digest,
      assertCurrent: () => {
        if (client_projection_identity_internal(receiver) !== digest) throw new Error("Receiving handoff projection changed.");
      },
    });
    const prepared = create_echo_replica_shell<typeof receiver, LocusActionPayloads, object>({
      map: receiver, transport, session: { credential },
      initialStateFingerprint: authority_projection_state_fingerprint_internal(now.libs, true),
      initialInitializerDigest: now.initializerDigest,
      initialSessionBinding: now.sessionBinding,
      transferredInitializers: now.local,
    }, management, handoff.release, {
      async load() {
        return (options, composition) => {
          const endpoint = create_echo_aggregate_receiver({
            ...options, connection: composition.connection, management: composition.management, automaticRecovery: true,
          }, {
            ...ordinaryDocumentInstallation,
            create() { throw new Error("Ordinary recovery requires its established receiving authority."); },
            assertScope(projection, seeds) {
              assert_ordinary_document_projection(projection, name);
              if (seeds.length !== 0) throw new Error("Ordinary LiveHost delivery cannot contain independent Library seeds.");
            },
            // The scope check precedes every accepted cut or grant change.
            installLocal() {},
          });
          return make_registry_echo_strategy(endpoint, endpoint.logicalMapId, endpoint.dispose);
        };
      },
    });
    return Object.freeze({
      ...prepared, receiver, handoff,
      async attach(): Promise<void> { prepared.echo.connect(); await prepared.attach(); },
      async complete(): Promise<void> { await prepared.complete(); },
      async completeFresh(): Promise<void> { await prepared.completeFresh(); },
    });
  } catch (cause) {
    management.release();
    throw cause;
  }
}
