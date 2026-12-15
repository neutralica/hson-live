import type { EventExtractionCapability } from "./event-extraction-capability.js";
type Path = readonly number[];
type Role = Readonly<{ path: Path; tag: string; id: string }>;
type Capability = "read" | "select" | "propose" | "focus";

export type BrowserLocalPlan = Readonly<{
  abi: 1;
  extraction?: readonly EventExtractionCapability[];
  receiver: string;
  application: string;
  route: string;
  document: string;
  collection: Role & Readonly<{ member: Path }>;
  outputs: readonly (Role & Readonly<{ kind: "index" | "label" }>)[];
  definitions: readonly Readonly<{
    name: string;
    version: string;
    capabilities: readonly Capability[];
    bindings: readonly string[];
  }>[];
}>;

export function browserLocalPlan(input: unknown): BrowserLocalPlan;
export function browserLocalArgumentSignature(binding: string, name: string, extraction?: readonly EventExtractionCapability[]): string;
