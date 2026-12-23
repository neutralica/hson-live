import assert from "node:assert/strict";
import { Hson } from "../../src/hson-authoring.ts";
import { hsonLiveMap } from "../../src/api/livemap/livemap.public.ts";
import { hsonTransform } from "../../src/api/transform/transform.facade.ts";
import { tokenize_authored_document_library, tokenize_hson } from "../../src/api/transform/parsers/tokenize-hson.ts";
import { parse_hson } from "../../src/api/transform/parsers/parse-hson.ts";
import { read_transform_error_details } from "../../src/core/errors.ts";
import { parse_hson_with_provenance } from "../../src/internal/hson-source-provenance/parse-hson-with-provenance.ts";

/** The same public/source contract runs in Node and a Worker. */
export function run_attribute_quoting_cases(): number {
  let checks = 0;
  const documentTokens = (source: string) => tokenize_hson(source, 0, undefined, [], undefined, [], "document");
  const reject = (source: string, code: string, value?: string, scan: (source: string) => unknown = parse_hson): void => {
    assert.throws(() => scan(source), error => {
      const details = read_transform_error_details(error);
      assert.equal(details?.code, code, source);
      if (value !== undefined) {
        const start = source.indexOf(value);
        assert.equal(details?.source?.index, start, source);
        assert.equal(details?.related?.find(item => item.role === "value-end")?.source.index, start + value.length, source);
      }
      return true;
    });
    checks++;
  };
  for (const value of ["column", "/slides", "2", "true", "null", "雪", String.raw`literal\n`]) {
    reject(`<p title=${value}/>`, "HSON_ATTRIBUTE_QUOTES_REQUIRED", value);
    const quoted = hsonTransform.fromHson(`<p title=${JSON.stringify(value)}/>`).toHson().serialize();
    assert.equal(quoted, `<p title=${JSON.stringify(value)}/>`);
    checks++;
  }
  for (const tag of ["div", "hson-partial"]) for (const name of ["lib", "at"]) {
    reject(`<${tag} ${name}=components/>`, "HSON_ATTRIBUTE_QUOTES_REQUIRED", "components");
    assert.doesNotThrow(() => parse_hson(`<${tag} ${name}="not/a/selector"/>`));
    assert.doesNotThrow(() => parse_hson(`<${tag} ${name}=%{parameter}/>`));
    checks++;
  }
  for (const tag of ["hson-part", "HSON-PART", "'hson-part'"]) {
    assert.doesNotThrow(() => parse_hson(`<${tag} lib=components lib:at=slide/>`));
    assert.doesNotThrow(() => parse_hson(`<${tag} lib:at=components/slide/>`));
    reject(`<${tag} lib:at="components/slide"/>`, "HSON_PART_COORDINATES_INVALID", '"components/slide"');
    reject(`<${tag} at=components/slide/>`, "HSON_PART_COORDINATES_INVALID");
    checks++;
  }
  for (const [name, value] of [["lib", "a/b"], ["lib:at", "/b"], ["lib:at", "a/"], ["lib:at", "a/b/c"], ["lib:at", String.raw`a\b`], ["lib:at", "${literal}"]]) {
    reject(`<hson-part ${name}=${value}/>`, "HSON_PART_SELECTOR_INVALID", value);
  }
  reject('<hson-part :Lib:str=components/>', "HSON_ATTRIBUTE_QUOTES_REQUIRED", "components");
  for (const value of ["pre%{bar}", "%{bar}post", "%{bar}%{other}", "components/^{item.kind}"]) {
    for (const [tag, name] of [["p", "title"], ["hson-part", ":payload:str"]]) {
      reject(`<${tag} ${name}=${value} next="kept"/>`, "HSON_ATTRIBUTE_QUOTES_REQUIRED", value);
      assert.doesNotThrow(() => parse_hson(`<${tag} ${name}=${JSON.stringify(value)}/>`));
      checks++;
    }
  }
  const references = ["%{bar}", "%{bar?}", "^{slide.title}", "^{slide.items.0.label?}",
    ...["a b", "/>[]<", "brace}key", 'quote"key', "slash\\key", "equals=key", "#{key}", "雪", "line\nkey", ""]
      .map(key => `^{slide.${JSON.stringify(key)}.0?}`)];
  for (const value of references) {
    const source = `<main <p title=${value} id="after"/>/>`;
    assert.deepEqual(parse_hson(source), parse_hson(`<main <p title=${JSON.stringify(value)} id="after"/>/>`));
    const token = tokenize_hson(source).find(token => token.kind === "OPEN" && token.tag === "p");
    assert.equal(token?.kind, "OPEN");
    if (token?.kind !== "OPEN") throw new Error("Missing element token");
    const attr = token.rawAttrs[0]!;
    assert.deepEqual(attr.value, { text: value, quoted: false });
    assert.equal(source.slice(attr.start.index, attr.end.index + 1), `title=${value}`);
    checks++;
  }
  const boundaryKeys = ["a b", "a>b", "a<b", "a/>b", 'quote" > key', String.raw`slash\ > key`];
  const boundaryReferences = boundaryKeys.map(key => `^{slide.${JSON.stringify(key)}}`);
  for (const value of ["%{name}", "%{name?}", ...boundaryReferences]) {
    for (const content of ['"Hello"', '<b/>']) {
      const source = `<p title=${value}${content}/>`;
      assert.deepEqual(parse_hson(source), parse_hson(`<p title=${JSON.stringify(value)} ${content}/>`));
      const tokens = tokenize_hson(source);
      assert.deepEqual(documentTokens(source), tokens);
      const token = tokens[0];
      if (token?.kind !== "OPEN") throw new Error("Missing compact element token");
      assert.deepEqual(token.rawAttrs[0]?.value, { text: value, quoted: false });
      assert.equal(token.rawAttrs[0]?.end.index, source.indexOf(value) + value.length - 1);
      assert.deepEqual(parse_hson_with_provenance(source).provenance.range({
        kind: "attribute", owner: [0], name: "title", role: "value",
      }), { start: 9, end: 9 + value.length });
      checks++;
    }
  }
  for (const value of ["%{name}suffix", "%{a}%{b}"]) for (const content of ["", '"Hello"', '<b/>']) {
    for (const scan of [parse_hson, documentTokens]) {
      reject(`<p title=${value}${content}/>`, "HSON_ATTRIBUTE_QUOTES_REQUIRED", value, scan);
    }
  }
  const malformedReferences = [...boundaryReferences.map(value => value.slice(0, -1) + ".}"),
    '^{slide["a b"]}', String.raw`^{slide."bad\q>b"}`];
  for (const value of malformedReferences) {
    for (const source of [`<p title=${value} next="ok"/>`, `<main\r\n <p title=${value} next="ok"/>/>`,
      `<p title=${value}"Hello"/>`, `<p title=${value}`]) {
      for (const scan of [parse_hson, documentTokens]) {
        reject(source, "HSON_PART_REFERENCE_INVALID", value, scan);
      }
    }
  }
  for (const value of ["%{}", "%{bar", "^{bar..x}", "^{bar.01}", "^{bar.-1}", "^{bar.9007199254740992}",
    '^{bar."bad\\q"}', "^{bar?x}", "#{bar}"]) {
    reject(`<p title=${value}/>`, "HSON_PART_REFERENCE_INVALID", value);
  }
  reject('<p title=%{bar', "HSON_PART_REFERENCE_INVALID", "%{bar");
  reject('<p title=/>', "HSON_ELEMENT_ATTRIBUTE_VALUE_INVALID");
  reject("<p title='one'/>", "HSON_QUOTE_KIND_UNSUPPORTED");
  reject(String.raw`<p title="bad\q"/>`, "invalid-json-escape");
  reject('<p title="unfinished/>', "HSON_STRING_UNTERMINATED");
  reject('<p title=%{bar}id="next"/>', "HSON_ATTRIBUTE_QUOTES_REQUIRED", "%{bar}id=");
  assert.throws(() => parse_hson('<main\r\n <p title=雪/>/>'), error => {
    assert.deepEqual(read_transform_error_details(error)?.source, { index: 17, line: 2, column: 11 });
    return true;
  });
  assert.doesNotThrow(() => parse_hson('<p title="" id="a"class="b" disabled/>'));
  assert.equal(Hson.document`<p part:optional="part:optional"/>`, '<p part:optional/>');
  reject('<p hson:part="hson:part"/>', "HSON_PART_DECLARATION_INVALID");
  assert.throws(() => parse_hson('<hson-part ^{body} lib:at=leaf/>'), /Structural hson-part/);
  checks += 4;

  for (const run of [() => Hson.document`<p title=${"x"}/>`, () => Hson.document`<p title=pre${"x"}/>`,
    () => Hson.document`<p title=%{${"bar"}}/>`, () => Hson.document`<p title=^{data."${"key"}"}/>`]) {
    assert.throws(run, error => read_transform_error_details(error)?.code === "HSON_INTERPOLATION_POSITION_INVALID");
    checks++;
  }
  assert.equal(Hson.document`<hson-part lib:at=components/${"leaf"}/>`, '<hson-part lib:at=components/leaf/>');
  assert.equal(Hson.document`<p title="${false}"/>`, '<p title="false"/>');
  assert.equal(Hson.document`<p title="pre${null}${2}post"/>`, '<p title="prenull2post"/>');
  assert.throws(() => Hson.document`<p title="${undefined}"/>`, error => read_transform_error_details(error)?.code === "HSON_QUOTED_INTERPOLATION_STRING_REQUIRED");
  assert.deepEqual((Hson.data.parse`<n 2 enabled true items «null, -0»>`).materialize(), { n: 2, enabled: true, items: [null, -0] });
  const node = hsonTransform.fromHson('<p title="literal\\\\n"/>').toNode();
  assert.deepEqual(hsonTransform.fromBinary(hsonTransform.fromNode(node).toBinary().serialize()).toNode(), node);
  assert.equal(hsonTransform.fromNode(node).toHson().serialize(), '<p title="literal\\\\n"/>');
  checks += 6;

  const part = (document: string): { document: string } => ({ document });
  for (const quoted of [false, true]) {
    const operand = (value: string) => quoted ? JSON.stringify(value) : value;
    const map = hsonLiveMap.create({ components: { parts: {
      outer: part(`<hson:part:section data:rows=${operand('%{items}')} doc:content=${operand('%{body}')} title=${operand('%{title}')}
        <b for:item:index=${operand('^{rows}')} data-index=${operand('^{index}')} "^{item.label}"/>
        <hson-part lib:at=leaf :title:str=${operand('^{rows.0.label}')} :info:data=^{rows.0}/>
        <hson-part ^{content}/>
        <i part:optional title=${operand('%{absent?}')}/>
        <aside lib="unresolvable/a/b" at="anything/a/b"/>/>`),
      leaf: part(`<hson:part:p data:info=${operand('%{info}')} title=${operand('%{title}')} "^{info.label}"/>`),
    } }, page: { document: `<hson-part lib=components lib:at=outer :title:str="Heading"
      :items:arr={«<label "item">»} :body:doc=${JSON.stringify('<i "body"/>')}/>` } });
    assert.equal(map.doc.must('page').render(), '<!doctype html><html><head></head><body><section title="Heading"><b data-index="0">item</b><p title="item">item</p><i>body</i><aside at="anything/a/b" lib="unresolvable/a/b"></aside></section></body></html>');
    const qualified = hsonLiveMap.create({ components: { parts: { leaf: part('<hson:part:p title=%{bar}/>' ) } },
      page: { document: `<hson-part lib:at=components/leaf :bar:str="whole"/>` } });
    assert.equal(qualified.doc.must('page').render(), '<!doctype html><html><head></head><body><p title="whole"></p></body></html>');
    checks += 2;
  }
  const prefix = '<main\r\n <p "😀"/> // independent element\r\n <hson-part lib:at=components/leaf ';
  for (const kind of ["data", "obj", "arr", "doc"]) {
    const name = `:payload:${kind}`;
    const operand = '^{rows.0}';
    const quoted = JSON.stringify(operand);
    reject(`${prefix}${name}=${quoted}/>/>`, "HSON_PART_ARGUMENT_INVALID", quoted, tokenize_authored_document_library);
    const source = `${prefix}${name}=${operand}/>/>`;
    const token = tokenize_authored_document_library(source).find(token => token.kind === "OPEN" && token.tag === "hson-part");
    if (token?.kind !== "OPEN") throw new Error("Missing Part connector token");
    const attr = token.rawAttrs.find(attr => attr.name === name);
    assert.ok(attr);
    assert.deepEqual(attr.value, { text: operand, quoted: false });
    assert.equal(attr.start.index, prefix.length);
    assert.equal(attr.end.index + 1, source.indexOf(operand) + operand.length);
    checks++;
  }
  const library = 'part-Snow', member = 'name_quoted';
  assert.throws(() => hsonLiveMap.create({ ["part 雪"]: { parts: { [member]: part('<hson:part:p/>') } } }));
  assert.throws(() => hsonLiveMap.create({ [library]: { parts: { ['na "& 雪']: part('<hson:part:p/>') } } }));
  const unusual = hsonLiveMap.create({ [library]: { parts: { [member]: part('<hson:part:p "kept"/>') } },
    page: { document: `<hson-part lib=${library} lib:at=${member}/>` } });
  assert.equal(unusual.doc.must('page').render(), '<!doctype html><html><head></head><body><p>kept</p></body></html>');
  return checks + 1;
}
