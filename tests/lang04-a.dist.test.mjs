import { Hson, hsonLiveHost, hsonLiveMap } from "../dist/index.js";
import { internal_livemap_aggregate_authority as authority } from "../dist/api/livemap/livemap.internal.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { provision_local_app_browser_actions } from "../scripts/local-app-browser-actions.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { start_node_application_host } from "../dist/api/livehost/node/livehost.node-application-host.js";
import { create, createRows, createSamples } from "./fixtures/lang04-a-application.mjs";

const entry = fileURLToPath(new URL("./fixtures/lang04-a-application.mjs", import.meta.url));

test("Hosted optional receiving roots admit, retire and readmit a forwarded Data occurrence", {timeout: 60000}, async () => {
  const locus = hsonLiveMap.locus.create({
    source: {json: {current: {}, label: "unselected"}},
    ui: {parts: {
      outer: {document: '<hson:part:section obj:d=?{source «current»} <hson-part lib:at=leaf :payload:obj=^{d.member}/>/>'},
      leaf: {document: '<hson:part:p part:optional @:leaf obj:d=%{payload} "^{d.label}"/>'},
      peer: {
        events: {track: Hson.event`<hson:event on:pointer:move :x:num=^{pointer.clientX}>`},
        document: '<hson:part:i event:track num:x=?{track «x» OR 0} data-x=^{x} "?{source «label»}"/>',
      },
    }},
    page: {access: "shared", document: '<html <head/> <body <main <hson-part lib:at=ui/outer/> <hson-part lib:at=ui/peer/>/>/>/>'},
  }, {authorizeProjection: ({requested, localActions}) => ({libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions !== undefined, eventInformation: true})});
  const application = hsonLiveHost.create({name: "optional-forwarding", dispose: () => locus.dispose()});
  application.bind(locus);
  application.GET("/", locus.doc.must("page"));
  const options = {host: "127.0.0.1", port: 0, applications: [application]};
  let host;
  try {
    await provision_local_app_browser_actions(options, entry, process.cwd());
    host = await start_node_application_host(options);
    await withChrome(async ({command, evaluate, until}) => {
      await command("Page.navigate", {url: host.httpUrl});
      const ready = async () => {
        try {
          await until(`globalThis.__p14?.phase === "ready" && __p14.realizedRev === ${locus.rev}`, "forwarding revision realized");
        } catch (cause) {
          const state = await evaluate('JSON.stringify([location.href, document.body.textContent.slice(0, 300), globalThis.__p14?.phase, globalThis.__p14?.errors])');
          throw new Error(`Hosted forwarding did not realize revision ${locus.rev}: ${state}`, {cause});
        }
      };
      const read = () => evaluate('[document.querySelector("section p")?.textContent ?? null, document.querySelector("main i").textContent]');
      const turn = (current, label) => locus.stage(writer => {
        writer.data.must("source").at(["label"]).set(label);
        writer.data.must("source").at(["current"]).replace(current);
      });
      await ready();
      await evaluate('globalThis.peer = document.querySelector("main i"); peer.dispatchEvent(new PointerEvent("pointermove", {clientX: 23}))');
      assert.deepEqual(await read(), [null, "unselected"]);
      await turn({member: {label: "present"}}, "advanced");
      await ready();
      await evaluate('globalThis.first = document.querySelector("section p")');
      assert.deepEqual(await read(), ["present", "advanced"]);
      const revision = locus.rev;
      await assert.rejects(turn({member: null}, "invalid"), /does not satisfy obj/);
      assert.equal(locus.rev, revision);
      assert.deepEqual(await read(), ["present", "advanced"]);
      assert.equal(await evaluate('first === document.querySelector("section p")'), true);
      await turn({}, "retired");
      await ready();
      assert.deepEqual(await read(), [null, "retired"]);
      assert.equal(await evaluate('first.isConnected'), false);
      await turn({member: {label: "present"}}, "readmitted");
      await ready();
      assert.deepEqual(await read(), ["present", "readmitted"]);
      assert.equal(await evaluate('first !== document.querySelector("section p") && peer === document.querySelector("main i")'), true);
      assert.equal(await evaluate('peer.dataset.x'), '23');
    });
  } finally {
    if (host === undefined) await application.dispose();
    else await host.dispose();
  }
});

test("Fixed Part interfaces forward qualified pointer information in ordinary Local App", {timeout: 60000}, async () => {
  const {application, locus} = create();
  const options = {host: "127.0.0.1", port: 0, applications: [application]};
  let host;
  try {
    await provision_local_app_browser_actions(options, entry, process.cwd());
    host = await start_node_application_host(options);
    await withChrome(async ({command, evaluate, until}) => {
      await command("Page.navigate", {url: host.httpUrl + "/pointer"});
      await until('globalThis.__p14?.phase === "ready"', "qualified Local App");
      const read = () => evaluate(`[...document.querySelectorAll(".tracking-surface")].map(section => {
        const circle = section.querySelector("circle");
        const readout = section.querySelector("output");
        return [section.querySelector("p").textContent, section.querySelector("span").textContent,
          section.dataset.x, section.style.getPropertyValue("--x").trim(), section.style.getPropertyValue("--y").trim(),
          circle.getAttribute("cx"), circle.getAttribute("cy"), readout.title, readout.textContent,
          ...Array.from(section.querySelectorAll("b")).flatMap(child => [child.textContent, child.title])];
      })`);
      const expected = (x, y, own = 0) => [`${x}/${y}`, `${x}/${y}`, String(x), String(x), String(y), String(x), String(y),
        `X: ${x}`, `${x}/${y}:${own}`, `${x}/${y}`, `Y: ${y}`, `${x}/${y}`, `Y: ${y}`];
      const dispatch = (index, x, y) => evaluate(`document.querySelectorAll(".tracking-surface")[${index}]
        .dispatchEvent(new PointerEvent("pointermove", {clientX:${x}, clientY:${y}}))`);
      const revision = locus.rev;
      await evaluate('globalThis.peers = [...document.querySelectorAll(".tracking-surface, circle, output, b")]');
      assert.deepEqual(await read(), [expected(0, 0), expected(0, 0)]);
      assert.equal(await evaluate("__p14.metrics.registeredEvents"), 4);
      await dispatch(0, 31, 41);
      await dispatch(1, 8, 9);
      await evaluate('document.querySelector("output").dispatchEvent(new PointerEvent("pointerdown", {clientX: 72, bubbles: true}))');
      assert.deepEqual(await read(), [expected(31, 41, 72), expected(8, 9)]);
      assert.equal(await evaluate('peers.every((peer, index) => peer === document.querySelectorAll(".tracking-surface, circle, output, b")[index])'), true);
      assert.equal(locus.rev, revision);
    });
  } finally {
    await host?.dispose();
    await locus.dispose();
  }
});

for (const cell of ["single", "full"]) {
  test(`Qualified ${cell} row movement transports only continuing registrations and presentation`, {timeout: 60000}, async () => {
    const specimen = createRows(cell);
    const {application, locus} = specimen;
    const options = {host: "127.0.0.1", port: 0, applications: [application]};
    let host;
    try {
      await provision_local_app_browser_actions(options, entry, process.cwd());
      host = await start_node_application_host(options);
      await withChrome(async ({command, evaluate, until}) => {
        await command("Page.navigate", {url: host.httpUrl + "/rows"});
        await until('globalThis.__p14?.phase === "ready"', "qualified row layout");
        const read = () => evaluate(`[...document.querySelectorAll("article")].map(row => ${cell === "single" ? "row.textContent"
          : `[row.querySelector("span").textContent, row.dataset.x, row.style.getPropertyValue("--x").trim(),
            row.querySelector("circle").getAttribute("cx"), row.querySelector("b").textContent].join("|")`})`);
        const shown = (id, x, y) => cell === "single" ? `${id}:${x}` : `${id}:${x}|${x}|${x}|${x}|${x}/${y}`;
        const dispatch = (index, x, y) => evaluate(`document.querySelectorAll("article")[${index}]
          .dispatchEvent(new PointerEvent("pointermove", {clientX:${x}, clientY:${y}}))`);
        const revision = () => until(`__p14.realizedRev === ${locus.rev}`, "qualified row revision");
        assert.equal(await evaluate("__p14.metrics.registeredEvents"), 3);
        await evaluate('globalThis.rows = [...document.querySelectorAll("article")]; globalThis.held = rows.map(row => row.querySelector("b") ?? row.firstChild)');
        await dispatch(0, 7, 9);
        await dispatch(1, 14, 18);
        assert.deepEqual(await read(), [shown("A", 7, 9), shown("B", 14, 18), shown("C", 0, 0)]);
        await specimen.move(0, 2);
        await revision();
        assert.deepEqual(await read(), [shown("B", 14, 18), shown("C", 0, 0), shown("A", 7, 9)]);
        assert.equal(await evaluate('[...document.querySelectorAll("article")].every((row, i) => row === rows[(i + 1) % 3] && (row.querySelector("b") ?? row.firstChild) === held[(i + 1) % 3])'), true);
        assert.equal(await evaluate("__p14.metrics.registeredEvents"), 3);
        await specimen.replace(2, "A");
        await revision();
        assert.deepEqual(await read(), [shown("B", 14, 18), shown("C", 0, 0), shown("A", 0, 0)]);
        assert.equal(await evaluate('rows[1].isConnected && rows[2].isConnected && !rows[0].isConnected'), true);
        await specimen.remove(2);
        await revision();
        assert.equal(await evaluate("__p14.metrics.registeredEvents"), 2);
        await specimen.insert(1, "D");
        await revision();
        assert.deepEqual(await read(), [shown("B", 14, 18), shown("D", 0, 0), shown("C", 0, 0)]);
        await dispatch(1, 21, 22);
        assert.deepEqual(await read(), [shown("B", 14, 18), shown("D", 21, 22), shown("C", 0, 0)]);
        await specimen.grant(false);
        await until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 0', "row information grant withdrawn");
        assert.deepEqual(await read(), [shown("B", 0, 0), shown("D", 0, 0), shown("C", 0, 0)]);
        await specimen.grant(true);
        await until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 3', "row information grant re-admitted");
        assert.deepEqual(await read(), [shown("B", 0, 0), shown("D", 0, 0), shown("C", 0, 0)]);
        await dispatch(0, 44, 45);
        assert.deepEqual(await read(), [shown("B", 44, 45), shown("D", 0, 0), shown("C", 0, 0)]);
      });
    } finally {
      await host?.dispose();
      await locus.dispose();
    }
  });
}

test("Event packet proof applies to every resolved arm and receiving family", () => {
  const page = {document: "<main/>", events: {
    sample: '<hson:event on="sample" :x:num=^{event.detail.x} :opt:num=^{event.detail.opt?} :body:data=^{event.detail.body}>',
  }};
  const part = source => ({parts: {view: {document: `<hson:part:output ${source}/>`}}});
  for (const path of ['bogus', 'x.child', '0', '"0"']) {
    const read = `?{page/sample «${path}»}`;
    const choice = `?{page/sample «x» OR ?{page/sample «${path}» OR 0}}`;
    const issue = /no outgoing field|Invalid traversal/;
    assert.throws(() => hsonLiveMap.create({page, got: {hson: `<n ${read}>`}}), issue);
    for (const body of [`?{page/sample «${path}» OR 0}`, choice, `?{local:USE(${read}) OR 0}`]) {
      const admit = body.startsWith("?{local:") ? hsonLiveMap.locus.create : hsonLiveMap.create;
      assert.throws(() => admit({page, view: {queries: {q: `<hson:query ${body}>`}}}), issue);
    }
    for (const body of [`num:v=${choice} "^{v}"`, `num:v=?{local:USE(${read}) OR 0} "^{v}"`]) {
      assert.throws(() => hsonLiveMap.create({page, ui: part(body), doc: {document: '<hson-part lib:at=ui/view/>'}}), issue);
    }
  }
  assert.throws(() => hsonLiveMap.create({page, view: {queries: {q: '<hson:query ?{page/missing «x» OR 0}>'}}}), /missing Query/);
  const dynamic = '<hson:part:section event:choose={<hson:event on="sample" :target:str=^{event.detail.target}>} '
    + 'str:target=?{choose «target» OR "ui/a"} <hson-part lib:at=^{target}/>/>';
  assert.throws(() => hsonLiveMap.create({ui: {parts: {
    dynamic: {document: dynamic}, a: {document: '<hson:part:b "A"/>'},
  }}, doc: {document: '<hson-part lib:at=ui/dynamic/>'}}), /requires a fixed Part connector selection/);
  assert.throws(() => hsonLiveMap.create({page, got: {hson: '<x ?{page/sample «x» OR 0}>'}}), /cannot use an informational Event in an OR selection/);
  const qualifiedSelector = '<hson:part:section str:target=?{view/target OR "ui/a"} <hson-part lib:at=^{target}/>/>';
  assert.throws(() => hsonLiveMap.create({page, view: {queries: {
    target: '<hson:query ?{page/sample «body.target» OR "ui/a"}>',
  }}, ui: {parts: {dynamic: {document: qualifiedSelector}, a: {document: '<hson:part:b "A"/>'}}},
  doc: {document: '<hson-part lib:at=ui/dynamic/>'}}), /requires a fixed Part connector selection/);
  const definition = {
    page, got: {hson: '<x ?{page/sample «x»}>'},
    view: {queries: {
      opt: '<hson:query ?{page/sample «opt» OR 19}>',
      nested: '<hson:query ?{page/sample «body.member» OR 29}>',
      open: '<hson:query ?{page/sample «body.deep.leaf» OR 39}>',
      checked: '<hson:query num:n=?{page/sample «body.checked» OR 59} ^{n}>',
    }},
  };
  const map = hsonLiveMap.create(definition);
  const engine = authority(map);
  const owner = engine.libraryBindings().find(entry => entry.name === "page").identity;
  const capture = source => engine.resolveDocumentOccurrence(owner,"document-event/page/sample")(Hson.data.fromSource(source));
  const get = name => map.queries.read(`view/${name}`).scalar();
  assert.equal(map.data.got.at(["x"]).kind(), "missing");
  assert.deepEqual(["opt","nested","open","checked"].map(get), [19,29,39,59]);
  capture('<x -0 body <member false deep <leaf null> checked 4>>');
  assert.equal(Object.is(map.data.got.snap(["x"]), -0), true);
  assert.deepEqual(["opt","nested","open","checked"].map(get), [19,false,null,4]);
  const rev = map.rev;
  assert.throws(() => capture('<x 33 opt 2 body <member "" deep 6 checked 7>>'), /invalid maintained path/i);
  assert.throws(() => capture('<x 33 opt 2 body <member "" checked false>>'), /requires num/);
  assert.equal(map.rev, rev);
  assert.equal(Object.is(map.data.got.snap(["x"]), -0), true);
  assert.deepEqual(["opt","nested","open","checked"].map(get), [19,false,null,4]);
  capture('<x 8 opt 2 body <member "" checked 8>>');
  assert.deepEqual(["opt","nested","open","checked"].map(get), [2,"",39,8]);
});

test("Hosted projection observes selected-object absence and rejects invalid traversal atomically", {timeout: 60000}, async () => {
  const {application, locus} = createSamples();
  const options = {host: "127.0.0.1", port: 0, applications: [application]};
  let host;
  try {
    await provision_local_app_browser_actions(options, entry, process.cwd());
    host = await start_node_application_host(options);
    await withChrome(async ({command, evaluate, until}) => {
      await command("Page.navigate", {url: host.httpUrl + "/samples"});
      await until('globalThis.__p14?.phase === "ready"', "qualified samples");
      const state = () => evaluate(`[...document.querySelectorAll("article")].map(row =>
        [row.getAttribute("data-x"), row.getAttribute("data-v"), row.querySelector("b").getAttribute("data-n"), row.querySelector("strong").textContent])`);
      const fire = (index, body, n) => evaluate(`document.querySelectorAll("article")[${index}].dispatchEvent(
        new CustomEvent("sample", {detail: {body: ${JSON.stringify(body)}, n: ${n}}}))`);
      const rev = locus.rev;
      assert.deepEqual(await state(), [["0","99","0","99/0"], ["0","99","0","99/0"]]);
      await fire(1, {x: 5, deep: {leaf: 6}}, 7);
      await fire(0, {deep: {leaf: 8}}, -2);
      assert.deepEqual(await state(), [[null,"8","-2","8/-2"], ["5","6","7","6/7"]]);
      const localRevision = await evaluate("__p14.metrics.localRevision");
      // A successful native capture with an open field shape still requires strict traversal.
      await fire(0, {x: 3, deep: 4}, 44);
      assert.deepEqual(await state(), [[null,"8","-2","8/-2"], ["5","6","7","6/7"]]);
      assert.equal(await evaluate("__p14.metrics.localRevision"), localRevision);
      await fire(0, {x: 3}, 44);
      assert.deepEqual(await state(), [["3","99","44","99/44"], ["5","6","7","6/7"]]);
      assert.equal(locus.rev, rev);
      await command("Page.navigate", {url: host.httpUrl + "/named"});
      await until('location.pathname === "/named" && globalThis.__p14?.phase === "ready"', "qualified named Query sample");
      const named = () => evaluate('[document.querySelector("b").textContent, document.querySelector("strong").textContent, document.querySelector("em").textContent]');
      const sample = (body, n, opt) => evaluate(`window.dispatchEvent(new CustomEvent("sample", {detail: ${JSON.stringify({body, n, opt})}}))`);
      const kind = () => evaluate('[document.querySelector("small").textContent, globalThis.lang04KindCalls]');
      assert.deepEqual(await named(), ["0", "0", "996"]);
      await sample({deep:{leaf:7},x:10}, 1, 10);
      assert.deepEqual(await named(), ["7", "1", "10"]);
      assert.deepEqual(await kind(), ["number", 2]);
      const prior = await evaluate("__p14.metrics.localRevision");
      await sample({deep:4}, 2, 20);
      assert.deepEqual(await named(), ["7", "1", "10"]);
      assert.equal(await evaluate("__p14.metrics.localRevision"), prior);
      await sample({deep:{leaf:11},x:false}, 4, 40);
      assert.deepEqual(await named(), ["7", "1", "10"]);
      assert.deepEqual(await kind(), ["number", 2]);
      assert.equal(await evaluate("__p14.metrics.localRevision"), prior);
      await sample({deep:{leaf:22}}, 5);
      assert.deepEqual(await named(), ["7", "1", "10"]);
      assert.equal(await evaluate("__p14.metrics.localRevision"), prior);
      await sample({}, 3, 30);
      assert.deepEqual(await named(), ["99", "3", "30"]);
    });
  } finally {
    await host?.dispose();
    await locus.dispose();
  }
});
