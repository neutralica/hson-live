import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { ClosedEventSpec } from "./events-core.js";

export function matchBrowserInformation(plan: BrowserLocalPlan | undefined, spec: ClosedEventSpec, placements?: unknown):
  string | number | undefined;
export function matchBrowserLocal(plan: BrowserLocalPlan | undefined, spec: ClosedEventSpec, placements?: unknown): unknown;

export function authoredOccurrenceBinding(spec: ClosedEventSpec): string | undefined;
export function browserOccurrenceBinding(binding: string, portable?: boolean, extraction?: readonly import("../../../internal/event-extraction-capability.js").EventExtractionCapability[]): string | undefined;
export function pinHostedOccurrences(plan: BrowserLocalPlan, specs: readonly ClosedEventSpec[], restoredOrigins?: ReadonlyMap<string, readonly number[]>,
  namedDocuments?: ReadonlySet<string>): void;
export function selectHostedOccurrences(plan: BrowserLocalPlan, specs: readonly ClosedEventSpec[]): ReadonlyMap<string, string>;

export function hostedOutcomeContract(spec: ReturnType<typeof import("./events-core.js").fromEventCarrier>): string | undefined;
export function matchHostedOutcomes(plan: import("../../../internal/browser-local-plan.js").BrowserLocalPlan | undefined,
  spec: ReturnType<typeof import("./events-core.js").fromEventCarrier>): import("../../../internal/browser-executable-graph.js").BrowserHostedOutcome | undefined;
