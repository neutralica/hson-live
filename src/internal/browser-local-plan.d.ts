import type { EventExtractionCapability } from "./event-extraction-capability.js";
import type { ExecutableSignature } from "./executable-signature.js";

export type BrowserLocalPlan = Readonly<{
  abi: 4;
  receiver: string;
  application: string;
  route: string;
  document: string;
  extraction?: readonly EventExtractionCapability[];
  graph?: import("./browser-executable-graph.js").BrowserExecutableGraph;
  query?: import("./browser-query-plan.js").BrowserQueryPlan;
  presentation?: "scalar";
  maintained?: import("./browser-maintained-program.js").BrowserMaintainedProgram;
  definitions: readonly Readonly<{
    name: string;
    version: string;
    signature?: ExecutableSignature;
    bindings: readonly string[];
  }>[];
}>;

export const BROWSER_LOCAL_PLAN_ABI: 4;
export function browserLocalPlan(input: unknown): BrowserLocalPlan;
export function browserLocalArgumentSignature(binding: string, name: string, extraction?: readonly EventExtractionCapability[],
  signature?: ExecutableSignature): string;

export function isBrowserStandingPlan(plan: BrowserLocalPlan | undefined): boolean;
