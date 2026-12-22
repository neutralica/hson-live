import { digest as fingerprint } from "./interchange.js";

export const isClosedCount = value => Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
export const isClosedGrantText = value => typeof value === "string" && value.length > 0 && value.length <= 2048;

export function isEventPlacements(value) {
  const path = value => Array.isArray(value) && value.length > 0 && value.length <= 64 && value.every(isClosedCount);
  const spans = value => Array.isArray(value) && value.length > 0 && value.length <= 4096
    && value.every((span, index) => Array.isArray(span) && span.length === 2 && span.every(isClosedCount)
      && span[0] <= span[1] && (index === 0 || value[index - 1][1] <= span[0]));
  return Array.isArray(value) && value.length <= 256
    && value.every((row, index) => Array.isArray(row) && (row.length === 4 || row.length === 5 && spans(row[4])) && isClosedCount(row[0])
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
