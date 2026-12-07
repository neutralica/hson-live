import type { LocusSession, LocusSessionHtmlNow } from "../types/locus.core.types.js";
import type { LiveMap } from "../types/livemap.types.js";

type ScoutSessionOwner = Readonly<{ map: LiveMap; begin: (claimed: () => void) => void }>;

const owners = new WeakMap<LocusSession, ScoutSessionOwner>();
const captures = new WeakMap<LocusSessionHtmlNow, Readonly<{
  session: LocusSession;
  scoutBaseVerified: boolean;
  assertCurrent: () => void;
}>>();

export function register_scout_session(session: LocusSession, owner: ScoutSessionOwner): void {
  owners.set(session, owner);
}
export function register_scout_capture(capture: LocusSessionHtmlNow, session: LocusSession,
  scoutBaseVerified: boolean, assertCurrent: () => void): void {
  captures.set(capture, { session, scoutBaseVerified, assertCurrent });
}
export function scout_delivery_session(session: LocusSession, capture: LocusSessionHtmlNow) {
  const owner = owners.get(session);
  const admitted = captures.get(capture);
  if (owner === undefined || admitted?.session !== session) throw new Error("Scout delivery requires this session's original HTML capture.");
  admitted.assertCurrent();
  return { ...owner, scoutBaseVerified: admitted.scoutBaseVerified, assertCurrent: admitted.assertCurrent };
}
