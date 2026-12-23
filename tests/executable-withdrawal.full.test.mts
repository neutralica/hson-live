import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import test from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import type { LiveMap } from "../src/types/livemap.types.js";
import { register_live_map_authoring } from "../src/api/livemap/livemap.authoring-capability.js";
import { document_authoring } from "../src/api/livemap/livemap.document.authoring.js";
import { executable_receiving_control } from "../src/api/livemap/livemap.executable-receiving.js";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.js";

const choice = { library: "choice", key: "index" };
const caption = { library: "words", key: "caption" };
const numberResult = { parameters: [], result: "num", successive: false } as const;

function fixture(pending: () => Promise<string>) {
  const authoring = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve(name) {
      if (name === "CHOOSE") return { signature: numberResult, invoke: () => 1 };
      if (name === "CAPTION") return {
        signature: { parameters: [{ name: "title", type: "str" }], result: "str", successive: false }, invoke: pending,
      };
    },
  } });
  const map = hsonLiveMap.create({
    rows: { json: { items: [{ title: "fallback" }, { title: "authorized" }] } },
    choice: { hson: "<index ?{local:CHOOSE() OR 0}>" },
    view: { queries: {
      active: Hson.query`<hson:query data:items=?{rows «items»} num:selected=?{choice «index»} <pick for::index=^{items} where={^{index} IS ^{selected}}>>`,
      title: Hson.query`<hson:query ?{view/active «title»}>`,
    } },
    mirror: { hson: "<title ?{view/title}>" },
    words: { hson: '<caption ?{local:CAPTION(?{mirror «title»}) OR "Waiting"}>' },
    stable: { json: { count: 1 } },
    ui: { parts: {
      shell: { document: '<main hson:part <header @:banner "Stable"/> <hson-part lib:at=ui/title/> <hson-part lib:at=ui/optional/>/>' },
      title: { document: '<output hson:part "?{view/title}"/>' },
      optional: { document: '<aside hson:part <em part:optional "?{view/title}"/>/>' },
    } },
    page: { document: "<hson-part @:shell lib:at=ui/shell/>" },
  }, authoring);
  return { map, control: executable_receiving_control(map)!, authority: internal_livemap_aggregate_authority(map) };
}

test("invalid fallback withdraws the original result, required Query, copy and presentations before observers", async () => {
  let complete: ((value: string) => void) | undefined;
  const left = fixture(() => new Promise(resolve => { complete = resolve; }));
  const right = fixture(async () => "other visitor");
  const { map, control, authority } = left;
  const mirror = map.data.must("mirror");
  const rows = map.data.must("rows");
  const page = map.doc.must("page");
  const banner = page.q("shell")?.q("banner");
  assert.ok(banner);
  assert.equal(mirror.snap(["title"]), "fallback");
  await tick();
  assert.equal(mirror.snap(["title"]), "authorized");
  assert.ok(complete);
  assert.equal(control.current(choice), true);
  assert.equal(control.current(caption), false);
  assert.equal(right.control.current(caption), true);
  const obsolete = structuredClone(map.capture());
  rows.at(["items", 0, "title"]).delete();

  const observations: unknown[] = [];
  const reported: unknown[] = [];
  const reportError = Object.getOwnPropertyDescriptor(globalThis, "reportError");
  Object.defineProperty(globalThis, "reportError", { value: (cause: unknown) => reported.push(cause), configurable: true });
  const unsubscribe = mirror.at(["title"]).watch(value => {
    observations.push([value, control.current(choice), authority.readQuery("view/title")?.scalar()]);
    if (value !== undefined) return;
    control.dispose();
    map.data.must("stable").at(["count"]).set(2);
    throw new Error("Consumer failure must not undo withdrawal");
  });
  try {
    control.dispose();
    assert.deepEqual(observations, [["authorized", true, "authorized"], [undefined, false, undefined]]);
    assert.equal(mirror.snap(["title"]), undefined);
    assert.equal(authority.readQuery("view/title"), undefined);
    assert.equal(map.data.must("stable").snap(["count"]), 2);
    assert.equal(reported.length, 1);
    assert.match(String(reported[0]), /watch observer failed/);
    assert.equal(map.data.must("words").snap(["caption"]), "Waiting");
    assert.doesNotMatch(page.render(), /authorized|<em/);
    assert.match(page.render(), /Stable/);
    assert.equal(banner.active, true);
    assert.equal(map.capture().libraries.some(entry => entry.name === "mirror" && JSON.stringify(entry.root).includes("authorized")), false);
    assert.equal(right.map.data.must("mirror").snap(["title"]), "authorized");

    complete("obsolete asynchronous publication");
    await tick();
    assert.equal(map.data.must("words").snap(["caption"]), "Waiting");
    assert.equal(control.current(caption), false);
    rows.at(["items", 0]).replace({ title: "authorized" });
    assert.equal(mirror.snap(["title"]), "authorized");
    assert.equal(control.current(choice), false);
    assert.equal(control.current(caption), false);
    assert.throws(() => map.restore(obsolete), /previously authorized executable Data/);
    const revision = map.rev;
    control.dispose();
    assert.equal(map.rev, revision);
  } finally {
    unsubscribe();
    if (reportError === undefined) Reflect.deleteProperty(globalThis, "reportError");
    else Object.defineProperty(globalThis, "reportError", reportError);
    right.control.dispose();
    control.dispose();
  }
});

test("disposal fences a reserved candidate and successive iterator cleanup before reentrant work", async () => {
  let continuation: ((result: IteratorResult<number>) => void) | undefined;
  const observations: unknown[] = [];
  const authoring = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve: () => ({
      signature: { ...numberResult, successive: true },
      invoke: () => ({ [Symbol.asyncIterator]() {
        let first = true;
        return {
          next() {
            if (first) { first = false; return Promise.resolve({ value: 7, done: false }); }
            return new Promise<IteratorResult<number>>(resolve => { continuation = resolve; });
          },
          return() {
            observations.push([control.current(choice), map.data.must("choice").snap(["index"])]);
            control.dispose();
            map.data.must("stable").at([]).set(3);
            throw new Error("Iterator cleanup failed");
          },
        };
      } }),
    }),
  } });
  const map = hsonLiveMap.create({ choice: { hson: "<index ?{local:CHOOSE() OR 0}>" }, stable: { json: 1 } }, authoring);
  const control = executable_receiving_control(map)!;
  const authority = internal_livemap_aggregate_authority(map);
  await tick();
  assert.equal(control.current(choice), true);
  assert.equal(map.data.must("choice").snap(["index"]), 7);
  assert.ok(continuation);
  const binding = authority.libraryBindings().find(item => item.name === "stable")!;
  const candidate = authority.prepare([{ kind: "set", target: authority.target(binding.identity, []), value: 2 }]);
  const release = authority.reserve(candidate);
  try {
    control.dispose();
    assert.equal(control.current(choice), false);
    assert.equal(map.data.must("choice").snap(["index"]), 0);
    assert.throws(() => authority.accept(candidate), /stale/);
    continuation({ value: 8, done: false });
    await tick();
    assert.deepEqual(observations, [[false, 0]]);
    assert.equal(map.data.must("stable").snap(), 3);
    assert.equal(map.data.must("choice").snap(["index"]), 0);
  } finally { release(); control.dispose(); }
});

test("retiring an executable input fences only its transitive lanes and the old Query lifetime", async () => {
  const { map, authority, control } = fixture(async () => "complete");
  await tick();
  assert.equal(control.current(choice), true);
  assert.equal(control.current(caption), true);
  const name = "view/title";
  const lifetime = authority.queryLifetime(name)!;
  const prepared = authority.prepareRetirement({ libraries: [], queries: [{ name, lifetime }] });
  authority.accept(prepared);
  assert.equal(control.current(choice), true);
  assert.equal(control.current(caption), false);
  assert.equal(authority.queryLifetime(name), undefined);
  assert.equal(map.data.must("mirror").snap(["title"]), undefined);
  assert.equal(map.data.must("words").snap(["caption"]), "Waiting");
  assert.doesNotMatch(map.doc.must("page").render(), /authorized/);
  map.data.must("stable").at(["count"]).set(2);
  await tick();
  assert.equal(control.current(choice), true);
  assert.equal(control.current(caption), false);
  control.dispose();
});

test("accepted executable selection and fallback each retire the displaced equal item", async () => {
  let complete!: (value: number) => void;
  const authoring = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve: () => ({ signature: numberResult, invoke: () => new Promise<number>(resolve => { complete = resolve; }) }),
  } });
  const map = hsonLiveMap.create({
    rows: { json: { items: [{ title: "Same" }, { title: "Same" }] } },
    choice: { hson: "<index ?{local:CHOOSE() OR 0}>" },
    view: { queries: {
      active: Hson.query`<hson:query data:items=?{rows «items»} num:selected=?{choice «index»} <pick for::index=^{items} where={^{index} IS ^{selected}}>>`,
    } },
    ui: { parts: {
      shell: { document: `<main hson:part <header @:banner "Stable"/>
        <hson-part @:detail lib:at=ui/detail :row:data=?{view/active}/><aside part:optional "?{rows «extra»}"/>
      />` },
      detail: { document: '<article hson:part data:row=%{row} <input/> <p "^{row.title}"/>/>' },
    } },
    page: { document: "<hson-part @:shell lib:at=ui/shell/>" },
  }, authoring);
  const control = executable_receiving_control(map)!;
  const page = map.doc.must("page"), shell = page.q("shell")!, banner = shell.q("banner")!;
  const initial = shell.q("detail")!, markup = page.hson();
  try {
    await tick();
    complete(1);
    await tick();
    assert.equal(map.data.must("choice").snap(["index"]), 1);
    const authorized = shell.q("detail")!;
    assert.equal(initial.active, false);
    assert.ok(shell.active && banner.active && authorized.active);
    assert.equal(page.hson(), markup);
    control.dispose();
    assert.equal(map.data.must("choice").snap(["index"]), 0);
    assert.equal(authorized.active, false);
    assert.ok(shell.active && banner.active && shell.q("detail")?.active);
    assert.equal(page.hson(), markup);
  } finally { control.dispose(); }
});

test("a fallback that fails the receiving Schema cannot preserve its last maintained copy", async () => {
  const schema = Hson.schema`<hson:schema:data <root <'title' <string minlen=3> 'count' <number>>>>`;
  const authoring = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve: () => ({ signature: numberResult, invoke: () => 1 }),
  } });
  const map = hsonLiveMap.create({
    rows: { json: { titles: ["fallback", "authorized"] } },
    choice: { hson: "<index ?{local:CHOOSE() OR 0}>" },
    view: { queries: {
      active: Hson.query`<hson:query data:items=?{rows «titles»} num:selected=?{choice «index»} <pick for::index=^{items} where={^{index} IS ^{selected}}>>`,
    } },
    mirror: { hson: "<title ?{view/active} count 1>", schema },
  }, authoring);
  const control = executable_receiving_control(map)!;
  await tick();
  const mirror = map.data.must("mirror");
  assert.equal(mirror.snap(["title"]), "authorized");
  map.data.must("rows").at(["titles", 0]).set("x");
  control.dispose();
  assert.equal(control.current(choice), false);
  assert.deepEqual(mirror.snap(), { count: 1 });
  mirror.at(["count"]).set(2);
  assert.deepEqual(mirror.snap(), { count: 2 });
  map.data.must("rows").at(["titles", 0]).set("restored");
  assert.deepEqual(mirror.snap(), { title: "restored", count: 2 });
});

test("same-name re-admission cannot restore material from a retired executable binding", async () => {
  const authoring = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve: () => ({ signature: numberResult, invoke: () => 7 }),
  } });
  const map = hsonLiveMap.create({
    independent: { json: 1 },
    result: { hson: "<value ?{local:VALUE() OR 0}>" },
  }, authoring);
  const control = executable_receiving_control(map)!;
  const authority = internal_livemap_aggregate_authority(map);
  await tick();
  assert.equal(map.data.must("result").snap(["value"]), 7);
  const obsolete = structuredClone(map.capture());
  const previous = authority.libraryBindings().find(binding => binding.name === "result")!;
  authority.accept(authority.prepareRetirement({ libraries: [previous], queries: [] }));
  assert.equal(control.current({ library: "result", key: "value" }), false);
  control.dispose();

  const dynamicMap: LiveMap = map;
  dynamicMap.admit({ result: { hson: "<value 0>" } });
  const current = authority.libraryBindings().find(binding => binding.name === "result")!;
  assert.notEqual(current.identity, previous.identity);
  assert.equal(map.capture().registry.digest, obsolete.registry.digest);
  assert.throws(() => map.restore(obsolete), /previously authorized executable Data/);
  assert.equal(map.data.must("result").snap(["value"]), 0);
  const accepted = structuredClone(map.capture());
  map.data.must("independent").at([]).set(2);
  map.restore(accepted);
  assert.equal(map.data.must("independent").snap(), 1);
  assert.equal(control.current({ library: "result", key: "value" }), false);
});
