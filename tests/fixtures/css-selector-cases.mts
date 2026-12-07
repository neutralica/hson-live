import assert from "node:assert/strict";
import { hsonLiveTree, hsonLiveMap } from "../../src/index.ts";
import { structured_part_stylesheet } from "../../src/internal/css/structured-css.ts";
import { document_css_subject_identities } from "../../src/internal/css/css-identity-translation.ts";
import { scope_part_stylesheet } from "../../src/internal/css/part-stylesheet.ts";
import { render_portable_document_stylesheet } from "../../src/internal/css/portable-document-stylesheet.ts";
import { css_value_semantics_cases } from "./css-value-semantics-cases.mts";

export function css_selector_cases(check: (name: string, run: () => void) => void): void {
  css_value_semantics_cases(check);

  check("Part structured authoring emits explicit root, named target, child and descendant rules", () => {
    const sheet = scope_part_stylesheet(structured_part_stylesheet({
      color: "red", "@:label": { color: "blue" },
      "& > .child": { opacity: ".8" }, "&::part(label)": { color: "gold" }, "& :is(a, button)": { _hover: { color: "green" } },
    }, new Set(["label"])), "root");
    assert.deepEqual(document_css_subject_identities(sheet, "inbound"), ["root", "label"]);
    const text = render_portable_document_stylesheet(sheet);
    assert.match(text, /\[hson\\:quad="root"\]\{color:red;\}/);
    assert.match(text, /\[hson\\:quad="label"\]\{color:blue;\}/);
    assert.match(text, /\[hson\\:quad="root"\] > :is\(\.child\)\{opacity:\.8;\}/);
    assert.match(text, /\[hson\\:quad="root"\] :is\(:is\(a, button\)\):hover/);
    assert.match(text, /\[hson\\:quad="root"\]::part\(label\)\{color:gold;\}/);
    assert.doesNotMatch(text, /@scope/);
  });

  check("exact selector addresses support rules without grammar-equivalence lookup", () => {
    const map = hsonLiveMap.create({ page: { document: "<main/>" } }), css = map.doc.must("page").css;
    css.sel(".a,.b").set.color("red");
    css.sel(".a, .b").setProp("color", "blue");
    assert.deepEqual(css.list(), ["sel:.a, .b", "sel:.a,.b"]);
    css.sel(".a,.b").remove("color");
    assert.deepEqual(css.list(), ["sel:.a, .b"]);
    assert.equal(css.get("sel:.a, .b"), ".a, .b{color:blue;}");
  });

  check("native selector and declaration slots accept unfamiliar syntax within their bounds", () => {
    const map = hsonLiveMap.create({ page: { document: "<main/>" } }), css = map.doc.must("page").css;
    css.sel(":future(mark, another())").setProp("-future-property-99", "unknown(value)");
    css.media("screen, print").sel("button").set.opacity(".9");
    assert.match(css.snapshot(), /:future\(mark, another\(\)\)\{-future-property-99:unknown\(value\);\}/);
    const before = map.capture();
    for (const selector of ['@font-face', '[title="unfinished]', 'main { color:red; }']) {
      assert.throws(() => css.sel(selector).set.color("green"));
      assert.deepEqual(map.capture(), before);
    }
  });

  check("local LiveTree selectors read declaration values from the structured store", () => {
    const tree = hsonLiveTree.fromHson("<main/>", { isolated: true });
    try {
      const child = tree.css.selector("& > .child");
      child.setProp("--statement", '"a; b { c: d }"');
      child.set.backgroundColor("red");
      assert.equal(child.get.property("--statement"), '"a; b { c: d }"');
      assert.equal(child.get.backgroundColor(), "red");
      assert.equal(child.getMany()["--statement"], '"a; b { c: d }"');
      child.remove("background-color");
      assert.equal(child.get.backgroundColor(), undefined);
    } finally { tree.remove(); }
  });
}
