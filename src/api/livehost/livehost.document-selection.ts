import type { LiveHostApplication, LiveHostApplicationContext, LiveHostLocusRegistryOptions,
  LiveHostRequestRoute } from "../../types/livehost.types.js";
import type { Locus } from "../../types/locus.types.js";
import { application_hosting } from "../../internal/application-admission.js";
import { is_delivery_document, select_delivery_document, type DeliveryDocument } from "../../internal/delivery-document.js";
import { await_hosted_authorization } from "../../internal/ordinary-hosted-locus.js";
import { LocusProjectionUnavailableError } from "../locus/locus.projection.js";
import { ordinary_document_route, direct_ordinary_authority, is_fixed_ordinary_issuer } from "./livehost.facade.js";
import { create_livehost_locus_registry_internal, registry_acquisition_current } from "./services/livehost.authority-registry.js";

type OrdinaryRegistry = ReturnType<typeof create_livehost_locus_registry_internal<Locus>>;
type Selection = Readonly<{
  registry: OrdinaryRegistry;
  key(request: Request, context: LiveHostApplicationContext): string | undefined | Promise<string | undefined>;
  document(locus: Locus): DeliveryDocument;
}>;

const selections = new WeakMap<LiveHostRequestRoute, Readonly<{ application: LiveHostApplication; selection: Selection }>>();
const registryOwners = new WeakMap<OrdinaryRegistry, LiveHostApplication>();

/** The factory transfers an unbound Locus to this Application and its registry. */
export function create_ordinary_locus_registry(application: LiveHostApplication,
  options: Pick<LiveHostLocusRegistryOptions, "maxLoci" | "create">,
  observe: Readonly<{
    event?: NonNullable<Parameters<typeof create_livehost_locus_registry_internal<Locus>>[1]>["event"];
    beforeDispose?: (locus: Locus) => void;
  }> = {}): OrdinaryRegistry {
  const owner = application_hosting(application);
  if (owner === undefined || owner.signal.aborted) throw new TypeError("Ordinary registry requires an accepting Application.");
  const registry = create_livehost_locus_registry_internal({
    ...options, idleMs: 0, automaticSweep: false,
    async dispose(locus) {
      const activity = locus.activity;
      const hasWork = () => {
        const current = activity.snapshot();
        return current.actionCount > 0 || current.mutationCount > 0;
      };
      // Closing an ordinary issuer fences new Sessions. Held Actions and
      // mutations retain the authority until their accepted work settles.
      const drain = async () => {
        while (hasWork()) {
          await new Promise<void>(resolve => {
            const stop = activity.onChange(() => {
              if (hasWork()) return;
              stop();
              resolve();
            });
          });
        }
      };
      if (hasWork()) await drain();
      try { observe.beforeDispose?.(locus); }
      finally {
        if (hasWork()) await drain();
        locus.dispose();
      }
    },
  }, {
    retireOnRelease: true,
    event: observe.event,
    claimAuthority(locus) {
      if (owner.requests()?.some(route => is_fixed_ordinary_issuer(route, locus))) {
        throw new Error("A fixed Document authority cannot transfer to an ordinary registry.");
      }
      owner.bindDeliveryLocus(locus);
    },
  });
  registryOwners.set(registry, application);
  return registry;
}

/** Private setup for a registry-backed ordinary route. The registry owns the Loci it creates. */
export function register_ordinary_selection(application: LiveHostApplication, route: LiveHostRequestRoute, selection: Selection): void {
  const owner = application_hosting(application);
  const registryOwner = registryOwners.get(selection.registry);
  if (owner?.requests()?.includes(route) !== true || !ordinary_document_route(route)
    || direct_ordinary_authority(route) !== undefined || selections.has(route)
    || registryOwner !== application) {
    throw new TypeError("Ordinary Document selection cannot be bound to this route.");
  }
  selections.set(route, { application, selection: Object.freeze({ ...selection }) });
}

export function ordinary_route_selection(application: LiveHostApplication, route: LiveHostRequestRoute) {
  const registered = selections.get(route);
  if (registered === undefined) return undefined;
  if (registered.application !== application) throw new TypeError("Ordinary Document selection belongs to another Application.");
  const { registry, key, document } = registered.selection;
  return async (request: Request, context: LiveHostApplicationContext, signal: AbortSignal) => {
    const selectedKey = await await_hosted_authorization(Promise.resolve(key(request, context)), signal);
    signal.throwIfAborted();
    if (selectedKey === undefined) throw new LocusProjectionUnavailableError();
    const pending = registry.acquireForDelivery(selectedKey, signal);
    const acquired = await await_hosted_authorization(pending, signal).catch(cause => {
      // The registry removes loading waiters. A claim already handed off still needs release.
      void pending.then(result => { if (result.ok) result.value.release(); }, () => {});
      throw cause;
    });
    if (!acquired.ok) {
      if (acquired.error.code === "LIVEHOST_LOCUS_CREATION_FAILED") throw acquired.error.cause ?? new Error(acquired.error.message);
      return undefined;
    }
    const claim = acquired.value;
    try {
      signal.throwIfAborted();
      const { locus } = claim;
      const incarnation = locus.incarnationId;
      const current = () => registry_acquisition_current(claim) && locus.incarnationId === incarnation;
      if (!current()) throw new LocusProjectionUnavailableError();
      const candidate = document(locus);
      if (!is_delivery_document(candidate)) throw new LocusProjectionUnavailableError();
      const selected = select_delivery_document(candidate);
      if (selected.authority?.() !== locus || !current()) throw new LocusProjectionUnavailableError();
      signal.throwIfAborted();
      return { selected, current, release: claim.release };
    } catch (cause) {
      claim.release();
      throw cause;
    }
  };
}
