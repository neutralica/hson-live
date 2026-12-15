import type { LiveHostApplication } from "../../../types/livehost.types.js";
import type { NodeApplicationHostOptions } from "./livehost.node-application-host.js";
import type { BrowserLocalPlan } from "../../locus/closed/closed-publication.types.js";
import type { HostedReceiver, InstalledHostedGeneration } from "./livehost.node-hosted-generation.js";

export type HostedRouteApproval = Readonly<{
  path: string;
  document: string;
  events: "withheld" | "authorized";
  evidence: string | null;
  execution?: Readonly<{ plan: string; asset: string }>;
}>;
export type InstalledRouteApproval = HostedRouteApproval
  & Readonly<{ browserLocal?: Readonly<{ plan: BrowserLocalPlan; receiver: HostedReceiver }> }>;
export const hosted_release_approval = new WeakMap<NodeApplicationHostOptions, Readonly<{
  installed: InstalledHostedGeneration;
  id: string;
  approvals: ReadonlyMap<LiveHostApplication, readonly InstalledRouteApproval[]>;
}>>();
