import { type SelectedDeliveryDocument, type HostedDocumentLocus } from "../../internal/delivery-document.js";
import { ordinary_hosted_locus, type OrdinaryAccess, type OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";
import { hosted_delivery_session } from "../../internal/hosted-delivery-session.js";
import type { LiveHostApplicationContext, LiveHostPrincipal } from "../../types/livehost.types.js";
import type { ordinary_route_selection } from "./livehost.document-selection.js";
import type { LocusConnectionContext, LocusSession } from "../../types/locus.types.js";
import { deliver_hosted_document } from "../ssr/hosted-delivery.js";
import { LocusProjectionUnavailableError } from "../locus/locus.projection.js";

export type OrdinaryDocumentMount = Readonly<{
  applicationIdentity: object;
  access?: OrdinaryAccess;
  withholdEventsFor?: string;
  standingExecutable?: OrdinaryDocumentScope["standingExecutable"];
  onLocalActionOmitted?: (document: string, action: string) => void;
  onEventOmitted?: () => void;
  signal: AbortSignal;
  select?: ReturnType<typeof ordinary_route_selection>;
  prepare(locus: HostedDocumentLocus, issuerCurrent?: () => boolean): Readonly<{
    endpoint: string;
    module: string;
    deliveryScope: object;
    issueCredential?(url: URL, principal: LiveHostPrincipal): string;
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

export async function establish_livehost_document(request: Request, context: LiveHostApplicationContext,
  mount: OrdinaryDocumentMount): Promise<Response> {
  const signal = AbortSignal.any([request.signal, mount.signal]);
  signal.throwIfAborted();
  try {
    const selection = await mount.select!(request, context, signal);
    if (selection === undefined) return new Response(null, { status: 503, headers: { "cache-control": "no-store" } });
    try { return await deliver_livehost_document(selection.selected, request, context, mount, selection.current); }
    finally { selection.release(); }
  } catch (cause) {
    if (cause instanceof LocusProjectionUnavailableError) return unavailable();
    throw cause;
  }
}

function unavailable(): Response {
  return new Response(null, { status: 403, headers: { "cache-control": "no-store" } });
}

export async function deliver_livehost_document(selected: SelectedDeliveryDocument, request: Request,
  context: LiveHostApplicationContext, mount: OrdinaryDocumentMount, issuerCurrent?: () => boolean): Promise<Response> {
  const locus = selected.authority?.();
  if (locus === undefined) throw new Error("The selected Document has no issuing authority.");
  const signal = AbortSignal.any([request.signal, mount.signal]);
  signal.throwIfAborted();
  try {
    const connection = ordinary_connection(context);
    const paths = mount.prepare(locus, issuerCurrent);
    const url = new URL(request.url);
    const issue = paths.issueCredential;
    const withholdEvents = mount.withholdEventsFor === selected.name;
    const owned = await ordinary_hosted_locus(locus).create({ selected, connection, access: mount.access, issuerCurrent,
      issueCredential: issue === undefined ? undefined : () => issue(url, context.principal),
      withholdEvents, standingExecutable: mount.standingExecutable,
      requested: { libraries: [selected.name, ...mount.standingExecutable?.queryInputs ?? []],
        systemFeatures: withholdEvents || mount.access?.eventActions.length === 0 ? [] : ["interactions"] },
      deliveryScope: paths.deliveryScope, applicationIdentity: mount.applicationIdentity,
      credentialContext: ordinary_credential_context(url, context.principal), signal,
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
      const assertCurrent = () => {
        signal.throwIfAborted();
        if (issuerCurrent?.() === false) throw new LocusProjectionUnavailableError();
        selected.assertCurrent();
        admitted.assertCurrent();
      };
      assertCurrent();
      ownership.set(response, {
        assertCurrent,
        release,
        transfer() { signal.removeEventListener("abort", release); },
      });
      return response;
    } catch (cause) { release(); throw cause; }
  } catch (cause) {
    if (cause instanceof LocusProjectionUnavailableError) return unavailable();
    throw cause;
  }
}
