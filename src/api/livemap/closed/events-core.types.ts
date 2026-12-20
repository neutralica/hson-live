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
