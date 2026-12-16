import type { BrowserLocalPlan } from "../../../internal/browser-local-plan.js";
import type { BrowserOccurrenceReturn } from "../../../internal/browser-executable-graph.js";
import type { ClosedEventSpec } from "./events-core.js";

type OccurrencePlan = Extract<BrowserLocalPlan, { abi: 2 }>;

export function browserOccurrenceBinding(binding: string): string | undefined;
export function pinHostedOccurrences(plan: OccurrencePlan, specs: readonly ClosedEventSpec[]): void;
export function ownsHostedOccurrence(plan: OccurrencePlan, site: BrowserOccurrenceReturn, id: string): boolean;
export function knowsHostedOccurrence(plan: OccurrencePlan, id: string): boolean;
