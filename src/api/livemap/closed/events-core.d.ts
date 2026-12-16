import type { OrderedProjectedValue } from "../../../core/ordered-projected-value.js";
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
