import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const root = resolve(process.argv[2] ?? ".");
const { Hson, hsonLiveMap } = await import(pathToFileURL(resolve(root, "dist/index.js")).href);
const control = region => {
  const read = "?{values «n»}";
  const button = {
    static: '<button hson:part event:act "Change"/>',
    text: `<button hson:part event:act "Change ${read}"/>`,
    structural: `<button hson:part event:act num:n=${read} "Change"/>`,
  }[region];
  return {
    values: { json: { n: 1 } },
    views: { parts: { control: {
      document: button,
      css: { color: "green" },
      events: { act: region === "structural"
        ? '<hson:event on:click host:ACT value:num=^{n} <>>'
        : '<hson:event on:click host:ACT <>>' },
    } } },
    screen: { access: "shared", document: "<main <hson-part @:button at=views/control/> <input @:independent/>/>" },
  };
};
const save = locus => JSON.stringify(locus.cut({ data: ["values"], documents: ["screen"] }));
const extra = Hson.event`<hson:event on:input host:EXTRA <>>`;
const edits = {
  untouched: () => {},
  clear: doc => doc.css.clearAll(),
  takeover: doc => doc.css.stylesheet("button{color:blue}"),
  insideEvent: doc => doc.q("button").listen.event(extra),
  outsideEvent: doc => doc.q("independent").listen.event(extra),
};
function reopen(definitions, cut) {
  let restored;
  try {
    restored = hsonLiveMap.locus.create(definitions, { restore: JSON.parse(cut) });
    const css = restored.doc.must("screen").css.snapshot();
    return { css, extraEvent: save(restored).includes("EXTRA") };
  } catch (cause) {
    return { error: String(cause.message ?? cause) };
  } finally {
    restored?.dispose();
  }
}
const results = [];
for (const region of ["static", "text", "structural"]) {
  for (const [edit, apply] of Object.entries(edits)) {
    const definitions = control(region);
    const locus = hsonLiveMap.locus.create(definitions);
    try {
      const page = locus.doc.must("screen");
      const before = page.css.snapshot();
      await apply(page);
      assert.equal(locus.rev, edit === "untouched" ? 0 : 1);
      const cut = save(locus);
      const edited = { rev: locus.rev, css: page.css.snapshot(), extraEvent: cut.includes("EXTRA") };
      const restored = reopen(definitions, cut);
      const impossible = region === "structural" && ["clear", "takeover", "insideEvent"].includes(edit);
      assert.equal("error" in restored, impossible);
      await locus.data.must("values").at(["n"]).set(2);
      const next = save(locus);
      const recomposed = { rev: locus.rev, css: page.css.snapshot(), extraEvent: next.includes("EXTRA") };
      const reopenedAfterUpdate = reopen(definitions, next);
      results.push({ region, edit, before, edited, restored, recomposed, reopenedAfterUpdate });
    } finally { locus.dispose(); }
  }
}
console.log(JSON.stringify(results, null, 2));
