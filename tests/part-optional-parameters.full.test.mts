import { capture_semantic_state } from "./helpers/semantic-state.mts";
import { action_args_error, action_event_arguments, capture_action_args } from "../src/internal/action-args.js";
import { fixed_event_application } from "../src/internal/event-argument-plan.js";
import { complete_html } from "./helpers/document-library.mts";
import assert from "node:assert/strict";
import { isMainThread, parentPort } from "node:worker_threads";
import { Hson, hsonLiveMap } from "../src/index.js";
import { document_composition_options, expand_document_composition } from "../src/api/livemap/livemap.document.composition.js";
import { parse_part_event } from "../src/internal/part-events.js";
import { analyze_part_definition } from "../src/internal/part-definition.js";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.js";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.js";
import { enumerate_livemap_issued_quids } from "../src/api/livemap/livemap.identity-epoch.js";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

function parseUnstyledCompositionSource(document: string) {
  const { css, ...source } = parse_authored_document_library(document);
  assert.equal(css, undefined);
  return source;
}
async function checkAcceptance() {
  const part = (document: string, stylesheet?: string) => ({ document, ...(stylesheet === undefined ? {} : { stylesheet }) });
  const fixture = (document: string) => hsonLiveMap.create({ components: { parts: { x: part(document) } } });
  const signature = (document: string) => analyze_part_definition(parse_authored_document_library(document).root);
  let groups = 0;
  function check(_name: string, run: () => void) { run(); groups++; }

  check("incoming reads credit only eligible receiving locals", () => {
    for (const [attributes, duplicate] of [
      ['str:x=%{v} str:y=%{v} num:x=%{w}', 'num:x'],
      ['num:x=%{w} str:y=%{v} str:x=%{v}', 'str:x'],
    ]) {
      const document = '<hson:part:p ' + attributes + ' title=%{v} alt=^{x} width=%{w}/>';
      const issues: Array<[string | undefined, string]> = [];
      const analysis = analyze_part_definition(parse_authored_document_library(document).root,
        issue => issues.push([issue.attribute, issue.message]));
      assert.deepEqual(issues, [[duplicate, 'Conflicting Part local binding "x".']]);
      const y = analysis.receiving.find(local => local.name === 'y' && local.kind === 'str');
      assert.ok(y);
      assert.equal(analysis.uses.find(use => use.attribute === 'title')?.binding, y);
      assert.deepEqual(analysis.uses.filter(use => use.binding === undefined).map(use => use.attribute), ['alt', 'width']);
      assert.ok(analysis.used.has(y));
      assert.equal(analysis.used.size, 1);
      assert.equal(analysis.parameters.get('w'), 'num');
    }
  });

  check("conflicting local types cannot direct an incoming read or typed forwarding", () => {
    for (const [attributes, declarationIssues] of [
      ['str:x=%{w} str:y=%{v} num:x=%{v}', [
        ['num:x', 'Conflicting Part local binding "x".'], ['num:x', 'Conflicting Part input "v".'],
      ]],
      ['num:x=%{v} str:y=%{v} str:x=%{w}', [
        ['str:y', 'Conflicting Part input "v".'], ['str:x', 'Conflicting Part local binding "x".'],
      ]],
    ] as const) {
      for (const forwarding of ['', ' <hson-part lib:at=leaf :caption:str=%{v} :size:num=%{v}/>']) {
        const document = '<hson:part:p ' + attributes + ' title=%{v} alt=^{x}' + forwarding + '/>';
        const issues: Array<[string | undefined, string]> = [];
        const analysis = analyze_part_definition(parse_authored_document_library(document).root,
          issue => issues.push([issue.attribute, issue.message]));
        const receiver = analysis.receiving.find(local => local.name === 'y' && local.kind === 'str');
        assert.ok(receiver, document);
        assert.deepEqual(analysis.uses.map(use => [use.attribute, use.binding]), [
          ['title', receiver], ['alt', undefined],
          ...(forwarding ? [[':caption:str', receiver], [':size:num', receiver]] : []),
        ], document);
        assert.deepEqual([...analysis.used], [receiver], document);
        assert.deepEqual(issues, [
          ...declarationIssues,
          ...(forwarding ? [[':size:num', 'Part :num reference requires a num value; incoming v is declared str.']] : []),
        ], document);
      }
    }
  });

  check("distinct scalar aliases for one input retain their declaration order and local identities", () => {
    for (const [first, second] of [['left', 'right'], ['right', 'left']]) {
      const document = `<hson:part:p str:${first}=%{v} str:${second}=%{v} title=%{v} alt=^{${second}}/>`;
      const analysis = signature(document);
      assert.deepEqual(analysis.receiving.map(local => local.name), [first, second]);
      assert.deepEqual(analysis.uses.map(use => use.binding), [analysis.receiving[0], analysis.receiving[1]]);
      assert.deepEqual([...analysis.used], analysis.receiving);
      const map = fixture(document);
      map.admit({ page: { document: map.parts.components.x.write({ v: 'shared' }) } });
      assert.equal(map.doc.must('page').render(), complete_html('<p alt="shared" title="shared"></p>'));
    }
  });

  check("write completeness uses incoming names and the immutable admitted definition", () => {
    for (const [body, kind] of [
      ['<hson:part:p <b "%{content}"/>/>', 'scalar'],
      ['<hson:part:p data:local="%{slide}" "^{local.title}"/>', 'Data'],
      ['<hson:part:main doc:local="%{slide}" <hson-part ^{local}/>/>' , 'Document'],
    ]) {
      const map = fixture(body!), name = kind === 'scalar' ? 'content' : 'slide';
      assert.throws(() => map.parts.components.x.write(), { name: 'TypeError',
        message: `Part components/x is missing ${kind} input ${name}. Expected: ${name}: ${kind}.` });
      assert.throws(() => map.parts.components.x.write({}), /is missing/);
    }
    const map = fixture('<hson:part:p "%{content?}"/>'), retained = map.parts.components.x;
    const write = retained.write;
    assert.doesNotThrow(() => write());
    assert.throws(() => retained.replace(part('<hson:part:p "%{next}"/>')), /Immutable Part/);
    assert.doesNotThrow(() => write());
    assert.throws(() => write({ next: 'unexpected' }), /unexpected scalar input next/);
    assert.doesNotThrow(() => write({ content: 'original' }));
    const required = fixture('<hson:part:p "%{next}"/>');
    assert.throws(() => required.parts.components.x.write(), /missing scalar input next/);
    assert.doesNotThrow(() => required.parts.components.x.write({ next: 'required' }));
    assert.throws(() => fixture('<hson:part:p "%{x?}" <b "%{x}"/>/>').parts.components.x.write(), /missing scalar input x/);
  });

  check("optional Event sources compose an empty object checked by the Action Schema", () => {
    const cases = [
      [':selection:str=%{label?}', '', ''],
      [':selection:str=%{label}', 'str:local=%{label?}', ''],
      [':selection:str=^{local}', 'str:local=%{label?}', ''],
      [':selection:str=^{record.label?}', 'data:record=%{input}', ':input:data={<>}'],
      ['', '', ''],
    ];
    for (const [operand, receiver, supplied] of cases) {
      const local = operand.replace(":selection:str=", "str:selection=");
      const selected = operand === "" ? "" : "<'selection' ^{selection?}>";
      const event = parse_part_event(`<hson:event on:click ${local} {local:CHECK(${selected})}>`);
      const composed = expand_document_composition('page',
        () => parseUnstyledCompositionSource(`<hson-part lib:at=components/card ${supplied}/>`),
        document_composition_options(undefined), () => ({
          ...parseUnstyledCompositionSource(`<hson:part:p ${receiver} event:go/>`),
          events: new Map([['go', event]]),
        }));
      const [interaction] = composed.interactions;
      assert.ok(interaction);
      const input = action_event_arguments(fixed_event_application(interaction.eventArgs ?? [])?.data);
      assert.deepEqual(input?.materialize(), operand === '' ? undefined : {});
      for (const [schema, error] of [
        [Hson.schema`<hson:schema:data <root <'selection' <string>>>>`, 'MISSING_REQUIRED at ["selection"]'],
        [Hson.schema`<hson:schema:data <root <'selection' optional <string>>>>`, undefined],
      ] as const) {
        const contract = capture_action_args({ args: { schema } }, 'Action', 'Action');
        assert.equal(action_args_error(contract, input, 'Action'), operand === '' ? undefined : error);
      }
    }
  });

  check("explicit scalar receivers distinguish absence, type mismatches, and present empty values", () => {
    const map = fixture('<hson:part:p str:label=%{label?} num:value=%{value?} title=^{label} <b "^{value}"/>/>');
    const write = map.parts.components.x.write;
    map.admit({ absent: { document: write() }, zero: { document: write({ label: '', value: 0 }) } });
    assert.equal(map.doc.must('absent').render(), complete_html('<p><b></b></p>'));
    assert.equal(map.doc.must('zero').document.attrs.get({ kind: 'path', path: [0,0,1,0,0] }, 'title'), '');
    assert.match(map.doc.must('zero').render(), /<b>0<\/b>/);
    for (const value of ['5', true, null, undefined, Infinity, -Infinity, NaN, { n: 1 }, new Number(5)]) {
      assert.throws(() => Reflect.apply(write, undefined, [{ value }]), /num argument "value" requires a finite number/);
    }
    for (const label of [5, false, null, undefined, [], new String('text')]) {
      assert.throws(() => Reflect.apply(write, undefined, [{ label }]), /str argument "label" requires a string/);
    }
    assert.throws(() => map.admit({ invalid: { document: '<hson-part lib:at=components/x :value:num="NaN"/>' } }), /bare finite number/);
    assert.throws(() => map.admit({ invalid: { document: '<hson-part lib:at=components/x :value:str="5"/>' } }), /does not match the receiving interface/);
  });

  check("typed scalar literals preserve exact strings and finite JSON numbers across authored transport", () => {
    const map = fixture('<hson:part:p str:label=%{label} num:n=%{value} title=^{label} "^{n}"/>');
    for (const [index, [lexeme, display]] of [['-0', '-0'], ['1.25', '1.25'], ['-4.5E+2', '-450'], ['2e-3', '0.002']].entries()) {
      const library = 'number' + index;
      map.admit({ [library]: { document: `<hson-part lib:at=components/x :label:str="A &amp; B" :value:num=${lexeme}/>` } });
      assert.equal(map.doc.must(library).document.attrs.get({ kind: 'path', path: [0,0,1,0,0] }, 'title'), 'A &amp; B');
      assert.match(map.doc.must(library).render(), new RegExp('>' + display + '</p>'));
    }
    const write = map.parts.components.x.write;
    assert.match(write({ label: 'a', value: -0 }), /:value:num=-0/);
    for (const [i, label] of ['label:str', ' "%{literal}"\n^{literal} #{literal}\u2028 ', '\\u0025{raw}'].entries()) {
      const invocation = write({ label, value: 1 });
      map.admit({ ['written' + i]: { document: Hson.document`<div ${invocation}/>` } });
      assert.equal(map.doc.must('written' + i).document.attrs.get({ kind: 'path', path: [0,0,1,0,0,0,0] }, 'title'), label);
    }
    const raw = '%{literal}';
    const tagged = Hson.document`<hson-part lib:at=components/x :label:str="before ${raw} ${true}" :value:num=1/>`;
    map.admit({ tagged: { document: tagged } });
    assert.match(map.doc.must('tagged').render(), /title="before %\{literal\} true"/);
    for (const number of ['', '+5', '01', '.5', '2.', '1e', '1e309', '0x12', ' 5', '5\n']) {
      assert.throws(() => map.admit({ invalid: { document: '<hson-part lib:at=components/x :label:str="x" :value:num=' + JSON.stringify(number) + '/>' } }), /bare finite number/);
    }
    assert.throws(() => Hson.document`<hson-part lib:at=components/x :value:num="${5}"/>`, /does not accept quoted template interpolation/);
    assert.match(Hson.document`<hson-part lib:at=components/x :value:num=5/>`, /:value:num=5/);
    assert.throws(() => Hson.document`<p value=5/>`, /Literal attribute values require double quotes/);
    assert.throws(() => Hson.document`<hson-part lib:at=components/x :label:str/>`, /requires a quoted string/);
    assert.throws(() => map.admit({ invalid: { document: '<hson-part lib:at=components/x :label:bool=true/>' } }), /does not match the receiving interface/);
    const local = fixture('<hson:part:p str:label="literal" "^{label}"/>');
    local.admit({ page: { document: local.parts.components.x.write() } });
    assert.match(local.doc.must('page').render(), /<p>literal<\/p>/);
    assert.throws(() => fixture('<hson:part:p str:label=%{input.label} "ok"/>'), /requires one whole incoming argument reference/);
    const ordinary = fixture('<hson:part:p hx:label=%{language} xml:lang=%{language} hx:num=%{language} "ok"/>');
    ordinary.admit({ page: { document: ordinary.parts.components.x.write({ language: 'en' }) }, other: { document: '<p str:name="plain" name:num="5"/>' } });
    assert.match(ordinary.doc.must('page').render(), /hx:label="en" hx:num="en" xml:lang="en"/);
    assert.match(ordinary.doc.must('other').render(), /name:num="5" str:name="plain"/);
  });

  check("Part Event flags retain precedence over qualifier spellings", () => {
    for (const name of ['str', 'num', 'data', 'doc']) {
      for (const document of [
        Hson.document`<hson:part:button />`,
      ]) {}
      for (const document of ['<hson:part:button event:' + name + '/>',
        '<hson:part:main <button event:' + name + '/>/>']) {
        const event = "<hson:event on:click {local:CHECK()}>";
        const map = hsonLiveMap.create({ components: { parts: { x: { ...part(document), events: { [name]: event } } } } });
        const invocation = map.parts.components.x.write();
        map.admit({ page: { document: invocation } });
        assert.match(map.doc.must('page').render(), /<button><\/button>/);
        const result = expand_document_composition('page', () => parseUnstyledCompositionSource(invocation),
          document_composition_options(undefined), () => ({
            ...parseUnstyledCompositionSource(document),
            events: new Map([[name, parse_part_event(event)]]),
          }));
        assert.deepEqual(result.interactions.map(({ key }) => key), ['CHECK']);
      }
    }
  });

  check("str template slots cannot manufacture Part references across source boundaries", () => {
    const map = fixture('<hson:part:p str:label=%{label} title=^{label}/>');
    const cases = [
      [Hson.document`<hson-part lib:at=components/x :label:str="Rate: %${'{tax}'}"/>`, 'Rate: %{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="${'^'}{tax}"/>`, '^{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="#${''}{tax}"/>`, '#{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="^{${'tax'}}"/>`, '^{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="%{tax${'}'}"/>`, '%{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="%{tax${''}}"/>`, '%{tax}'],
      [Hson.document`<hson-part lib:at=components/x :label:str="^${'{'}tax} \u0025{escaped}"/>`, '^{tax} %{escaped}'],
    ] as const;
    for (const [index, [document, expected]] of cases.entries()) {
      const name = 'boundary' + index;
      map.admit({ [name]: { document } });
      assert.equal(map.doc.must(name).document.attrs.get({ kind: 'path', path: [0,0,1,0,0] }, 'title'), expected);
    }
    const document = Hson.document`<hson:part:main str:s=%{incoming}
    <hson-part lib:at=leaf :label:str="${'start'} %{incoming} ^{s} %${'{literal}'}"/>
    <hson-part lib:at=leaf :label:str="${''}^{s}${''}"/>
  />`;
    const nested = hsonLiveMap.create({ components: { parts: {
      x: part(document), leaf: part('<hson:part:p str:label=%{label} "^{label}"/>'),
    } } });
    nested.admit({ page: { document: nested.parts.components.x.write({ incoming: 'kept' }) } });
    assert.equal(nested.doc.must('page').render(), complete_html('<main><p>start kept kept %{literal}</p><p>kept</p></main>'));
  });

  check("whole scalar operands retain type across nested Parts and iterator aliases", () => {
    const parts = {
      x: part('<hson:part:main str:label=%{caption?} num:n=%{step} data:rows=%{rows} <hson-part lib:at=leaf :label:str=%{caption} :value:num=^{n}/> <hson-part for:row:i=^{rows} lib:at=leaf :label:str="row ^{i}: ^{row.title} (%{step})" :value:num=^{row.value}/>/>'),
      leaf: { ...part('<hson:part:button str:title=%{label?} num:number=%{value} title=^{title} event:inspect "^{number}"/>'),
        events: { inspect: "<hson:event on:click num:argument_value=^{number} {local:CHECK(<'value' ^{argument_value}>)}>" } },
    };
    const map = hsonLiveMap.create({ components: { parts } });
    map.admit({ page: { document: map.parts.components.x.write({ caption: 'Title', step: -0, rows: [{ title: true, value: 1.25 }, { title: null, value: -2 }] }) } });
    assert.equal(map.doc.must('page').render(), complete_html('<main><button title="Title">-0</button><button title="row 0: true (-0)">1.25</button><button title="row 1: null (-0)">-2</button></main>'));
    for (const value of ['5', true, null, {}, [5]]) {
      const invalid = map.parts.components.x.write({ step: 5, rows: [{ title: 'x', value }] });
      assert.throws(() => map.admit({ invalid: { document: invalid } }), /":value:num" requires a num value/);
    }
    map.admit({ absent: { document: map.parts.components.x.write({ step: 5, rows: [] }) } });
    assert.equal(map.doc.must('absent').render(), complete_html('<main><button>5</button></main>'));
    const composed = expand_document_composition('page', () => parseUnstyledCompositionSource(map.parts.components.x.write({ step: -0, rows: [{ title: 'x', value: -0 }] })),
      document_composition_options(undefined), (_collection, name) => ({
        ...parseUnstyledCompositionSource(parts[name === 'leaf' ? 'leaf' : 'x'].document),
        ...(name === 'leaf' ? { events: new Map([["inspect", parse_part_event(parts.leaf.events.inspect)]]) } : {}),
      }));
    assert.deepEqual(composed.interactions.map(interaction =>
      action_event_arguments(fixed_event_application(interaction.eventArgs ?? [])?.data)?.materialize()), [{ value: -0 }, { value: -0 }]);
    const ordinal = hsonLiveMap.create({ components: { parts: { leaf: parts.leaf,
      x: part('<hson:part:main data:rows=%{rows} <hson-part for::i=^{rows} lib:at=leaf :value:num=^{i}/>/>') } } });
    ordinal.admit({ page: { document: ordinal.parts.components.x.write({ rows: [null, null] }) } });
    assert.match(ordinal.doc.must('page').render(), /<button>0<\/button><button>1<\/button>/);
  });

  check("bare str references keep their type, quoted primitives become text, and num rejects partial interpolation", () => {
    const example = (args: string) => hsonLiveMap.create({ components: { parts: {
      x: part(`<hson:part:main data:d=%{payload} <hson-part lib:at=leaf ${args}/> />`),
      leaf: part('<hson:part:p str:text=%{text} num:n=%{n} "^{text}:^{n}"/>'),
    } } });
    const bare = example(':text:str=^{d.value} :n:num=^{d.zero}');
    const quoted = example(':text:str="^{d.value}" :n:num=^{d.zero}');
    const forward = (map: ReturnType<typeof example>, value: string | number | boolean | null | { n: number }, name = "page") =>
      map.admit({ [name]: { document: map.parts.components.x.write({ payload: { value, zero: 0 } }) } });
    for (const value of [5, true, null, { n: 5 }]) {
      assert.throws(() => forward(bare, value), /":text:str" requires a str value/);
      assert.equal(bare.doc("page"), undefined);
    }
    forward(bare, "5");
    assert.equal(bare.doc.must("page").render(), complete_html("<main><p>5:0</p></main>"));
    for (const [name, value, text] of [["num", 5, "5"], ["truth", true, "true"], ["none", null, "null"],
      ["minus", -0, "-0"], ["word", "5", "5"]] as const) {
      forward(quoted, value, name);
      assert.equal(quoted.doc.must(name).render(), complete_html(`<main><p>${text}:0</p></main>`));
    }
    assert.throws(() => forward(quoted, { n: 5 }), /primitive/);
    assert.equal(quoted.doc("page"), undefined);
    for (const number of ['"0^{d.value}"', '"^{d.value}0"', '"^{d.value}^{d.value}"']) {
      assert.throws(() => example(`:text:str="x" :n:num=${number}`).parts.components.x.write({ payload: { value: 5 } }), /bare finite number/);
    }
  });

  check("optional scalar attributes and complete content positions omit without coercion", () => {
    const map = fixture('<hson:part:p title="prefix%{value?}suffix" "left%{value?}right" <b "kept"/>/>');
    map.admit({ absent: { document: map.parts.components.x.write() } });
    assert.equal(map.doc.must('absent').render(), complete_html('<p><b>kept</b></p>'));
    for (const value of [false, 0, '', null]) {
      const key = `v${String(value) || 'empty'}`;
      map.admit({ [key]: { document: map.parts.components.x.write({ value }) } });
      const doc = map.doc.must(key);
      assert.equal(doc.document.attrs.get({ kind: 'path', path: [0,0,1,0,0] }, 'title'), `prefix${value}suffix`);
      assert.equal(doc.render(), complete_html(`<p title="prefix${value}suffix">left${value}right<b>kept</b></p>`));
    }
  });

  check("optional local paths preserve missing versus invalid and present primitive values", () => {
    const map = fixture('<hson:part:p data:model="%{payload}" title="^{model.missing.deep?}" "^{model.missing?}" <i "^{model.value?}"/>/>');
    for (const value of [false, 0, '', null]) {
      const key = `v${String(value) || 'empty'}`;
      map.admit({ [key]: { document: map.parts.components.x.write({ payload: Hson.data.from({ value }) }) } });
      assert.equal(map.doc.must(key).document.attrs.get({ kind: 'path', path: [0,0,1,0,0] }, 'title'), undefined);
      if (value === '') assert.match(map.doc.must(key).render(), /<p><i><!--hson-boundary:[a-f0-9]+:empty:0--><\/i><\/p>/);
      else assert.equal(map.doc.must(key).render(), complete_html(`<p><i>${value}</i></p>`));
    }
    map.admit({ absent: { document: map.parts.components.x.write({ payload: Hson.data.from({}) }) } });
    assert.equal(map.doc.must('absent').render(), complete_html('<p><i></i></p>'));
    assert.throws(() => fixture('<hson:part:p data:model="%{payload}" "^{model.null.x?}"/>').admit({
      page: { document: '<hson-part lib:at=components/x :payload:data={<null null>}/>' },
    }), /Invalid Part path/);
    assert.throws(() => fixture('<hson:part:p "^{undeclared?}"/>').parts.components.x.write(), /local declaration/);
  });

  check("tagged authoring keeps optional markers inside quoted and unquoted references", () => {
    const document = Hson.document`<hson:part:p data:d="%{payload}" title=^{d.missing?} "%{content?}" "^{d.\"question?\"?}"/>`;
    const map = hsonLiveMap.create({ components: { parts: { x: part(document) } } });
    map.admit({ page: { document: map.parts.components.x.write({ payload: Hson.data.from({ 'question?': false }) }) } });
    assert.equal(map.doc.must('page').render(), complete_html('<p>false</p>'));
    assert.doesNotMatch(map.doc.must('page').hson(), /[%^]\{|undefined/);
  });

  check("optional Data and Document receiving roots carry absence into local uses", () => {
    const map = fixture('<hson:part:main data:model="%{payload?}" doc:control="%{content?}" title="^{model.title}" "^{model.label}" <hson-part ^{control}/>/>' );
    map.admit({ absent: { document: map.parts.components.x.write() } });
    assert.equal(map.doc.must('absent').render(), complete_html('<main></main>'));
    map.admit({ present: { document: map.parts.components.x.write({ payload: Hson.data.from({ title: 'T', label: false }), content: '<b @:inside "Body"/>' }) } });
    assert.equal(map.doc.must('present').render(), complete_html('<main title="T">false<b>Body</b></main>'));
    assert.throws(() => map.admit({ bad: { document: map.parts.components.x.write({ payload: Hson.data.from({}) }) } }), /Missing Part path/);
    // Local optionality does not relax the receiving declaration itself.
    assert.throws(() => fixture('<hson:part:main doc:c="%{content}" <hson-part ^{c?}/>/>' ).parts.components.x.write(), /missing Document input content/);
  });

  check("required references and unrelated errors stay strict beside optional absence", () => {
    for (const body of [
      '<hson:part:p data:d="%{data}" "%{optional?}:^{d.missing}"/>',
      '<hson:part:p data:d="%{data}" title="%{optional?}:^{d.missing}"/>',
    ]) {
      const map = fixture(body);
      assert.throws(() => map.admit({ bad: { document: map.parts.components.x.write({ data: Hson.data.fromSource('<>') }) } }), /Missing Part path/);
      assert.equal(map.doc('bad'), undefined);
    }
    for (const ref of ['%{x??}', '%{x?bad}', '^{d?.x}', '%{x.path?}']) {
      assert.throws(() => fixture(`<hson:part:p "${ref}"/>`).parts.components.x.write(), ref);
    }
    const literal = fixture('<hson:part:p "#{x?}"/>');
    literal.admit({ page: { document: literal.parts.components.x.write() } });
    assert.equal(literal.doc.must('page').render(), complete_html('<p>#{x?}</p>'));
    assert.throws(() => fixture('<hson:part:p <hson-part #{x}/>/>'), { code: 'HSON_PART_REFERENCE_INVALID' });
  });

  check("conditional Data demand defers empty iterators under optional roots", () => {
    const body = '<hson:part:main part:optional data:rows="%{rows}" data:model="%{payload}" <i for:row="^{rows}" "^{model.title}"/>/>';
    const evidence = signature(body);
    assert.equal(evidence.requiredness.get('rows'), 'required');
    assert.equal(evidence.requiredness.get('payload'), 'conditional');
    const map = fixture(body);
    const empty = map.parts.components.x.write({ rows: Hson.data.from([]) });
    assert.throws(() => map.admit({ empty: { document: empty } }), /exactly one/);
    const nonempty = map.parts.components.x.write({ rows: Hson.data.from([1]) });
    assert.throws(() => map.admit({ bad: { document: nonempty } }), /missing Data input payload/);
    assert.doesNotThrow(() => map.parts.components.x.write({ rows: Hson.data.from([1]), payload: Hson.data.fromSource('<title "yes">') }));
    const requiredRoot = fixture(body.replace(' part:optional', ''));
    assert.throws(() => requiredRoot.parts.components.x.write({ rows: Hson.data.from([]) }), /missing Data input payload/);
    for (const suffix of ['"%{scalar}"', '<hson-part ^{control}/>']) {
      const declarations = suffix.includes('control') ? ' doc:control="%{doc}"' : '';
      assert.throws(() => fixture(`<hson:part:main part:optional data:rows="%{rows}"${declarations} <i for:item="^{rows}" ${suffix}/>/>`)
        .parts.components.x.write({ rows: Hson.data.from([]) }), /missing (scalar|Document) input/);
    }
  });

  check("nested for and per ancestry and shadowed aliases retain lexical demand", () => {
    const body = '<hson:part:main part:optional data:rows="%{rows}" data:model="%{payload}" <section for:model="^{rows}" <b per:key:value="^{model}" "^{value}"/>/> <aside for:item="^{rows}" part:optional "^{model.missing?}"/>/>';
    assert.equal(signature(body).requiredness.get('payload'), 'conditional');
    const map = fixture(body);
    assert.throws(() => map.admit({ empty: { document: map.parts.components.x.write({ rows: Hson.data.from([]) }) } }), /exactly one/);
    // The root model declaration is shadowed; the inner value is the row's value.
    map.admit({ live: { document: map.parts.components.x.write({ rows: Hson.data.from([{ a: false }]), payload: Hson.data.fromSource('<unused 0>') }) } });
    assert.equal(map.doc.must('live').render(), complete_html('<main><section><b>false</b></section></main>'));
    const nested = '<hson:part:main part:optional data:rows="%{rows}" data:model="%{payload}" <section for:row="^{rows}" <b per:key:value="^{model}" "^{value}"/>/>/>';
    const other = fixture(nested);
    assert.throws(() => other.admit({ empty: { document: other.parts.components.x.write({ rows: Hson.data.from([]) }) } }), /exactly one/);
    assert.throws(() => other.admit({ bad: { document: other.parts.components.x.write({ rows: Hson.data.from([1]) }) } }), /missing Data input payload/);
    const optionalIterator = fixture('<hson:part:main data:rows="%{rows?}" <b for:row="^{rows}" "^{row}"/>/>');
    optionalIterator.admit({ page: { document: optionalIterator.parts.components.x.write() } });
    assert.equal(optionalIterator.doc.must('page').render(), complete_html('<main></main>'));
  });

  check("omitted arguments still prove names and representations", () => {
    for (const argument of [':extra:str="%{value?}"', ':block:data=^{d.missing?}', ':content:doc=^{d?}']) {
      const map = hsonLiveMap.create({ components: { parts: {
        x: part(`<hson:part:main data:d="%{payload?}" <hson-part lib:at=heading ${argument}/>/>`),
        heading: part('<hson:part:h1 "%{content?}"/>'),
      } } });
      assert.throws(() => map.admit({ bad: { document: map.parts.components.x.write() } }));
      assert.equal(map.doc('bad'), undefined);
    }
    const map = fixture('<hson:part:main data:d="%{payload?}" doc:c="%{content?}" "^{d?}" <hson-part ^{c?}/>/>' );
    const malformed: readonly Readonly<Record<string, string>>[] = [{ content: '<broken' }, { content: '' }];
    for (const input of malformed) {
      const authored = map.parts.components.x.write(input);
      assert.throws(() => map.admit({ bad: { document: authored } }));
    }
    assert.throws(() => map.parts.components.x.write({ payload: Hson.data.fromSource('<broken') }));
    const literal = map.parts.components.x.write({ payload: '<broken' });
    map.admit({ literal: { document: literal } });
    assert.match(map.doc.must('literal').render(), /&lt;broken/);
    let reads = 0;
    assert.throws(() => map.parts.components.x.write({ get payload() { reads++; return '<>'; } }));
    assert.equal(reads, 0);
    assert.throws(() => map.parts.components.x.write(Object.defineProperty({}, 'payload', { value: '<>' })));
    const direct = map.parts.components.x.write({ payload: false });
    assert.equal(direct, map.parts.components.x.write({ payload: Hson.data.from(false) }));
    assert.throws(() => Reflect.apply(map.parts.components.x.write, undefined, [{ 'payload:data': '<>' }]));
  });

  check("optional structured forwarding omits inputs and preserves independent Document occurrences", () => {
    const map = hsonLiveMap.create({ components: { parts: {
      host: part('<hson:part:main data:d="%{payload?}" doc:c="%{content?}" <hson-part lib:at=leaf :model:data=^{d?} :body:doc=^{c?}/> <hson-part lib:at=leaf :model:data=^{d?} :body:doc=^{c?}/>/>'),
      leaf: part('<hson:part:article data:d="%{model?}" doc:c="%{body?}" "^{d?}" <hson-part ^{c?}/>/>' ),
    } } });
    map.admit({ absent: { document: map.parts.components.host.write() } });
    assert.equal(map.doc.must('absent').render(), complete_html('<main><article></article><article></article></main>'));
    map.admit({ present: { document: map.parts.components.host.write({ payload: Hson.data.from(false), content: '<b @:inside "Body"/>' }) } });
    assert.equal(map.doc.must('present').render(), complete_html('<main><article>false<b>Body</b></article><article>false<b>Body</b></article></main>'));
    const authority = internal_livemap_aggregate_authority(map);
    const state = authority.documentScopes(authority.libraries()[2]!)!;
    const bodies = state.occurrences.filter(occurrence => occurrence.bindings.some(binding => binding.name === 'inside'));
    assert.equal(bodies.length, 2);
    assert.notEqual(bodies[0]!.rootQuid, bodies[1]!.rootQuid);
  });

  check("absent structural Document positions retire their local CSS subjects", () => {
    const map = hsonLiveMap.create({ components: { parts: {
      x: { ...part('<hson:part:main @:root doc:c="%{content?}" <h1 "Keep"/> <hson-part @:slot ^{c?}/>/>' ),
        css: { color: 'red', '@:slot': { color: 'blue' } } },
    } } });
    map.admit({ absent: { document: map.parts.components.x.write() } });
    assert.match(map.doc.must('absent').css.snapshot(), /color.*red/);
    assert.doesNotMatch(map.doc.must('absent').css.snapshot(), /color:blue/);
    const authority = internal_livemap_aggregate_authority(map), absent = authority.documentScopes(authority.libraries()[1]!)!;
    assert.ok(absent.occurrences.every(occurrence => occurrence.bindings.every(binding => binding.name !== 'slot')));
    assert.doesNotMatch(map.doc.must('absent').hson(), /hson-part|\^\{/);
    map.admit({ present: { document: map.parts.components.x.write({ content: '<b "Body"/>' }) } });
    assert.match(map.doc.must('present').css.snapshot(), /color.*blue/);
    assert.equal((map.doc.must('present').css.snapshot().match(/color:/g) ?? []).length, 2);
  });

  check("optional omission preserves atomicity, CSS ownership and identity lifecycle", () => {
    const map = hsonLiveMap.create({ components: { parts: {
      x: part('<hson:part:main @:root part:optional doc:c="%{content?}" <hson-part ^{c?}/>/>' , ':scope{color:red}'),
    } } });
    const owner = internal_livemap_aggregate_authority(map), before = capture_semantic_state(owner);
    const issued = enumerate_livemap_issued_quids(owner.identityEpoch().issued());
    let commits = 0, watches = 0;
    const off = map.commits.observe(() => commits++), unwatch = map.parts.components.x.watch(() => watches++);
    const authored = map.parts.components.x.write();
    assert.equal(commits, 0); assert.equal(watches, 1);
    assert.deepEqual(capture_semantic_state(owner), before);
    assert.deepEqual(enumerate_livemap_issued_quids(owner.identityEpoch().issued()), issued);
    const bad = map.parts.components.x.write({ content: '<i @000000001/>' });
    assert.throws(() => map.admit({ bad: { document: bad } }));
    assert.deepEqual(capture_semantic_state(owner), before);
    assert.deepEqual(enumerate_livemap_issued_quids(owner.identityEpoch().issued()), issued);
    assert.throws(() => map.admit({ absent: { document: authored } }), /exactly one/);
    assert.deepEqual(capture_semantic_state(owner), before);
    assert.equal(commits, 0); assert.equal(watches, 1);
    assert.deepEqual(enumerate_livemap_issued_quids(owner.identityEpoch().issued()), issued);
    map.admit({ present: { document: map.parts.components.x.write({ content: '<b @:inside "Body"/>' }) } });
    assert.match(map.doc.must('present').hson(), /"Body"/);
    assert.match(map.doc.must('present').css.snapshot(), /color.*red/);
    off(); unwatch();
  });

  if (isMainThread) {
    const worker = repository_typescript_worker(new URL(import.meta.url));
    try {
      assert.deepEqual(await new Promise((resolve, reject) => {
        worker.once('message', resolve); worker.once('error', reject);
        worker.once('exit', code => reject(Error(`Optional Part Worker exited ${code}`)));
      }), { groups, worker: true, hasDocument: false });
    } finally { await worker.terminate(); }
    console.log(`Optional Part parameters: ${groups} Node and ${groups} Worker groups passed.`);
  } else parentPort!.postMessage({ groups, worker: true, hasDocument: typeof document !== 'undefined' });
}

if (isMainThread) await test("Optional Part input and write completeness in Node and Worker", checkAcceptance);
else await checkAcceptance();
