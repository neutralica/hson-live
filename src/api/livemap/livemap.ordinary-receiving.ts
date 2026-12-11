import { INTERACTION_RESERVED_LIBRARY_KEY } from "../../internal/interaction-storage.js";
import { register_echo_map_capability_internal } from "../../internal/echo-map-capability.js";
import { install_livemap_registry } from "./livemap.core.js";
import { qualify_document_material } from "./livemap.document-material.js";
import { install_facade_retirement } from "./livemap.library-retirement.js";
import type { LiveMapLibraryIdentity } from "./livemap.library.js";
import { register_internal_livemap_aggregate_owner, type InternalLiveMapAggregateAuthority } from "./livemap.internal.js";
import { is_client_projection_installation, type ClientProjectionInstallation } from "./livemap.hosted.internal.types.js";
import { own_portable_aggregate_snapshot } from "./livemap.hosted.js";
import type { EchoReplicaInstallation } from "../echo/echo.aggregate-replica.lifecycle.js";

/** Identify the fixed Document relationship of ordinary LiveHost delivery. */
export function assert_ordinary_document_projection(
  input: Readonly<{ libraries: readonly Readonly<{ name: string; mode: string; scope?: string }>[] }>, name: string,
): void {
  const application = input.libraries.filter(entry => entry.scope === undefined);
  if (application.length > 1 || application.some(entry => entry.name !== name || entry.mode !== "document")) {
    throw new Error("Ordinary hosted scope must retain its selected Document.");
  }
}

/** Install the existing aggregate directly without constructing public Library facades. */
export function install_ordinary_document(installation: ClientProjectionInstallation, name: string): OrdinaryDocumentReceiver {
  assert_ordinary_document_projection(installation, name);
  const document = installation.libraries.find(entry => entry.name === name && entry.scope === undefined);
  if (document === undefined || document.mode !== "document") throw new Error("Ordinary delivery requires its selected Document.");
  const system = installation.libraries.find(entry => entry.scope === "hson-internal");
  const material = qualify_document_material({ ...document, hsonSchema: document.schema }, `Library ${name}`, "portable");
  const built = install_livemap_registry([{ kind: "document", documentMaterial: material }],
    system === undefined ? [] : [{ key: INTERACTION_RESERVED_LIBRARY_KEY, transportName: system.name, root: system.root, hsonSchema: system.schema }],
    { names: [name], qualifiedSystem: system?.root });
  const { aggregate } = built;
  const identity = built.identities[0]!;
  aggregate.configureClientComposition(installation, true);
  const receiver = Object.freeze({ name, identity, aggregate });
  register_internal_livemap_aggregate_owner(receiver, aggregate);
  const incarnationId = installation.authority.incarnationId, lastAppliedRev = installation.revision;
  register_echo_map_capability_internal(receiver, {
    revision: aggregate.revision,
    acquire(owner) {
      aggregate.claimManagement(owner);
      return {
        runManaged: operation => operation(),
        release: () => aggregate.releaseManagement(owner),
        initialRecovery: { incarnationId, lastAppliedRev },
      };
    },
  });
  return receiver;
}

export type OrdinaryDocumentReceiver = Readonly<{
  name: string;
  identity: LiveMapLibraryIdentity;
  aggregate: InternalLiveMapAggregateAuthority;
}>;

export const ordinaryDocumentInstallation: EchoReplicaInstallation<OrdinaryDocumentReceiver> = {
  restore(receiver, owner, snapshot, scoped, assertAcceptance, delivery) {
    const { aggregate, name, identity } = receiver;
    assert_ordinary_document_projection(snapshot.registry, name);
    const candidate = is_client_projection_installation(snapshot) ? snapshot : own_portable_aggregate_snapshot(snapshot, scoped);
    aggregate.restoreClientHostedManaged(owner, candidate, projected => {
      // A removed binding is terminal for the mounted relationship. Exact
      // reconciliation may retain the selected lifetime or retire it.
      const retained = projected.some(entry => entry.identity === identity);
      return () => (retained ? undefined : install_facade_retirement(identity)) ?? (() => {});
    }, scoped, assertAcceptance, delivery);
  },
  topology() {
    // Ordinary Sessions cannot add another Library to the selected lifetime.
    throw new Error("Ordinary hosted Documents do not admit additive Library topology.");
  },
};
