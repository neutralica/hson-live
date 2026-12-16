import type { OrderedProjectedValue } from "../../../core/ordered-projected-value.js";
import type { HsonNode } from "../../../core/types.js";
import type { InteractionListener, InteractionSubject } from "../../../types/interaction.descriptor.types.js";

/** Closed Event operands carry their exact Data encoding. */
export type ClosedEventSpec = Readonly<{
  id: string;
  subject: InteractionSubject;
  listener: InteractionListener;
  kind: "locus" | "browser";
  key: string;
  payload?: string;
  args?: string;
  eventArgs?: string;
  eventOutcomes?: string;
}>;

export function eventFingerprint(spec: ClosedEventSpec): string;
export function fromEventCarrier(value: OrderedProjectedValue): ClosedEventSpec;
type ClosedEventRecord = Readonly<{ spec: ClosedEventSpec; token: object | undefined; operand?: OrderedProjectedValue }>;
export function admitEventCut(specs: readonly ClosedEventSpec[], grant: Readonly<{ document: string; disclose: boolean;
  allowed?: readonly string[]; standingExecution?: string; browserLocal?: (spec: ClosedEventSpec) => boolean }>,
  root: HsonNode | undefined, generation: object, localIds?: readonly string[], continuing?: readonly ClosedEventRecord[]):
  Readonly<{ records: readonly ClosedEventRecord[]; generation: object }>;
