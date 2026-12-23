import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap, hsonTransform, read_transform_error_details } from "../src/index.js";
import { hson_schema_digest } from "../src/api/schema/hson-schema.js";
import { observe_authored_event, tokenize_maintained_choice } from "../src/api/transform/parsers/tokenize-hson.js";
import { parse_authored_event, parse_named_document_event } from "../src/internal/authored-events.js";
import { observe_authored_query } from "../src/internal/authored-queries.js";
import { read_executable_application } from "../src/internal/executable-application.js";
import { qualify_executable_application } from "../src/internal/executable-signature.js";
import { recognize_hson_declaration } from "../src/internal/hson-declarative.js";
import { read_schema_source } from "../src/internal/hson-schema/authored/source-reader.js";
import { choose_maintained_value, read_maintained_choice } from "../src/internal/maintained-choice.js";

function literal<T>(tag: (source: TemplateStringsArray) => T, source: string): T {
  const raw = Object.freeze([source]);
  const strings = Object.freeze(Object.assign([source], { raw }));
  return tag(strings);
}

const part = (source: string) => literal(Hson.part, source);
const schema = (members: string) => literal(Hson.schema, "<hson:schema:data <root <" + members + ">>>");
const eventSource = (body: string) => "<hson:event on:click " + body + ">";
const event = (body: string) => literal(Hson.event, eventSource(body));
const page = (p: ReturnType<typeof Hson.part>, json: Record<string, string | number> = {}) => hsonLiveMap.create({
  ...(p.events?.red ? {} : { red: { json } }),
  ui: { parts: { p } },
  page: { document: "<main <hson-part lib:at=ui/p/>/>" },
}).doc.must("page").hson();

const stringRead = '?{red «value» OR "128"}';
const numberRead = "?{red «value» OR 128}";
const encoded = (value: string) => JSON.stringify(value).slice(1, -1);

test("contentless Schema clauses keep ordered names, header associations and portable identity", () => {
  const gaps = [" ", "\t", "\n", "\r", "\r\n", "//x\n", "//x\r", "//x\r\n"];
  const implicit = schema("any <any> 'x' <number int min=0>");
  const digest = hson_schema_digest(implicit);
  for (const left of gaps) for (const right of gaps) {
    const marked = schema("any" + left + "<any ..>" + right + "'x' <number int min=0 ..>");
    assert.equal(marked.toHson(), implicit.toHson());
    assert.equal(hson_schema_digest(marked), digest);
    assert.ok(event("{host:GO()}" + left + ".." + right + "fail {local:SHOW()}"));
  }
  assert.equal(hson_schema_digest(Hson.schema.fromHson(implicit.toHson())), digest);
  assert.notEqual(hson_schema_digest(schema("'a' <number> 'b' <string>")), hson_schema_digest(schema("'b' <string> 'a' <number>")));
  const source = "<hson:schema:data <root <any <any ..> 'any' <string ..>>>>";
  const terminators: string[] = [];
  const read = read_schema_source(source, "data", { span(role, range) {
    if (role === "terminator") terminators.push(source.slice(range.start, range.end));
  } });
  assert.deepEqual(terminators, ["..", ".."]);
  const group = read.root.body;
  assert.equal(group?.kind, "members");
  const members = group?.kind === "members" ? group.entries[0]?.body : undefined;
  assert.equal(members?.kind, "operation");
  if (members?.kind !== "operation" || members.body?.kind !== "members") assert.fail("Missing Schema object clauses.");
  const [wildcard, member] = members.body.entries;
  assert.ok(wildcard && member);
  assert.equal(Object.hasOwn(wildcard, "body"), true);
  assert.equal(source.slice(read.rangeOf(wildcard)!.start, read.rangeOf(wildcard)!.end), "any <any ..>");
  assert.equal(member.kind, "name");
  assert.equal(source.slice(read.nameRangeOf(member)!.start, read.nameRangeOf(member)!.end), "'any'");
  assert.equal(member.body?.kind, "operation");
  assert.equal(Object.hasOwn(member.body!, "body"), false);
});

test("contentless framing does not supply required operands or alter ordinary syntax", () => {
  for (const bad of ["..>", " ...>", " ..x>", " ..'x'>", " . .>", " .. ..>", " ../>", " ..0>", " .5>", " …>", ' min= ..>']) {
    assert.throws(() => literal(Hson.schema, "<hson:schema:data <root <number" + bad + ">>"), bad);
  }
  for (const bad of ["..", "any .. x <string>", "'x' optional ..", "any <number> ..", "'x' <exact ..>"]) {
    assert.throws(() => schema(bad), bad);
  }
  assert.throws(() => Hson.schema`<hson:schema:data <def:A  root ^{A}>>`);
  assert.throws(() => Hson.schema`<hson:schema:data <root <string ..`, /Missing >/);
  for (const [source, message] of [
    ["<hson:query ..>", /requires a result/],
    ["<hson:query num:n=?{red} ..>", /requires a result/],
    ["<hson:query <pick ..>>", /requires an array iterator/],
    ["<hson:query arr:items=?{red} <pick for:item=^{items} ..>>", /requires a predicate/],
  ] as const) {
    assert.throws(() => literal(Hson.query, source), message);
    const [marker] = observe_authored_query(source, "construct").filter(span => span.role === "terminator");
    assert.equal(source.slice(marker?.start, marker?.end), "..");
  }
  assert.throws(() => Hson.data.parse("<name ..>"));
  assert.throws(() => Hson.data.parse('<name "body" ..>'));
  assert.throws(() => Hson.document`<div .. />`);
  assert.throws(() => Hson.part`<div hson:part .. />`);
  for (const selector of ["lib:at=..", "lib:at=ui/..", "lib:at=../card", "lib=.."]) {
    assert.throws(() => literal(Hson.document, "<hson-part " + selector + "/>"), /Invalid bare/);
  }
  assert.throws(() => Hson.document`<hson-part lib:at=".."/>`, /written bare/);
  assert.deepEqual(Hson.data.parse('<alpha.. 1 \'..\' "..">').materialize(), {"alpha..": 1, "..": ".."});
  assert.equal(Hson.data.parse('<name "Bob">').toHson(), Hson.data.parse("<'name' \"Bob\">").toHson());
  assert.deepEqual(Hson.data.parse("<'first name' \"Bob\">").materialize(), { "first name": "Bob" });
  assert.equal(recognize_hson_declaration("<'hson:event' 1>").kind, "ordinary");
  assert.throws(() => literal(Hson.event, "<'hson:event' on:click preventDefault>"));
  assert.throws(() => schema("name <string>"), /Unsupported Data Schema operation/);
  assert.throws(() => schema("'x' <string> 'x\\u002e' <string> 'x.' <string>"), /duplicat/i);
  assert.throws(() => Hson.schema`<hson:schema:data <def:x.y <string> root ^{x.y}>>`, /governed/);
  assert.equal(part("<'div' hson:part/>").document, "<div hson:part/>");
  assert.equal(Hson.document`<'hson-part' lib:at=ui/p/>`, '<hson-part lib:at=ui/p/>');
  const authored = Hson.document`<'first name'/>`;
  assert.equal(authored, "<'first name'/>");
  assert.throws(() => hsonTransform.fromHson(authored).toHtml().serialize(), /XML name/);
});

test("Event termination preserves primary order and quoted outcomes keep their existing operation", () => {
  const plain = event('{host:GO(1)} :x:num=2 unk {local:SHOW()}');
  const marked = event('{host:GO(1)} :x:num=2 .. \'unk\' {local:SHOW()}');
  const before = parse_authored_event(plain);
  const after = parse_authored_event(marked);
  assert.deepEqual(after.steps.map(step => step.step), before.steps.map(step => step.step));
  assert.deepEqual(after.args.map(arg => arg.operand), before.args.map(arg => arg.operand));
  assert.deepEqual(after.outcomes.map(outcome => [outcome.name, outcome.key]), [["unk", "SHOW"]]);
  const observation = observe_authored_event(marked);
  assert.deepEqual(observation.outcomeNames.map(({start, end, name, quoted}) => [marked.slice(start, end), name, quoted]), [["'unk'", "unk", true]]);
  assert.deepEqual(observation.spans.filter(span => span.role === "terminator").map(span => marked.slice(span.start, span.end)), [".."]);
  const informational = event("preventDefault ..");
  assert.equal(parse_named_document_event(informational).kind, "informational");
  assert.throws(() => parse_authored_event(informational), /meaningful operation/);
  for (const source of ["preventDefault .. ok {local:SHOW()}", '{host:GO()} unk ..', '{local:GO()} unk {local:SHOW()}',
    '{host:GO()} ok {local:SHOW()} ..', 'preventDefault .. ..', 'preventDefault .. :v:num=2', ":value:str= .."]) {
    assert.throws(() => event(source), source);
  }
  const invalid = eventSource("{host:GO()} .. unk .. fail {local:F()}");
  const facts = observe_authored_event(invalid);
  assert.deepEqual(facts.outcomes, ["unk", "fail"]);
  assert.equal(facts.close, invalid.length - 1);
  assert.throws(() => literal(Hson.event, invalid), /braced local Action/);
  assert.ok(Hson.part`<button hson:part event:click={<hson:event on:click preventDefault ..>}/>`.events?.click);
});

test("enclosing presentation quotes retain complete embedded grammar and exact types", () => {
  const refs: readonly (readonly [string, string | number])[] = [
    [stringRead, "128"], [numberRead, 128],
    ['?{red «value» OR ?{red «other» OR "a\\"b"}}', 'a"b'],
    ['?{red «"x»}."» OR "a>//}»<"}', "a>//}»<"],
    ['?{red «value» // } "\r\n OR "ok"}', "ok"],
    ['?{red «value» OR "a\\nb"}', "a\nb"],
  ];
  for (const [ref, expected] of refs) {
    const choice = read_maintained_choice(ref, 0)!;
    assert.equal(choice.end, ref.length);
    assert.equal(choose_maintained_value(choice, () => undefined), expected);
    for (const value of [null, false, 0, -0, ""]) assert.equal(choose_maintained_value(choice, () => value), value);
    const bareQuotes = part('<div title="X' + ref + '" hson:part <code "X' + ref + '"/>/>');
    const outerEscaped = part('<div title="X' + encoded(ref.replace(/\r\n/g, "\n")) + '" hson:part <code "X' + encoded(ref.replace(/\r\n/g, "\n")) + '"/>/>');
    assert.equal(bareQuotes.document, outerEscaped.document);
    assert.equal(part(bareQuotes.document).document, bareQuotes.document);
    assert.match(page(bareQuotes), /title=/);
    assert.ok(page(bareQuotes).includes('title=' + JSON.stringify("X" + expected)), page(bareQuotes));
  }
  const deck = part('<section hson:part --red=' + stringRead
    + ' <input event:red={<hson:event on:input :value:str=^{input.target.value}>}/> <code "rgb(' + stringRead + ')"/>/>');
  assert.deepEqual(Object.keys(deck.events ?? {}), ["red"]);
  assert.match(page(deck), /rgb\(128\)/);
  const keys = part('<div hson:part obj:row=?{red} "^{row."0"}?{red «"0"» OR "none"}"/>');
  assert.match(page(keys, {"0":45}), /4545/);
  assert.equal(read_maintained_choice('?{red «"0"»}', 0)?.path[0], "0");
  assert.equal(read_maintained_choice('?{red «0»}', 0)?.path[0], 0);
  assert.match(page(part('<div hson:part "' + stringRead + stringRead + '"/>')), /128128/);
  assert.throws(() => part('<div hson:part style="color:?{red OR \\"blue\\"}"/>'), /style/);
  assert.throws(() => part('<div hson:part <script "?{red OR \\"script\\"}"/>/>'), /script/);
  assert.throws(() => part('<div hson:part onclick="?{red OR \\"x\\"}"/>'), /event-handler/);
  assert.throws(() => part('<div hson:part --x="a" --x="b"/>'), /duplicate/i);
  assert.throws(() => page(part('<div hson:part "?{missing OR 128}"/>')), /Unknown maintained/);
  assert.throws(() => page(part('<div hson:part "?{red OR <x "s">}"/>'), {x:0}), /primitive/);
  assert.throws(() => part('<div hson:part "X?{local:F(3) OR 0}"/>'));
  assert.ok(part('<div hson:part num:n=?{local:F("a>b") OR 0} "^{n}"/>'));
  assert.deepEqual(Hson.data.parse('<d "?{red OR \\"128\\"}">').materialize(), {d: '?{red OR "128"}'});
  assert.equal(Hson.document`<div title="?{red OR \"128\"}"/>`, '<div title="?{red OR \\"128\\"}"/>');
  assert.throws(() => literal(Hson.document, '<code "rgb(?{red «value» OR "128"})"/>'));
});

test("HTML, SVG, CSS and connector attributes keep maintained reads across host slots", () => {
  const suffix = "!";
  const p = Hson.part`<div hson:part title="?{red «value» OR 128}${suffix}" --x="?{red «value» OR "128"}${suffix}"
    <svg viewBox="0 0 ${""}?{red «value» OR "128"} 8"/>
    "?{red «value» OR "128"}${suffix}"
  />`;
  const rendered = page(p, { value: 7 });
  for (const expected of ['title="7!"', "'--x' \"7!\"", 'viewBox="0 0 7 8"', '"7!"']) assert.ok(rendered.includes(expected), rendered);
  const dataFirst = Hson.part`<div hson:part title="${suffix}?{red «value» OR "128"}"/>`;
  assert.match(page(dataFirst, {value:7}), /title="!7"/);
  const split = Hson.part`<div hson:part "?{re${""}d «value»}" "${numberRead}" "?{red OR 12${8}}" "?${"{"}red}"/>`;
  const splitPage = page(split, {value:7});
  for (const value of [numberRead, "?{red «value»}", "?{red OR 128}", "?{red}"]) assert.ok(splitPage.includes(value), splitPage);
  assert.throws(() => Hson.part`<div title="?{red OR "x${suffix}"}" hson:part/>`);
  const receiver = Hson.part`<span hson:part str:value=%{value} "^{value}"/>`;
  const sender = Hson.part`<div hson:part <hson-part lib:at=ui/receiver :value:str="rgb(?{red «value» OR "128"})"/>/>`;
  const map = hsonLiveMap.create({ red: {json: {}}, ui: {parts: {receiver, sender}},
    page: { document: "<main <hson-part lib:at=ui/sender/>/>" } });
  assert.match(map.doc.must("page").hson(), /rgb\(128\)/);
});

test("heterogeneous choices check the selected value and roll back failed updates", () => {
  for (const mode of ["query", "direct", "local", "schema"]) {
    const selected = mode === "local" ? Hson.query`<hson:query num:x=?{red «value» OR "128"} ^{x}>`
      : Hson.query`<hson:query ?{red «value» OR "128"}>`;
    const out = {hson: mode === "direct" ? "<v " + stringRead + ">" : "<v ?{q/one}>",
      ...(mode === "schema" ? {schema: schema("'v' <number>")} : {})};
    const map = hsonLiveMap.create({red:{json:{value:7}}, ...(mode === "direct" ? {} : {q:{queries:{one:selected}}}), out});
    const read = () => {
      const snapshot = map.data.must("out").snap();
      assert.ok(snapshot !== null && typeof snapshot === "object" && "v" in snapshot);
      return snapshot.v;
    };
    const remove = () => map.data.must("red").at(["value"]).delete();
    assert.equal(read(), 7);
    if (mode === "local" || mode === "schema") {
      assert.throws(remove, mode === "local" ? /requires num/ : /Schema validation/);
      assert.equal(read(), 7);
      assert.equal(map.data.must("red").snap().value, 7);
      assert.equal(map.rev, 0);
    } else {
      remove();
      assert.equal(read(), "128");
      assert.equal(map.rev, 1);
    }
  }
  const numeric = part('<div hson:part num:n=' + stringRead + ' "^{n}"/>');
  assert.match(page(numeric, {value:7}), /"7"/);
  assert.throws(() => page(numeric), /satisfy num/);
  const signature = {parameters:[], result:"num", successive:false} as const;
  assert.throws(() => qualify_executable_application(read_executable_application('?{local:F() OR "128"}')!, signature), /return type/);
  qualify_executable_application(read_executable_application("?{local:F() OR 128}")!, signature);
});

test("multiline attributes preserve value whitespace and physical Event positions", () => {
  const style = "\n  display: grid;\n  gap: 1rem;\n  background: var(--accent);\n";
  const document = (source: string) => literal(Hson.document, source);
  assert.equal(document('<div style="' + style + '"/>'), '<div style=' + JSON.stringify(style) + '/>');
  for (const [physical, normalized] of [["\n", "\n"], ["\r", "\n"], ["\r\n", "\n"], ["\t", "\t"]] as const) {
    const source = '<svg title="  a' + physical + ' \t  b  " viewBox="0' + physical + ' 0 12 16"/>';
    const canonical = document(source);
    assert.equal(canonical, '<svg title=' + JSON.stringify("  a" + normalized + " \t  b  ")
      + ' viewBox=' + JSON.stringify("0" + normalized + " 0 12 16") + '/>');
    assert.equal(document(canonical), canonical);
    const text = event(':v:str="😀' + physical + '^{binding}" {local:F()}');
    const argument = parse_authored_event(text).args[0]!;
    assert.equal(argument.operand.kind, "interpolation");
    if (argument.operand.kind !== "interpolation") assert.fail("Expected a quoted Event interpolation.");
    const [site] = argument.operand.sites;
    assert.equal(site?.start.index, text.indexOf("^{binding}"));
    assert.equal(site?.start.line, physical === "\t" ? 1 : 2);
    assert.equal(site?.start.col, physical === "\t" ? text.indexOf("^{binding}") + 1 : 1);
  }
  const escaped = Hson.document`<div title=" a\r\n  b\t "/>`;
  assert.equal(escaped, '<div title=" a\\r\\n  b\\t "/>');
  assert.throws(() => document('<div title="a\r\n\u0001"/>'), error => {
    const failure = read_transform_error_details(error);
    return failure?.code === "HSON_STRING_CONTROL_UNESCAPED" && failure.source?.line === 2 && failure.source.column === 1;
  });
  assert.throws(() => document('<div title="a\\\nb"/>'), /escape/);
  assert.throws(() => document("<'bad\nname'/>"), /control/);
  assert.throws(() => event(':v:num="1\n" {local:F()}'), /literals and typed references bare/);
  assert.throws(() => event('throttle="10\n" {local:F()}'), /milliseconds/);
  assert.throws(() => literal(Hson.schema, '<hson:schema:data <root <number min="0\n">>>'), /numeric|number|finite/);
  const quotedForm = '<hson:event on:formdata :v:str="^{formdata:get("x>y")}" ..>';
  const observedForm = observe_authored_event(quotedForm);
  assert.equal(quotedForm.slice(observedForm.quotedOperands[0]!.embedded[0]!.start,
    observedForm.quotedOperands[0]!.embedded[0]!.end), '^{formdata:get("x>y")}');
  assert.throws(() => literal(Hson.event, quotedForm), /bare whole operands/);
  const form = Hson.event`<hson:event on:formdata :v:str=^{formdata:get("x>y")} ..>`;
  const captured = parse_named_document_event(form).args[0]!.operand;
  assert.equal(captured.kind, "native");
  if (captured.kind !== "native") assert.fail("Expected FormData operation.");
  assert.equal(form.slice(captured.site.start.index, captured.site.end.index), '^{formdata:get("x>y")}');
});

test("incomplete choices retain reached branches and marks without fabricated closers", () => {
  const facts: [string, number, number][] = [];
  assert.throws(() => tokenize_maintained_choice('?{red OR ?{blue OR "hi"}', 0, (...args) => facts.push(args)));
  assert.deepEqual(facts, [["open",0,0], ["operator",0,6], ["open",9,9], ["operator",9,16], ["close",9,23]]);
  const source = "<hson:event on:click preventDefault ..>";
  for (let end = 0; end <= source.length; end++) {
    const facts = observe_authored_event(source.slice(0, end));
    assert.equal(facts.spans.some(span => span.role === "terminator"), end >= source.length - 1);
    assert.equal(facts.close === undefined, end < source.length);
  }
});

test("Event observers retain independent suffixes across multiline Boolean errors", async () => {
  const { complete_authored_event } = await import("../src/internal/editor-introspection/event-completion.js");
  const broken = '<hson:event on:key:up :bad:bool="tr\r\n';
  const source = broken + ' :native:bool=^{key.repeat} once\r\n :note:data=^{row."unfinished';
  assert.throws(() => parse_authored_event(source), {code:"HSON_EVENT_DECLARATION_INVALID"});
  const spans = observe_authored_event(source).spans;
  assert.deepEqual(spans.filter(span => span.role === "nativeProperty" || span.role === "option")
    .map(span => source.slice(span.start, span.end)), ["repeat", "once"]);
  const quoted = broken + ' // keep "quoted"\r\n :native:bool=^{key.repeat} {local:RUN()}>';
  assert.ok(complete_authored_event(quoted, quoted.indexOf("repeat") + 2).some(edit => edit.candidate.label === "key.repeat"));
  const ambiguous = broken + ' :native:bool=^{key.repeat} window>">';
  assert.throws(() => parse_authored_event(ambiguous), {code:"HSON_EVENT_DECLARATION_INVALID"});
  assert.ok(!observe_authored_event(ambiguous).spans.some(span => span.role === "nativeProperty"));
  const closed = '<hson:event on:click preventDefault >';
  assert.ok(complete_authored_event(closed, closed.indexOf(">")).some(edit => edit.candidate.insertText === ".."));
  const pending = '<hson:event on:click :v:str= >';
  assert.ok(!complete_authored_event(pending, pending.indexOf(">")).some(edit => edit.candidate.label === ".."));
  const outcome = event("{host:GO()} .. 'unk' {local:F()}");
  assert.equal(complete_authored_event(outcome, outcome.indexOf("unk") + 3).find(edit => edit.candidate.label === "unk")?.candidate.insertText, "unk");
});

test("decoded comment breaks keep their existing operand extent", () => {
  const p = part('<div hson:part "X?{red «missing» // note\\n OR 1}\n OR 2}Y"/>');
  assert.match(page(p), /X1[\s\S]*OR 2}Y/);
});

test("a nested choice remains within its interrupted outer expression", () => {
  const empty = "";
  const p = Hson.part`<div hson:part
    title="?{red «value» OR ?{red «other» OR 3}${empty}}"
    "?{red «value» OR ?{red «other» OR 3}${empty}}"
  />`;
  const output = page(p, {value: 97, other: 42});
  assert.equal(output.split("?{red «value» OR ?{red «other» OR 3}}").length - 1, 2);
  const missing = Hson.part`<div hson:part "?{red ${empty}" "^{missing${empty}"/>`;
  assert.ok(missing.document.includes("\\u003f"));
  assert.ok(missing.document.includes("\\u005e"));
  const interior = Hson.part`<div hson:part
    title="?{red «value» OR ${"bad"}?{red «other» OR 3}}"
    "?{red «value» OR ${"bad"}?{red «other» OR 3}}"
  />`;
  assert.equal(page(interior, {value: 97, other: 42}).split("?{red «value» OR bad?{red «other» OR 3}}").length - 1, 2);
  const adjacent = Hson.part`<div hson:part title="?{red «value» OR ?{red «other» OR 3}}${empty}"/>`;
  assert.match(page(adjacent, {value: 97, other: 42}), /title="97"/);
});

test("reader observations retain only grammatical terminators and bounded quotes", () => {
  for (const item of ["throttle=", "debounce", "when", "on=", ":x:data={}", ":x:str=garbage", "num:x={2}", 'str:x="abc\\q"']) {
    const source = "<hson:event on:click " + item + " ";
    assert.ok(!observe_authored_event(source + "..>").spans.some(span => span.role === "terminator"), item);
  }
  for (const source of ["<hson:query arr:x=^{unbound} ..>", "<hson:query num:x=?{red} num:x=?{red} ..>",
    "<hson:query arr:x=?{red} <pick for:row=^{unbound} ..>>"]) {
    assert.ok(observe_authored_query(source, "construct").some(span => span.role === "terminator"), source);
    assert.throws(() => literal(Hson.query, source));
  }
  const badIterator = "<hson:query arr:x=?{red} <pick bad=^{unbound} ..>>";
  assert.ok(!observe_authored_query(badIterator, "construct").some(span => span.role === "terminator"));
  for (const source of ['<hson:event on:click :x:str="^{row."x', '<hson:event on:formdata :x:str="^{formdata:get("k']) {
    const observation = observe_authored_event(source);
    assert.equal(observation.close, undefined);
    const quote = observation.quotedOperands[0]!;
    assert.equal(quote.end, source.length);
    assert.ok(quote.embedded.length > 0 && quote.embedded.every(range => range.start >= quote.start && range.end <= quote.end));
  }
});

test("a malformed governed operand cannot create flags or text", () => {
  for (const late of ['<div title="?{red BAD" hson:part/>', '<div title="?{red BAD" abc hson:part "}" />']) {
    assert.throws(() => literal(Hson.document, late));
  }
  assert.ok(literal(Hson.document, '<div title="?{red BAD" abc "}" />'));
  for (const invalid of ['?{red BAD "abc"}', '?{red OR false x "abc"}', '?{«"bad"» OR "abc"}']) {
    const source = '<div hson:part title="' + invalid + '" <x/>/>';
    assert.throws(() => literal(Hson.document, source));
    assert.throws(() => part(source));
  }
});
