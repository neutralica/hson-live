import type { LiveHostActionAuthorizationContext } from "../../types/livehost.types.js";
import type { PreparedLocusAction } from "../../internal/application-actions.js";

export type LocusActionAuthorizationResult =
  | Readonly<{ ok: true }>
  | Readonly<{ ok: false; code: string; message: string }>;

export function authorize_locus_action(
  authorizer: PreparedLocusAction["authorize"],
  context: LiveHostActionAuthorizationContext,
): LocusActionAuthorizationResult | Promise<LocusActionAuthorizationResult> {
  const finish = (decision: unknown): LocusActionAuthorizationResult => decision === true
    ? { ok: true }
    : { ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Locus action is not authorized." };
  if (authorizer === undefined) return finish(false);

  const failed = (): LocusActionAuthorizationResult => ({
    ok: false, code: "LOCUS_ACTION_AUTHORIZATION_FAILED", message: "Locus action authorization failed.",
  });
  try {
    const decision = authorizer(context);
    // Assimilate cross-realm Promises before accepting only the boolean true.
    return typeof decision === "boolean" ? finish(decision) : Promise.resolve(decision).then(finish, failed);
  } catch {
    return failed();
  }
}
