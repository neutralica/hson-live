import type { HsonTaggedTemplateSource } from "../embedded-hson/discover-hson-tagged-templates.js";
import { hson_tagged_escape_ranges, parse_hson_event_tagged_source } from "../embedded-hson/hson-tagged-source-admission.js";
import type { ReuseEventBody } from "../editor-introspection/event-body-cache.js";
import { parse_part_event, type PartEvent } from "../part-events.js";

import { parse_named_document_event } from "../authored-events.js";

type EventDeclaration = ReturnType<typeof parse_named_document_event>;
export type StaticEventParse = Readonly<{ event: EventDeclaration }> | Readonly<{ error: unknown }>;

export function static_event_parser(reuse?: ReuseEventBody<StaticEventParse>) {
  const parse = <T extends EventDeclaration>(key: string, compute: () => T, narrow: (event: EventDeclaration) => event is T): T => {
    if (reuse === undefined) return compute();
    const result = reuse(key, () => {
      try { return { event: compute() }; }
      catch (error) { return { error }; }
    });
    if ("error" in result) throw result.error;
    return narrow(result.event) ? result.event : compute();
  };
  return {
    part: (body: string) => parse("part\0" + body, () => parse_part_event(body),
      (event): event is PartEvent => event.kind !== "informational"),
    document: (body: string) => parse("document\0" + body, () => parse_named_document_event(body),
      (event): event is EventDeclaration => true),
    tagged: (source: HsonTaggedTemplateSource, body: string, allowInformational = true) => {
      // Host escapes are validated per producer, before the shared body cache.
      const escapes = hson_tagged_escape_ranges(source);
      if (escapes.length) return parse_hson_event_tagged_source(source, body, escapes, allowInformational);
      return parse((allowInformational ? "tag\0" : "tag-strict\0") + body,
        () => parse_hson_event_tagged_source(source, body, escapes, allowInformational),
        (event): event is EventDeclaration => true);
    },
  };
}
