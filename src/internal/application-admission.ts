import type { CatalogAction, LiveHostApplication, LiveHostRequestRoute } from "../types/livehost.types.js";
import type { ActionArgsInput } from "./action-args.js";
import type { DeliveryDocument } from "./delivery-document.js";
import type { LocusActionTerminalOutcome } from "../types/locus.types.js";
import type { Locus } from "../types/locus.types.js";

export type PresentationAssociation = Readonly<{ id: string; action: string }>;

type ApplicationAdmission = Readonly<{
  signal: AbortSignal;
  requests(): readonly LiveHostRequestRoute[] | undefined;
  presentation?(path: string): readonly PresentationAssociation[] | undefined;
  localActions(): ReadonlyMap<string, Extract<CatalogAction, { target: "local" }>["handler"]>;
  soleLocus(): Locus | undefined;
  bindDeliveryLocus(locus: Locus): void;
  invokeOnDocument(document: DeliveryDocument, name: string, input?: ActionArgsInput): Promise<LocusActionTerminalOutcome>;
  afterDrain(release: () => void): () => void;
}>;
const admission = new WeakMap<LiveHostApplication, ApplicationAdmission>();

export function register_application_admission(application: LiveHostApplication, owner: ApplicationAdmission): void {
  admission.set(application, owner);
}

export function application_admission(application: LiveHostApplication): AbortSignal | undefined {
  return admission.get(application)?.signal;
}

export function application_hosting(application: LiveHostApplication): ApplicationAdmission | undefined {
  return admission.get(application);
}
