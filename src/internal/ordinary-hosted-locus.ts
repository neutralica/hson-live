import type { LocusConnectionContext, LocusSession } from "../types/locus.types.js";

/** Server-only identity of one Application route and the Document it delivered. */
export type OrdinaryDocumentScope = Readonly<{
  document: string;
  deliveryScope: object;
  applicationIdentity: object;
  /** The HTTP origin and anonymity of the authorized establishment. */
  credentialContext?: string;
  onLocalActionOmitted?: (document: string, action: string) => void;
}>;

/** The selected Document supplies the host-directed Event contract in every deployment mode. */
export type OrdinaryEventProjection = Pick<OrdinaryDocumentScope, "document" | "onLocalActionOmitted">;

export type OrdinaryDocumentAcquisition = OrdinaryDocumentScope & Readonly<{
  connection?: LocusConnectionContext;
  signal: AbortSignal;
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
export function await_hosted_authorization<T>(pending: Promise<T>, signal: AbortSignal): Promise<T> {
  let abort: () => void;
  return new Promise<T>((resolve, reject) => {
    abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    pending.then(resolve, reject);
  }).finally(() => signal.removeEventListener("abort", abort));
}
