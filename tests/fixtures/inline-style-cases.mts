
import assert from "node:assert/strict";
import { ANY_DOCUMENT, Hson, hsonLiveMap, hsonLiveTree, hsonTransform } from "../../src/index.ts";
import { serialize_style } from "../../src/api/transform/utils/attrs-utils/serialize-style.ts";
import { canonical_hson_graph_equal } from "../../src/core/canonical-hson-equal.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { encode_exact_hson_value, decode_exact_hson_value } from "../../src/api/livemap/livemap.document.view-state-codec.ts";
import { install_libraries_snapshot } from "../../src/api/livemap/index.ts";
import type { HsonNode } from "../../src/core/types.ts";
import { resolve_document_path, validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";


export function inline_style_cases(check: (name: string, run: () => void) => void): void {
  check("opaque and structured style values round trip exactly in HSON and Binary", () => {
    const opaque = ' color:red; color:blue; --test:"literal \\" & < >" ';
    for (const [input, isText] of [
      ['<p style=""/>', true], ['<p style="style"/>', true], ['<p style=<>/>', false],
      ['<p style=' + JSON.stringify(opaque) + '/>', true],
      [String.raw`<p style=<'--T\\6f ne' "red" '--Tone' "blue" width <value -0 unit "px"> zero -0 visible false empty "" ignored null caseName "a; b" case-name "  x  ">/>`, false],
    ] as const) {
      const original = hsonTransform.fromHson(input);
      const node = original.toNode();
      const style = (node.$_content[0] as HsonNode).$_attrs?.style;
      assert.equal(typeof style === "string", isText);
      assert.ok(canonical_hson_graph_equal(node, hsonTransform.fromHson(original.toHson().serialize()).toNode()));
      assert.ok(canonical_hson_graph_equal(node, hsonTransform.fromBinary(original.toBinary().serialize()).toNode()));
      const doc = Hson.document.fromNode(node);
      assert.ok(canonical_hson_graph_equal(Hson.document.toNode(ANY_DOCUMENT.certify(doc)),
        Hson.document.toNode(ANY_DOCUMENT.certify(Hson.document.fromHson(doc)))));
    }
  });
  check("structural JSON preserves the style arm and declaration leaves", () => {
    for (const source of ['<p style=""/>', '<p style="broken ; color:red"/>', '<p style=<>/>',
      `<p style=<'--Tone' "  red  " strokeWidth <value 2 unit "px"> empty "" visible false omitted null>/>`]) {
      const authored = hsonTransform.fromHson(source);
      const json = authored.toJson();
      const restored = hsonTransform.fromJson(json.serialize()).toNode().$_content[0];
      assert.ok(is_Node(restored) && canonical_hson_graph_equal(authored.toNode(), restored), source);
    }
  });
  check("ordinary attribute and Data grammar stay contextual", () => {
    for (const input of ['<p title=<>/>', '<p style=<color ["red"]>/>', '<p style=<color <red/>>/>',
      '<p style=<color "red" color "blue">/>', '<p style=<color undefined>/>', '<p style=%{part}/>', '<p style=^{local}/>']) {
      assert.throws(() => hsonTransform.fromHson(input).toNode(), input);
    }
    assert.throws(() => Hson.data.fromSource('<p style=<>/>' as Parameters<typeof Hson.data.fromSource>[0]));
  });
  check("HTML admits opaque CSS, preserves exact attribute text, and strips untrusted styles", () => {
    for (const [html, source] of [
      ['<p style="broken; color:red; color:blue">&amp;</p>', 'broken; color:red; color:blue'],
      ['<p style="style"></p>', 'style'],
      ['<p style="--test:&quot;&lt;x&gt;&amp;&quot;"></p>', '--test:"<x>&"'],
    ]) {
      const parsed = hsonTransform.fromTrustedHtml(html);
      const original = parsed.toNode();
      const container = original.$_content[0];
      assert.ok(is_Node(container));
      const element = container.$_tag === '_hson_elem' ? container.$_content[0] : container;
      assert.ok(is_Node(element));
      assert.equal(element.$_attrs?.style, source);
      assert.ok(canonical_hson_graph_equal(original, hsonTransform.fromTrustedHtml(parsed.toHtml().serialize()).toNode()));
    }
    const structured = hsonTransform.fromHson('<p style=<color "red" width <value 2 unit "px">>/>');
    assert.match(structured.toHtml().serialize(), /style="color: red; width: 2px"/);
    const untrusted = hsonTransform.fromUntrustedHtml('<p style="color:red">safe</p>').toHtml().serialize();
    assert.doesNotMatch(untrusted, /style=/);
  });
  check("fluent inline edits and whole-slot replacement work with and without Mirror", () => {
    const map = hsonLiveMap.create({ page: { document: '<p style="color:red;broken"/>' } });
    const mirror = hsonLiveTree.attach(map.doc.must('page'));
    const standalone = hsonLiveTree.fromHson('<p style="color:red;broken"/>', { isolated: true });
    try {
      for (const tree of [standalone, mirror.currentRoot()!.find.must.byTag('p')]) {
        assert.equal(tree.style.get.color(), undefined);
        assert.deepEqual(Object.entries(tree.style.getMany()), []);
        const before = tree.node;
        assert.throws(() => tree.style.set.color('blue'), /opaque/);
        assert.deepEqual(tree.node, before);
        tree.style.clear();
        tree.attrs.set('style', {});
        tree.style.remove('unset-declaration');
        assert.deepEqual(Object.keys(Object(tree.attrs.get('style'))), []);
        assert.equal(typeof tree.attrs.get('style'), 'object');
        tree.style.set.color('blue');
        Reflect.apply(tree.style.setMany, tree.style, [{ ['__proto__']: 'retained' }]);
        assert.equal(tree.style.get.property('__proto__'), 'retained');
        tree.style.setProp('-future-property-99', 'unsupported(native)');
        tree.style.setProp('--T\\6f ne', 'red');
        tree.style.setProp('--Tone', 'blue');
        tree.style.setProp('--tone', 'gold');
        assert.equal(tree.style.get.property('-future-property-99'), 'unsupported(native)');
        assert.equal(tree.style.get['--Tone'](), 'blue');
        assert.equal(tree.style.get['--tone'](), 'gold');
        const structured = tree.node;
        for (const payload of [{ opacity: '.2', color: 'red;display:none' },
          { opacity: '.2', '--bad}:x': 'red' }, { backgroundColor: 'red', 'background-color': 'green' }]) {
          assert.throws(() => Reflect.apply(tree.style.setMany, tree.style, [payload]));
          assert.deepEqual(tree.node, structured);
        }
        tree.attrs.set('style', { '--kept': 'red', color: 'navy' });
        assert.equal(tree.style.get.color(), 'navy');
        tree.style.clear();
        assert.equal(tree.node.$_attrs?.style, undefined);
      }
    } finally { standalone.remove(); mirror.disposeAttachment(); }
  });
  check("rich storage stays exact across graph Binary tagged and capture boundaries", () => {
    const original: HsonNode = { $_tag: '_hson_elem', $_content: [{ $_tag: 'p', $_content: [], $_attrs: { style: {
      zero: 0, negative: -0, bool: false, nullable: null, empty: '', whitespace: '  red  ',
      absent: { value: -0 }, undefinedUnit: { value: -0, unit: undefined },
      emptyUnit: { value: 2, unit: '' }, stringUnit: { value: '2', unit: 'px' },
      fooBar: 'a', 'foo-bar': 'b', '_hson_key': 'c',
    } } }] };
    const oracle = structuredClone(original);
    const transform = hsonTransform.fromNode(original);
    for (const recovered of [transform.toNode(), hsonTransform.fromBinary(transform.toBinary().serialize()).toNode(),
      decode_exact_hson_value(encode_exact_hson_value(original))]) { assert.ok(recovered && typeof recovered === "object" && "$_tag" in recovered);assert.ok(canonical_hson_graph_equal(oracle, recovered)); }
    const root: HsonNode = { $_tag: '_hson_root', $_content: original.$_content };
    const map = hsonLiveMap.create({ page: { document: root } });
    const restored = install_libraries_snapshot(map.capture()).map;
    const authored = root.$_content[0]; assert.ok(is_Node(authored));
    const restoredAuthored = resolve_document_path(restored.doc.must('page').root(), 'document', validate_document_path([0, 0, 1, 0, 0]));
    assert.ok(is_Node(restoredAuthored));
    assert.ok(canonical_hson_graph_equal(authored, restoredAuthored));
    const leaf = (transform.toNode().$_content[0] as HsonNode).$_attrs?.style;
    assert.ok(leaf && typeof leaf === 'object');
    assert.ok(Object.is(leaf.negative, -0));
    assert.ok(leaf.undefinedUnit && typeof leaf.undefinedUnit === 'object' && Object.hasOwn(leaf.undefinedUnit, 'unit'));
    assert.ok(leaf.absent && typeof leaf.absent === 'object' && !Object.hasOwn(leaf.absent, 'unit'));
    assert.throws(() => Hson.document.fromNode(original), /notation|closure/);
    assert.ok(canonical_hson_graph_equal(oracle, original));
    assert.throws(() => hsonTransform.fromHson('undefined').toNode());
    assert.throws(() => hsonTransform.fromNode({ $_tag: '_hson_elem', $_content: [{ $_tag: 'p', $_content: [], $_attrs: { style: { width: undefined } } }] }));
  });
  check("exact stored CSS keys can be read before native projection", () => {
    const tree = hsonLiveTree.fromHson(`<p style=<'bad:property' "red" width <value 2> color "  blue  ">/>`, { isolated: true });
    try {
      assert.equal(tree.style.get.property('bad:property'), 'red');
      assert.equal(tree.style.get.color(), '  blue  ');
      assert.equal(tree.style.get.width(), undefined);
      assert.equal(tree.style.get.opacity(), undefined);
    } finally { tree.remove(); }
  });
  check("native projection preserves numeric coercion and declaration containment", () => {
    assert.equal(serialize_style({ '--zero': -0, width: { value: -0, unit: 'px' } }), '--zero: 0; width: 0px');
    assert.throws(() => serialize_style({ color: 'red; display:none' }));
    assert.throws(() => serialize_style({ color: 'red/*' }));
    assert.throws(() => serialize_style({ 'bad:property': 'red' }));
    const aliasBag = { marginTop: '10px', 'margin-top': '2px' };
    assert.equal(serialize_style(aliasBag), serialize_style(Object.fromEntries(Object.entries(aliasBag).reverse())));
  });
}
