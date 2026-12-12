import type { LiveHostApplication } from "../../../types/livehost.types.js";
import type { NodeApplicationHostOptions } from "./livehost.node-application-host.js";
import type { InstalledHostedGeneration } from "./livehost.node-hosted-generation.js";

export type HostedRouteApproval = Readonly<{
  path: string;
  document: string;
  events: "withheld" | "authorized";
  evidence: string | null;
}>;
export const hosted_release_approval = new WeakMap<NodeApplicationHostOptions, Readonly<{
  installed: InstalledHostedGeneration;
  id: string;
  approvals: ReadonlyMap<LiveHostApplication, readonly HostedRouteApproval[]>;
}>>();
