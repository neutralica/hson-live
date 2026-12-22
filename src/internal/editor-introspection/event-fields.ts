import { classify_event_packet_path } from "../event-packet-path.js";
import type { PartEvent } from "../part-events.js";
import type { HsonSourceRange } from "../hson-source-provenance/hson-source-provenance.js";
import type { PartSourceLocation } from "../hson-schema/part-source.js";

export type EventFieldSource = Readonly<{
  name: string;
  location: PartSourceLocation;
  accepts: (suffix: readonly (string | number)[]) => boolean;
}>;

/** Informational fields have explicit outward headers. Positional application
 * slots and Event locals have no such authored declaration. */
export function authored_outgoing_fields(event: PartEvent | undefined, text: string, map: (range: HsonSourceRange) => PartSourceLocation | undefined): readonly EventFieldSource[] {
  return event?.kind !== "informational" ? [] : event.args.flatMap(field => {
    const {index} = field.header;
    if (!text.startsWith(":" + field.name + ":", index)) return [];
    const location = map({start: index + 1, end: index + 1 + field.name.length});
    if (location?.precision !== "exact") return [];
    return [{name: field.name, location, accepts(suffix) {
      const proof = classify_event_packet_path([field], [field.name, ...suffix]);
      return proof.kind === "declared" || proof.kind === "open";
    }}];
  });
}

