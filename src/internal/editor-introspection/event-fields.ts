import type { PartEvent } from "../part-events.js";
import type { HsonSourceRange } from "../hson-source-provenance/hson-source-provenance.js";
import type { PartSourceLocation } from "../hson-schema/part-source.js";

/** Informational fields have explicit outward headers. Positional application
 * slots and Event locals have no such authored declaration. */
export function authored_outgoing_fields(event: PartEvent | undefined, text: string, map: (range: HsonSourceRange) => PartSourceLocation | undefined) {
  return event?.kind !== "informational" ? [] : event.args.flatMap(field => {
    const {index} = field.header;
    if (!text.startsWith(":" + field.name + ":", index)) return [];
    const location = map({start: index + 1, end: index + 1 + field.name.length});
    return location?.precision === "exact" ? [{name: field.name, location}] : [];
  });
}

