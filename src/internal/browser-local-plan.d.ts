import type { EventExtractionCapability } from "./event-extraction-capability.js";
type Path = readonly number[];
type Role = Readonly<{ path: Path; tag: string; id: string }>;
type Capability = "read" | "select" | "propose" | "focus";

type Envelope = Readonly<{
  extraction?: readonly EventExtractionCapability[];
  receiver: string;
  application: string;
  route: string;
  document: string;
}>;
export type BrowserLocalPlan = Envelope & (Readonly<{
  abi: 1;
  collection: Role & Readonly<{ member: Path }>;
  outputs: readonly (Role & Readonly<{ kind: "index" | "label" }>)[];
  definitions: readonly Readonly<{
    name: string;
    version: string;
    capabilities: readonly Capability[];
    bindings: readonly string[];
  }>[];
}> | Readonly<{
  abi: 2;
  graph?: import("./browser-executable-graph.js").BrowserExecutableGraph;
  query?: import("./browser-query-plan.js").BrowserQueryPlan;
  observations?: readonly Readonly<{
    name: string;
    initial: boolean;
    previous: boolean;
    source: Readonly<{ query: number }> | Readonly<{
      id: string; tag: string; namespace: "html" | "svg"; value: "text" | "none";
      operation: "frame" | "selection" | "opacity" | "scaleX";
    }>;
  }>[];
  assignment?: Readonly<{
    name: string;
    standing?: true;
    mode: "return" | "current" | "producer";
    inputs: readonly (readonly [string, number])[];
    result: import("./executable-result.js").ExecutableResultContract;
  }>;
  maintained: import("./browser-maintained-program.js").BrowserMaintainedProgram;
  definitions: readonly Readonly<{
    name: string;
    version: string;
    capabilities: readonly ("publish" | "focus")[];
    bindings: readonly string[];
    reads: readonly (readonly [string, number])[];
  }>[];
}>);

export function browserLocalPlan(input: unknown): BrowserLocalPlan;
export function browserLocalArgumentSignature(binding: string, name: string, extraction?: readonly EventExtractionCapability[]): string;

type MaintainedPlan = Extract<BrowserLocalPlan, { abi: 2 }>;
type Observation = NonNullable<MaintainedPlan["observations"]>[number];
type PresentationObservation = Observation & Readonly<{ source: Exclude<Observation["source"], { query: number }> }>;
export function browserStandingExecutableName(plan: BrowserLocalPlan | undefined): string | undefined;
export function isBrowserStandingPlan(plan: BrowserLocalPlan | undefined): boolean;
export function isBrowserPresentationPlan(plan: BrowserLocalPlan | undefined): plan is MaintainedPlan
  & Readonly<{ observations: readonly PresentationObservation[] }>;
