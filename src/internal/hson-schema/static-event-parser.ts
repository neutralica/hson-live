import type { HsonTaggedTemplateSource } from "../embedded-hson/discover-hson-tagged-templates.js";
import { hson_tagged_escape_ranges, parse_hson_event_tagged_source } from "../embedded-hson/hson-tagged-source-admission.js";
import type { ReuseEventBody } from "../editor-introspection/event-body-cache.js";
import { parse_part_event } from "../part-events.js";

import { parse_named_document_event } from "../authored-events.js";

type EventDeclaration = ReturnType<typeof parse_named_document_event>;
export type StaticEventParse = Readonly<{ event: EventDeclaration }> | Readonly<{ error: unknown }>;

const eventReaders = {
  part: parse_part_event,
  document: parse_named_document_event,
  tagged: parse_hson_event_tagged_source,
};

export function static_event_parser(reuse?: ReuseEventBody<StaticEventParse>, readers = eventReaders) {
  const parse = (key: string, compute: () => EventDeclaration): EventDeclaration => {
    if (reuse === undefined) return compute();
    const result = reuse(key, () => {
      try { return { event: compute() }; }
      catch (error) { return { error }; }
    });
    if ("error" in result) throw result.error;
    return result.event;
  };
  return {
    part: (body: string) => parse("part\0" + body, () => readers.part(body)),
    document: (body: string) => parse("document\0" + body, () => readers.document(body)),
    tagged: (source: HsonTaggedTemplateSource, body: string, allowInformational = true) => {
      // Host escapes are validated per producer, before the shared body cache.
      const escapes = hson_tagged_escape_ranges(source);
      if (escapes.length) return readers.tagged(source, body, escapes, allowInformational);
      return parse((allowInformational ? "tag\0" : "tag-strict\0") + body,
        () => readers.tagged(source, body, escapes, allowInformational));
    },
  };
}
