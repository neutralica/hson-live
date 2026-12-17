import type { OrderedProjectedObject } from "../core/ordered-projected-value.js";
import type { SelectedDeliveryDocument } from "./delivery-document.js";
import type { LocusProjectionAuthorizationContext } from "../types/locus.projection.types.js";
import type { LocusConnectionContext, LocusRequestedProjection, LocusSession } from "../types/locus.types.js";

/** Keep the native cancellation type in host code without requiring it to load portable declarations. */
type HostedAbortSignal = typeof globalThis extends { AbortSignal: { prototype: infer TSignal } } ? TSignal : never;

/** Application policy for a selected Document. This is a server-only contract. */
export type OrdinaryAccessDecision = Readonly<{
  read: boolean;
  discloseEvents?: boolean;
  execute?: readonly string[];
}>;

export type OrdinaryAccess = Readonly<{
  /** Host Action names whose operand-free Events are eligible on this route. */
  eventActions: readonly string[];
  decide(document: string, principalId: string | undefined): OrdinaryAccessDecision | Promise<OrdinaryAccessDecision>;
}>;

/** Server-only identity of one Application route and the Document it delivered. */
export type OrdinaryDocumentScope = Readonly<{
  document: string;
  documentBinding: object;
  deliveryScope: object;
  applicationIdentity: object;
  issuerCurrent?: () => boolean;
  /** The HTTP origin and anonymity of the authorized establishment. */
  credentialContext?: string;
  access?: OrdinaryAccess;
  withholdEvents?: boolean;
  localExecution?: Readonly<{
    offer: NonNullable<LocusProjectionAuthorizationContext["localActions"]>;
    plan: string;
    eventContinuity?: true;
    informationLibraries?: readonly string[];
  }>;
  onLocalActionOmitted?: (document: string, action: string) => void;
  onEventOmitted?: () => void;
}>;

/** The selected Document supplies the host-directed Event contract in every deployment mode. */
export type OrdinaryEventProjection = Pick<OrdinaryDocumentScope, "document" | "onLocalActionOmitted" | "onEventOmitted">
  & Readonly<{ eventActions: readonly string[] | undefined; browserLocal?: (descriptor: OrderedProjectedObject) => boolean; hostedOutcomes?: (descriptor: OrderedProjectedObject) => boolean }>;

export function ordinary_event_projection(scope: OrdinaryDocumentScope): OrdinaryEventProjection {
  return { document: scope.document, eventActions: scope.access?.eventActions,
    onLocalActionOmitted: scope.onLocalActionOmitted, onEventOmitted: scope.onEventOmitted };
}

export type OrdinaryDocumentAcquisition = Omit<OrdinaryDocumentScope, "document" | "documentBinding"> & Readonly<{
  selected: SelectedDeliveryDocument;
  issueCredential?: () => string;
  connection?: LocusConnectionContext;
  requested: LocusRequestedProjection;
  signal: HostedAbortSignal;
}>;

type OrdinaryHostedLocus = Readonly<{
  create(input: OrdinaryDocumentAcquisition): Promise<Readonly<{
    session: LocusSession;
    /** Abandon only the unclaimed first attachment. */
    release(): void;
    onTermination(release: () => void): void;
  }>>;
  credentialGone(credential: string, connection: LocusConnectionContext, deliveryScope: object, proof: string): boolean;
}>;

const ports = new WeakMap<object, OrdinaryHostedLocus>();

export function register_ordinary_hosted_locus(locus: object, port: OrdinaryHostedLocus): void {
  ports.set(locus, port);
}

export function ordinary_hosted_locus(locus: object): OrdinaryHostedLocus {
  const port = ports.get(locus);
  if (port === undefined) throw new Error("Hosted Document authority is unavailable.");
  return port;
}

/** Drop a queued or outstanding authorization decision when its request ends. */
export function await_hosted_authorization<T>(pending: Promise<T>, signal: HostedAbortSignal): Promise<T> {
  let abort: () => void;
  return new Promise<T>((resolve, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    pending.then(resolve, reject);
  }).finally(() => signal.removeEventListener("abort", abort));
}
