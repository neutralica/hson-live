export function standingRecoveryFingerprint(grant: Readonly<{ standingExecution?: string; documentRoles?: readonly (readonly number[] | null)[] }>, seal: string): string | undefined;
export function isClosedGrantText(value: unknown): value is string;
export function closedIgnition<T>(config: T): T;
