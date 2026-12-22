/** Shared wire bound without loading hosted LiveMap implementation. */
export const HOSTED_MAX_SNAPSHOT_BYTES = 64 * 1_024 * 1_024;
export const HOSTED_MAX_DOCUMENT_UPDATE_BYTES = 4 * 1_024 * 1_024;

/** Default Node request window and the browser native-recovery deadline. */
export const DEFAULT_HOSTED_HTTP_REQUEST_MS = 15_000;

/** Automatic page recovery still probes when a server restart emits no browser signal. */
export const HOSTED_RECOVERY_DELAYS_MS = [500, 2_000, 8_000, 30_000] as const;
