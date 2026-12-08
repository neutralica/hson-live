import type { LiveHostApplication, LiveHostRequestRoute } from "../types/livehost.types.js";
import type { Locus } from "../types/locus.types.js";

type ApplicationAdmission = Readonly<{
  signal: AbortSignal;
  requests(): readonly LiveHostRequestRoute[] | undefined;
  soleLocus(): Locus | undefined;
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
