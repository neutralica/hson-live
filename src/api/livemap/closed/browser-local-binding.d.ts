import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { ClosedEventSpec } from "./events-core.js";

type OccurrencePlan = Extract<BrowserLocalPlan, { abi: 2 }>;

export function authoredOccurrenceBinding(spec: ClosedEventSpec): string | undefined;
export function browserOccurrenceBinding(binding: string, portable?: boolean, extraction?: readonly import("../../../internal/event-extraction-capability.js").EventExtractionCapability[]): string | undefined;
export function pinHostedOccurrences(plan: OccurrencePlan, specs: readonly ClosedEventSpec[], restoredOrigins?: ReadonlyMap<string, readonly number[]>,
  namedDocuments?: ReadonlySet<string>): void;
export function selectHostedOccurrences(plan: OccurrencePlan, specs: readonly ClosedEventSpec[]): ReadonlyMap<string, string>;

export function hostedOutcomeContract(spec: ReturnType<typeof import("./events-core.js").fromEventCarrier>): string | undefined;
export function matchHostedOutcomes(plan: import("../../../internal/browser-local-plan.js").BrowserLocalPlan | undefined,
  spec: ReturnType<typeof import("./events-core.js").fromEventCarrier>): import("../../../internal/browser-executable-graph.js").BrowserHostedOutcome | undefined;
