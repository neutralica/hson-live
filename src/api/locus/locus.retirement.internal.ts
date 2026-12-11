import type { LiveMap, LiveMapStagedWriter } from "../../types/livemap.types.js";
import type { LiveMapAggregateCommit, LiveMapRetirementSelection } from "../livemap/livemap.library.js";

type RetirementMember = LiveMapRetirementSelection["libraries"][number] | LiveMapRetirementSelection["queries"][number];

export type LocusRetirement = Readonly<{
  retire(selection: LiveMapRetirementSelection,
    author?: (writer: LiveMapStagedWriter<LiveMap, void>) => void): Promise<LiveMapAggregateCommit>;
  /** Application-owned retention of an exact Library binding or Query lifetime. */
  retain(member: RetirementMember): () => void;
}>;

const ports = new WeakMap<object, LocusRetirement>();

export function register_locus_retirement_internal(locus: object, port: LocusRetirement): void {
  ports.set(locus, port);
}

export function locus_retirement_internal(locus: object): LocusRetirement {
  const port = ports.get(locus);
  if (port === undefined) throw new Error("Governed retirement requires its owning Locus.");
  return port;
}
