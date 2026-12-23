import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import textmate from "vscode-textmate";
import oniguruma from "vscode-oniguruma";

const { Registry, INITIAL, parseRawGrammar } = textmate;
const { loadWASM, OnigScanner, OnigString } = oniguruma;
const require = createRequire(import.meta.url);

async function grammarHarness() {
  const wasmPath = require.resolve("vscode-oniguruma/release/onig.wasm");
  await loadWASM((await readFile(wasmPath)).buffer);

  const grammarPaths = new Map([
    ["source.hson", new URL("../syntaxes/hson.tmLanguage.json", import.meta.url)],
    ["markdown.hson.codeblock", new URL("../syntaxes/markdown-hson-codeblock.tmLanguage.json", import.meta.url)],
  ]);

  const markdownHostGrammar = {
    scopeName: "text.html.markdown",
    patterns: [
      {
        name: "markup.fenced_code.block.markdown",
        begin: "(^|\\G)( {0,3})(`{3,})[ \\t]*(?=([^`]*)?$)",
        beginCaptures: {
          3: { name: "punctuation.definition.markdown" },
          4: { name: "fenced_code.block.language" },
        },
        end: "(^|\\G)(?:\\2| {0,3})(\\3`*)[ \\t]*$",
        endCaptures: { 2: { name: "punctuation.definition.markdown" } },
      },
      {
        name: "markup.fenced_code.block.markdown",
        begin: "(^|\\G)( {0,3})(~{3,})[ \\t]*(?=(.*)$)",
        beginCaptures: {
          3: { name: "punctuation.definition.markdown" },
          4: { name: "fenced_code.block.language" },
        },
        end: "(^|\\G)(?:\\2| {0,3})(\\3~*)[ \\t]*$",
        endCaptures: { 2: { name: "punctuation.definition.markdown" } },
      },
      { name: "meta.paragraph.markdown", match: ".+" },
    ],
  };

  const createRegistry = () => new Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (patterns) => new OnigScanner(patterns),
      createOnigString: (value) => new OnigString(value),
    }),
    loadGrammar: async (scopeName) => {
      if (scopeName === "text.html.markdown") {
        return parseRawGrammar(JSON.stringify(markdownHostGrammar), "markdown-host.json");
      }
      const path = grammarPaths.get(scopeName);
      if (path === undefined) return null;
      const grammar = parseRawGrammar(await readFile(path, "utf8"), path.pathname);
      return grammar;
    },
    getInjections: (scopeName) => scopeName === "text.html.markdown"
      ? ["markdown.hson.codeblock"]
      : [],
  });

  const registry = createRegistry();

  async function tokenize(scopeName, source) {
    const grammar = await registry.loadGrammar(scopeName);
    assert.ok(grammar, `missing grammar ${scopeName}`);
    const tokens = [];
    let stack = INITIAL;
    for (const [lineNumber, line] of source.split("\n").entries()) {
      const result = grammar.tokenizeLine(line, stack);
      tokens.push(...result.tokens.map((token) => ({
        line: lineNumber,
        text: line.slice(token.startIndex, token.endIndex),
        scopes: token.scopes,
      })));
      stack = result.ruleStack;
    }
    return tokens;
  }

  function has(tokens, text, scope) {
    // Captured punctuation may split a declaration while retaining its enclosing scope.
    return tokens.some((token, index) => {
      let value = '';
      while (tokens[index]?.line === token.line && tokens[index].scopes.includes(scope)) {
        value += tokens[index++].text;
        if (value === text) return true;
        if (!text.startsWith(value)) break;
      }
      return false;
    });
  }

  function hasScope(tokens, scope) {
    return tokens.some((token) => token.scopes.includes(scope));
  }

  return { tokenize, has, hasScope, createRegistry };
}

const { tokenize, has, hasScope, createRegistry } = await grammarHarness();

await test("GFX02 element header highlighting", async () => {
  const graphics = await tokenize("source.hson", '<div hson:part #meter .panel .interactive\n  --intensity=^{intensity} --distance="?{track «distance» OR 0}"/>');
  for (const value of ["meter", "panel", "interactive"]) {
    assert.ok(has(graphics, value, "entity.other.attribute-name.shorthand.hson"));
    assert.ok(!has(graphics, value, "constant.language.flag.hson"));
  }
  for (const name of ["--intensity", "--distance"]) {
    assert.ok(has(graphics, name, "entity.other.attribute-name.custom-property.hson"));
  }
  assert.ok(has(graphics, "^", "keyword.operator.interpolation.caret.hson"));
  assert.ok(!hasScope(await tokenize("source.hson", '<div ".panel #meter --intensity"/>'),
    "entity.other.attribute-name.shorthand.hson"));
});

await test("GFX02 R4 highlights flush-left header terms and comment-separated assignments", async () => {
  const tokens = await tokenize("source.hson", '<div hson:part\n#meter\n.panel\n--distance // note\n// next line\n=^{distance}\n--color="red"/>');
  for (const term of ["meter", "panel"]) {
    assert.ok(has(tokens, term, "entity.other.attribute-name.shorthand.hson"), term);
    assert.ok(!has(tokens, term, "constant.language.flag.hson"), term);
  }
  for (const name of ["--distance", "--color"]) {
    assert.ok(has(tokens, name, "entity.other.attribute-name.custom-property.hson"), name);
  }
  assert.ok(has(tokens, "=", "keyword.operator.assignment.hson"));
  assert.ok(has(tokens, "^", "keyword.operator.interpolation.caret.hson"));
});

await test("GFX02 R7 retains pending assignment across comment trivia", async () => {
  for (const assignment of ["--first=// after", "--first// before\n= // after"]) {
    const source = '<div hson:part\n' + assignment + '\n// next\n\n^{distance}// trailing\n.second\n--third="red"/>';
    const tokens = await tokenize("source.hson", source);
    for (const name of ["--first", "--third"]) {
      assert.ok(has(tokens, name, "entity.other.attribute-name.custom-property.hson"), name);
    }
    for (const comment of [" after", " next", " trailing"]) {
      assert.ok(has(tokens, comment, "comment.line.double-slash.hson"), comment);
    }
    assert.ok(has(tokens, "=", "keyword.operator.assignment.hson"));
    assert.ok(has(tokens, "^", "keyword.operator.interpolation.caret.hson"));
    assert.ok(has(tokens, "second", "entity.other.attribute-name.shorthand.hson"));
  }
  const tokens = await tokenize("source.hson", '<div --x=// note\n"red" --y="blue"/>');
  assert.ok(has(tokens, "red", "meta.attribute.value.hson"));
  assert.ok(has(tokens, "--y", "entity.other.attribute-name.custom-property.hson"));
});

await test("GFX02 R10 highlights whole assignment operands and the remaining header", async () => {
  const cases = [
    ['"red"', "red", "meta.attribute.value.hson"],
    ["^{settings.color}", "^", "keyword.operator.interpolation.caret.hson"],
    ['?{settings «"x}y"» OR "red}"}', "red}", "meta.maintained-choice.hson"],
    ['?{settings «x» OR// nested\n ?{other «x» OR "blue}"}}', "blue}", "meta.maintained-choice.hson"],
  ];
  for (const [operand, sample, scope] of cases) {
    for (const assignment of ["--first=// after", "--first// before\n= // after"]) {
      const source = '<div hson:part\n' + assignment + '\n// next\n\n' + operand
        + '// trailing\n#id .panel --next="blue" title="caption"/>';
      const tokens = await tokenize("source.hson", source);
      assert.ok(has(tokens, "--first", "entity.other.attribute-name.custom-property.hson"), source);
      assert.ok(has(tokens, "=", "keyword.operator.assignment.hson"), source);
      assert.ok(has(tokens, sample, scope), source);
      for (const comment of [" after", " next", " trailing"]) {
        assert.ok(has(tokens, comment, "comment.line.double-slash.hson"), source);
      }
      assert.ok(has(tokens, "id", "entity.other.attribute-name.shorthand.hson"), source);
      assert.ok(has(tokens, "panel", "entity.other.attribute-name.shorthand.hson"), source);
      assert.ok(has(tokens, "--next", "entity.other.attribute-name.custom-property.hson"), source);
      assert.ok(has(tokens, "title", "entity.other.attribute-name.hson"), source);
      assert.ok(has(tokens, "caption", "meta.attribute.value.hson"), source);
      assert.ok(!has(tokens, "caption", "meta.maintained-choice.hson"), source);
    }
  }
});

await test("Editor grammar", async () => {
  const quads = await tokenize("source.hson", '<nav @:navigation <a @:next/> <hson-part @:content lib=parts lib:at=content/>/>');
  for (const declaration of ['@:navigation', '@:next', '@:content']) {
    assert.ok(has(quads, declaration, 'constant.other.quad.hson'));
    assert.ok(!has(quads, declaration, 'constant.other.quid.hson'));
  }
  assert.ok(has(await tokenize('source.hson', '<p @:text"Text"/>'), '@:text', 'constant.other.quad.hson'));
  for (const invalid of ['@:bad-name', '@:123', '@:' + 'x'.repeat(129)]) {
    assert.ok(!hasScope(await tokenize('source.hson', '<p ' + invalid + '/>'), 'constant.other.quad.hson'));
  }

  for (const [source, kind, pieces] of [
    ['<p @:identity next="after"/>\n<b/>', 'quad', [['@', 'punctuation.definition.identity.hson'], [':', 'punctuation.separator.identity.hson'], ['identity', 'constant.other.identity.hson']]],
    ['<p @012345678 next="after"/>\n<b/>', 'quid', [['@', 'punctuation.definition.identity.hson'], ['012345678', 'constant.other.identity.hson']]],
  ]) {
    const actual = await tokenize('source.hson', source);
    const begin = actual.findIndex(token => token.text === '@');
    assert.deepEqual(actual.slice(begin, begin + pieces.length).map(({ text, scopes }) => ({ text, scopes })), pieces.map(([text, scope]) => ({ text, scopes: ['source.hson', 'variable.other.constant.hson', `constant.other.${kind}.hson`, ...(scope === 'punctuation.separator.identity.hson' ? ['keyword.operator.hson'] : []), scope] })));
    assert.deepEqual(actual.find(token => token.text === 'next')?.scopes, ['source.hson', 'entity.other.attribute-name.hson']);
    assert.deepEqual(actual.filter(token => token.line === 1), (await tokenize('source.hson', '<b/>')).map(token => ({ ...token, line: 1 })));
  }
  for (const source of ['<p "@:literal @012345678"/>', '// @:comment @012345678', '<p "%{d.\\"@:key\\"} ^{d.\\"@012345678\\"} ${value}"/>']) {
    assert.ok(!(await tokenize('source.hson', source)).some(token => token.scopes.includes('constant.other.identity.hson')), source);
  }
  for (const value of ['@01234567', '@0123456789', '@iiiiiiiii']) {
    assert.ok(!hasScope(await tokenize('source.hson', `<p ${value}/>`), 'constant.other.quid.hson'), value);
  }

  const header = await tokenize('source.hson', '<button :model:data="one" data:model="two" part:optional="true" disabled/>\n<next part:optional/>');
  for (const [name, scope] of [['button', 'entity.name.type.hson'], ['model', 'meta.attribute.local-name.hson'],
    ['data:model', 'entity.other.attribute-name.receiving.hson'], ['part:optional', 'keyword.other.directive.hson'],
    ['disabled', 'constant.language.flag.hson']]) assert.ok(has(header, name, scope), name);
  assert.ok(!hasScope(header, 'entity.other.attribute-name.sending.hson'));
  assert.deepEqual([0, 1].map(line => header.filter(token => token.line === line && token.text === ':'
    && token.scopes.at(-1) === 'punctuation.separator.attribute.hson').length), [4, 1]);
  for (const value of ['one', 'two', 'true']) assert.deepEqual(header.find(token => token.text === value)?.scopes, ['source.hson', 'meta.attribute.value.hson', 'string.quoted.double.hson']);
  assert.deepEqual((await tokenize('source.hson', '<button class=card disabled/>')).filter(token => ['class', 'card', 'disabled'].includes(token.text)).map(({ text, scopes }) => ({ text, scopes })), [
    { text: 'class', scopes: ['source.hson', 'entity.other.attribute-name.hson'] },
    { text: 'card', scopes: ['source.hson', 'string.unquoted.attribute-value.hson'] },
    { text: 'disabled', scopes: ['source.hson', 'constant.language.flag.hson'] },
  ]);
  for (const source of ['<button disabled\n<next enabled/>', '<button disabled // hidden fake=value\n<next enabled/>', '<button value="unfinished\n<next enabled/>', '<button value=\n<next enabled/>', '<button value="escaped \\\" disabled"\n<next enabled/>']) {
    const actual = await tokenize('source.hson', source);
    assert.deepEqual(actual.find(token => token.text === 'next')?.scopes, ['source.hson', 'entity.name.type.hson'], source);
    assert.deepEqual(actual.find(token => token.text === 'enabled')?.scopes, ['source.hson', 'constant.language.flag.hson'], source);
    assert.ok(!actual.some(token => token.text === 'disabled' && token.scopes.includes('string.quoted.double.hson') && token.scopes.includes('constant.language.flag.hson')), source);
  }
  // Hson name punctuation does not delimit a primitive keyword prefix.
  for (const name of ['true-flag', 'false.key', 'null:flag']) {
    for (const assigned of [false, true]) {
      const source = `<item ${name}${assigned ? '="value"' : ''} disabled data:model="done"/> <next enabled/>`;
      const actual = await tokenize('source.hson', source);
      const expected = await tokenize('source.hson', `<item ordinary${assigned ? '="value"' : ''} disabled data:model="done"/> <next enabled/>`);
      const baseScope = assigned ? 'entity.other.attribute-name.hson' : 'constant.language.flag.hson';
      assert.ok(has(actual, name, baseScope));
      const first = actual.findIndex(token => name.startsWith(token.text) && token.scopes.includes(baseScope));
      let end = first, combined = '';
      while (combined.length < name.length) combined += actual[end++].text;
      assert.equal(combined, name);
      assert.deepEqual([...actual.slice(0, first), { ...actual[first], text: 'ordinary', scopes: ['source.hson', baseScope] }, ...actual.slice(end)], expected, source);
    }
  }
  const keywordFlags = await tokenize('source.hson', '<item true-flag false.key null:flag/>');
  assert.deepEqual(keywordFlags.filter(token => token.scopes.includes('constant.language.flag.hson')).map(token => token.text), ['true-flag', 'false.key', 'null', ':', 'flag']);
  for (const primitive of ['true', 'false', 'null']) {
    const actual = await tokenize('source.hson', `<value ${primitive}>\n<next enabled/>`);
    assert.deepEqual(actual.find(token => token.text === primitive)?.scopes, ['source.hson', `constant.language.${primitive === 'null' ? 'null' : 'boolean'}.hson`]);
    assert.deepEqual(actual.filter(token => token.line === 1), (await tokenize('source.hson', '<next enabled/>')).map(token => ({ ...token, line: 1 })));
    const assigned = await tokenize('source.hson', `<item ${primitive}="value" disabled/>`);
    assert.deepEqual(assigned.find(token => token.text === primitive)?.scopes, ['source.hson', 'entity.other.attribute-name.hson']);
    assert.deepEqual(assigned.find(token => token.text === 'disabled')?.scopes, ['source.hson', 'constant.language.flag.hson']);
  }
  for (const trivia of ['\n', '\r\n  ', '\n\n\t']) {
    for (const value of ['"done"', 'plain', String.raw`"^{d.\"odd}key\"]} after"`]) {
      const source = `<item true-flag data:model${trivia}=\n  ${value} disabled next="kept"/>\n<next enabled/>`;
      const actual = await tokenize('source.hson', source);
      // A prior-line name remains provisionally a flag: TextMate cannot look
      // ahead into another physical line. Assignment and all following tokens
      // must still be identical to the ordinary same-line assignment.
      assert.ok(has(actual, 'data:model', 'entity.other.attribute-name.receiving.hson'));
      assert.ok(has(actual, 'data:model', 'constant.language.flag.hson'));
      const expected = await tokenize('source.hson', `<item true-flag data:model=${value} disabled next="kept"/>\n<next enabled/>`);
      const tail = tokens => {
        const start = tokens.findIndex(token => token.text === '='); assert.ok(start >= 0, source);
        return tokens.slice(start).filter(token => token.text.trim()).map(({ text, scopes }) => ({ text, scopes }));
      };
      assert.deepEqual(tail(actual), tail(expected), source);
    }
  }
  for (const name of ['true', 'false', 'null', 'true-flag', 'false.key', 'data:model']) {
    for (const trivia of [' \t', '\n', ' \r\n\t', ' // pending\n\n  ']) {
      const suffix = ' disabled extra:key=plain @:identity/> <next enabled/>\n<value false>';
      const source = `<item ${name}${trivia}= "done"` + suffix;
      const actual = await tokenize('source.hson', source);
      const expected = await tokenize('source.hson', `<item ${name}="done"` + suffix);
      const tail = tokens => tokens.slice(tokens.findIndex(token => token.text === '='))
        .filter(token => token.text.trim()).map(({ text, scopes }) => ({ text, scopes }));
      assert.deepEqual(tail(actual), tail(expected), source);
      assert.ok(has(actual, name, trivia.includes('\n') ? 'constant.language.flag.hson' : 'entity.other.attribute-name.hson'), source);
    }
  }
  const consecutive = '<item true\n="one" false\n=two null\n="three" :key:data="four" true-flag false.key null:flag/> <next enabled/>';
  const ordinaryConsecutive = await tokenize('source.hson', consecutive.replaceAll('\n', ' '));
  assert.deepEqual((await tokenize('source.hson', consecutive)).filter(token => token.text.trim()).map(({ text, scopes }) => ({ text, scopes })),
    ordinaryConsecutive.filter(token => token.text.trim()).map(({ text, scopes }) => ({ text,
      scopes: ['true', 'false', 'null'].includes(text) && !scopes.includes('meta.attribute.qualifier.hson') ? ['source.hson', 'constant.language.flag.hson'] : scopes })));

  for (const source of ['<item true-flag false.key null:flag', '<item true-flag\n<next enabled/>', '<item data:model\n=\n<next enabled/>',
    '<item true\n<next enabled/>', '<item false\n=\n<next enabled/>', '<item null // pending\n<next enabled/>']) {
    const actual = await tokenize('source.hson', source);
    if (source.includes('<next')) {
      assert.deepEqual(actual.find(token => token.text === 'next')?.scopes, ['source.hson', 'entity.name.type.hson'], source);
      assert.deepEqual(actual.find(token => token.text === 'enabled')?.scopes, ['source.hson', 'constant.language.flag.hson'], source);
    } else assert.deepEqual(actual.filter(token => token.scopes.includes('constant.language.flag.hson')).map(token => token.text), ['true-flag', 'false.key', 'null', ':', 'flag']);
  }
  assert.deepEqual((await tokenize('source.hson', '<item disabled\n  enabled/>')).filter(token => token.scopes.includes('constant.language.flag.hson')).map(token => token.text), ['disabled', 'enabled']);

  const structural = await tokenize('source.hson', '<hson-part part:optional ^{control}/>\n<b/>');
  assert.deepEqual(structural.filter(token => token.scopes.includes('constant.language.flag.hson')).map(token => token.text), ['part', ':', 'optional']);
  assert.ok(has(structural, '^', 'keyword.operator.interpolation.caret.hson'));
  assert.deepEqual(structural.find(token => token.text === 'b')?.scopes, ['source.hson', 'entity.name.type.hson']);
  for (const [sigil, scope] of [['%', 'percent'], ['^', 'caret']]) {
    const actual = await tokenize('source.hson', `<p title=prefix${sigil}{value} disabled/>`);
    assert.ok(has(actual, sigil, `keyword.operator.interpolation.${scope}.hson`));
    assert.ok(has(actual, 'disabled', 'constant.language.flag.hson'));
  }
  assert.ok(!hasScope(await tokenize('source.hson', '<p title=@:text value=@012345678/>'), 'constant.other.identity.hson'));

  const references = await tokenize("source.hson", '<main data:d="%{payload}" title="^{d.title}" <hson-part ^{control}/>/ >');
  assert.ok(hasScope(references, "meta.part.incoming.hson"));
  assert.ok(hasScope(references, "meta.part.local.hson"));
  const oldReferences = await tokenize('source.hson', '<p title="#{d.title}" "#{d.title}"/>');
  assert.ok(!hasScope(oldReferences, 'meta.part.local.hson'));
  assert.ok(!hasScope(oldReferences, 'keyword.operator.interpolation.caret.hson'));

  // Compare the complete following-token sequence, including on the same line.
  for (const sigil of ['%', '^', '$']) {
    for (const key of ['odd}key', 'quote"key', 'slash\\key', 'slash\\"}key', '']) {
      const value = JSON.stringify(`${sigil}{d[${JSON.stringify(key)}][0]["nested"]} plain`);
      const source = `<p value=${value} next="after" "tail"/>\n<b next="after" "tail"/>`;
      const actual = await tokenize('source.hson', source);
      const expected = await tokenize('source.hson', '<p value="safe" next="after" "tail"/>\n<b next="after" "tail"/>');
      const tail = tokens => tokens.slice(tokens.findIndex(token => token.text === 'next'));
      assert.deepEqual(tail(actual), tail(expected), source);
      const plain = actual.find(token => token.text === ' plain');
      assert.deepEqual(plain?.scopes, ['source.hson', 'meta.attribute.value.hson', 'string.quoted.double.hson'], source);
    }
    for (const unfinished of [`${sigil}{d`, `${sigil}{d[`, `${sigil}{d[\\"odd}key`]) {
      const source = `<p value="${unfinished}" next="after"/>\n<b/>`;
      const actual = await tokenize('source.hson', source);
      assert.deepEqual(actual.find(token => token.text === 'next')?.scopes, ['source.hson', 'entity.other.attribute-name.hson'], source);
      assert.deepEqual(actual.filter(token => token.line === 1), (await tokenize('source.hson', '<b/>')).map(token => ({ ...token, line: 1 })), source);
    }
  }

  for (const [sigil, scope] of [['$', 'dollar'], ['%', 'percent'], ['^', 'caret']]) {
    const actual = await tokenize('source.hson', `<p title="before ${sigil}{value} after"/>\n<b/>`);
    const meta = sigil === '$' ? 'meta.interpolation.hson' : sigil === '%' ? 'meta.part.incoming.hson' : 'meta.part.local.hson';
    const base = ['source.hson', 'meta.attribute.value.hson', 'string.quoted.double.hson', meta];
    assert.deepEqual(actual.slice(actual.findIndex(token => token.text === sigil), actual.findIndex(token => token.text === sigil) + 4).map(({ text, scopes }) => ({ text, scopes })), [
      { text: sigil, scopes: [...base, `keyword.operator.interpolation.${scope}.hson`] },
      { text: '{', scopes: [...base, 'punctuation.definition.template-expression.begin.hson'] },
      { text: 'value', scopes: sigil === '$' ? base : [...base, 'variable.other.property.hson', ...(sigil === '%' ? ['variable.parameter.incoming.hson'] : [])] },
      { text: '}', scopes: [...base, 'punctuation.definition.template-expression.end.hson'] },
    ]);
    assert.ok(has(actual, sigil, `keyword.operator.interpolation.${scope}.hson`));
    assert.ok(has(actual, '{', 'punctuation.definition.template-expression.begin.hson'));
    assert.ok(has(actual, '}', 'punctuation.definition.template-expression.end.hson'));
    assert.ok(has(actual, '=', 'keyword.operator.assignment.hson'));
    assert.ok(has(actual, '"', 'punctuation.definition.string.begin.hson'));
    assert.ok(has(actual, '"', 'punctuation.definition.string.end.hson'));
    assert.deepEqual(actual.find(token => token.text === ' after')?.scopes, ['source.hson', 'meta.attribute.value.hson', 'string.quoted.double.hson']);
    assert.deepEqual(actual.filter(token => token.line === 1), (await tokenize('source.hson', '<b/>')).map(token => ({ ...token, line: 1 })));
  }

  const standaloneSource = await readFile(new URL("./fixtures/standalone.hson", import.meta.url), "utf8");
  const standalone = await tokenize("source.hson", standaloneSource);
  assert.ok(hasScope(standalone, "comment.line.double-slash.hson"));
  assert.ok(has(standalone, "bareName", "entity.name.type.hson"));
  assert.ok(hasScope(standalone, "entity.name.type.quoted.hson"));
  assert.ok(hasScope(standalone, "string.quoted.double.hson"));
  assert.ok(hasScope(standalone, "constant.character.escape.hson"));
  assert.ok(has(standalone, "true", "constant.language.boolean.hson"));
  assert.ok(has(standalone, "null", "constant.language.null.hson"));
  assert.ok(has(standalone, "-0", "constant.numeric.hson"));
  assert.ok(has(standalone, "1e3", "constant.numeric.hson"));
  assert.ok(has(standalone, "-12.5", "constant.numeric.hson"));
  assert.ok(has(standalone, "[", "punctuation.section.array.begin.hson"));
  assert.ok(has(standalone, "«", "punctuation.section.array.begin.hson"));
  assert.ok(has(standalone, "class", "entity.other.attribute-name.hson"));
  assert.ok(hasScope(standalone, "constant.other.quid.hson"));
  assert.ok(hasScope(standalone, "invalid.illegal.reserved-name.hson"));
  assert.ok(has(standalone, "foo//bar", "string.unquoted.attribute-value.hson"));
  assert.ok(!has(standalone, "//bar", "comment.line.double-slash.hson"));
  assert.ok(hasScope(standalone, "invalid.illegal.escape.hson"));
  assert.ok(has(standalone, "<", "punctuation.definition.tag.begin.hson"));
  assert.ok(has(standalone, "/", "punctuation.definition.tag.self-closing.hson"));
  assert.ok(has(standalone, ">", "punctuation.definition.tag.end.hson"));
  assert.ok(has(standalone, "]", "punctuation.section.array.end.hson"));
  assert.ok(has(standalone, ",", "punctuation.separator.sequence.hson"));
  assert.ok(has(standalone, "=", "keyword.operator.assignment.hson"));

  const authoredQuote = standalone.find(token => token.text === "'" && token.scopes.includes("entity.name.type.quoted.hson"));
  const valueQuote = standalone.find(token => token.text === "\"" && token.scopes.includes("string.quoted.double.hson"));
  assert.ok(authoredQuote?.scopes.some(scope => scope.startsWith("punctuation.definition.string.")));
  assert.ok(valueQuote?.scopes.some(scope => scope.startsWith("punctuation.definition.string.")));

  const representative = '<bareName class="hero" enabled true count -12.5/>';
  const markdownSource = [
    "Before Hson prose.",
    "```hson",
    "// embedded comment",
    representative,
    "['quotedName' \"text\" [null, false] @012345678 <child/>]",
    "```",
    "Between fences.",
    "```json",
    "<notHson enabled=true>",
    "```",
    "```hson",
    "<second flag false>",
    "```",
    "After Hson prose.",
  ].join("\n");
  const markdown = await tokenize("text.html.markdown", markdownSource);

  assert.ok(has(markdown, "bareName", "entity.name.type.hson"));
  assert.ok(has(markdown, "class", "entity.other.attribute-name.hson"));
  assert.ok(has(markdown, "true", "constant.language.boolean.hson"));
  assert.ok(has(markdown, "-12.5", "constant.numeric.hson"));
  assert.ok(has(markdown, "quotedName", "entity.name.type.quoted.hson"));
  assert.ok(has(markdown, "text", "string.quoted.double.hson"));
  assert.ok(has(markdown, "null", "constant.language.null.hson"));
  assert.ok(has(markdown, "false", "constant.language.boolean.hson"));
  assert.ok(has(markdown, "@012345678", "constant.other.quid.hson"));
  assert.ok(has(markdown, "second", "entity.name.type.hson"), "a second Hson fence must be embedded independently");
  assert.ok(markdown.some(token => token.line === 2 && token.scopes.includes("comment.line.double-slash.hson")));
  assert.ok(markdown.some(token => token.line === 3 && token.scopes.includes("meta.embedded.block.hson") && token.scopes.includes("entity.name.type.hson")));
  assert.ok(!markdown.some(token => token.line === 8 && token.scopes.some(scope => scope === "source.hson" || scope.endsWith(".hson"))), "non-Hson fences must remain untouched");
  assert.ok(markdown.some(token => token.line === 0 && token.scopes.includes("meta.paragraph.markdown")));
  assert.ok(markdown.some(token => token.line === 13 && token.scopes.includes("meta.paragraph.markdown")));
  assert.ok(!markdown.some(token => (token.line === 0 || token.line === 13) && token.scopes.includes("meta.embedded.block.hson")));

  const fenceLifetimeSource = [
    "```hson",
    "<triple/>",
    "```",
    "triple prose",
    "````hson",
    "```",
    "<afterShortBackticks/>",
    "`````",
    "longer-close prose",
    "~~~~hson",
    "```",
    "<afterOppositeBackticks/>",
    "~~~~",
    "tilde prose",
    "```hson",
    "~~~~",
    "<afterOppositeTildes/>",
    "````",
    "final prose",
  ].join("\n");
  const fenceLifetime = await tokenize("text.html.markdown", fenceLifetimeSource);
  for (const [line, name] of [[1, "triple"], [6, "afterShortBackticks"], [11, "afterOppositeBackticks"], [16, "afterOppositeTildes"]]) {
    assert.ok(fenceLifetime.some(token => token.line === line && token.text === name && token.scopes.includes("entity.name.type.hson")),
      `${name} must remain in Hson until the matching delimiter kind and sufficient width closes`);
  }
  for (const line of [3, 8, 13, 18]) {
    assert.ok(fenceLifetime.some(token => token.line === line && token.scopes.includes("meta.paragraph.markdown")),
      `line ${line} must return to ordinary Markdown after its valid close`);
    assert.ok(!fenceLifetime.some(token => token.line === line && token.scopes.includes("meta.embedded.block.hson")));
  }

  const standaloneRepresentative = await tokenize("source.hson", representative);
  for (const text of ["<", "bareName", "class", "=", "\"", "hero", "true", "-12.5", "/", ">"]) {
    const standaloneToken = standaloneRepresentative.find(token => token.text === text);
    const embeddedToken = markdown.find(token => token.line === 3 && token.text === text);
    assert.ok(standaloneToken, `standalone representative token ${text} is missing`);
    assert.ok(embeddedToken, `embedded representative token ${text} is missing`);
    assert.deepEqual(
      embeddedToken.scopes.filter(scope => scope.endsWith(".hson") && scope !== "meta.embedded.block.hson"),
      standaloneToken.scopes.filter(scope => scope.endsWith(".hson") && scope !== "source.hson"),
      `embedded ${text} scopes must match standalone Hson scopes`,
    );
  }

  // TS/TSX coverage lives in baseline.test.ts and the real semantic-token journey:
  // a synthetic spelling-only injection test must not stand in for shipped behavior.
  process.stdout.write("ok - standalone and Markdown-fenced Hson grammar scopes passed\n");

  const multiline = await tokenize("source.hson", '<p "\n  first\n  // <inside/>\n  last\n"/>\n<after/>');
  assert.ok(multiline.some(token => token.line === 2 && token.scopes.includes("string.quoted.double.hson")));
  assert.ok(!multiline.some(token => token.line === 2 && token.scopes.includes("comment.line.double-slash.hson")));
  assert.ok(has(multiline, "after", "entity.name.type.hson"));
  for (const fence of ["```", "~~~~"]) {
    const bounded = await tokenize("text.html.markdown", `${fence}hson\n<p "\ninside\n${fence}\noutside prose\n${fence}hson\n<fresh/>\n${fence}`);
    assert.ok(bounded.some(token => token.line === 2 && token.scopes.includes("string.quoted.double.hson")));
    assert.ok(!bounded.some(token => token.line === 4 && token.scopes.includes("string.quoted.double.hson")));
    assert.ok(has(bounded, "fresh", "entity.name.type.hson"));
  }

  // Native bracket scanning consumes binary language/token metadata, not semantic
  // scopes. Check both actual Hson contexts with VS Code's balanced-token defaults.
  for (const scopeName of ["source.hson", "text.html.markdown"]) {
    const nativeRegistry = createRegistry();
    const grammar = await nativeRegistry.loadGrammarWithConfiguration(scopeName, scopeName === "source.hson" ? 1 : 2, {
      embeddedLanguages: { "meta.embedded.block.hson": 1 },
      balancedBracketSelectors: ["*"],
    });
    assert.ok(grammar);
    const body = "<\n 'literal < « [ > » ] name' 1\n value \"\n <not structure> «text»\n \"\n // < « [ > » ]\n real «<x 1>»\n>";
    const source = scopeName === "source.hson" ? body : "```hson\n" + body + "\n```";
    let state = INITIAL;
    const brackets = [];
    for (const line of source.split("\n")) {
      const result = grammar.tokenizeLine2(line, state);
      state = result.ruleStack;
      for (let index = 0; index < result.tokens.length; index += 2) {
        const metadata = result.tokens[index + 1];
        const language = metadata & 255, type = (metadata >> 8) & 3;
        if (language !== 1 || type !== 0 || !(metadata & 1024)) continue;
        const text = line.slice(result.tokens[index], result.tokens[index + 2] ?? line.length);
        brackets.push(...text.match(/[<>«»\[\]]/g) ?? []);
      }
    }
    assert.deepEqual(brackets, ["<", "«", "<", ">", "»", ">"], scopeName);
  }
  process.stdout.write("ok - native standalone and Markdown bracket metadata excludes quoted names and multiline strings\n");

  const partDeclaration = await tokenize('source.hson', '<button hson:part disabled/>');
  assert.ok(has(partDeclaration, 'hson:part', 'keyword.declaration.part.hson'));
  assert.ok(has(partDeclaration, ':', 'punctuation.separator.attribute.hson'));

  const visible = await tokenize('source.hson', await readFile(new URL('./fixtures/visible-highlighting.hson', import.meta.url), 'utf8'));
  for (const path of ['data', 'slide.href', 'slide2.value']) {
    assert.ok(has(visible, path, 'variable.other.property.hson'), path);
  }
  for (const [text, scope] of [['tag', 'entity.name.type.hson'], ['hson:part', 'keyword.declaration.part.hson'],
    ['data:slide', 'entity.other.attribute-name.hson'], ['=', 'keyword.operator.assignment.hson'],
    ['enabled', 'constant.language.flag.hson'], ['svg', 'entity.name.type.hson'], ['path', 'entity.name.type.hson'],
    ['M2 10h4', 'string.quoted.double.hson'], ['/', 'punctuation.definition.tag.self-closing.hson']]) {
    assert.ok(has(visible, text, scope), text);
  }

  // Resolve the installed VS Code themes through the native TextMate engine.
  // Opt in with HSON_VSCODE_THEMES pointing at theme-defaults/themes; no theme
  // palette is copied into Hson. This checks scope fallbacks, not user overrides
  // or a theme's explicit semantic-token rules.
  if (process.env.HSON_VSCODE_THEMES) {
    const { resolve, dirname } = await import('node:path');
    const hostGrammars = new Map([["source.ts", "TypeScript"], ["source.tsx", "TypeScriptReact"]]);
    const eventInjections = new Map([
      ["source.ts", ["hson.event.injection", "typescript-hson-event"]],
      ["source.tsx", ["hson.event.injection.tsx", "typescriptreact-hson-event"]],
    ]);
    const hostRegistry = new Registry({
      onigLib: Promise.resolve({ createOnigScanner: p => new OnigScanner(p), createOnigString: s => new OnigString(s) }),
      getInjections: scope => eventInjections.has(scope) ? [eventInjections.get(scope)[0]] : [],
      loadGrammar: async scope => {
        const grammar = hostGrammars.get(scope);
        const injection = [...eventInjections.values()].find(([name]) => name === scope);
        const path = grammar
          ? resolve(process.env.HSON_VSCODE_THEMES, "../../typescript-basics/syntaxes", grammar + ".tmLanguage.json")
          : injection ? new URL("../syntaxes/" + injection[1] + ".tmLanguage.json", import.meta.url) : undefined;
        return path && parseRawGrammar(await readFile(path, "utf8"), scope + ".json");
      },
    });
    for (const scope of hostGrammars.keys()) {
      const host = await hostRegistry.loadGrammar(scope);
      const tokenize = source => {
        let stack = INITIAL;
        return source.split('\n').flatMap((line, index) => {
          const result = host.tokenizeLine(line, stack);
          stack = result.ruleStack;
          return result.tokens.map(token => ({ line: index, text: line.slice(token.startIndex, token.endIndex), scopes: token.scopes }));
        });
      };
      const body = 'Hson.event`<hson:event on:click ${({ value: `js${x}` }).value} {local:move()}>`';
      const split = body.replace('event`', 'event   \n\n  `');
      for (const tag of [body, split]) {
        const tokens = tokenize('const event = ' + tag + '; const after = 1;');
        assert.ok(has(tokens, 'hson:event', 'keyword.declaration.part.hson'), scope);
        assert.ok(has(tokens, 'click', 'entity.name.type.hson'), scope);
        assert.ok(has(tokens, 'move', 'meta.part.selector.member.hson'), scope);
        for (const retired of ['{local:move}', 'local:move']) {
          const obsolete = tokenize('const oldEvent = ' + tag.replace('{local:move()}', retired) + ';');
          assert.ok(!has(obsolete, 'move', 'meta.part.selector.member.hson'), scope);
        }
        assert.ok(tokens.some(token => token.text === 'value' && token.scopes.some(name => name.startsWith('meta.template.expression.'))), scope);
        assert.ok(!tokens.find(token => token.text === 'after').scopes.includes('meta.tagged-template.event.hson'), scope);
      }
      const noInjection = source => !hasScope(tokenize(source), 'meta.tagged-template.event.hson');
      assert.ok(noInjection('// ' + body));
      assert.ok(noInjection('const other = "Hson.event`<hson:event";'));
      assert.ok(noInjection('const other = wrapper.' + body));
      assert.ok(noInjection('const other = wrapper. // keep the comment\n' + split));
      assert.ok(noInjection('const other = Hson.event\n  + String.raw`<hson:event>`;'));
      const chained = tokenize(body + '`<hson:event>`;');
      assert.equal(chained.filter(token => token.scopes.includes('keyword.declaration.part.hson')).length, 1, scope);
      if (scope === 'source.tsx') {
        assert.ok(noInjection('const jsx = <div>Hson.event`plain`</div>;'));
        assert.ok(has(tokenize('const jsx = <div>{' + body + '}</div>;'), 'hson:event', 'keyword.declaration.part.hson'));
      }
    }
    console.log("ok - direct Event fallback reuses real TS and TSX interpolation boundaries");

    const { parseConfigFileTextToJson } = require('typescript');
    async function readTheme(file) {
      const parsed = parseConfigFileTextToJson(file, await readFile(file, 'utf8'));
      assert.equal(parsed.error, undefined, file);
      const theme = parsed.config;
      const base = theme.include ? await readTheme(resolve(dirname(file), theme.include)) : { colors: {}, tokenColors: [] };
      return { colors: { ...base.colors, ...theme.colors }, tokenColors: [...base.tokenColors, ...theme.tokenColors ?? []] };
    }
    const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    const fallbacks = manifest.contributes.semanticTokenScopes[0].scopes;
    const extra = await tokenize('source.hson', '<p @:identity @012345678>');
    const cases = [
      ['identity', 'hsonQuad'], ['012345678', 'hsonQuid'], ['@', 'hsonIdentityMarker'], [':', 'hsonColon'],
      ['data', 'hsonIncomingReference'], ['href', 'hsonReference.hsonMember'], ['value', 'hsonReference.hsonMember'], ['.', 'hsonReference.hsonReferenceSeparator'],
      ['%', 'hsonIncomingReferenceSigil'], ['^', 'hsonLocalReferenceSigil'], ['{', 'hsonInterpolationDelimiter'], ['}', 'hsonInterpolationDelimiter'],
      ['"', 'hsonQuote'], ['=', 'hsonOperator'], ['M2 10h4', 'hsonString'],
      ['tag', 'hsonType'], ['slide', 'hsonReceiving'], ['enabled', 'hsonFlag'], ['hson', 'hsonDeclaration'],
    ];
    const stacks = [...cases.map(([text]) => [...visible, ...extra].find(token => token.text === text && (!['data', 'href', 'value', '.'].includes(text) || token.scopes.includes('variable.other.property.hson'))).scopes),
      ...Object.values(fallbacks).flat().map(scope => scope.split(' '))];
    for (const name of ['2026-light', '2026-dark', 'light_plus', 'dark_plus']) {
      const theme = await readTheme(resolve(process.env.HSON_VSCODE_THEMES, name + '.json'));
      // The default is a valid authored color, never an invalid-value sentinel.
      const defaultColor = theme.colors['editor.foreground'] ?? '#010203';
      const themed = new Registry({
        theme: { settings: [{ settings: { foreground: defaultColor } }, ...theme.tokenColors] },
        onigLib: Promise.resolve({ createOnigScanner: p => new OnigScanner(p), createOnigString: s => new OnigString(s) }),
        loadGrammar: async scope => scope === 'source.ts'
          ? parseRawGrammar(await readFile(resolve(process.env.HSON_VSCODE_THEMES, '../../typescript-basics/syntaxes/TypeScript.tmLanguage.json'), 'utf8'), 'typescript.json')
          : { scopeName: 'source.scope-probe', patterns: stacks.map((stack, index) => ({ match: '^p' + index + '$', name: stack.join(' ') })) },
      });
      const probe = await themed.loadGrammar('source.scope-probe');
      const foreground = stack => {
        const index = stacks.findIndex(candidate => candidate.join(' ') === stack.join(' '));
        assert.ok(index >= 0);
        const metadata = probe.tokenizeLine2('p' + index, INITIAL).tokens[1];
        return themed.getColorMap()[(metadata >>> 15) & 511];
      };
      const resolved = new Map();
      for (const [text, type] of cases) {
        const standalone = foreground([...visible, ...extra].find(token => token.text === text && (!['data', 'href', 'value', '.'].includes(text) || token.scopes.includes('variable.other.property.hson'))).scopes);
        assert.ok(fallbacks[type]?.length, `${name}: missing ${type} fallback stack`);
        const embedded = foreground(fallbacks[type][0].split(' '));
        assert.equal(embedded, standalone, `${name}: standalone/embedded ${text}`);
        resolved.set(text, standalone);
      }
      const host = await themed.loadGrammar('source.ts');
      const ordinary = 'export const parts = { card: 1, render() { let value = this.card; return value; } };';
      const nativeTokens = host.tokenizeLine(ordinary, INITIAL).tokens;
      for (const [start, end, scope] of [
        [0, 6, 'keyword.control.export.ts'], [7, 12, 'storage.type.ts'], [43, 46, 'storage.type.ts'],
        [66, 72, 'keyword.control.flow.ts'], [23, 27, 'meta.object-literal.key.ts'],
        [32, 38, 'entity.name.function.ts'], [60, 64, 'variable.other.property.ts'],
        [21, 22, 'punctuation.definition.block.ts'], [38, 39, 'punctuation.definition.parameters.begin.ts'],
        [39, 40, 'punctuation.definition.parameters.end.ts'],
      ]) {
        const token = nativeTokens.find(token => token.startIndex === start && token.endIndex === end);
        assert.ok(token?.scopes.includes(scope), `${ordinary.slice(start, end)}: native ${scope} at [${start},${end})`);
        assert.ok(token.scopes.every(scope => !scope.endsWith('.hson')));
      }
      const line = 'const value = Hson.document`<tag data:slide2="${data2}"/>`;';
      const lexical = host.tokenizeLine(line, INITIAL).tokens;
      const binary = host.tokenizeLine2(line, INITIAL).tokens;
      for (const [offset, scope] of [[line.indexOf('${'), 'punctuation.definition.template-expression.begin.ts'],
        [line.indexOf('}'), 'punctuation.definition.template-expression.end.ts']]) {
        assert.ok(lexical.find(token => token.startIndex <= offset && token.endIndex > offset).scopes.includes(scope));
        let metadata;
        for (let index = 0; index < binary.length; index += 2) {
          if (binary[index] <= offset && (binary[index + 2] ?? line.length) > offset) metadata = binary[index + 1];
        }
        const ordinaryTemplate = line.replace('Hson.document`', 'String.raw`');
        const nativeBinary=host.tokenizeLine2(ordinaryTemplate,INITIAL).tokens;
        const nativeOffset=offset+ordinaryTemplate.length-line.length;let nativeMetadata;
        for(let i=0;i<nativeBinary.length;i+=2)if(nativeBinary[i]<=nativeOffset&&(nativeBinary[i+2]??ordinaryTemplate.length)>nativeOffset)nativeMetadata=nativeBinary[i+1];
        assert.equal(themed.getColorMap()[(metadata >>> 15) & 511],themed.getColorMap()[(nativeMetadata >>> 15) & 511],`${name}: host interpolation follows the native TypeScript theme`);
      }
      console.log('ok - native theme scope foregrounds ' + name + ': ' + JSON.stringify(Object.fromEntries(resolved)));
      themed.dispose();
    }
  } else {
    console.log('skip - installed theme foreground checks (set HSON_VSCODE_THEMES to theme-defaults/themes)');
  }

  // Both iterator families permit an omitted first alias and a second alias.
  for (const form of ['for:item', 'for:item:i', 'for::i', 'per:key:value', 'per::value']) {
    for (const scope of ['source.hson', 'text.html.markdown']) {
      const source = `<hson-part ${form}=^{blocks}/>`;
      const tokens = await tokenize(scope, scope === 'source.hson' ? source : '```hson\n' + source + '\n```');
      assert.ok(has(tokens, form, 'keyword.control.iteration.hson'), `${scope}: ${form}`);
      for (const alias of form.split(':').slice(1).filter(Boolean)) {
        assert.ok(has(tokens, alias, 'keyword.control.iteration.hson'), `${scope}: alias ${alias}`);
      }
    }
  }

  for (const form of ['for:data', 'for:doc', 'for:item:doc', 'per:doc', 'per:key:doc', 'for:num', 'per:str']) {
    const tokens = await tokenize('source.hson', `<hson-part ${form}=^{rows} lib:at=leaf/>`);
    assert.ok(has(tokens, form, 'keyword.control.iteration.hson'), form);
    assert.ok(!has(tokens, form, 'entity.other.attribute-name.sending.hson'), form);
  }
  for (const form of ['one:data', 'only:data', 'onload:doc', 'data:data', 'data:doc', 'doc:data', 'title:str', 'count:num']) {
    const current = await tokenize('source.hson', `<hson-part lib:at=leaf :${form}=^{local}/>`);
    assert.ok(has(current, ':' + form, 'entity.other.attribute-name.sending.hson'), form);
    assert.equal(current.filter(token => token.text === ':' && token.scopes.includes('entity.other.attribute-name.sending.hson')
      && token.scopes.at(-1) === 'punctuation.separator.attribute.hson').length, 2, form);
    const retired = await tokenize('source.hson', `<hson-part lib:at=leaf ${form}=^{local}/>`);
    assert.ok(!hasScope(retired, 'entity.other.attribute-name.sending.hson'), form);
  }

  const referenceExample = `<div class="column" hson:part part:optional
  data:blocks=%{someBlocks}
  <hson-part for:each=^{blocks} lib:at=^{each.kind} :block:data=^{each}/>
/>`;
  for (const scope of ['source.hson', 'text.html.markdown']) {
    for (const quoted of [false, true]) {
      for (const renamed of [false, true]) {
        let source = renamed ? referenceExample.replaceAll('blocks', 'rows').replaceAll('each', 'entry') : referenceExample;
        if (quoted) source = source.replace(/=([%^]\{[^}]+\})/g, '="$1"');
        source = source.replace('/>', ' missing=^{unknown}/>');
        const tokens = await tokenize(scope, scope === 'source.hson' ? source : '```hson\n' + source + '\n```');
        assert.ok(has(tokens, 'someBlocks', 'variable.parameter.incoming.hson'));
        for (const root of [renamed ? 'rows' : 'blocks', renamed ? 'entry' : 'each', 'unknown']) {
          assert.ok(has(tokens, root, 'variable.other.property.hson'));
          assert.ok(!has(tokens, root, 'variable.parameter.incoming.hson'));
        }
        assert.ok(has(tokens, 'kind', 'meta.reference.member.hson'));
        assert.ok(has(tokens, '%', 'keyword.operator.interpolation.percent.hson'));
        assert.ok(has(tokens, '^', 'keyword.operator.interpolation.caret.hson'));
      }
    }
  }

  // Governed coordinates are confined to connector headers. Match exactly one
  // decoded slash; arbitrary quoted names are not an identifier sub-language.
  for (const scope of ['source.hson', 'text.html.markdown']) {
    const wrapped = body => scope === 'source.hson' ? body : '```hson\n' + body + '\n```';
    for (const body of ['<hson-part lib=components lib:at=foo/>', '<hson-part lib:at=components/foo/>', '<hson-part lib:at=foo/>']) {
      const tokens = await tokenize(scope, wrapped(body));
      if (body.includes('lib=')) assert.ok(has(tokens, 'lib', 'entity.other.attribute-name.system.hson'), body);
      assert.ok(has(tokens, 'lib:at', 'entity.other.attribute-name.system.hson'), body);
      if (body.includes('components')) assert.ok(has(tokens, 'components', 'meta.part.selector.library.hson'), body);
      assert.ok(has(tokens, 'foo', 'meta.part.selector.member.hson'), body);
      if (body.includes('components/foo')) assert.ok(has(tokens, '/', 'punctuation.separator.part-selector.hson'), body);
      assert.ok(has(tokens, '=', 'keyword.operator.assignment.hson'));
    }
    for (const slash of ['/', '\\/', '\\u002f', '\\u002F']) {
      const tokens = await tokenize(scope, wrapped('<hson-part lib:at="组件 库' + slash + '名. ♥"/>'));
      assert.ok(!hasScope(tokens, 'meta.part.selector.library.hson'), slash);
      assert.ok(!hasScope(tokens, 'meta.part.selector.member.hson'), slash);
      assert.ok(has(tokens, '"', 'punctuation.definition.string.begin.hson'), slash);
    }
    const escaped = await tokenize(scope, wrapped('<hson-part lib="odd \\"库" lib:at="名\\u002e ♥"/>'));
    assert.ok(has(escaped, '\\"', 'constant.character.escape.hson'));
    assert.ok(has(escaped, '\\u002e', 'constant.character.escape.hson'));
    for (const body of ['<div lib="components" at="foo"/>', '<hson-part-other lib=components lib:at=foo/>',
      '<hson-part :lib:data=components metadata:at=foo/>', '<hson-part lib:at=one/two/three/>',
      '<hson-part lib:at=/foo/>', '<hson-part lib:at=foo//>']) {
      const tokens = await tokenize(scope, wrapped(body));
      assert.ok(!tokens.some(token => token.scopes.some(scope => scope.startsWith('meta.part.selector.') || scope === 'punctuation.separator.part-selector.hson')), body);
      if (!body.startsWith('<hson-part lib:at=')) assert.ok(!hasScope(tokens, 'entity.other.attribute-name.system.hson'), body);
    }
    for (const value of ['^{each.kind.0}', '^each.kind.0', '"components/%{member}"', '"components/^{each.kind.0}"', '"components/${member}"']) {
      const tokens = await tokenize(scope, wrapped('<hson-part lib:at=' + value + '/>'));
      assert.ok(has(tokens, 'lib:at', 'entity.other.attribute-name.system.hson'));
      assert.ok(!tokens.some(token => token.scopes.some(scope => scope.startsWith('meta.part.selector.') || scope === 'punctuation.separator.part-selector.hson')), value);
      if (value.includes('{')) assert.ok(has(tokens, '{', 'punctuation.definition.template-expression.begin.hson'), value);
      if (value.includes('each.')) {
        assert.ok(has(tokens, 'kind', 'meta.reference.member.hson'));
        assert.ok(has(tokens, '0', 'constant.numeric.index.hson'));
        assert.equal(tokens.filter(token => token.text === '.' && token.scopes.at(-1) === 'punctuation.accessor.hson').length, 2);
        assert.ok(!hasScope(tokens, 'punctuation.section.selector.begin.hson'));
      }
      if (value.includes('%{')) assert.ok(has(tokens, 'member', 'variable.parameter.incoming.hson'));
    }
    const simple = await tokenize(scope, wrapped('<p hson:part str:title=%title data:value=^slide.title?/>'));
    assert.ok(has(simple, '%', 'keyword.operator.interpolation.percent.hson'));
    assert.ok(has(simple, 'title', 'variable.parameter.incoming.hson'));
    assert.ok(has(simple, '^', 'keyword.operator.interpolation.caret.hson'));
    assert.ok(has(simple, 'title', 'meta.reference.member.hson'));
    const literal = await tokenize(scope, wrapped('<p "Hello, ^name! ^filename.txt"/>'));
    assert.ok(!hasScope(literal, 'keyword.operator.interpolation.caret.hson'));
  }
  console.log('ok - contextual Part system attributes, static coordinates, Unicode/escaping and dynamic reference preservation in Hson and Markdown');
});
