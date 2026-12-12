import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { setTimeout as delay } from "node:timers/promises";

const { bind_locus_http, hson, hsonLiveMap } = await import(pathToFileURL(resolve(process.argv[2] ?? ".", "dist/index.js")));
const parentPath = [1, 0];
const targetPath = [1, 0, 0];
const missingPath = [1, 0, 2];
const reportDescriptor = Object.getOwnPropertyDescriptor(globalThis, "reportError");
const reported = [];
Object.defineProperty(globalThis, "reportError", { configurable: true, value: error => reported.push(error.cause?.message ?? error.message) });

function recordDocument(owner) {
  const page = owner.doc.must("page");
  const location = page.at(parentPath).id("a");
  assert.ok(location);
  const missing = page.at(missingPath);
  const atRoot = page.at([]);
  const subject = page.q("focus");
  assert.deepEqual(location.path(), targetPath);
  assert.equal(typeof page.feed, "undefined");
  assert.equal(typeof location.feed, "undefined");
  assert.equal(typeof subject.watch, "undefined");
  assert.equal(typeof subject.feed, "undefined");
  const rows = [];
  let group = "registration";
  const track = label => (...args) => rows.push([group, label, args.length, args[0] === undefined ? { absent: true } : args[0], owner.rev ?? page.rev]);
  const summarize = observation => {
    const result = { kind: observation.kind, origin: observation.origin };
    if (observation.commit) {
      const { changed, rev, prevRev, ops } = observation.commit;
      Object.assign(result, { changed, rev, prevRev, ops: ops.map(op => op.kind ?? op.op) });
    } else result.rev = observation.revision;
    return result;
  };
  const stops = [
    location.watch(track("position")),
    missing.watch(track("missing")),
    page.watch((...args) => track("page")(...args.map(v => v.includes('title="peer"') ? "peer-markup" : "markup"))),
    atRoot.watch((...args) => track("at-root")(...args.map(v => v.includes('title="peer"') ? "peer-markup" : "markup"))),
    page.commits.observe(observation => track("commits")(summarize(observation))),
  ];
  assert.equal(rows.length, 0);
  return {
    page, location, subject, missing, rows, stops,
    group(name) { group = name; },
    check(name, second) {
      const position = location.snap();
      assert.match(position, new RegExp(`id="${second}"`));
      const watched = rows.find(row => row[0] === name && row[1] === "position");
      assert.ok(watched);
      assert.equal(watched[2], 1);
      assert.equal(watched[3], position);
    },
  };
}

const definitions = {
  page: { document: '<main <section @:focus id="a" "A"/> <span id="b" "B"/>/>' },
  other: { document: "<footer/>" },
  data: { json: { n: 0 } },
};
const setTitle = (owner, path, value) => owner.doc.must("page").at(path).asElement().attrs.set("title", value);
const moveFirst = owner => owner.doc.must("page").at(parentPath).asElement().move(0, 1);

function firstNode(source) {
  return hson.fromHson(source).toNode().$_content[0];
}

function standalone() {
  const map = hsonLiveMap.create(definitions);
  const log = recordDocument(map), { page, location, missing, subject, rows, stops } = log;
  assert.equal(location.snap(), '<section id="a">A</section>');
  assert.equal(missing.snap(), undefined);
  try {
    const before = map.capture();
    log.group("unrelated-library");
    map.data.must("data").at(["n"]).set(1);
    map.doc.must("other").at(parentPath).asElement().attrs.set("title", "other");
    assert.deepEqual(rows.map(row => row[1]), ["commits", "commits"]);
    assert.ok(rows.every(row => row[3].changed === false));

    log.group("same-library-sibling");
    const result = setTitle(map, [1, 0, 1], "peer");
    assert.equal(result.changed, true);
    assert.deepEqual(rows.filter(row => row[0] === "same-library-sibling").map(row => row[1]), ["position", "missing", "page", "at-root", "commits"]);
    log.check("same-library-sibling", "a");

    log.group("equal-write");
    assert.equal(setTitle(map, [1, 0, 1], "peer").changed, false);
    assert.equal(rows.filter(row => row[0] === "equal-write").length, 0);

    log.group("net-zero");
    const net = map.batch(writer => {
      setTitle(writer, targetPath, "temporary");
      writer.doc.must("page").at(targetPath).asElement().attrs.drop("title");
    });
    assert.equal(net.changed, true);
    assert.equal(net.operations.length, 2);
    assert.equal(rows.filter(row => row[0] === "net-zero" && row[1] === "position").length, 1);
    log.check("net-zero", "a");

    log.group("rejected");
    assert.throws(() => map.batch(writer => {
      setTitle(writer, targetPath, "rejected");
      throw Error("refused from authoring callback");
    }), /refused from authoring callback/);
    assert.equal(rows.filter(row => row[0] === "rejected").length, 0);

    log.group("presence");
    page.at(parentPath).asElement().insert(2, firstNode('<i "Present"/>'));
    assert.equal(missing.snap(), "<i>Present</i>");
    log.group("absence");
    missing.delete();
    assert.equal(missing.snap(), undefined);

    log.group("move");
    moveFirst(map);
    log.check("move", "b");
    assert.deepEqual(location.path(), targetPath);
    assert.deepEqual(subject.path(), [1, 0, 1]);
    assert.equal(subject.attrs.get("id"), "a");

    log.group("ancestor-replace");
    page.at(parentPath).replace(firstNode('<main <aside id="c" "C"/>/>'));
    log.check("ancestor-replace", "c");
    assert.equal(subject.active, false);

    log.group("restore");
    map.restore(before);
    log.check("restore", "a");
    assert.equal(subject.active, false);
    const freshSubject = page.q("focus");
    assert.equal(freshSubject.active, true);
    freshSubject.dispose();
    log.group("equal-restore");
    map.restore(before);
    log.check("equal-restore", "a");
    assert.equal(rows.filter(row => row[0] === "equal-restore" && row[1] === "missing").length, 1);
    for (const stop of stops) { stop(); stop(); }
    log.group("after-dispose");
    setTitle(map, targetPath, "disposed");
    assert.equal(rows.filter(row => row[0] === "after-dispose").length, 0);
    return { rows };
  } finally {
    subject.dispose();
    for (const stop of stops) stop();
  }
}

function reentry() {
  const map = hsonLiveMap.create(definitions);
  const page = map.doc.must("page"), target = page.at(targetPath);
  const seen = [];
  const first = target.watch(value => {
    seen.push(["first", value, map.rev]);
    if (value.includes('title="outer"')) setTitle(map, targetPath, "inner");
    throw Error("document observer failed");
  });
  const sibling = target.watch(value => seen.push(["sibling", value, map.rev]));
  const commits = page.commits.observe(value => seen.push(["commit", value.commit.rev, map.rev]));
  try {
    setTitle(map, targetPath, "outer");
    assert.equal(target.attrs.get("title"), "inner");
    assert.deepEqual(reported.splice(0), ["document observer failed", "document observer failed"]);
    assert.deepEqual(seen.filter(row => row[0] === "commit").map(row => row[1]), [1, 2]);
    let offSibling;
    const offFirst = target.watch(() => offSibling());
    let disposedCalls = 0;
    offSibling = target.watch(() => ++disposedCalls);
    first();
    sibling();
    commits();
    setTitle(map, targetPath, "dispose-during-delivery");
    setTitle(map, targetPath, "already-disposed");
    offFirst();
    offSibling();
    return { seen, disposedCalls };
  } finally { first(); sibling(); commits(); }
}

async function until(ready) {
  const deadline = Date.now() + 5000;
  while (!ready()) {
    assert.ok(Date.now() < deadline, "Echo did not reach expected revision");
    await delay(5);
  }
}

async function governedReceiving() {
  const locus = hsonLiveMap.locus.create({
    ...definitions,
    page: { ...definitions.page, access: "shared" },
    data: { ...definitions.data, access: "shared" },
  }, {
    local: [{ name: "draft", initializer: { json: { n: 0 } } }],
    authorizeProjection: ({ requested }) => requested,
  });
  const binding = bind_locus_http(locus, { endpoint: "/observation" });
  const http = hsonLiveMap.echo.transport.http({
    endpoint: "http://witness.test/observation",
    fetch: (url, options) => binding.handle(new Request(url, options), {}),
  });
  let echo;
  const governed = recordDocument(locus);
  let receiving;
  const dataStops = [];
  try {
    const session = await locus.session.create({ libraries: ["page", "data", "draft"] });
    echo = await hsonLiveMap.echo.create({ now: structuredClone(session.now()), credential: session.credential, transport: http });
    await until(() => echo.sync.status === "caught_up");
    receiving = recordDocument(echo);
    assert.equal(receiving.page.source, "authority-projected");
    assert.equal(receiving.location.snap(), governed.location.snap());
    for (const log of [governed, receiving]) log.group("unrelated-sibling");
    await locus.stage(writer => { setTitle(writer, [1, 0, 1], "peer"); });
    await until(() => echo.sync.appliedRev === locus.rev && receiving.rows.length > 0);
    for (const log of [governed, receiving]) log.check("unrelated-sibling", "a");
    for (const log of [governed, receiving]) log.group("move");
    await locus.stage(writer => { moveFirst(writer); });
    await until(() => echo.sync.appliedRev === locus.rev);
    for (const log of [governed, receiving]) {
      log.check("move", "b");
      assert.equal(log.subject.active, true);
      assert.deepEqual(log.subject.path(), [1, 0, 1]);
    }
    for (const log of [governed, receiving]) log.group("disposed");
    for (const stop of [...governed.stops, ...receiving.stops]) { stop(); stop(); }
    await locus.stage(writer => { setTitle(writer, targetPath, "after-stop"); });
    await until(() => echo.sync.appliedRev === locus.rev);
    for (const log of [governed, receiving]) {
      assert.equal(log.rows.some(row => row[0] === "disposed"), false);
    }
    const sharedLibrary = echo.data.must("data"), localLibrary = echo.data.must("draft");
    const shared = sharedLibrary.at(["n"]), local = localLibrary.at(["n"]), authoritativeData = locus.data.must("data").at(["n"]);
    assert.equal(sharedLibrary.source, "authority-projected");
    assert.equal(localLibrary.source, "client-local");
    assert.equal(typeof shared.feed, "undefined");
    assert.equal(typeof authoritativeData.feed, "undefined");
    assert.equal(typeof local.feed, "function");
    assert.equal(typeof shared.set, "undefined");
    assert.equal(shared.snap(), 0);
    assert.equal(local.snap(), 0);
    const data = { shared: [], local: [], localFeed: [] };
    dataStops.push(
      shared.watch((...args) => data.shared.push(args)),
      local.watch((...args) => data.local.push(args)),
      local.feed(event => data.localFeed.push({ value: event.value, path: event.path, opKinds: event.ops.map(op => op.kind) })),
    );
    assert.deepEqual(data, { shared: [], local: [], localFeed: [] });
    await authoritativeData.set(1);
    await until(() => echo.sync.appliedRev === locus.rev && data.shared.length === 1);
    local.set(3);
    assert.deepEqual(data, { shared: [[1]], local: [[3]], localFeed: [{ value: 3, path: ["n"], opKinds: ["set"] }] });

    const retiredDocument = [];
    dataStops.push(receiving.location.watch(value => retiredDocument.push(value)));
    await session.update({ libraries: ["draft"] });
    await until(() => !echo.doc("page") && !echo.data("data"));
    assert.throws(() => receiving.location.watch(() => {}));
    assert.throws(() => shared.watch(() => {}));
    await session.update({ libraries: ["page", "data", "draft"] });
    await until(() => !!echo.doc("page") && !!echo.data("data"));
    const next = echo.data.must("data").at(["n"]), nextValues = [];
    const nextDocument = echo.doc.must("page").at(targetPath), nextDocumentValues = [];
    dataStops.push(next.watch(value => nextValues.push(value)), nextDocument.watch(value => nextDocumentValues.push(value)));
    await authoritativeData.set(2);
    await until(() => echo.sync.appliedRev === locus.rev && nextValues.length === 1);
    assert.deepEqual(nextValues, [2]);
    await locus.stage(writer => { setTitle(writer, targetPath, "after-regrant"); });
    await until(() => echo.sync.appliedRev === locus.rev && nextDocumentValues.length === 1);
    assert.match(nextDocumentValues[0], /title="after-regrant"/);
    assert.deepEqual(retiredDocument, []);
    assert.deepEqual(data.shared, [[1]]);
    assert.notEqual(echo.doc.must("page"), receiving.page);
    assert.equal(receiving.subject.active, false);
    return { governed: governed.rows, received: receiving.rows, data, afterRegrant: { retiredDocument, nextValues, nextDocumentValues } };
  } finally {
    for (const log of [governed, receiving]) {
      if (!log) continue;
      log.subject.dispose();
      for (const stop of log.stops) stop();
    }
    for (const stop of dataStops) stop();
    echo?.dispose();
    http.dispose();
    binding.dispose();
    locus.dispose();
  }
}

try {
  console.log(JSON.stringify({ standalone: standalone(), reentry: reentry(), governedReceiving: await governedReceiving() }, null, 2));
} finally {
  if (reportDescriptor) Object.defineProperty(globalThis, "reportError", reportDescriptor);
  else Reflect.deleteProperty(globalThis, "reportError");
}
