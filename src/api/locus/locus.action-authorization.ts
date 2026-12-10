import type { LiveHostActionAuthorizationContext } from "../../types/livehost.types.js";
import type { PreparedLocusAction } from "../../internal/application-actions.js";

export type LocusActionAuthorizationResult =
  | Readonly<{ ok: true; isCurrent?: () => boolean }>
  | Readonly<{ ok: false; code: string; message: string }>;

const forbidden: LocusActionAuthorizationResult = Object.freeze({ ok: false, code: "LOCUS_ACTION_FORBIDDEN", message: "Locus action is not authorized." });

/** Consume the decision after the caller has finished awaiting authorization. */
export function current_locus_action_authorization(result: LocusActionAuthorizationResult): LocusActionAuthorizationResult {
  return result.ok && result.isCurrent?.() === false ? forbidden : result;
}

export function authorize_locus_action(
  authorizer: PreparedLocusAction["authorize"],
  context: LiveHostActionAuthorizationContext,
  isCurrent?: () => boolean,
): LocusActionAuthorizationResult | Promise<LocusActionAuthorizationResult> {
  const finish = (decision: unknown): LocusActionAuthorizationResult => {
    if (decision !== true) return forbidden;
    return { ok: true, ...(isCurrent === undefined ? {} : { isCurrent }) };
  };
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
