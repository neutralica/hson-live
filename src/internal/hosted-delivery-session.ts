import type { LocusSession, LocusSessionHtmlNow } from "../types/locus.core.types.js";

type HostedDeliveryCapture = Readonly<{
  session: LocusSession;
  begin: (claimed: () => void) => void;
  release: () => void;
  baseVerified: boolean;
  hasIgnition: boolean;
  assertCurrent: () => void;
}>;
const captures = new WeakMap<LocusSessionHtmlNow, HostedDeliveryCapture>();

export function register_hosted_delivery_capture(capture: LocusSessionHtmlNow, admitted: HostedDeliveryCapture): void {
  captures.set(capture, admitted);
}
export function hosted_delivery_session(session: LocusSession, capture: LocusSessionHtmlNow) {
  const admitted = captures.get(capture);
  if (admitted === undefined || admitted.session !== session) throw new Error("Hosted delivery requires this session's original HTML capture.");
  admitted.assertCurrent();
  return admitted;
}
