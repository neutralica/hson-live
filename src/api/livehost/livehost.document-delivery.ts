import { type SelectedDeliveryDocument, type HostedDocumentLocus } from "../../internal/delivery-document.js";
import { ordinary_hosted_locus, type OrdinaryAccess } from "../../internal/ordinary-hosted-locus.js";
import { hosted_delivery_session } from "../../internal/hosted-delivery-session.js";
import type { LiveHostApplicationContext, LiveHostPrincipal } from "../../types/livehost.types.js";
import type { LocusConnectionContext, LocusSession } from "../../types/locus.types.js";
import { deliver_hosted_document } from "../ssr/hosted-delivery.js";
import { LocusProjectionUnavailableError } from "../locus/locus.projection.js";

export type OrdinaryDocumentMount = Readonly<{
  applicationIdentity: object;
  access?: OrdinaryAccess;
  onLocalActionOmitted?: (document: string, action: string) => void;
  onEventOmitted?: () => void;
  signal: AbortSignal;
  prepare(locus: HostedDocumentLocus): Readonly<{
    endpoint: string;
    module: string;
    deliveryScope: object;
    register(session: LocusSession, onTermination: (cleanup: () => void) => void, url: string, principal: LiveHostPrincipal): void;
  }>;
}>;

export function ordinary_connection(context: LiveHostApplicationContext): LocusConnectionContext {
  const { id, anonymous } = context.principal;
  if (typeof anonymous !== "boolean" || (id !== undefined && (typeof id !== "string" || id.trim() === "")) || (!anonymous && id === undefined)) {
    throw new LocusProjectionUnavailableError();
  }
  return { principalId: id, attachment: { applicationName: context.applicationName, principal: { id, anonymous } } };
}

export function ordinary_credential_context(url: URL, principal: LiveHostPrincipal): string {
  return JSON.stringify([url.origin, principal.anonymous]);
}

type DeliveryCustody = Readonly<{ assertCurrent(): void; release(): void; transfer(): void }>;
const ownership = new WeakMap<Response, DeliveryCustody>();

export function ordinary_delivery_custody(response: Response): DeliveryCustody | undefined {
  return ownership.get(response);
}

export async function deliver_livehost_document(selected: SelectedDeliveryDocument, request: Request,
  context: LiveHostApplicationContext, mount: OrdinaryDocumentMount): Promise<Response> {
  const locus = selected.authority?.();
  if (locus === undefined) throw new Error("The selected Document has no issuing authority.");
  const signal = AbortSignal.any([request.signal, mount.signal]);
  signal.throwIfAborted();
  try {
    const connection = ordinary_connection(context);
    const paths = mount.prepare(locus);
    const owned = await ordinary_hosted_locus(locus).create({ document: selected.name, connection, access: mount.access,
      requested: { libraries: [selected.name], systemFeatures: mount.access?.eventActions.length === 0 ? [] : ["interactions"] },
      deliveryScope: paths.deliveryScope, applicationIdentity: mount.applicationIdentity,
      credentialContext: ordinary_credential_context(new URL(request.url), context.principal), signal,
      onLocalActionOmitted: mount.onLocalActionOmitted, onEventOmitted: mount.onEventOmitted });
    // From acquisition to first egress the HTTP request owns abandonment.
    const release = () => { signal.removeEventListener("abort", release); owned.release(); };
    try {
      signal.throwIfAborted();
      signal.addEventListener("abort", release, { once: true });
      selected.assertCurrent();
      const now = owned.session.now({ html: selected.name });
      const response = deliver_hosted_document(owned.session, now, paths);
      const admitted = hosted_delivery_session(owned.session, now);
      signal.throwIfAborted();
      paths.register(owned.session, owned.onTermination, request.url, context.principal);
      signal.throwIfAborted();
      admitted.assertCurrent();
      ownership.set(response, {
        assertCurrent() { signal.throwIfAborted(); selected.assertCurrent(); admitted.assertCurrent(); },
        release,
        transfer() { signal.removeEventListener("abort", release); },
      });
      return response;
    } catch (cause) { release(); throw cause; }
  } catch (cause) {
    if (cause instanceof LocusProjectionUnavailableError) return new Response(null, { status: 403,
      headers: { "cache-control": "no-store" } });
    throw cause;
  }
}
