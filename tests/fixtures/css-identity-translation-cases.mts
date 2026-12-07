import assert from "node:assert/strict";
import { cssSubject, ruleFixture, structured_css_fixture } from "../helpers/structured-css-fixture.mts";
import {
  document_css_subject_identities, omit_part_css_subjects, remap_portable_document_css_identities,
  translate_document_css_identities,
} from "../../src/internal/css/css-identity-translation.ts";
import { decode_portable_document_stylesheet, render_portable_document_stylesheet_carriers } from "../../src/internal/css/portable-document-stylesheet.ts";

export function css_identity_translation_cases(check: (name: string, run: () => void) => void): void {
  check("only explicit subject fields translate across authority fences", () => {
    const raw = 'p[data-note="hson:quad"]{color:blue}';
    const source = structured_css_fixture({ kind: "text", text: raw },
      ruleFixture(cssSubject("123456789"), { color: "red" }, [], "local-rule"));
    let fences = 0;
    const portable = translate_document_css_identities(source, "outbound", {
      associations: [{ name: "named", quid: "123456789", disposition: "authored" }],
      assertCurrent: () => { fences++; },
    });
    assert.equal(fences, 2);
    assert.deepEqual(document_css_subject_identities(portable, "inbound"), ["named"]);
    assert.deepEqual(portable.entries[0], { kind: "text", text: raw });
    assert.equal(portable.entries[1]?.kind === "rule" && portable.entries[1].ruleKey, "local-rule");
    const recovered = translate_document_css_identities(portable, "inbound", {
      associations: [{ name: "named", quid: "987654321", disposition: "authored" }], assertCurrent() {},
    });
    assert.deepEqual(document_css_subject_identities(recovered, "outbound"), ["987654321"]);
    assert.throws(() => translate_document_css_identities(source, "outbound", { associations: [], assertCurrent() {} }));
    assert.throws(() => translate_document_css_identities(source, "outbound", {
      associations: [{ name: "same", quid: "123456789", disposition: "authored" }, { name: "same", quid: "987654321", disposition: "authored" }],
      assertCurrent() {},
    }));
  });
  check("omitting an optional Part subject keeps its root and neighboring contributions", () => {
    const owner = { name: "root", space: "portable" } as const;
    const record = structured_css_fixture(
      { ...ruleFixture(cssSubject("optional", "portable"), { color: "red" }), owner },
      { ...ruleFixture(cssSubject("root", "portable"), { margin: "0" }), owner },
      { kind: "text", text: "/* original */", owner });
    const pruned = omit_part_css_subjects(record, new Set(["optional"]));
    assert.deepEqual(document_css_subject_identities(pruned, "inbound"), ["root"]);
    const rebased = remap_portable_document_css_identities(pruned, new Map([["root", "other"]]));
    assert.deepEqual(document_css_subject_identities(rebased, "inbound"), ["other"]);
    assert.deepEqual(render_portable_document_stylesheet_carriers(rebased), [
      '[hson\\:quad="other"]{margin:0;}', "/* original */",
    ]);
  });
  check("opaque CSS keeps native syntax and both carriers", () => {
    const text = '/* unmodified */ @scope (.a) {.b{color:red}}';
    const record = decode_portable_document_stylesheet(structured_css_fixture({ kind: "text", text: "" }, { kind: "text", text }));
    assert.deepEqual(document_css_subject_identities(record, "inbound"), []);
    assert.deepEqual(render_portable_document_stylesheet_carriers(record), ["", text]);
  });
}
