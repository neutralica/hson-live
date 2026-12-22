export function isClosedCount(value: unknown): value is number;
export function isEventPlacements(value: unknown): value is import("../../locus/closed/closed-publication.types.js").EventPlacements;
export function standingRecoveryFingerprint(grant: Readonly<{ standingExecution?: string; eventInformation?: false; eventContinuity?: true; eventPlacements?: import("../../locus/closed/closed-publication.types.js").EventPlacements; queryLayout?: string; queryInputs?: readonly (string | null)[]; documentRoles?: readonly (readonly number[] | null)[]; partExecution?: readonly (import("../../../internal/browser-part-execution.js").BrowserPartOpening | null)[] }>, seal: string): string | undefined;
export function isClosedGrantText(value: unknown): value is string;
