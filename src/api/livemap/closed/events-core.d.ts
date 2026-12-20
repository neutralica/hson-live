import type { OrderedProjectedValue } from "../../../core/ordered-projected-value.js";
import type { HsonNode } from "../../../core/types.js";
import type { ClosedEventSpec } from "./events-core.types.js";

export type { ClosedEventSpec } from "./events-core.types.js";

export function eventFingerprint(spec: ClosedEventSpec): string;
export function fromEventCarrier(value: OrderedProjectedValue): ClosedEventSpec;
type ClosedEventRecord = Readonly<{ spec: ClosedEventSpec; token: object | undefined; operand?: OrderedProjectedValue }>;
export function admitEventCut(specs: readonly ClosedEventSpec[], grant: Readonly<{ document: string; disclose: boolean;
  allowed?: readonly string[]; standingExecution?: string; browserLocal?: (spec: ClosedEventSpec) => boolean }>,
  root: HsonNode | undefined, generation: object, localIds?: readonly string[], continuing?: readonly ClosedEventRecord[]):
  Readonly<{ records: readonly ClosedEventRecord[]; generation: object }>;
