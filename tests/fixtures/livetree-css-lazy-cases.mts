import assert from "node:assert/strict";
import { hsonLiveTree, hsonLiveMap } from "../../src/index.ts";
import { runtime_for_tree, subject_for_tree, create_livetree_runtime } from "../../src/api/livetree/runtime/livetree-runtime.ts";
import { create_staged_livetree_in_runtime } from "../../src/api/livetree/creation/create-livetree.ts";
import { css_selector_cases } from "./css-selector-cases.mts";

export function lazy_css_cases(check: (name: string, run: () => void) => void): void {
  css_selector_cases(check);
  check("QUID-free standalone factory candidate global/snapshot access stays sparse", () => {
    // Existing private candidate construction provides a lawful eligible subject
    // before allocation; do not delete identity from a public constructed tree.
    const runtime = create_livetree_runtime();
    const tree = create_staged_livetree_in_runtime({ $_tag: 'main', $_content: [] }, runtime);
    const before = tree.node;
    const css = tree.css, global = css.global;
    assert.equal(tree.css, css); assert.equal(css.global, global);
    assert.equal(css.snapshot(), '');
    assert.throws(() => Reflect.apply(global.stylesheet,global,[42]), /text/i);
    global.sel('.x').set.color('red');
    global.var.set('tone', 'green');
    global.atProperty.register(['--phase', '<number>', '0']);
    global.keyframes.set({ name: 'fade', steps: { from: { opacity: '0' }, to: { opacity: '1' } } });
    assert.match(css.snapshot(), /@keyframes fade/);
    global.drop('sel:.x'); global.clearAll();
    assert.deepEqual(tree.node, before);
    assert.equal(runtime.quidToNode.size, 0); assert.equal(runtime.issuedQuids.size, 0);
    css.set.opacity('.5');
    const quid = tree.node.$_meta?.quid;
    assert.equal(typeof quid, 'string');
    assert.equal(runtime.quidToNode.get(quid!), subject_for_tree(tree));
    css.set.opacity('.7');
    assert.equal(tree.node.$_meta?.quid, quid); assert.equal(runtime.issuedQuids.size, 1);
    tree.remove();
  });

  check("standalone global and snapshots retain existing identity and append semantics", () => {
    const tree = hsonLiveTree.fromHson('<main/>', { isolated: true });
    const runtime = runtime_for_tree(tree);
    const before = [...runtime.issuedQuids];
    const node = tree.node;
    const css = tree.css, global = css.global;
    assert.equal(tree.css, css);
    assert.equal(tree.css.global, global);
    assert.equal(css.snapshot(), "");
    global.stylesheet('.a{color:red}');
    global.stylesheet('.b{color:blue}');
    assert.equal(css.snapshot(), '.a{color:red}\n\n.b{color:blue}');
    assert.throws(() => Reflect.apply(global.stylesheet,global,[42]), /text/i);
    global.sel('.c').set.color('green');
    global.drop('sel:.c');
    global.clearAll();
    assert.equal(css.snapshot(), "");
    assert.deepEqual([...runtime.issuedQuids], before);
    assert.deepEqual(tree.node, node);
    tree.detach();
    global.sel('.detached').set.color('red');
    assert.match(css.snapshot(), /detached/);
    tree.remove();
    assert.throws(() => css.snapshot(), /disposed/i);
    assert.throws(() => global.sel('.dead').set.color('red'), /disposed/i);
    assert.throws(() => tree.css, /disposed/i);
  });

  check("native attachment requires a Document without changing accepted state", () => {
    const map = hsonLiveMap.create({ page: { document: "<main <span/>/>" } });
    const before = map.capture();
    assert.throws(() => hsonLiveTree.attach(map.doc.must("page")), /requires a native Document/);
    assert.deepEqual(map.capture(), before);
    assert.equal(map.rev, 0);
  });
}
