import assert from "node:assert/strict";
import { Hson } from "../../../dist/index.js";
import { editingLayout, structural_editing_evidence, structural_input_plan } from "../src/structural-editing.js";

const rows = [
  ["bare same line", '<main%PART% <middle <span title=${OPAQUE} /> />', "HSON_INTERPOLATION_POSITION_INVALID", [36, 39], false],
  ["bare with all closes", '<main%PART% <middle <span title=${OPAQUE} /> /> />', "HSON_INTERPOLATION_POSITION_INVALID", [36, 39], false],
  ["quoted missing outer", '<main%PART% <middle <span title="${OPAQUE}" /> />', "HSON_CONTAINER_UNTERMINATED", [38, 41], true],
  ["quoted with all closes", '<main%PART% <middle <span title="${OPAQUE}" /> /> />', "admitted", [38, 41], true],
  ["quoted then invalid attribute", '<main%PART% <middle <span title="${OPAQUE}" id=oops /> />', "HSON_ATTRIBUTE_QUOTES_REQUIRED", [46, 49], false],
  ["line-leading closer", '<main%PART% <middle <span title=${OPAQUE} />\n          />', "HSON_INTERPOLATION_POSITION_INVALID", [36, 49], false],
] as const;

for (const kind of ["document", "part"] as const) {
  for (const [name, source, verdict, [innerClose, middleClose], innerObserved] of rows) {
    const marker = kind === "part" ? " hson:part" : "";
    const body = source.replace("%PART%", marker);
    const prefix = 'import { Hson } from "hson-live"; const OPAQUE = 123; const result = Hson.' + kind + '`';
    const text = prefix + body + '`;';
    let admission = "admitted";
    try { new Function("Hson", "OPAQUE", "return Hson." + kind + "`" + body + "`")(Hson, 123); }
    catch (error) { admission = (error as {code: string}).code; }
    assert.equal(admission, verdict, name);
    const evidence = structural_editing_evidence("/review/witness.ts", "typescript", text);
    const region = evidence.regions.find(region => region.parentRegion === undefined);
    assert.ok(region, name);
    const relative = (at: number | undefined) => at === undefined ? null : at - prefix.length;
    const layout = editingLayout(text, region);
    const pairs = layout.pairs.map(pair => [relative(pair.open?.start), relative(pair.close?.start), pair.evidence]);
    assert.deepEqual(pairs.find(pair => pair[0] === body.indexOf("<span")),
      [body.indexOf("<span"), innerClose + marker.length, innerObserved ? "reader" : "physical"], name);
    assert.deepEqual(pairs.find(pair => pair[0] === body.indexOf("<middle")),
      [body.indexOf("<middle"), middleClose + marker.length, "physical"], name);
    const plans = ["/", ">"].map((typed, index) => {
      const at = prefix.length + middleClose + marker.length + index;
      const edit = structural_input_plan(evidence, at, typed, {insertSpaces: true, tabSize: 2});
      assert.ok(edit, name);
      const removed = text.slice(edit.start, edit.end);
      const inserted = edit.beforeCursor + edit.afterCursor;
      if (name === "line-leading closer") {
        assert.equal(removed, "          " + "/>".slice(0, index + 1));
        assert.equal(inserted, "  " + "/>".slice(0, index + 1));
      } else assert.equal(removed, inserted);
      return {typed, at: relative(at), range: [relative(edit.start), relative(edit.end)], removed, inserted,
        route: removed === inserted ? "selection-only" : "snippet"};
    });
    console.log(JSON.stringify({kind, name, body, admission, pairs, plans,
      holes: region.protectedRanges.map(range => [relative(range.start), relative(range.end)])}));
  }
}
