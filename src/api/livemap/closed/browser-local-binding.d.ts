import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { ClosedEventSpec } from "./events-core.js";

type OccurrencePlan = Extract<BrowserLocalPlan, { abi: 2 }>;

export function authoredOccurrenceBinding(spec: ClosedEventSpec): string | undefined;
export function browserOccurrenceBinding(binding: string, portable?: boolean): string | undefined;
export function pinHostedOccurrences(plan: OccurrencePlan, specs: readonly ClosedEventSpec[]): void;
export function selectHostedOccurrences(plan: OccurrencePlan, specs: readonly ClosedEventSpec[]): ReadonlyMap<string, string>;
