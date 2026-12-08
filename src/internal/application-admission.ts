import type { LiveHostApplication } from "../types/livehost.types.js";

const admission = new WeakMap<LiveHostApplication, AbortSignal>();

export function register_application_admission(application: LiveHostApplication, signal: AbortSignal): void {
  admission.set(application, signal);
}

export function application_admission(application: LiveHostApplication): AbortSignal | undefined {
  return admission.get(application);
}
