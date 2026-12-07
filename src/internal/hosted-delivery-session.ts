import type { LocusSession, LocusSessionHtmlNow } from "../types/locus.core.types.js";

type HostedSessionOwner = Readonly<{ begin: (claimed: () => void) => void }>;

const owners = new WeakMap<LocusSession, HostedSessionOwner>();
const captures = new WeakMap<LocusSessionHtmlNow, Readonly<{
  session: LocusSession;
  baseVerified: boolean;
  assertCurrent: () => void;
}>>();

export function register_hosted_delivery_session(session: LocusSession, owner: HostedSessionOwner): void {
  owners.set(session, owner);
}
export function register_hosted_delivery_capture(capture: LocusSessionHtmlNow, session: LocusSession,
  baseVerified: boolean, assertCurrent: () => void): void {
  captures.set(capture, { session, baseVerified, assertCurrent });
}
export function hosted_delivery_session(session: LocusSession, capture: LocusSessionHtmlNow) {
  const owner = owners.get(session);
  const admitted = captures.get(capture);
  if (owner === undefined || admitted?.session !== session) throw new Error("Hosted delivery requires this session's original HTML capture.");
  admitted.assertCurrent();
  return { ...owner, baseVerified: admitted.baseVerified, assertCurrent: admitted.assertCurrent };
}
