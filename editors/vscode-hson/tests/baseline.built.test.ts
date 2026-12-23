import { test } from "node:test";
import assert from "node:assert/strict";
import { join, resolve } from "node:path";
import { readFileSync } from "node:fs";
import { hson_highlights, load_hson_grammar, hsonTokenScopes } from "../src/highlighting.js";
import { produce_document_diagnostics } from "../src/document-diagnostics.js";
import { start_diagnostics, type DiagnosticDocument, type DiagnosticHost } from "../src/diagnostics.js";
import { Hson } from "../../../src/hson-authoring.js";
import {
  HSON_LIBRARY_SEPARATOR_COLOR_ID,
  hson_identity_marker_parts,
  hson_identity_presentation,
  hson_library_separator_parts,
  hsonIdentityMarkers,
} from "../src/authoring-marker.js";
import { markdown_hson_fence_marker_parts } from "../src/markdown-fence-marker.js";
import { HSON_APPEARANCE } from "../src/appearance.js";
import { hson_event_host_fixture } from "../../../tests/fixtures/hson-event-host.mjs";

function local_hson_schema_diagnostics(fileName: string, text: string) {
  return produce_document_diagnostics({ fileName, text, languageId: /\.tsx$/.test(fileName) ? "typescriptreact" : "typescript" })
    .filter(item => item.source === "Hson Schema");
}

async function run(): Promise<void> {
  const grammar = await load_hson_grammar(resolve(__dirname, ".."));
  let checks = 0;
  const check = (name: string, body: () => void) => { body(); console.log(`ok ${++checks} - ${name}`); };
  const source = (body: string, imported = "Hson", tag = "Hson", pkg = "hson-live/hson") => `import { ${imported} } from "${pkg}";\nconst source = ${tag}.canonical\`${body}\`;`;
  const tokens = (text: string, fileName = "/workspace/baseline.ts") => hson_highlights(grammar, fileName, text);
  check("complete Part diagnostics use the runtime inline Event grammar and host ranges", () => {
    const prefix = 'import { Hson as Alias } from "hson-live";\r\nconst component = Alias.part`';
    const part = "<hson:part:button str:label=%{label}\r\n event:go={<hson:event on:click str:argument_label=^{label} num:argument_x=^{click.clientX} {local:GO(<'label' ^{argument_label} 'x' ^{argument_x}>)}>} \"^{label}\"/>";
    const issues = (text: string) => produce_document_diagnostics({ fileName: "/workspace/complete.ts", languageId: "typescript", text });
    assert.deepEqual(issues(prefix + part + "`;"), []);
    const invalid = prefix + part.replace("click.clientX", "click.noSuchField") + "`;";
    const [diagnostic] = issues(invalid);
    assert.equal(diagnostic?.code, "HSON_EVENT_REFERENCE_INVALID");
    assert.equal(invalid.slice(diagnostic?.range.start, diagnostic?.range.end), "^{click.noSuchField}");
    const duplicate = prefix + "<hson:part:main <button event:go={<hson:event on:click {local:GO()}>}/><button event:go={<hson:event on:click {local:GO()}>}/>/>`;";
    const [repeated] = issues(duplicate);
    assert.equal(repeated?.code, "HSON_EVENT_DECLARATION_INVALID");
    assert.equal(repeated?.range.start, duplicate.lastIndexOf("event:go"));
    assert.equal(repeated?.related[0]?.range.start, duplicate.indexOf("event:go"));
    const reused = prefix + "<hson:part:main title=\"${\"hello\"}\" <b event:go={<hson:event on:click {local:GO()}>}/><i event:go/>/>`;";
    assert.deepEqual(issues(reused), []);
    const repeatedFlag = reused.replace("<i event:go/>", "<i event:go event:go/>");
    const [flag] = issues(repeatedFlag);
    assert.equal(flag?.code, "HSON_ELEMENT_DUPLICATE_ATTRIBUTE");
    assert.equal(flag?.range.start, repeatedFlag.lastIndexOf("event:go"));
    assert.equal(flag?.related[0]?.range.start, repeatedFlag.indexOf("event:go event:go"));
    assert.deepEqual(issues(invalid.replace('"hson-live"', '"other"')), []);
    assert.match(issues(prefix + '<button/>\`;')[0]?.message ?? "", /definition root/i);
  });
  check("GFX02 tagged diagnostics and highlighting share header admission", () => {
    const prefix = 'import { Hson } from "hson-live";\nconst part = Hson.part`';
    const header = '<hson:part:div #meter .panel .interactive num:value=%{value} --distance=^{value}/>';
    const input = prefix + header + "`;";
    const issues = (text: string) => produce_document_diagnostics({fileName: "/workspace/gfx02.ts", languageId: "typescript", text});
    assert.deepEqual(issues(input), []);
    assert.equal(issues(input.replace(".interactive", 'class="interactive"'))[0]?.code, "HSON_ELEMENT_SHORTHAND_CONFLICT");
    assert.equal(issues(input.replace("^{value}", String.raw`"\u000c"`))[0]?.code, "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
    assert.equal(issues(input.replace("^{value}", '"1; color: red"'))[0]?.code, "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
    assert.equal(issues(input.replace("--distance=^{value}", 'style="--distance: 1" --distance=^{value}'))[0]?.code,
      "HSON_ELEMENT_CUSTOM_PROPERTY_INVALID");
    for (const literal of ["meter", "panel", "interactive", "--distance"]) {
      assert.ok(tokens(input).some(token => token.type === "hsonProperty" && input.slice(token.range.start, token.range.end) === literal), literal);
    }
  });
  check("a framed inline Event keeps exact diagnostics while its Part is unfinished", () => {
    const prefix = 'import { Hson } from "hson-live";\r\nconst component = Hson.part`<hson:part:button // 🧪\r\n';
    const invalid = prefix + "event:go={<hson:event on:click num:argument_x=^{click.noSuchField} {local:GO(<'x' ^{argument_x}>)}>}";
    const issues = (text: string) => produce_document_diagnostics({fileName: "/workspace/editing.ts", text, languageId: "typescript"});
    assert.deepEqual(issues(invalid).map(issue => [issue.code, invalid.slice(issue.range.start, issue.range.end)]),
      [["HSON_EVENT_REFERENCE_INVALID", "^{click.noSuchField}"]]);
    assert.deepEqual(issues(prefix + 'event:go={<hson:event on:click :x:num=^{click.cli'), []);
  });
  check("standalone Query syntax admits typed Data fallbacks and diagnoses missing operands", () => {
    const prefix = 'import { Hson } from "hson-live";\nconst q = Hson.query`<hson:query ?{local:READ() OR';
    const issues = (suffix: string) => produce_document_diagnostics({
      fileName: "/workspace/query.ts", text: prefix + suffix, languageId: "typescript",
    });
    for (const fallback of ["0", "<x 2>", "«3,4»"]) assert.deepEqual(issues(" " + fallback + "}>`;"), []);
    assert.equal(issues("}>`;")[0]?.code, "HSON_EXECUTABLE_APPLICATION_INVALID");
  });
  check("owned receiving Data reports executable syntax while quoted Data stays inert", () => {
    const prefix = 'import { hsonLiveMap } from "hson-live";\nconst map = hsonLiveMap.create({ stats: { hson: `';
    const suffix = '` }});';
    const issues = (text: string) => produce_document_diagnostics({ fileName: "/workspace/receiving.ts", languageId: "typescript", text });
    assert.deepEqual(issues(prefix + '<count ?{local:COUNT(?{draft «text»}) OR 0}>' + suffix), []);
    const malformed = prefix + '<count ?{local:COUNT(?{draft «text»}) OR}>' + suffix;
    const [issue] = issues(malformed);
    assert.equal(issue?.code, "HSON_EXECUTABLE_APPLICATION_INVALID");
    assert.ok(issue && issue.range.start >= malformed.lastIndexOf("OR"));
    assert.deepEqual(issues(malformed.replace('"hson-live"', '"other"')), []);
    assert.deepEqual(issues(prefix + '<count "?{local:COUNT() OR}">' + suffix), []);
  });
  check("Part-local executable syntax diagnostics preserve CRLF and astral offsets", () => {
    const prefix = 'import { Hson } from "hson-live";\r\nconst text = "🌱";\r\nconst row = Hson.part`';
    const body = '<hson:part:p str:label=%{title} str:status=?{local:FORMAT(^{label}) OR "waiting"} "^{status}"/>';
    const issues = (text: string) => produce_document_diagnostics({ fileName: "/workspace/standing.ts", languageId: "typescript", text });
    assert.deepEqual(issues(prefix + body + "`;"), []);
    const broken = (prefix + body + "`;").replace(' OR "waiting"', " OR");
    const [issue] = issues(broken);
    assert.equal(issue?.code, "HSON_EXECUTABLE_APPLICATION_INVALID");
    assert.equal(issue?.range.start, broken.indexOf("OR}") + 2);
  });
  check("runtime separates ordinary attributes, connector arguments and Part selectors", () => {
    assert.doesNotThrow(() => Hson.document`<button :model:data="one" data:model="two" disabled/>`);
    assert.doesNotThrow(() => Hson.document`<hson-part lib:at=leaf :model:data="<x 1>"/>`);
    assert.throws(() => Hson.document`<hson-part lib:at=leaf model:data="<x 1>"/>`, { code: "HSON_PART_DIRECTION_INVALID" });
    assert.doesNotThrow(() => Hson.part`<hson:part:section data:model=%{model} "^{model.0} ^{model.\"0\"}"/>`);
    assert.throws(() => Hson.part`<hson:part:section data:model=%{model} "^{model[0]}"/>`, /Invalid Part placeholder/);
  });
  check("genuine embedded Events use scanner roles and leave host substitutions to TypeScript", () => {
    const file = join(hson_event_host_fixture(resolve("../..")), "events.ts");
    const prefix = 'import { Hson as E } from "hson-live/hson";\r\nconst source=E.event`';
    const body = "<hson:event on:click\r\n str:argument_note=\"🧪\" {local:save(<'note' ^{argument_note}>)}>";
    const expected = [
      [0, 1, "<", "hsonEventStructural"],
      [1, 5, "hson", "hsonEventHead"],
      [5, 6, ":", "hsonEventDeclarationColon"],
      [6, 11, "event", "hsonEventHead"],
      [12, 14, "on", "hsonEventSelectorDomain"],
      [14, 15, ":", "hsonEventSeparator"],
      [15, 20, "click", "hsonEventSelectorName"],
      [23, 26, "str", "hsonEventQualifier"],
      [26, 27, ":", "hsonEventSeparator"],
      [27, 40, "argument_note", "hsonEventArgument"],
      [40, 41, "=", "hsonEventAssignment"],
      [41, 42, '"', "hsonEventQuote"],
      [42, 44, "🧪", "hsonEventString"],
      [44, 45, '"', "hsonEventQuote"],
      [46, 47, "{", "hsonEventActionDelimiter"],
      [47, 52, "local", "hsonEventDestinationDomain"],
      [52, 53, ":", "hsonEventSeparator"],
      [53, 57, "save", "hsonEventAction"],
      [57, 58, "(", "hsonDelimiter"],
      [58, 59, "<", "hsonEventDataPunctuation"],
      [59, 60, "'", "hsonEventQuote"],
      [60, 64, "note", "hsonEventDataMember"],
      [64, 65, "'", "hsonEventQuote"],
      [66, 67, "^", "hsonEventLocalSigil"],
      [67, 68, "{", "hsonEventReferencePunctuation"],
      [68, 81, "argument_note", "hsonEventReferenceRoot"],
      [81, 82, "}", "hsonEventReferencePunctuation"],
      [82, 83, ">", "hsonEventDataPunctuation"],
      [83, 84, ")", "hsonDelimiter"],
      [84, 85, "}", "hsonEventActionDelimiter"],
      [85, 86, ">", "hsonEventDeclarationClose"],
    ];
    for (const suffix of ['`;', '', ' ${opaque({ answer: 1 })', ' ${opaque({ answer: 1 })}`;']) {
      const text = prefix + body + suffix;
      const highlights = tokens(text, file);
      assert.deepEqual(highlights.map(({ range: { start, end }, type }) =>
        [start - prefix.length, end - prefix.length, text.slice(start, end), type]), expected, JSON.stringify(suffix));
      assert.deepEqual(tokens(text.replace('hson-live/hson', 'unrelated'), file), []);
    }
  });
  check("reported example keeps reference paths, braces, quotes and host substitutions distinct", () => {
    const body = readFileSync(resolve(__dirname, '../tests/fixtures/visible-highlighting.hson'), 'utf8');
    const text = 'import { Hson } from "hson-live/hson";\nconst data2 = Hson.data`<key "value">`;\nconst testPart = Hson.document`\n' + body + '`;';
    for (const fileName of ['/workspace/visible.ts', '/workspace/visible.tsx']) {
      const emitted = tokens(text, fileName);
      for (const path of ['data', 'slide.href', 'slide2.value']) {
        const start = text.indexOf(path + '}');
        const pieces = emitted.filter(token => token.range.start >= start && token.range.end <= start + path.length);
        assert.equal(pieces.map(token => text.slice(token.range.start, token.range.end)).join(''), path);
        assert.ok(pieces.every(token => token.type === (path === 'data' ? 'hsonIncomingReference' : 'hsonReference') && token.scopes.includes('variable.other.property.hson')), path);
        if (path.includes('.')) assert.deepEqual(pieces.map(token => token.modifiers), [[], ['hsonReferenceSeparator'], ['hsonMember']]);
      }
      for (const sigil of ['%', '^']) {
        const start = text.indexOf(sigil + '{');
        assert.equal(emitted.find(token => token.range.start === start)?.type, sigil === '%' ? 'hsonIncomingReferenceSigil' : 'hsonLocalReferenceSigil');
        assert.equal(emitted.find(token => token.range.start === start + 1)?.type, 'hsonInterpolationDelimiter');
      }
      const hole = text.indexOf('${data2}');
      assert.ok(emitted.every(token => token.range.end <= hole || token.range.start >= hole + '${data2}'.length));
      for (const token of emitted.filter(token => text.slice(token.range.start, token.range.end) === '"')) assert.equal(token.type, 'hsonQuote');
      for (const [slice, type] of [['tag', 'hsonType'], ['hson', 'hsonDeclaration'], ['slide', 'hsonReceiving'],
        ['=', 'hsonOperator'], ['enabled', 'hsonFlag'], ['svg', 'hsonType'], ['path', 'hsonType'], ['M2 10h4', 'hsonString']]) {
        assert.ok(emitted.some(token => text.slice(token.range.start, token.range.end) === slice && token.type === type), slice);
      }
    }
  });
  check("Part declaration has a distinct declaration scope and semantic token", () => {
    const text = 'import { Hson } from "hson-live/hson"; Hson.document`<hson:part:button disabled title="Save"/>`;';
    const declaration = tokens(text).filter(token => text.slice(token.range.start, token.range.end) === 'hson');
    assert.equal(declaration.length, 1);
    assert.equal(declaration[0]!.type, 'hsonDeclaration');
    assert.ok(declaration[0]!.scopes.includes('keyword.declaration.part.hson'));
    assert.ok(tokens(text).some(token => text.slice(token.range.start, token.range.end) === 'disabled' && token.scopes.includes('constant.language.flag.hson')));
  });
  check("standalone declarations diagnose form and placement without guessing ownership", () => {
    for (const text of ['<p hson:part="hson:part"/>', '<p HSON:PART/>', '<main <hson:part:p/>/>', '<hson:part:hson-part/>']) {
      const diagnostics = produce_document_diagnostics({ languageId: 'hson', fileName: '/workspace/part.hson', text });
      assert.equal(diagnostics.length, 1);
      assert.equal(diagnostics[0]!.code, 'HSON_PART_DECLARATION_INVALID');
      assert.equal(diagnostics[0]!.range.start, text.toLowerCase().indexOf('hson:part'));
    }
    for (const body of ['<main ${fragment} <hson:part:p/>/>', '<p hson:part="${value}"/>']) {
      const text = 'import { Hson } from "hson-live/hson"; Hson.document`' + body + '`;';
      assert.ok(produce_document_diagnostics({ languageId: 'typescript', fileName: '/workspace/part.ts', text }).some(issue => issue.code === 'HSON_PART_DECLARATION_INVALID'));
    }
    for (const text of ['<p/>', '<hson:part:p/>']) assert.deepEqual(produce_document_diagnostics({ languageId: 'hson', fileName: '/workspace/part.hson', text }), []);
  });
  check("authored QUAD highlighting retains declaration positions around protected expressions", () => {
    const text = 'import { Hson } from "hson-live/hson"; Hson.document`<main @:main ${fragment} <hson-part @:content lib=parts lib:at=content/>/>`;';
    const highlights = tokens(text);
    for (const declaration of ['@:main', '@:content']) {
      const start = text.indexOf(declaration), end = start + declaration.length;
      const pieces = highlights.filter(item => item.range.start >= start && item.range.end <= end);
      assert.deepEqual(pieces.map(token => text.slice(token.range.start, token.range.end)), ['@', ':', declaration.slice(2)]);
      assert.deepEqual(pieces.map(token => token.range), [{ start, end: start + 1 }, { start: start + 1, end: start + 2 }, { start: start + 2, end }]);
      assert.deepEqual(pieces.map(token => token.type), ['hsonIdentityMarker', 'hsonColon', 'hsonQuad']);
      assert.ok(pieces.every(token => token.scopes.includes('constant.other.quad.hson')));
    }
    // The complete JavaScript substitution stays with the host editor.
    assert.ok(!highlights.some(item => item.range.start < text.indexOf('${fragment}') + '${fragment'.length
      && item.range.end > text.indexOf('${fragment}') + 2));
  });

  check("tagged identity declarations split punctuation without claiming strings or JavaScript values", () => {
    const body = '<p @:actual @012345678 title="@:literal @000000001" "^{d.\\"@:key\\"} ${"@:inside @000000001"}"/>\n// @:comment @000000001\n<b/>';
    const text = 'import { Hson } from "hson-live/hson"; Hson.document`' + body + '`;';
    const emitted = tokens(text);
    assert.deepEqual(emitted.filter(token => token.scopes.includes('constant.other.identity.hson')).map(token => text.slice(token.range.start, token.range.end)), ['actual', '012345678']);
    assert.equal(emitted.filter(token => token.scopes.includes('punctuation.definition.identity.hson')).length, 2);
    assert.equal(emitted.filter(token => token.scopes.includes('punctuation.separator.identity.hson')).length, 1);
    assert.ok(emitted.some(token => text.slice(token.range.start, token.range.end) === 'title' && token.type === 'hsonProperty'));
    assert.ok(emitted.some(token => text.slice(token.range.start, token.range.end) === 'b' && token.type === 'hsonType'));
  });

  check("tagged element names, valued keys and flags use distinct existing theme categories", () => {
    const text = 'import { Hson } from "hson-live/hson"; Hson.document`<button data:input="value" part:optional="value" disabled <hson-part :model:data="value"/>/>\n<main part:optional <hson-part ^{control}/>/>`;';
    const emitted = tokens(text);
    for (const [slice, type, scope] of [['button', 'hsonType', 'entity.name.type.hson'], ['data', 'hsonReceiving', 'entity.other.attribute-name.receiving.hson'], ['model', 'hsonSending', 'entity.other.attribute-name.sending.hson'], ['disabled', 'hsonFlag', 'constant.language.flag.hson']]) {
      const token = emitted.find(token => text.slice(token.range.start, token.range.end) === slice);
      assert.equal(token?.type, type); assert.ok(token?.scopes.includes(scope));
    }
    assert.deepEqual(emitted.filter(token => text.slice(token.range.start, token.range.end) === 'optional').map(token => token.type), ['hsonDirective', 'hsonDirective']);
    assert.ok(!emitted.some(token => text.slice(token.range.start, token.range.end) === 'control' && token.type === 'hsonKeyword'));
  });

  check("tagged Hson values distinguish interpolation sigils, punctuation and following syntax", () => {
    const body = '<p title="before ${value} %{incoming} ^{d.\\"odd}key\\".0} after" next="done" "tail"/>\n<b/>';
    const text = 'import { Hson } from "hson-live/hson"; const value="safe"; Hson.document`' + body + '`;';
    const emitted = tokens(text);
    const at = (offset: number) => emitted.find(token => token.range.start === offset);
    for (const [sigil, operation] of [['%', 'percent'], ['^', 'caret']]) {
      const start = text.indexOf(sigil + '{');
      assert.equal(at(start)?.range.end, start + 1);
      assert.equal(at(start)?.type, sigil === '%' ? 'hsonIncomingReferenceSigil' : 'hsonLocalReferenceSigil');
      assert.ok(at(start)?.scopes.includes(`keyword.operator.interpolation.${operation}.hson`));
      assert.ok(at(start + 1)?.scopes.includes('punctuation.definition.template-expression.begin.hson'));
      assert.equal(at(start + 1)?.type, 'hsonInterpolationDelimiter');
    }
    for (const literal of ['incoming}', '.0}']) {
      const close = text.indexOf(literal) + literal.length - 1;
      assert.ok(at(close)?.scopes.includes('punctuation.definition.template-expression.end.hson'));
    }
    assert.ok(at(text.indexOf('=' , text.indexOf('<p')))?.scopes.includes('keyword.operator.assignment.hson'));
    assert.ok(at(text.indexOf('"before'))?.scopes.includes('punctuation.definition.string.begin.hson'));
    assert.ok(at(text.indexOf('" next='))?.scopes.includes('punctuation.definition.string.end.hson'));
    for (const [slice, type] of [[' after', 'hsonString'], ['next', 'hsonProperty'], ['tail', 'hsonString'], ['b', 'hsonType']]) {
      assert.ok(emitted.some(token => text.slice(token.range.start, token.range.end) === slice && token.type === type), slice);
    }
    const expression = text.indexOf('${value}') + 2;
    assert.ok(!emitted.some(token => token.range.start < expression + 'value'.length && token.range.end > expression));
    assert.deepEqual(tokens('const ordinary = `"${value} %{incoming} ^{local}"`;'), []);
  });

  for (const eol of ["\n", "\r", "\r\n"]) {
    const host = source('<p "' + eol + 'inside' + eol + '"/>') + eol + source('<after/>');
    const highlighted = tokens(host);
    assert.ok(highlighted.some(token => host.slice(token.range.start, token.range.end) === "inside" && token.type === "hsonString"));
    assert.ok(highlighted.some(token => host.slice(token.range.start, token.range.end) === "after" && token.type === "hsonType"));
    const damaged = source('<p "' + eol + 'unterminated') + eol + source('<fresh/>');
    assert.ok(tokens(damaged).some(token => damaged.slice(token.range.start, token.range.end) === "fresh" && token.type === "hsonType"));
  }
  const diagnose = (text: string) => produce_document_diagnostics({ fileName: "/workspace/baseline.ts", languageId: "typescript", text });
  check("standalone and embedded diagnostics agree on bare member/structural opener adjacency", () => {
    const schema = '<hson:schema:data <def:Age <number int min=0> def:User <\'age\' ^{Age}> root ^{User}>>';
    assert.deepEqual(local_hson_schema_diagnostics('/workspace/schema.ts', source(schema).replace('Hson.canonical', 'Hson.schema')), []);
    assert.doesNotThrow(() => Hson.schema`<hson:schema:data <def:Age <number int min=0> def:User <'age' ^{Age}> root ^{User}>>`);
    for (const body of ['<content<id "intro"> blocks«1, 2»>', '<blocks[1, 2]>', '<type "data" root<object <id "string">>>']) {
      assert.deepEqual(produce_document_diagnostics({ fileName: '/workspace/a.hson', languageId: 'hson', text: body }), []);
      assert.deepEqual(diagnose(source(body)), []);
      assert.deepEqual(produce_document_diagnostics({ fileName: '/workspace/a.tsx', languageId: 'typescriptreact', text: source(body) }), []);
    }
    for (const body of ['<content<id 1>next 2>', '<name"value">', "<'name'<>>"]) {
      const standalone = produce_document_diagnostics({ fileName: '/workspace/a.hson', languageId: 'hson', text: body });
      const embedded = diagnose(source(body));
      assert.equal(standalone.length, 1);
      assert.equal(embedded.length, 1);
      assert.equal(standalone[0].code, embedded[0].code);
    }
  });
  const nameToken = (text: string) => tokens(text).some(token => text.slice(token.range.start, token.range.end) === "thing" && token.scopes.includes("entity.name.type.hson"));
  const markers = (text: string) => hson_identity_marker_parts("/workspace/baseline.ts", text);
  const separators = (text: string) => hson_library_separator_parts("/workspace/baseline.ts", text);
  const referenceParts = (text: string, spelling: "Hson" | "hson", start = text.lastIndexOf(spelling)) =>
    markers(text).filter(part => part.range.start >= start && part.range.end <= start + spelling.length);
  const expectedMarker = (spelling: "Hson" | "hson") => hsonIdentityMarkers
    .filter(marker => marker.publicName === spelling)
    .map(marker => ({ text: marker.letter, colorId: marker.colorId, strength: marker.strength }));

  check("official narrow /hson binding is a grammar-backed island", () => assert.ok(nameToken(source('<thing 1>'))));
  check("official root binding is a grammar-backed island", () => assert.ok(nameToken(source('<thing 1>', "Hson", "Hson", "hson-live"))));

  check("retired LiveMap fromHson constructors have no highlighting authority", () => {
    for (const text of [
      'import { hson } from "hson-live"; hson.liveMap.fromHson("<retired/>");',
      'import { hsonLiveMap } from "hson-live"; hsonLiveMap.fromHson("<retired/>");',
      'import { hsonLiveMap } from "hson-live/livemap"; hsonLiveMap.fromHson("<retired/>");',
    ]) assert.deepEqual(tokens(text), []);
  });
  check("current Transform fromHson literals are grammar-backed islands", () => {
    const prefix = 'import { hson, hsonTransform } from "hson-live";\n';
    for (const expression of [
      'hson.transform.fromHson(`<main <section <p "hello"/>/>/>`)',
      'hson.transform.fromHson("<main/>")',
      'hson.transform.fromHson("<main <p \\"hello\\"/>/>")',
      "hson.transform.fromHson('<main/>')",
      'hsonTransform.fromHson(`<main/>`)',
      'hsonTransform.fromHson("<main/>")',
    ]) {
      const text = prefix + expression;
      assert.ok(tokens(text).some(token => text.slice(token.range.start, token.range.end) === "main"
        && token.scopes.includes("entity.name.type.hson")), expression);
      if (expression.includes("hello")) {
        assert.ok(tokens(text).some(token => text.slice(token.range.start, token.range.end) === "hello"
          && token.scopes.includes("string.quoted.double.hson")), expression);
      }
    }
  });
  check("all current direct string fromHson facades reuse the Hson grammar", () => {
    const text = 'import { hson, hsonTransform, hsonLiveTree } from "hson-live";\n'
      + 'hson.fromHson("<rootShortcut/>"); hson.transform.fromHson("<rootTransform/>"); '
      + 'hsonTransform.fromHson("<transform/>"); hsonLiveTree.fromHson("<tree/>");';
    for (const name of ["rootShortcut", "rootTransform", "transform", "tree"]) {
      assert.ok(tokens(text).some(token => text.slice(token.range.start, token.range.end) === name
        && token.scopes.includes("entity.name.type.hson")), name);
    }
  });
  check("renamed official fromHson imports retain binding-aware highlighting", () => {
    const text = 'import { hsonTransform as transforms } from "hson-live/transform"; transforms.fromHson("<renamed/>");';
    assert.ok(tokens(text).some(token => text.slice(token.range.start, token.range.end) === "renamed"
      && token.scopes.includes("entity.name.type.hson")));
  });
  check("fromHson interpolation alternates Hson literals with an untouched TypeScript hole", () => {
    const text = 'import { hson } from "hson-live"; hson.transform.fromHson(`<p "${value}"/>`);';
    const start = text.indexOf("${"), end = text.indexOf("}", start) + 1;
    const emitted = tokens(text);
    assert.ok(emitted.some(token => text.slice(token.range.start, token.range.end) === "p"
      && token.scopes.includes("entity.name.type.hson")));
    assert.ok(emitted.some(token => token.range.start >= end && text.slice(token.range.start, token.range.end).includes('"')));
    assert.ok(emitted.every(token => token.range.end <= start || token.range.start >= end));
  });
  check("cooked fromHson interpolation is conservatively left to TypeScript", () => {
    const text = 'import { hson } from "hson-live"; hson.transform.fromHson(`<p "\\n${value}"/>`);';
    assert.deepEqual(tokens(text), []);
  });
  check("unrelated and similarly named fromHson bindings remain ordinary host strings", () => {
    const cases = [
      'const someUnrelatedObject={fromHson(value:string){return value;}}; someUnrelatedObject.fromHson("<fake/>");',
      'const hsonTransform={fromHson(value:string){return value;}}; hsonTransform.fromHson("<local/>");',
      'import { hsonTransform } from "other"; hsonTransform.fromHson("<wrongPackage/>");',
      'import { hson } from "hson-live"; function f(hson:any){ hson.transform.fromHson("<shadowed/>"); }',
      'const ordinary="<ordinary/>";',
    ];
    for (const text of cases) assert.deepEqual(tokens(text), [], text);
  });
  check("fromHson highlighting follows the existing ts/tsx-only host policy", () => {
    const text = 'import { hson } from "hson-live"; hson.transform.fromHson("<thing/>");';
    assert.ok(nameToken('import { Hson } from "hson-live"; Hson.canonical`<thing/>`;'));
    assert.ok(tokens(text, "/workspace/a.tsx").length > 0);
    for (const extension of ["mts", "cts", "js", "jsx", "mjs", "cjs"]) {
      assert.deepEqual(tokens(text, `/workspace/a.${extension}`), []);
    }
  });
  check("fromHson highlighting leaves current diagnostic behavior unchanged", () => {
    const prefix = 'import { hson } from "hson-live"; ';
    assert.deepEqual(diagnose(prefix + 'hson.transform.fromHson("<valid/>");'), []);
    assert.equal(diagnose(prefix + 'hson.transform.fromHson("+1");').length, 1);
    assert.deepEqual(diagnose('const fake={fromHson(x:string){return x;}}; fake.fromHson("+1");'), []);
  });
  check("renamed official import highlights and diagnoses", () => {
    assert.ok(nameToken(source('<thing 1>', "Hson as author", "author")));
    assert.equal(diagnose(source('+1', "Hson as author", "author")).length, 1);
  });
  check("literal official Hson tag has four exact soft letter ranges", () => {
    const text = source('<thing 1>');
    const start = text.lastIndexOf('Hson');
    const parts = referenceParts(text, 'Hson', start);
    assert.deepEqual(parts.map(part => ({
      text: text.slice(part.range.start, part.range.end), colorId: part.colorId, strength: part.strength,
    })), expectedMarker('Hson'));
    assert.deepEqual(parts.map(part => part.range), [0, 1, 2, 3].map(index => ({ start: start + index, end: start + index + 1 })));
    assert.ok(parts.every((part, index) => index === 0 || parts[index - 1]!.range.end <= part.range.start));
  });
  check("root Hson tag receives the same branded marker", () => {
    assert.equal(markers(source('<thing 1>', "Hson", "Hson", "hson-live")).length, 4);
  });
  check("Schema authoring keeps soft Hson colors while lowercase hson alone owns the violet period", () => {
    const text = 'import { Hson, hson } from "hson-live"; const S = Hson.schema`<hson:schema:data <root <\'name\' <string>>>>`; Hson.schema.fromHson(S, Hson.canonical`<name "Ada">`); hson.liveMap;';
    const authoringStarts = [text.indexOf("Hson.canonical`"), text.indexOf("Hson.schema.fromHson"), text.lastIndexOf("Hson.canonical`")];
    for (const start of authoringStarts) {
      const parts = referenceParts(text, "Hson", start);
      assert.deepEqual(parts.map(part => text.slice(part.range.start, part.range.end)), ["H", "s", "o", "n"]);
      assert.deepEqual(parts.map(part => part.strength), ["soft", "soft", "soft", "soft"]);
    }
    assert.deepEqual(separators(text).map(part => part.range.start), [text.indexOf(".liveMap")]);
    assert.ok(!separators(text).some(part => part.range.start === text.indexOf(".validate")));
    const backticks = [...text].map((character, index) => character === "`" ? index : -1).filter(index => index >= 0);
    assert.ok(backticks.every(index => !markers(text).some(part => part.range.start <= index && part.range.end > index)));
  });
  check("renamed official import keeps normal tag presentation without a fabricated marker", () => {
    assert.deepEqual(markers(source('<thing 1>', "Hson as author", "author")), []);
  });
  check("unrelated local Hson is excluded", () => {
    const text = 'const Hson=String.raw; Hson.canonical`<thing !!!`;';
    assert.deepEqual(tokens(text), []); assert.deepEqual(markers(text), []); assert.deepEqual(diagnose(text), []);
  });
  check("shadowed official binding is excluded", () => {
    const text = 'import { Hson } from "hson-live/hson"; function f(Hson: any){ Hson.canonical`<thing !!!`; }';
    assert.deepEqual(tokens(text), []); assert.deepEqual(markers(text), []); assert.deepEqual(diagnose(text), []);
  });
  check("wrong package is excluded", () => { const text = source('<thing !!!', "Hson", "Hson", "other"); assert.deepEqual(tokens(text), []); assert.deepEqual(markers(text), []); assert.deepEqual(diagnose(text), []); });
  check("official imports and re-exports remain ordinary presentation", () => {
    assert.deepEqual(markers('import { Hson, hson } from "hson-live";'), []);
    assert.deepEqual(markers('import { Hson } from "hson-live/hson";'), []);
    assert.deepEqual(markers('import { Hson as authored } from "hson-live/hson";'), []);
    assert.deepEqual(markers('import { hson as library } from "hson-live";'), []);
    assert.deepEqual(markers('export { Hson, hson } from "hson-live";'), []);
    assert.deepEqual(markers('import { Hson, hson } from "hson-live"; export { Hson, hson };'), []);
    assert.deepEqual(markers('import { Hson } from "hson-live"; export default Hson;'), []);
  });
  check("official bare and member-root references receive family markers", () => {
    const text = 'import { Hson, hson } from "hson-live"; void Hson; void hson; Hson.schema.fromHson(x,y); hson.fromBinary(x); hson.liveMap;';
    assert.equal(markers(text).length, 20);
    assert.deepEqual(referenceParts(text, 'Hson', text.indexOf('Hson', text.indexOf(';') + 1)).map(part => part.strength), ['soft', 'soft', 'soft', 'soft']);
    const hsonStart = text.indexOf('hson', text.indexOf(';') + 1);
    const lower = referenceParts(text, 'hson', hsonStart);
    assert.deepEqual(lower.map(part => ({ text: text.slice(part.range.start, part.range.end), colorId: part.colorId, strength: part.strength })), expectedMarker('hson'));
    assert.deepEqual(lower.map(part => part.range), [0, 1, 2, 3].map(index => ({ start: hsonStart + index, end: hsonStart + index + 1 })));
  });
  check("only the first official lowercase member period receives the violet separator identity", () => {
    const text = 'import { hson } from "hson-live"; hson.liveMap.fromJson(x); hson.fromJson("{}"); hson.transform;';
    const parts = separators(text);
    assert.deepEqual(parts.map(part => text.slice(part.range.start, part.range.end)), [".", ".", "."]);
    assert.deepEqual(parts.map(part => part.range.start), [
      text.indexOf(".liveMap"), text.lastIndexOf(".fromJson"), text.indexOf(".transform"),
    ]);
    assert.ok(parts.every(part => part.colorId === HSON_LIBRARY_SEPARATOR_COLOR_ID && part.strength === "strong"));
    assert.ok(!parts.some(part => part.range.start === text.indexOf(".fromJson")));
  });
  check("separator authority excludes aliases, fakes, shadows, properties, wrong packages, imports, and uppercase Hson", () => {
    const cases = [
      'import { hson as library } from "hson-live"; library.liveMap;',
      'const hson={}; hson.liveMap;',
      'import { hson } from "hson-live"; function f(hson:any){ hson.liveMap; }',
      'const obj={hson:{}}; obj.hson.liveMap;',
      'import { hson } from "other"; hson.liveMap;',
      'import { hson } from "hson-live";',
      'import { Hson } from "hson-live"; Hson.schema.fromHson(x,y);',
    ];
    for (const text of cases) assert.deepEqual(separators(text), []);
  });
  check("lowercase color toggle removes lowercase markers and separator without affecting uppercase Hson", () => {
    const text = 'import { hson, Hson } from "hson-live"; hson.liveMap; Hson.schema.fromHson(x,y);';
    const enabled = hson_identity_presentation("/workspace/baseline.ts", text, true);
    const disabled = hson_identity_presentation("/workspace/baseline.ts", text, false);
    assert.equal(enabled.markers.length, 8); assert.equal(enabled.separators.length, 1);
    assert.equal(disabled.markers.length, 4); assert.equal(disabled.separators.length, 0);
    assert.ok(disabled.markers.every(part => part.publicName === "Hson"));
  });
  check("canonical Markdown hson fences receive the existing four strong library markers", () => {
    const text = [
      "Before hson prose and `hson` inline code.",
      "```hson",
      "<first/>",
      "```",
      "~~~hson title",
      "<second/>",
      "~~~~",
    ].join("\n");
    const parts = markdown_hson_fence_marker_parts(text);
    const starts = [text.indexOf("hson", text.indexOf("```")), text.indexOf("hson", text.indexOf("~~~"))];
    assert.equal(parts.length, 8);
    for (const start of starts) {
      const marker = parts.filter(part => part.range.start >= start && part.range.end <= start + 4);
      assert.deepEqual(marker.map(part => ({
        text: text.slice(part.range.start, part.range.end), colorId: part.colorId, strength: part.strength,
      })), expectedMarker("hson"));
    }
  });
  check("Markdown fence markers preserve indentation and fence-width structure", () => {
    const text = [
      "   ````hson",
      "```hson",
      "````",
      "~~~json",
      "```hson",
      "~~~",
      "~~~hson",
      "<after/>",
      "~~~",
    ].join("\n");
    const parts = markdown_hson_fence_marker_parts(text);
    const first = text.indexOf("hson");
    const last = text.lastIndexOf("hson");
    assert.deepEqual([...new Set(parts.map(part => part.range.start - "hson".indexOf(part.letter)))], [first, last]);
  });
  check("Markdown near-matches, other fences, prose, inline code, and disabled coloring stay untouched", () => {
    const text = [
      "hson `hson`",
      "```json",
      "hson",
      "```",
      "```Hson",
      "```",
      "```HSON",
      "```",
      "```hson-extra",
      "```",
      "``` hson",
      "```",
    ].join("\n");
    assert.deepEqual(markdown_hson_fence_marker_parts(text), []);
    assert.deepEqual(markdown_hson_fence_marker_parts("```hson\n<x/>\n```", false), []);
  });
  check("editing a Markdown fence away from and into canonical hson updates marker evidence", () => {
    const canonical = "```hson\n<thing/>\n```";
    const other = "```json\n<thing/>\n```";
    assert.equal(markdown_hson_fence_marker_parts(canonical).length, 4);
    assert.equal(markdown_hson_fence_marker_parts(canonical.replace("hson", "json")).length, 0);
    assert.equal(markdown_hson_fence_marker_parts(canonical.replace("hson", "Hson")).length, 0);
    assert.equal(markdown_hson_fence_marker_parts(other.replace("json", "hson")).length, 4);
  });
  check("Markdown remains outside every Hson diagnostic producer", () => {
    const text = "```hson\n+1\n```";
    assert.deepEqual(produce_document_diagnostics({ fileName: "/workspace/readme.md", languageId: "markdown", text }), []);
  });
  check("aliases stay ordinary while alias-tag body semantics remain recognized", () => {
    const upper = source('<thing 1>', 'Hson as authored', 'authored');
    const lower = 'import { hson as library } from "hson-live"; library.liveMap;';
    assert.deepEqual(markers(upper), []); assert.ok(nameToken(upper)); assert.deepEqual(markers(lower), []);
  });
  check("fake, wrong-package, shadowed, and property-name lookalikes stay ordinary", () => {
    const cases = [
      'const hson={}; hson.fromBinary;',
      'const Hson=String.raw; Hson.canonical`x`;',
      'import { hson } from "other"; hson.liveMap;',
      'import { Hson } from "other"; Hson.schema.fromHson(x,y);',
      'import { hson, Hson } from "hson-live"; function f(hson:any,Hson:any){ hson.liveMap; Hson.schema.fromHson(x,y); }',
      'const obj={Hson:1,hson:2}; obj.Hson; obj.hson;',
      'const text="Hson hson"; // Hson hson',
    ];
    for (const text of cases) assert.deepEqual(markers(text), []);
  });
  check("wrappers and copied tag functions do not acquire authority", () => {
    const text = 'import { Hson } from "hson-live/hson"; const copy=Hson; const wrap=(...x:any[])=>Hson(...x); copy`+1`; wrap`+1`;';
    assert.deepEqual(tokens(text), []); assert.deepEqual(diagnose(text), []);
  });
  check("invalid Hson remains highlighted", () => assert.ok(nameToken(source('<thing !!!'))));
  check("embedded body preserves distinct theme-facing syntax categories", () => {
    const text = source('// note\n<thing class=card "text" 12 true null @012345678 _hson_bad>');
    const emitted = tokens(text);
    const has = (slice: string, type: string) => emitted.some(token =>
      text.slice(token.range.start, token.range.end).includes(slice) && token.type === type);
    assert.ok(has('thing', 'hsonType'));
    assert.ok(has('class', 'hsonProperty'));
    assert.ok(has('card', 'hsonString'));
    assert.ok(has('text', 'hsonString'));
    assert.ok(has('12', 'hsonNumber'));
    assert.ok(has('true', 'hsonKeyword'));
    assert.ok(has('null', 'hsonKeyword'));
    assert.ok(has('012345678', 'hsonQuid'));
    assert.ok(has('_hson_bad', 'hsonInvalid'));
    assert.ok(has(' note', 'hsonComment'));
    assert.ok(has('<', 'hsonDelimiter'));
  });
  check("valid readable noncanonical source is admitted by the real tag", () => {
    assert.equal(Hson.canonical` <thing 1 > `, '<thing 1>');
    assert.deepEqual(diagnose(source(' <thing 1 > ')), []);
  });
  check("malformed zero-Schema Hson is diagnosed", () => assert.equal(diagnose(source('<thing !!!')).length, 1));
  check("invalid to valid clears", () => { assert.equal(diagnose(source('+1')).length, 1); assert.deepEqual(diagnose(source('<thing 1>')), []); });
  check("valid to invalid publishes", () => { assert.deepEqual(diagnose(source('<thing 1>')), []); assert.equal(diagnose(source('+1')).length, 1); });
  check("no trusted provider or Schema association enters baseline production", () => {
    const text = source('+1'); assert.doesNotMatch(text, /Schema|validate|schema.use/); assert.equal(diagnose(text).length, 1);
  });
  check("Restricted Mode capability and unconditional baseline registration are packaged", () => {
    const manifest = JSON.parse(readFileSync(resolve(__dirname, '../package.json'), 'utf8'));
    assert.equal(manifest.capabilities.untrustedWorkspaces.supported, 'limited');
    assert.deepEqual(manifest.contributes.semanticTokenScopes[0].scopes, hsonTokenScopes);
    assert.deepEqual(
      manifest.contributes.grammars.filter((grammar: { injectTo?: string[] }) => grammar.injectTo !== undefined)
        .map((grammar: { scopeName: string; injectTo: string[] }) => [grammar.scopeName, grammar.injectTo]),
      [
        ["hson.event.injection", ["source.ts"]],
        ["hson.event.injection.tsx", ["source.tsx"]],
        ["markdown.hson.codeblock", ["text.html.markdown"]],
      ],
      "Event fallbacks and the Markdown fence are the declared host injections",
    );
    assert.deepEqual(manifest.contributes.colors.map((color: { id: string }) => color.id), [
      ...hsonIdentityMarkers.map(marker => marker.colorId), HSON_LIBRARY_SEPARATOR_COLOR_ID,
    ]);
    assert.deepEqual(manifest.contributes.colors.map((color: { defaults: object }) => color.defaults), [
      ...[...hsonIdentityMarkers.map(marker => HSON_APPEARANCE.branding.palette[marker.colorSetting]),
        HSON_APPEARANCE.branding.library.separator.color]
        .map(color => ({ dark: color, light: color, highContrast: "editor.foreground", highContrastLight: "editor.foreground" })),
    ]);
  });
  check("Hson tag interpolation preserves literal highlighting and excludes expressions", () => {
    const text = source('<thing ${dangerous()} other 1>'), start = text.indexOf('${'), end = text.indexOf('}', start)+1;
    assert.ok(nameToken(text));
    assert.ok(tokens(text).every(token => token.range.end <= start || token.range.start >= end));
  });
  check("quoted interpolation retains Hson string highlighting outside the expression", () => {
    const text = 'import { Hson } from "hson-live"; Hson.document`<body "${fragment}"/>`;';
    const hole = text.indexOf('${');
    const emitted = tokens(text);
    assert.ok(emitted.some(token => token.range.start <= hole - 1 && token.range.end > hole - 1));
    assert.ok(emitted.every(token => token.range.end <= hole || token.range.start >= text.indexOf('}', hole) + 1));
  });
  check("secure mode never executes interpolation or invents values", () => {
    const text = source('<thing ${(()=>{throw new Error("must not execute")})()}>');
    assert.deepEqual(diagnose(text), []);
  });
  check("irrevocable prefix lexer failure is diagnosed without a completed candidate", () => {
    const text = source('+1 ${value}'); assert.equal(diagnose(text)[0]?.code, 'HSON_NUMBER_LEADING_PLUS');
  });
  check("incomplete prefix is not guessed invalid", () => assert.deepEqual(diagnose(source('<thing ${value}>')), []));
  check("raw escape spelling is not cooked into Hson", () => {
    const text = source('<thing "\\n">'); assert.deepEqual(diagnose(text), []);
    assert.equal(Hson.canonical`<thing "\n">`, '<\n  thing "\n\n\n  "\n>');
  });
  check("undefined cooked segment rejects even in an Hson comment", () => {
    const text = source('// \\unicode\n<thing 1>');
    assert.equal(diagnose(text)[0]?.code, 'HSON_TAGGED_TEMPLATE_REQUIRED');
  });
  check("CRLF normalization maps primary and related evidence to authored offsets", () => {
    const text = source('\r\n<thing 1\r\n thing 2>'); const d = diagnose(text)[0]!;
    assert.equal(text.slice(d.range.start,d.range.end), 't');
    assert.equal(text.slice(d.related[0]!.range.start,d.related[0]!.range.end), 't');
  });
  check("Unicode and UTF-16 ranges survive raw template mapping", () => {
    const text = source('\r\n😀'); const d = diagnose(text)[0]!;
    assert.equal(text.slice(d.range.start,d.range.end), '😀');
  });
  check("TSX near JSX receives only binding-selected grammar tokens", () => {
    const text = 'import { Hson } from "hson-live/hson"; const view=<main>{Hson.canonical`<thing 1>`}</main>;';
    assert.ok(tokens(text, '/workspace/a.tsx').some(token => text.slice(token.range.start, token.range.end)==='thing'));
    assert.ok(tokens(text, '/workspace/a.tsx').every(token => token.range.start > text.indexOf('Hson.canonical`')));
  });
  check("stale document results do not publish", () => {
    let doc: DiagnosticDocument = { uri:'file:///a.ts', version:1, languageId:'typescript', fileName:'/a.ts', text:source('+1') };
    let published = false;
    const noEvent = () => ({ dispose() {} });
    const host: DiagnosticHost = { openDocuments:()=>[doc], onDidOpen:noEvent, onDidChange:noEvent, onDidClose:noEvent,
      setTimer:()=>0, clearTimer(){}, reportUnexpected(error){throw error;} };
    const controller = start_diagnostics(host, { set(){ published=true; }, delete(){} }, { produce(input){
      const result=produce_document_diagnostics(input); doc={...doc,version:2,text:source('<thing 1>')}; return result;
    }});
    assert.equal(published,false); controller.dispose();
  });
  console.log(`# ${checks} zero-Schema Hson baseline checks passed`);
}
void test("Zero-Schema Hson baseline", run);
