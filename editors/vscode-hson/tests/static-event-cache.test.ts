import assert from "node:assert/strict";
import { test } from "node:test";
import { parse_named_document_event } from "../../../src/internal/authored-events.js";
import { EventBodyCache } from "../../../src/internal/editor-introspection/event-body-cache.js";
import { discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { parse_hson_event_tagged_source } from "../../../src/internal/embedded-hson/hson-tagged-source-admission.js";
import { static_event_parser, type StaticEventParse } from "../../../src/internal/hson-schema/static-event-parser.js";
import { parse_part_event } from "../../../src/internal/part-events.js";

test("static Event cache reuses the body under each policy and validates each host", () => {
  const info = '<hson:event on:click :title:str="ok">';
  const action = "<hson:event on:click {local:save()}>";
  const cache = new EventBodyCache<StaticEventParse>();
  const calls = { part: 0, document: 0, tagged: 0 };
  const readers: NonNullable<Parameters<typeof static_event_parser>[1]> = {
    part(...args) { calls.part++; return parse_part_event(...args); },
    document(...args) { calls.document++; return parse_named_document_event(...args); },
    tagged(...args) { calls.tagged++; return parse_hson_event_tagged_source(...args); },
  };
  const at = (body: string, prefix = "") => {
    const text = 'import { Hson } from "hson-live";\n' + prefix + "Hson.event`" + body + "`;";
    const { sources } = discover_hson_tagged_templates("/workspace/event.ts", text);
    assert.equal(sources.length, 1);
    return sources[0]!;
  };
  const first = at(info);
  const moved = at(info, "// moved\r\n");
  const read = (site: typeof first) => cache.scan(reuse => {
    const parse = static_event_parser(reuse, readers);
    for (let repeat = 0; repeat < 2; repeat++) {
      assert.equal(parse.part(info).kind, "informational");
      assert.equal(parse.part(action).kind, "browser");
      assert.equal(parse.document(info).kind, "informational");
      assert.equal(parse.document(action).kind, "browser");
      assert.equal(parse.tagged(site, info).kind, "informational");
      assert.throws(() => parse.tagged(site, info, false), { code: "HSON_EVENT_DECLARATION_INVALID" });
    }
  });
  read(first);
  assert.deepEqual(calls, { part: 2, document: 2, tagged: 2 });
  read(moved);
  assert.deepEqual(calls, { part: 2, document: 2, tagged: 2 });

  const changed = info.replace('"ok"', '"updated"');
  const badEscapeBody = info.replace('"ok"', String.raw`"\x"`);
  const escaped = at(badEscapeBody);
  cache.scan(reuse => {
    const parse = static_event_parser(reuse, readers);
    for (let repeat = 0; repeat < 2; repeat++) {
      assert.equal(parse.part(changed).kind, "informational");
      assert.equal(parse.tagged(at(changed), changed).kind, "informational");
      assert.throws(() => parse.tagged(escaped, badEscapeBody), { code: "HSON_TAGGED_TEMPLATE_REQUIRED" });
    }
  });
  assert.deepEqual(calls, { part: 3, document: 2, tagged: 5 });
  read(first); // The previous scan no longer retained the original bodies.
  assert.deepEqual(calls, { part: 5, document: 4, tagged: 7 });
});
