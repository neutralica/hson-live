import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

// Run against an assembled checkout or give a separate source or built entrypoint.
const entry = process.argv[2] === undefined ? new URL("../../../dist/index.js", import.meta.url)
  : pathToFileURL(resolve(process.argv[2]));
const { hsonLiveMap } = await import(entry.href);
const mode = process.argv[3] ?? "live";
assert.ok(mode === "live" || mode === "historical", "Select the live or historical comparison.");
const requiresAlias = /maintained Document relocation requires an authored Part alias/i;

async function refuse_move(source, move, capture) {
  const before = capture(source);
  await assert.rejects(async () => move(), requiresAlias);
  assert.equal(source.rev, 0);
  assert.deepEqual(capture(source), before);
}

function definitions(distinguishable) {
  const control = key => ({
    document: '<button hson:part num:n=?{model «' + key + '»} title="Number ^{n}" event:act'
      + (distinguishable ? ' data-side="' + key + '"' : "") + ' "Read"/>',
    events: { act: mode === "historical"
      ? '<hson:event on:click host:ACT value:num="^{n}" <>>'
      : '<hson:event on:click host:ACT value:num=^{n}>' },
    css: { color: "green" },
  });
  return {
    model: { json: { left: 1, right: 1 } },
    parts: { parts: { left: control("left"), right: control("right") } },
    page: { document: '<main <hson-part at=parts/left/> <hson-part at=parts/right/>/>' },
  };
}

const runtimes = [
  { name: "standalone", create(defs, restore) {
    const map = hsonLiveMap.create(defs);
    if (restore !== undefined) map.restore(restore);
    return map;
  }, capture: map => map.capture() },
  { name: "Locus", create: (defs, restore) => hsonLiveMap.locus.create(defs, { restore }), capture: locus => locus.cut() },
];
const page = runtime => runtime.doc.must("page");
const observed = (runtime, name) =>
  [...page(runtime).hson().matchAll(new RegExp(name + '="([^"]+)"', "g"))].map(match => match[1]);
const updateLeft = runtime => runtime.data.must("model").at(["left"]).set(2);

for (const { name, create, capture } of runtimes) {
  for (const distinguishable of [true, false]) {
    const defs = definitions(distinguishable);
    const source = create(defs);
    try {
      if (distinguishable) assert.deepEqual(observed(source, "data-side"), ["left", "right"]);
      const move = () => page(source).at([1, 0]).asElement().move(0, 1);
      if (mode === "live") {
        await refuse_move(source, move, capture);
        await updateLeft(source);
        const after = observed(source, "title");
        assert.deepEqual(after, ["Number 2", "Number 1"]);
        console.log(JSON.stringify({ runtime: name, graph: distinguishable ? "distinct" : "equal",
          move: "refused", refusalRevision: 0, after }));
        continue;
      }
      await move();
      assert.equal(source.rev, 1);
      assert.deepEqual(observed(source, "title"), ["Number 1", "Number 1"]);
      if (distinguishable) assert.deepEqual(observed(source, "data-side"), ["right", "left"]);
      const saved = capture(source);
      await updateLeft(source);
      const expected = observed(source, "title");
      assert.deepEqual(expected, ["Number 1", "Number 2"]);

      for (const [format, restore] of [["direct", saved], ["JSON", JSON.parse(JSON.stringify(saved))]]) {
        if (distinguishable) {
          assert.throws(() => create(defs, restore), /Maintained region disagrees with its completed Document\./);
          console.log(JSON.stringify({ runtime: name, format, graph: "distinct", moveRevision: 1, restore: "refused" }));
          continue;
        }
        const receiver = create(defs, restore);
        try {
          assert.deepEqual(observed(receiver, "title"), ["Number 1", "Number 1"]);
          await updateLeft(receiver);
          const restored = observed(receiver, "title");
          assert.deepEqual(restored, ["Number 2", "Number 1"]);
          console.log(JSON.stringify({ runtime: name, format, graph: "equal", moveRevision: 1, source: expected, restored }));
        } finally { receiver.dispose?.(); }
      }
    } finally { source.dispose?.(); }
  }
}


// The enclosing Part has an authored anchor while its text carrier has none.
const card = {
  model: { json: { heading: "Initial" } },
  parts: { parts: { card: { document: '<section hson:part <h2 "?{model «heading»}"/> <p "Body"/>/>' } } },
  page: { document: '<main <hson-part at=parts/card @:card/>/>' },
};
for (const { name, create, capture } of runtimes) {
  const source = create(card);
  try {
    const anchor = page(source).q("card");
    assert.ok(anchor);
    const anchorPath = anchor.path();
    const move = () => page(source).at(anchorPath).asElement().move(0, 1);
    if (mode === "live") {
      await refuse_move(source, move, capture);
      await source.data.must("model").at(["heading"]).set("Updated");
      assert.match(page(source).snap(), /<h2>Updated<\/h2><p>Body<\/p>/);
      console.log(JSON.stringify({ runtime: name, subject: "unanchored text carrier",
        move: "refused", refusalRevision: 0, updateRevision: source.rev }));
      continue;
    }
    await move();
    assert.equal(source.rev, 1);
    assert.deepEqual(page(source).q("card").path(), anchorPath);
    await source.data.must("model").at(["heading"]).set("Updated");
    assert.equal(source.rev, 2);
    assert.match(page(source).snap(), /<p>Body<\/p><h2>Updated<\/h2>/);
    const saved = capture(source);
    for (const [format, restore] of [["direct", saved], ["JSON", JSON.parse(JSON.stringify(saved))]]) {
      const message = name === "Locus" && format === "direct"
        ? "Trusted definitions do not establish every maintained Part in the supplied Locus cut."
        : "Maintained text disagrees with its completed Document.";
      assert.throws(() => create(card, restore), { message });
      console.log(JSON.stringify({ runtime: name, format, subject: "unanchored text carrier",
        moveRevision: 1, updateRevision: 2, restore: "refused", message }));
    }
  } finally { source.dispose?.(); }
}
