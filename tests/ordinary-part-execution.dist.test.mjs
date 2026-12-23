import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { hostedOutageRelay } from "./fixtures/hosted-outage-relay.mjs";
import { provision_local_app_browser_actions } from "../scripts/local-app-browser-actions.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { start_node_application_host } from "../dist/api/livehost/node/livehost.node-application-host.js";
import { hsonLiveMap } from "../dist/index.js";
import { create } from "./fixtures/ordinary-part-execution-application.mjs";

const entry = fileURLToPath(new URL("./fixtures/ordinary-part-execution-application.mjs", import.meta.url));
const readouts = "[...document.querySelectorAll('output span')].map(leaf => leaf.textContent)";
const copies = "[...document.querySelectorAll('output b')].map(leaf => leaf.textContent)";

test("Part Event reads qualify fields and reject Library collisions or unsupported receivers", () => {
  const event = 'event:move={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}';
  const definitions = (body, move) => ({
    ui: {parts: {
      meter: {document: `<output hson:part ${event} ${body}/>`},
      child: {document: '<b hson:part num:x=%{x} "^{x}"/>'},
    }},
    page: {document: "<hson-part lib:at=ui/meter/>"},
    ...(move === undefined ? {} : {move: {json: {x: move}}}),
  });
  assert.throws(() => hsonLiveMap.create(definitions('num:d=?{local:DISTANCE(?{move «bogus»} 4) OR 0} "^{d}"')),
    /Part Event move has no outgoing field bogus/);
  for (const body of [
    'num:d=?{local:DISTANCE(?{move «x»} 4) OR 0} "^{d}"',
    'num:x=?{move «x» OR 0} "^{x}"',
    'num:d=?{local:DISTANCE(3 4) OR ?{move «x»}} "^{d}"',
    '<hson-part lib:at=ui/child :x:num=?{move «x» OR 0}/>',
  ]) {
    assert.throws(() => hsonLiveMap.create(definitions(body, 99)), /both a Part Event and a Library/);
  }
  assert.doesNotThrow(() => hsonLiveMap.create(definitions('<hson-part lib:at=ui/child :x:num=?{move «x» OR 0}/>')));
});

test("Ordinary Local App maintains independent Part computations", { timeout: 60_000 }, async () => {
  const specimen = await create();
  const options = { host: "127.0.0.1", port: 0, applications: [specimen.application] };
  let host;
  try {
    await provision_local_app_browser_actions(options, entry, process.cwd());
    host = await start_node_application_host(options);
    await withChrome(async ({command, evaluate, until, events}) => {
      await command("Network.enable");
      events.set("Network.requestWillBeSent", []);
      events.set("Network.webSocketFrameSent", []);
      for (const page of ["inline", "separate"]) {
        await command("Page.navigate", {url: host.httpUrl + "/" + page});
        await until(`location.pathname === "/${page}" && globalThis.__p14?.phase === "ready"`, "Local App ready");
        const read = async (left, right) => {
          assert.deepEqual(await evaluate(readouts), [`Distance: ${left}`, `Distance: ${right}`]);
          assert.deepEqual(await evaluate(copies), [String(left), String(right)]);
        };
        const move = (index, clientX, clientY) => evaluate(`document.querySelectorAll("output")[${index}]
          .dispatchEvent(new PointerEvent("pointermove", {clientX:${clientX}, clientY:${clientY}}))`);
        const jobs = count => until(`globalThis.meterJobs?.length === ${count}`, `${count} independent calculations`);
        const revision = specimen.locus.rev;
        const requests = events.get("Network.requestWillBeSent").length;
        const frames = events.get("Network.webSocketFrameSent").length;
        assert.equal(await evaluate("__p14.metrics.registeredEvents"), 2);
        await evaluate("globalThis.firstText = document.querySelector('output span').firstChild");
        await read(0, 0);
        assert.equal(await evaluate("globalThis.meterJobs?.length ?? 0"), 0);
        await move(0, 3, 4);
        await jobs(1);
        await read(5, 0);
        await move(0, 3, 4);
        await move(1, 6, 8);
        await jobs(2);
        await evaluate("meterJobs[1].finish()");
        await read(5, 10);
        await move(0, 0, 9);
        await jobs(3);
        await read(5, 10);
        await evaluate("meterJobs[2].finish()");
        await read(9, 10);
        await move(0, 5, 12);
        await jobs(4);
        await move(0, 8, 15);
        await jobs(5);
        await evaluate("meterJobs[4].finish(); meterJobs[3].finish()");
        await read(17, 10);
        await move(0, 9, 12);
        await jobs(6);
        await evaluate(page === "inline" ? 'meterJobs[5].finish("wrong kind")' : "meterJobs[5].fail()");
        await read(0, 10);
        assert.equal(await evaluate("firstText === document.querySelector('output span').firstChild"), true);
        assert.equal(await evaluate("__p14.metrics.registeredEvents"), 2);
        assert.equal(specimen.locus.rev, revision);
        assert.equal(events.get("Network.requestWillBeSent").length, requests);
        assert.equal(events.get("Network.webSocketFrameSent").length, frames);
        if (page === "inline") {
          await move(0, 5, 12);
          await jobs(7);
          await evaluate("globalThis.retired = document.querySelector('output'); globalThis.continuing = document.querySelectorAll('output')[1]");
          await specimen.edit("replace");
          await until(`__p14.realizedRev === ${specimen.locus.rev} && !retired.isConnected`, "equal replacement installed");
          await evaluate("meterJobs[6].finish()");
          await read(0, 10);
          await move(0, 5, 12);
          await jobs(8);
          await evaluate("meterJobs[7].finish()");
          await read(13, 10);
          await specimen.edit("remove");
          await until(`__p14.realizedRev === ${specimen.locus.rev} && document.querySelectorAll('output').length === 1`, "one occurrence removed");
          assert.equal(await evaluate("continuing === document.querySelector('output')"), true);
          assert.deepEqual(await evaluate(readouts), ["Distance: 10"]);
          assert.equal(await evaluate("__p14.metrics.registeredEvents"), 1);

          await move(0, 7, 24);
          await jobs(9);
          await specimen.grant({information: false});
          await until(`__p14.phase === "ready" && __p14.metrics.registeredEvents === 0 && ${readouts}[0] === "Distance: 0"`, "Event information withdrawn");
          await evaluate("meterJobs[8].finish()");
          assert.deepEqual(await evaluate(readouts), ["Distance: 0"]);

          await specimen.grant({information: true});
          await until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 1', "Event information granted again");
          await move(0, 7, 24);
          await jobs(10);
          await specimen.grant({execution: false});
          await until('__p14.phase === "ready" && __p14.metrics.registeredEvents === 1', "information remains independently granted");
          await evaluate("meterJobs[9].finish()");
          await move(0, 6, 8);
          await until("document.querySelector('output small').textContent === '6'", "authorized informational Event stays active");
          assert.equal(await evaluate("meterJobs.length"), 10);
          assert.deepEqual(await evaluate(readouts), ["Distance: 0"]);
          await specimen.grant({execution: true});
        } else {
          await move(0, 7, 24);
          await jobs(7);
          await specimen.grant({execution: false}, "separatePage");
          await until(`__p14.phase === "ready" && __p14.metrics.registeredEvents === 2 && ${readouts}[1] === "Distance: 0"`,
            "the initializer's informational source stays installed without an execution grant or a direct text consumer");
          await evaluate("meterJobs[6].finish()");
          await move(1, 6, 8);
          await read(0, 0);
          assert.equal(await evaluate("meterJobs.length"), 7);
          await specimen.grant({execution: true}, "separatePage");
        }
      }
      await command("Page.navigate", {url: host.httpUrl + "/literal"});
      await until("location.pathname === '/literal' && globalThis.meterJobs?.length === 4", "literal initializers and derived Action inputs execute");
      assert.deepEqual(await evaluate("meterJobs.map(({x, y}) => [x, y]).sort()"), [[3, 4], [3, 4], [5, 12], [5, 12]]);
      await evaluate("meterJobs.filter(job => job.x === 5).forEach(job => job.finish())");
      await until("[...document.querySelectorAll('output')].every(row => row.firstElementChild.textContent === 'Result 5: 13' && row.firstElementChild.title === 'Result 5')", "derived presentation follows both current executable results");

      assert.deepEqual(await evaluate("[...document.querySelectorAll('output small')].map(node => node.textContent)"), ["Height 12", "Height 12"]);
      await specimen.setData("settings", "height", -0);
      await until("[...document.querySelectorAll('output small')].every(node => node.textContent === 'Height -0')", "declared Query interpolation updates its published text");
      await specimen.setData("settings", "height", 12);

      await command("Page.navigate", {url: host.httpUrl + "/fallback"});
      await until("location.pathname === '/fallback' && globalThis.__p14?.phase === 'ready'", "named executable Query ready");
      const namedValue = value => until(`[...document.querySelectorAll("output")].every(output => output.textContent === "${value}")`, `named Query displays ${value}`);
      await namedValue(0);
      await evaluate('window.dispatchEvent(new PointerEvent("pointerdown", {clientX:11}))');
      await namedValue(11);
      await evaluate('window.dispatchEvent(new PointerEvent("pointerdown", {clientX:12}))');
      await namedValue(12);
      await evaluate('window.dispatchEvent(new PointerEvent("pointermove", {clientX:3,clientY:4}))');
      await namedValue(5);
      await evaluate('window.dispatchEvent(new PointerEvent("pointermove", {clientX:6,clientY:8}))');
      await until('meterJobs.length === 2', "named Query successor started");
      await evaluate('meterJobs[1].fail()');
      await namedValue(5);
      await evaluate('window.dispatchEvent(new PointerEvent("pointerdown", {clientX:13}))');
      await namedValue(5);

      await command("Page.navigate", {url: host.httpUrl + "/mixed"});
      await until('location.pathname === "/mixed" && globalThis.__p14?.phase === "ready"', "mixed Query route ready");
      const moveWindow = (x, y) => evaluate(`window.dispatchEvent(new PointerEvent("pointermove", {clientX:${x}, clientY:${y}}))`);
      const jobs = count => until(`globalThis.meterJobs?.length === ${count}`, `${count} calculations`);
      const namedAnswers = "[...document.querySelectorAll('output strong,output em')].map(leaf => leaf.textContent)";
      const readNamed = async expected => assert.deepEqual(await evaluate(namedAnswers), [expected, expected]);
      await moveWindow(6, 8);
      await jobs(1);
      await evaluate("meterJobs[0].finish()");
      await jobs(2);
      await evaluate("meterJobs[1].finish()");
      await readNamed("10");
      await moveWindow(5, 12);
      await jobs(3);
      await specimen.removeMixedPart();
      await until(`__p14.realizedRev === ${specimen.locus.rev} && document.querySelector("main section") === null`,
        "removing the leading Part shifts both Event and Query slots");
      await readNamed("10");
      assert.equal(await evaluate("meterJobs.length"), 3);
      const errors = await evaluate("__p14.errors.length");
      await evaluate("meterJobs[2].fail()");
      await until(`__p14.errors.length > ${errors}`, "continuing named Query reported its pending failure");
      await readNamed("10");
      await moveWindow(8, 15);
      await jobs(4);
      await evaluate("meterJobs[3].finish()");
      await jobs(5);
      assert.deepEqual(await evaluate("[meterJobs[4].x,meterJobs[4].y]"), [17, 0]);
      await evaluate("meterJobs[4].finish()");
      await readNamed("17");
      await moveWindow(7, 24);
      await jobs(6);
      await specimen.grant({execution: false}, "mixedPage");
      await until(`__p14.phase === "ready" && ${namedAnswers}.every(value => value === "0")`,
        "execution withdrawal restores both named fallbacks");
      assert.equal(await evaluate("__p14.metrics.registeredEvents"), 2);
      await evaluate("meterJobs[5].finish()");
      await moveWindow(6, 8);
      await readNamed("0");
      assert.equal(await evaluate("meterJobs.length"), 6);
      await specimen.grant({execution: true}, "mixedPage");

      await command("Page.navigate", {url: host.httpUrl + "/late"});
      await until('location.pathname === "/late" && globalThis.__p14?.phase === "ready"', "route with only a named Query ready");
      await moveWindow(3, 4);
      await jobs(1);
      assert.equal(await evaluate("document.querySelector('output strong').textContent"), "5");
      assert.equal(await evaluate("__p14.metrics.registeredEvents"), 1);
      await specimen.admitLatePart();
      await until(`__p14.realizedRev === ${specimen.locus.rev} && __p14.metrics.registeredEvents === 2`,
        "first executable Part and its informational Event were admitted");
      assert.deepEqual(await evaluate(readouts), ["Distance: 0"]);
      assert.equal(await evaluate("meterJobs.length"), 1);
      await evaluate('document.querySelector("output span").parentElement.dispatchEvent(new PointerEvent("pointermove", {clientX:6,clientY:8}))');
      await jobs(2);
      await evaluate("meterJobs[1].finish()");
      assert.deepEqual(await evaluate(readouts), ["Distance: 10"]);
      assert.deepEqual(await evaluate(copies), ["10"]);
      assert.equal(await evaluate("document.querySelector('output strong').textContent"), "5");
    });
  } finally {
    if (host) await host.dispose();
    else await specimen.application.dispose();
  }
});

test("Linked hosted Part work and native peers survive a temporarily disconnected feed", { timeout: 70_000 }, async () => {
  const specimen = await create();
  const options = { host: "127.0.0.1", port: 0, applications: [specimen.application] };
  await provision_local_app_browser_actions(options, entry, process.cwd());
  const host = await start_node_application_host(options);
  const relay = await hostedOutageRelay(host.httpUrl);
  try {
    await withChrome(async ({command, evaluate, until, events}) => {
      await command("Network.enable");
      events.set("Network.requestWillBeSent", []);
      events.set("Network.loadingFailed", []);
      await command("Page.navigate", {url: relay.url + "/inline"});
      await until('globalThis.__p14?.phase === "ready"', "qualified local execution");
      const move = (index, x, y) => evaluate(`document.querySelectorAll("output")[${index}]
        .dispatchEvent(new PointerEvent("pointermove", {clientX:${x}, clientY:${y}}))`);
      const finish = async index => {
        await until(`meterJobs.length === ${index + 1}`, "exactly one more computation");
        await evaluate(`meterJobs[${index}].finish()`);
      };
      await move(0, 3, 4);
      await until("meterJobs.length === 1", "synchronous first calculation");
      await move(1, 6, 8);
      await finish(1);
      await move(0, 5, 12);
      await until("meterJobs.length === 3", "pending pre-outage computation");
      await evaluate(`globalThis.originalMeters = [...document.querySelectorAll("output")];
        globalThis.originalText = originalMeters.map(row => row.querySelector("span").firstChild)`);
      const before = await evaluate("__p14.metrics");
      const outageStart = events.get("Network.requestWillBeSent").length;

      await relay.interrupt();
      await until('__p14.phase === "recovering"', "physical synchronization loss");
      assert.deepEqual(await evaluate(readouts), ["Distance: 5", "Distance: 10"]);
      await finish(2);
      await move(1, 8, 15);
      await finish(3);
      await move(0, 7, 24);
      await until("meterJobs.length === 5", "one offline pending calculation");
      assert.deepEqual(await evaluate(readouts), ["Distance: 13", "Distance: 17"]);
      assert.deepEqual(await evaluate(copies), ["13", "17"]);
      assert.deepEqual(await evaluate("[...document.querySelectorAll('output small')].map(e => e.textContent)"), ["7", "8"]);
      const offline = await evaluate("__p14.metrics");
      await delay(900);
      const requestType = event => {
        try { return JSON.parse(event.request.postData).type; } catch { return undefined; }
      };
      assert.deepEqual(events.get("Network.requestWillBeSent").slice(outageStart).map(requestType), ["recover"]);
      await specimen.setData("hidden", "value", 1);
      await relay.restore();
      await evaluate('window.dispatchEvent(new Event("online"))');
      await until(`__p14.phase === "ready" && __p14.realizedRev === ${specimen.locus.rev}`,
        "same-Session recovery after unprojected authority progress");
      assert.deepEqual(await evaluate(readouts), ["Distance: 13", "Distance: 17"]);
      assert.deepEqual(await evaluate(copies), ["13", "17"]);
      const after = await evaluate("__p14.metrics");
      for (const metric of ["listenerAdds", "listenerRemoves", "nativeAllocations", "cuts"]) {
        assert.equal(after[metric], before[metric], metric);
      }
      assert.equal(after.nativeCharacterWrites, offline.nativeCharacterWrites);
      assert.equal(after.localRevision, offline.localRevision);
      assert.equal(await evaluate("originalMeters.every((row, i) => row === document.querySelectorAll('output')[i] && row.querySelector('span').firstChild === originalText[i])"), true);
      await finish(4);
      assert.deepEqual(await evaluate(readouts), ["Distance: 25", "Distance: 17"]);

      await move(0, 11, 60);
      await until("meterJobs.length === 6", "pending work before missed equal replacement");
      await relay.interrupt();
      await until('__p14.phase === "recovering"', "second physical interruption");
      await specimen.edit("replace");
      await relay.restore();
      await evaluate('window.dispatchEvent(new Event("online"))');
      await until(`__p14.phase === "ready" && __p14.realizedRev === ${specimen.locus.rev}`, "changed authority recovery");
      assert.equal(await evaluate("originalMeters[0].isConnected"), false);
      await finish(5);
      assert.equal((await evaluate(readouts))[0], "Distance: 0");

      await relay.interrupt();
      await until('__p14.phase === "recovering"', "loss before terminal disposal");
      await evaluate('dispatchEvent(new PageTransitionEvent("pagehide", {persisted:false}))');
      const disposed = events.get("Network.requestWillBeSent").length;
      await relay.restore();
      await evaluate('dispatchEvent(new Event("online")); dispatchEvent(new PageTransitionEvent("pageshow", {persisted:true}))');
      await delay(900);
      assert.equal(await evaluate("__p14.phase"), "disposed");
      assert.equal(await evaluate("__p14.metrics.registeredEvents"), 0);
      assert.equal(events.get("Network.requestWillBeSent").length, disposed);
      assert.equal(await evaluate("meterJobs.length"), 6);
    });
    await withChrome(async ({command, evaluate, until}) => {
      await command("Page.navigate", {url: relay.url + "/gap"});
      await until('globalThis.__p14?.phase === "ready"', "maintained Query ready");
      await evaluate('dispatchEvent(new PointerEvent("pointermove", {clientX: 5}))');
      await until('globalThis.meterJobs?.length === 1', "pending result using authority input 12");
      assert.deepEqual(await evaluate("meterJobs.map(job => [job.x, job.y])"), [[5, 12]]);
      await evaluate('globalThis.oldQueryPeer = document.querySelector("output")');
      await relay.interrupt();
      await until('__p14.phase === "recovering"', "Query feed interrupted");
      await specimen.setData("settings", "height", 7);
      await specimen.setData("settings", "height", 12);
      await relay.restore();
      await evaluate('dispatchEvent(new Event("online"))');
      await until(`__p14.phase === "ready" && __p14.realizedRev === ${specimen.locus.rev}`, "current cut after A-B-A input");
      await evaluate('meterJobs[0].finish()');
      assert.equal(await evaluate('oldQueryPeer.isConnected'), false);
      assert.deepEqual(await evaluate('[...document.querySelectorAll("output")].map(e => e.textContent)'), ["0", "0"]);
      await evaluate('dispatchEvent(new PointerEvent("pointermove", {clientX: 5}))');
      await until("meterJobs.length === 2", "fresh pending result after changed input history");
      await evaluate("meterJobs[1].finish()");
      await until('[...document.querySelectorAll("output")].every(e => e.textContent === "13")', "fresh result accepted");
    });
  } finally {
    await relay.interrupt();
    await host.dispose();
  }
});

if (process.env.HSON_ARCH02_LONG_OUTAGE === "1") {
  test("Linked recovery bounds refused requests over a 153-second outage", { timeout: 230_000 }, async () => {
    const specimen = await create();
    const options = {host: "127.0.0.1", port: 0, applications: [specimen.application]};
    await provision_local_app_browser_actions(options, entry, process.cwd());
    const host = await start_node_application_host(options);
    const relay = await hostedOutageRelay(host.httpUrl);
    try {
      await withChrome(async ({command, evaluate, until, events}) => {
        await command("Network.enable");
        events.set("Network.requestWillBeSent", []);
        events.set("Network.loadingFailed", []);
        await command("Page.navigate", {url: relay.url + "/inline"});
        await until('globalThis.__p14?.phase === "ready"', "initial authorized recovery");
        const start = events.get("Network.requestWillBeSent").length;
        await relay.interrupt();
        await delay(153_000);
        const refusals = new Set(events.get("Network.loadingFailed")
          .filter(event => event.errorText === "net::ERR_CONNECTION_REFUSED").map(event => event.requestId));
        const requests = events.get("Network.requestWillBeSent").slice(start)
          .filter(event => event.request.method === "POST");
        const types = requests.map(event => JSON.parse(event.request.postData).type);
        const refused = requests.filter(event => refusals.has(event.requestId)).length;
        console.log(JSON.stringify({outageSeconds: 153, refused, types}));
        assert.ok(refused > 0 && refused <= 12);
        assert.ok(types.every(type => type === "recover"));
        assert.equal(await evaluate("navigator.onLine"), true);
        await relay.restore();
        // The issuer may have expired during the outage. Either a verified
        // original Session or terminal withdrawal can settle this page.
        await evaluate('dispatchEvent(new Event("online"))');
        await until('["ready", "withdrawn"].includes(__p14.phase)', "recovered Session disposition");
        console.log(JSON.stringify(await evaluate("({phase: __p14.phase, metrics: __p14.metrics})")));
      });
    } finally {
      await relay.interrupt();
      await host.dispose();
    }
  });
}

test("Stock hosted synchronization resumes after refused requests without autonomous control posts", {timeout: 45_000}, async () => {
  const specimen = await create();
  const host = await start_node_application_host({host: "127.0.0.1", port: 0, applications: [specimen.application]});
  const relay = await hostedOutageRelay(host.httpUrl);
  try {
    await withChrome(async ({command, evaluate, until, events}) => {
      await command("Network.enable");
      await command("Page.enable");
      events.set("Network.requestWillBeSent", []);
      await command("Page.addScriptToEvaluateOnNewDocument", {source: `{
        const originalTimeout = window.setTimeout;
        window.setTimeout = (fn, delay, ...args) =>
          originalTimeout(fn, window.holdStockRecovery && (delay === 15000 || delay === 30000) ? 150 : delay, ...args);
        const originalFetch = window.fetch;
        window.fetch = (input, options) => {
          let type;
          try { type = JSON.parse(options.body).type; } catch {}
          if (type !== "recover" || !window.holdStockRecovery) return originalFetch(input, options);
          window.holdStockRecovery = false;
          window.stockFramingReady = true;
          return Promise.resolve(new Response(new ReadableStream({
            start(controller) {
              controller.enqueue(new TextEncoder().encode('{"type":"ready"}\\n'));
              options.signal.addEventListener("abort", () => {
                window.stockStalledAborted = true;
                controller.error(options.signal.reason);
              }, {once:true});
            }
          }), {headers: {"content-type": "application/x-ndjson"}}));
        };
      }`});
      await command("Page.navigate", {url: relay.url + "/inline"});
      await until('document.querySelectorAll("output").length === 2 && !document.querySelector("[data-hson-ignition]")', "stock page acquired");
      await delay(300);
      await evaluate('globalThis.oldStockPeer = document.querySelector("output")');
      const start = events.get("Network.requestWillBeSent").length;
      await relay.interrupt();
      await delay(3_500);
      const types = () => events.get("Network.requestWillBeSent").slice(start)
        .filter(event => event.request.method === "POST").map(event => JSON.parse(event.request.postData).type);
      assert.deepEqual(types(), ["recover", "recover"]);
      assert.equal(await evaluate("oldStockPeer.isConnected"), true);
      await specimen.edit("remove");
      await relay.restore();
      await delay(8_000);
      await until('document.querySelectorAll("output").length === 1', "stock synchronization consumed the new cut");
      assert.deepEqual(types(), ["recover", "recover", "recover"]);
      assert.equal(await evaluate("oldStockPeer.isConnected"), false);

      await evaluate("window.holdStockRecovery = true");
      await relay.interrupt();
      await relay.restore();
      await until("window.stockFramingReady && window.stockStalledAborted", "stock deadline cancels framing-ready stalled feed");
    });
  } finally {
    await relay.interrupt();
    await host.dispose();
  }
});
