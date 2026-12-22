import { digest as fingerprint, parseFrame } from "../../livemap/closed/interchange.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../../livemap/livemap.hosted-limits.internal.js";
import { DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES } from "../../locus/locus.aggregate.protocol.js";
import { LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT } from "../../locus/locus.aggregate.protocol.js";
import { isBrowserQueryInputs, isBrowserQueryLayout } from "../../../internal/browser-query-plan.js";

const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
const binding = value => typeof value === "string" && /^[a-f0-9]{32}$/u.test(value);
const count = value => Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
export const isClosedGrantText = value => typeof value === "string" && value.length > 0 && value.length <= 2048;
function check(ok, reason) { if (!ok) throw new TypeError(reason); }

function record(value, fields) {
  check(value && typeof value === "object" && !Array.isArray(value)
    && Object.keys(value).length === fields.length && fields.every(key => Object.hasOwn(value, key)), "Unexpected closed recovery fields");
}

const grantFields = ["logicalMapId", "incarnationId", "document", "revision", "schemaDigest", "registryDigest", "projectionDigest", "disclose"];

function admitGrant(value) {
  const standing = Object.hasOwn(value, "standingExecution");
  const roles = Object.hasOwn(value, "documentRoles");
  const parts = Object.hasOwn(value, "partExecution");
  const query = Object.hasOwn(value, "queryInputs");
  const layout = Object.hasOwn(value, "queryLayout");
  const information = Object.hasOwn(value, "eventInformation");
  const placements = Object.hasOwn(value, "eventPlacements");
  const continuity = Object.hasOwn(value, "eventContinuity");
  const path = value => Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every(count);
  record(value, [...grantFields, ...(Object.hasOwn(value, "allowed") ? ["allowed"] : []),
    ...(standing ? ["standingExecution"] : []), ...(placements ? ["eventPlacements"] : []), ...(continuity ? ["eventContinuity"] : []), ...(information ? ["eventInformation"] : []), ...(roles ? ["documentRoles"] : []), ...(parts ? ["partExecution"] : []), ...(query ? ["queryInputs"] : []), ...(layout ? ["queryLayout"] : [])]);
  check(isClosedGrantText(value.logicalMapId) && isClosedGrantText(value.incarnationId) && isClosedGrantText(value.document) && count(value.revision)
    && digest(value.schemaDigest) && digest(value.registryDigest) && digest(value.projectionDigest)
    && typeof value.disclose === "boolean" && (!standing || digest(value.standingExecution))
    && (!roles || standing && Array.isArray(value.documentRoles) && value.documentRoles.length > 0 && value.documentRoles.length <= 128
      && value.documentRoles.every(role => role === null || path(role)))
    && (!parts || standing && Array.isArray(value.partExecution) && value.partExecution.length <= 64
      && value.partExecution.every(row => row === null || Array.isArray(row) && row.length === 4 && binding(row[3])
        && path(row[0]) && Array.isArray(row[1]) && row[1].length <= 64 && row[1].every(leaf => leaf === null || path(leaf))
        && Array.isArray(row[2]) && row[2].length <= 128 && row[2].every(value => value === null || typeof value === "string" && value.length <= 262144)))
    && (!query || (standing || value.disclose) && isBrowserQueryInputs(value.queryInputs))
    && (!layout || query && !placements && isBrowserQueryLayout(value.queryLayout))
    && (!placements || value.disclose && isEventPlacements(value.eventPlacements))
    && (!continuity || (placements || layout && value.disclose) && value.eventContinuity === true)
    && (!information || value.eventInformation === false)
    && (value.allowed === undefined || Array.isArray(value.allowed) && value.allowed.every(isClosedGrantText)
      && new Set(value.allowed).size === value.allowed.length), "Invalid selected grant");
}

export function isEventPlacements(value) {
  const path = value => Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every(count);
  const spans = value => Array.isArray(value) && value.length > 0 && value.length <= 4096
    && value.every((span, index) => Array.isArray(span) && span.length === 2 && span.every(count)
      && span[0] <= span[1] && (index === 0 || value[index - 1][1] <= span[0]));
  return Array.isArray(value) && value.length <= 256
    && value.every((row, index) => Array.isArray(row) && (row.length === 4 || row.length === 5 && spans(row[4])) && count(row[0])
      && isClosedGrantText(row[1]) && (index === 0 || value[index - 1][1] < row[1]) && path(row[2]) && path(row[3]));
}

export function standingRecoveryFingerprint(grant, seal) {
  if (grant.standingExecution === undefined && grant.queryInputs === undefined && grant.eventPlacements === undefined && grant.eventInformation === undefined) return;
  return fingerprint(["P14C/standing-recovery/1", seal, grant.standingExecution ?? null,
    ...(grant.documentRoles === undefined ? [] : [grant.documentRoles]),
    ...(grant.partExecution === undefined ? [] : [["partExecution", grant.partExecution]]),
    ...(grant.queryLayout === undefined ? [] : [["queryLayout", grant.queryLayout]]),
    ...(grant.queryInputs === undefined ? [] : [["queryInputs", grant.queryInputs]]),
    ...(grant.eventPlacements === undefined ? [] : [["eventPlacements", grant.eventPlacements]]),
    ...(grant.eventInformation === false ? [["eventInformation", false]] : []),
    ...(grant.eventContinuity === true ? [["eventContinuity", true]] : [])]);
}

export function closedIgnition(config) {
  record(config, ["mode", "asset", "compatibility", "endpoint", "credential", "grant", "opening", "cut", "sessionBinding", "initializerDigest", "liveRecordLimit"]);
  admitGrant(config.grant);
  record(config.opening, ["id", "sequence"]);
  check(isClosedGrantText(config.opening.id) && config.opening.sequence === 0 && typeof config.cut === "string"
    && binding(config.sessionBinding) && digest(config.initializerDigest)
    && count(config.liveRecordLimit) && config.liveRecordLimit > 0
    && config.liveRecordLimit <= DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES, "Invalid ignition position");
  return config;
}

/** The HTTP owner has checked its attachment and stream before delivering a record. */
export function decodeClosedRecord(raw, liveRecordLimit = DEFAULT_LOCUS_HOSTED_AGGREGATE_MAX_WIRE_BYTES) {
  // Locus emits the discriminator first. Only a cut can claim the larger budget.
  const cut = raw.startsWith('{"type":"closed-cut",');
  const value = parseFrame(raw, cut ? HOSTED_MAX_SNAPSHOT_BYTES : liveRecordLimit);
  check(value?.format === LOCUS_HOSTED_AGGREGATE_SOCKET_FORMAT && isClosedGrantText(value.id)
    && cut === (value.type === "closed-cut"), "Malformed closed synchronization record");
  return value;
}

export function createClosedRecovery({ id, authority, cursor, assertCurrent, liveRecordLimit }) {
  let plan, admitted = false, live = false;
  const checkAuthority = msg => msg.logicalMapId === authority.logicalMapId && msg.incarnationId === authority.incarnationId;
  return msg => {
    assertCurrent();
    check(msg.id === id, "Displaced recovery invocation");
    const keys = (...fields) => record(msg, ["format", "id", "type", ...fields]);
    const sequence = msg.projectionSequence ?? 0;
    switch (msg.type) {
      case "recovery-plan":
        keys("logicalMapId", "incarnationId", "registryDigest", "projectionDigest", "cutSessionBinding", "initializerDigest",
          "headRev", "outcome", "closedProfile", "liveRecordLimit", ...(Object.hasOwn(msg, "reason") ? ["reason"] : []),
          ...(Object.hasOwn(msg, "projectionSequence") ? ["projectionSequence"] : []));
        check(!plan && checkAuthority(msg) && count(msg.headRev) && count(sequence) && msg.headRev >= cursor.lastAppliedRev
          && digest(msg.projectionDigest) && digest(msg.registryDigest) && digest(msg.initializerDigest)
          && msg.cutSessionBinding === (cursor.initialSessionBinding ?? cursor.cutSessionBinding)
          && (msg.outcome === "current" || msg.outcome === "reconcile")
          && (msg.closedProfile === "exact" || msg.closedProfile === "compact" && cursor.closedProfile !== "exact")
          && count(msg.liveRecordLimit) && msg.liveRecordLimit > 0
          && msg.liveRecordLimit === liveRecordLimit,  "Invalid closed recovery plan");
        if (msg.outcome === "current") {
          check(msg.closedProfile === cursor.closedProfile && msg.headRev === cursor.lastAppliedRev && msg.projectionDigest === cursor.projectionDigest
            && msg.registryDigest === cursor.registryDigest && sequence === cursor.projectionSequence
            && (cursor.initialInitializerDigest === undefined || msg.initializerDigest === cursor.initialInitializerDigest),
          "Current plan failed to prove the installed cut");
          admitted = true;
        }
        plan = { ...msg, sequence };
        return { type: "plan", plan };
      case "closed-cut": {
        keys("grant", "cut", ...(Object.hasOwn(msg, "continuous") ? ["continuous"] : []));
        const { grant } = msg;
        admitGrant(grant);
        check(plan?.outcome === "reconcile" && !admitted && checkAuthority(grant)
          && grant.document === authority.document && grant.revision === plan.headRev
          && grant.projectionDigest === plan.projectionDigest && grant.registryDigest === plan.registryDigest
          && (msg.continuous === undefined || msg.continuous === true && cursor.cutSessionBinding !== undefined
            && plan.projectionDigest === cursor.projectionDigest && plan.registryDigest === cursor.registryDigest
            && plan.sequence === cursor.projectionSequence && plan.closedProfile === cursor.closedProfile)
          && typeof msg.cut === "string", "Unqualified closed cut");
        admitted = true;
        return { type: "cut", grant, cut: msg.cut, opening: { id, sequence: plan.sequence },
          profile: plan.closedProfile, continuous: msg.continuous === true };
      }
      case "closed-incompatible":
        keys();
        check(plan?.outcome === "reconcile" && !admitted, "Unqualified closed cut refusal");
        return { type: "incompatible", plan };
      case "recovery-caught-up":
        keys("logicalMapId", "incarnationId", "registryDigest", "projectionDigest", "throughRev",
          ...(Object.hasOwn(msg, "projectionSequence") ? ["projectionSequence"] : []));
        check(!live && admitted && checkAuthority(msg) && plan.headRev === msg.throughRev
          && plan.sequence === sequence && plan.projectionDigest === msg.projectionDigest && plan.registryDigest === msg.registryDigest,
        "Unqualified closed recovery completion");
        live = true;
        return { type: "ready", revision: msg.throughRev };
      case "closed-update":
        keys("projectionSequence", "projectionDigest", "frame");
        check(live && sequence === plan.sequence && msg.projectionDigest === plan.projectionDigest && typeof msg.frame === "string",
          "Update outside the closed recovery position");
        return { type: "update", frame: msg.frame };
      case "error":
        keys("code", "message");
        check(isClosedGrantText(msg.message) && isClosedGrantText(msg.code), "Malformed closed synchronization failure");
        return { type: "error", code: msg.code, message: msg.message };
      default:
        throw new TypeError("Unknown closed synchronization record");
    }
  };
}
