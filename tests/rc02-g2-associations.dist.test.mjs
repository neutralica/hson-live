import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { build_hosted_bootstrap } from "../scripts/hosted-bootstrap-build.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { load_installed_hosted_generation } from "../dist/api/livehost/node/livehost.node-hosted-generation.js";
import { encode_hosted_release, start_node_hosted_release } from "../dist/api/livehost/node/livehost.node-hosted-release.js";
import { browserLocalBinding } from "../dist/api/livemap/closed/browser-local-binding.js";
import { openCanonical } from "../dist/api/livemap/closed/canonical-receiver.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";

const fixture = new URL("./fixtures/rc02-g2-application.mjs", import.meta.url);
const executable = new URL("./fixtures/rc02-g2-executable.mjs", import.meta.url);
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const size = bytes => ({ raw: bytes.length, gzip: gzipSync(bytes, {level: 9}).length,
  brotli: brotliCompressSync(bytes).length, sha256: digest(bytes) });
const dispatch = (id, type) => `document.getElementById(${JSON.stringify(id)}).dispatchEvent(
  new Event(${JSON.stringify(type)}, {bubbles:true}))`;
const itemOrder = "Array.from(document.querySelectorAll('#cards button'), button => button.id)";

function review(locus, receiver, application) {
  const aggregate = internal_livemap_aggregate_authority(locus_map_internal(locus));
  const byId = new Map();
  function visit(node, path = []) {
    const id = node?.$_attrs?.id;
    if (id !== undefined) byId.set(id, { path, tag: node.$_tag, id });
    node?.$_content?.forEach((child, index) => visit(child, [...path, index]));
  }
  visit(locus.doc.must("page").root());
  const descriptors = interaction_descriptors_from_root(projected_value_from_hson_node(aggregate.systemRoot(aggregate.interactionSystem())))
    .map(fromEventCarrier);
  const focus = descriptors.filter(spec => spec.kind === "browser" && ["FOCUSED", "BLURRED"].includes(spec.key));
  assert.deepEqual(focus.map(spec => spec.subject.path), ["slot-0", "slot-0", "slot-1", "slot-1"].map(id => byId.get(id).path));
  assert.equal(descriptors.filter(spec => spec.kind === "locus" && spec.key === "OPEN").length, 4);
  return { abi: 3, receiver, application, route: "/linked", document: "page",
    maintained: [[], [], [], [], false, []],
    definitions: ["FOCUSED", "BLURRED"].map(name => ({name, version: "v1",
      bindings: focus.filter(spec => spec.key === name).map(browserLocalBinding)})),
  };
}

async function release(directory) {
  const { id: receiver, ordinary, economical } = load_installed_hosted_generation();
  const source = await readFile(fixture);
  const application = digest(source);
  const probe = await import(fixture.href);
  let plan;
  try { plan = JSON.stringify(review(probe.locus, receiver, application)) + "\n"; }
  finally { await probe.application.dispose(); }
  const entry = join(directory, "executable.mjs");
  await writeFile(entry, await readFile(executable));
  const { outputFiles: [{ contents }] } = await build_hosted_bootstrap("browser-local", {plan, entry});
  const execution = { plan: digest(plan), asset: digest(contents) };
  const routes = [];
  for (const path of ["/linked", "/closed", "/withheld"]) {
    const events = path === "/withheld" ? "withheld" : "authorized";
    const link = path === "/linked" ? { execution } : {};
    const evidence = JSON.stringify({ format: 1, receiver, application, path, document: "page", events, ...link,
      ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2 });
    const evidenceDigest = digest(evidence);
    await writeFile(join(directory, evidenceDigest + ".json"), evidence);
    routes.push({ path, document: "page", events, evidence: evidenceDigest, ...link });
  }
  const record = encode_hosted_release(receiver, [{ entry: "application.mjs", digest: application,
    name: "rc02-g2-review-desk", routes }]);
  const path = join(directory, "release.json");
  await Promise.all([
    writeFile(path, record),
    writeFile(join(directory, "application.mjs"), source),
    writeFile(join(directory, execution.plan + ".json"), plan),
    writeFile(join(directory, "bootstrap-" + execution.asset + ".js"), contents),
  ]);
  assert.doesNotMatch(Buffer.from(contents).toString(), /authority-only-slot-label/);
  return { host: await start_node_hosted_release(path, digest(record), {port: 0}),
    assets: { linked: size(contents), closed: size(economical.bytes), ordinary: size(ordinary.bytes) } };
}

async function open(browser, origin, path, credential, draft) {
  browser.events.set("Network.responseReceived", []);
  browser.events.set("Network.dataReceived", []);
  await browser.command("Network.enable");
  await browser.command("Network.setExtraHTTPHeaders", {headers: {"x-hson-witness": credential}});
  await browser.command("Page.enable");
  await browser.command("Page.navigate", {url: origin + path});
  await browser.until("document.querySelector('#draft') && !document.querySelector('[data-hson-ignition]')", path + " continued");
  if (path !== "/general") await browser.until("__p14?.phase === 'ready'", path + " ready");
  await browser.evaluate(`document.querySelector('#draft').value = ${JSON.stringify(draft)};
    globalThis.firstSlot = document.querySelector('#slot-0');
    globalThis.amberCard = document.querySelector('#item-amber'); true`);
  assert.equal(await browser.evaluate("document.body.innerHTML.includes('authority-only-slot-label')"), false);
}

function ignition(html) {
  const match = html.match(/data-hson-ignition="([a-zA-Z0-9_-]+)"/);
  assert.ok(match);
  return JSON.parse(Buffer.from(match[1], "base64url"));
}

async function captureClosedUpdates(browser) {
  const response = browser.events.get("Network.responseReceived").find(({response}) => response.mimeType === "application/x-ndjson");
  assert.ok(response, "live NDJSON stream");
  const {requestId} = response;
  const {bufferedData} = await browser.command("Network.streamResourceContent", {requestId});
  return () => {
    const chunks = [bufferedData, ...browser.events.get("Network.dataReceived")
      .filter(event => event.requestId === requestId && event.data).map(event => event.data)];
    const text = Buffer.concat(chunks.map(chunk => Buffer.from(chunk, "base64"))).toString();
    assert.doesNotMatch(text, /authority-only-slot-label/);
    return text.trim().split("\n").map(line => JSON.parse(line));
  };
}

test("review desk keeps a fixed slot and follows a disclosed item using the same hosted Action", {timeout: 90_000}, async t => {
  const directory = await mkdtemp(join(process.cwd(), ".rc02-g2-release-"));
  const reviewer = randomUUID(), harness = randomUUID();
  const priorEnv = process.env;
  process.env = {...priorEnv, HSON_RC02_G2_REVIEWER: reviewer, HSON_RC02_G2_HARNESS: harness};
  t.after(() => { process.env = priorEnv; });
  let host;
  try {
    const review = await release(directory);
    host = review.host;
    const origin = host.httpUrl;
    const headers = {"x-hson-witness": harness};
    assert.equal((await fetch(origin + "/observed", {headers: {"x-hson-witness": "reviewer"}})).status, 403);
    assert.equal((await fetch(origin + "/advance", {method: "POST", headers: {"x-hson-witness": reviewer},
      body: JSON.stringify("hidden-move")})).status, 403);
    const observed = async () => (await fetch(origin + "/observed", {headers})).json();
    const authorityAndProjectionCpuUs = {};
    const advance = async turn => {
      const response = await fetch(origin + "/advance", {method: "POST", headers, body: JSON.stringify(turn)});
      assert.equal(response.status, 204, await response.text());
      authorityAndProjectionCpuUs[turn] = Number(response.headers.get("x-test-cpu-us"));
      return (await observed()).revision;
    };
    await withChrome(async a => {
      await open(a, origin, "/linked", reviewer, "visitor-A");
      assert.equal(await a.evaluate("__p14.metrics.registeredEvents"), 10);
      await a.command("Emulation.setFocusEmulationEnabled", {enabled: true});
      await a.evaluate("firstSlot.focus()");
      await a.until('globalThis.focusEvents?.length === 1', "native focus Action");
      await a.evaluate("firstSlot.blur()");
      await a.until('focusEvents.length === 2', "native blur Action");
      await a.evaluate("firstSlot.focus()");
      await a.until('focusEvents.length === 3', "native focus Action after blur");
      assert.deepEqual(await a.evaluate("focusEvents"), ["focus", "blur", "focus"]);
      assert.equal(await a.evaluate("document.activeElement === firstSlot"), true);
      await withChrome(async b => {
        await open(b, origin, "/withheld", "withheld", "visitor-B");
        assert.equal(await b.evaluate("__p14.metrics.registeredEvents"), 0);
        const ready = async revision => {
          await Promise.all([a, b].map(browser => browser.until(`__p14.realizedRev === ${revision}`, "accepted authority turn")));
        };
        const streams = await Promise.all([a, b].map(captureClosedUpdates));
        const initialDocument = b.events.get("Network.responseReceived").find(event => event.type === "Document");
        const {body: initialHTML} = await b.command("Network.getResponseBody", {requestId: initialDocument.requestId});
        const initial = await a.evaluate("({ ...__p14.metrics })");
        await a.evaluate(dispatch("slot-0", "Review:Pin"));
        await a.until("__p14.settlements.some(x => x.name === 'PIN' && x.state === 'succeeded')", "consumed slot once");
        for (const turn of ["hidden-noise", "hidden-move"]) {
          if (turn === "hidden-move") await a.evaluate(dispatch("slot-0", "click"));
          await ready(await advance(turn));
          assert.equal(await a.evaluate("firstSlot === document.querySelector('#slot-0') && document.activeElement === firstSlot"), true);
          assert.equal(await a.evaluate("__p14.metrics.listenerAdds"), initial.listenerAdds);
          assert.equal(await b.evaluate("__p14.metrics.registeredEvents"), 0);
        }
        await a.until("__p14.settlements.filter(x => x.name === 'OPEN').length === 1", "slot invocation after hidden occupancy change");
        assert.deepEqual((await observed()).calls, [{request: {slot: 0}, itemId: "blue"}]);
        await a.evaluate(dispatch("slot-0", "Review:Pin"));
        await ready(await advance("hidden-replace"));

        await a.evaluate(dispatch("item-amber", "click"));
        await ready(await advance("visible-item-move"));
        assert.deepEqual(await b.evaluate(itemOrder), ["item-blue", "item-amber"]);
        assert.equal(await a.evaluate("amberCard === document.querySelector('#item-amber')"), true);
        await a.until("__p14.settlements.filter(x => x.name === 'OPEN').length === 2", "item invocation after moving its native peer");
        assert.deepEqual((await observed()).calls.at(-1), {request: {itemId: "amber"}, itemId: "amber"});
        assert.equal((await observed()).pinned, 1);
        assert.equal(await a.evaluate("__p14.metrics.listenerAdds"), initial.listenerAdds);

        await a.evaluate(dispatch("item-amber", "click"));
        await ready(await advance("deny-amber"));
        await a.until("__p14.settlements.filter(x => x.name === 'OPEN').length === 3", "delayed dispatch reauthorizes target");
        assert.equal(await a.evaluate("__p14.settlements.at(-1).state"), "rejected");
        assert.equal((await observed()).calls.length, 2);

        await a.evaluate(dispatch("item-amber", "click"));
        await ready(await advance("remove-amber"));
        await ready(await advance("visible-suffix"));
        assert.equal(await a.evaluate("!amberCard.isConnected && firstSlot.isConnected"), true);
        assert.equal(await a.evaluate("__p14.metrics.registeredEvents"), 9);
        assert.equal(await b.evaluate("__p14.metrics.registeredEvents"), 0);
        assert.deepEqual(await Promise.all([a, b].map(browser => browser.evaluate("document.querySelector('#draft').value"))),
          ["visitor-A", "visitor-B"]);
        const metrics = await a.evaluate("({ ...__p14.metrics })");
        const wireBytes = streams.map(read => {
          const updates = read().filter(record => record.type === "closed-update");
          assert.equal(updates.length, 7);
          const privateFrames = updates.slice(0, 3).map(update => JSON.parse(update.frame));
          assert.ok(privateFrames.every(([kind]) => kind === 2));
          // Compare the same projection and opening. The predecessor revision
          // is the only legitimate difference among these private turns.
          assert.deepEqual(privateFrames.map(([kind, position, , seal]) => [kind, position, seal]),
            Array.from({length: 3}, () => [privateFrames[0][0], privateFrames[0][1], privateFrames[0][3]]));
          return updates.map(update => Buffer.byteLength(update.frame));
        });
        const {cut, grant, opening} = ignition(initialHTML);
        const replay = openCanonical(cut, grant, opening);
        const stream = streams[1]();
        const plan = stream.find(record => record.type === "recovery-plan");
        if (plan.outcome === "current") replay.confirm({id: plan.id, sequence: plan.projectionSequence ?? 0});
        else {
          const recovered = stream.find(record => record.type === "closed-cut");
          replay.installCut(recovered.cut, recovered.grant, {id: plan.id, sequence: plan.projectionSequence ?? 0},
            undefined, {profile: "compact"});
        }
        for (const [index, {frame}] of stream.filter(record => record.type === "closed-update").entries()) {
          const before = replay.read();
          if (index === 3) {
            const corrupt = JSON.parse(frame);
            corrupt[6] = before.seal;
            assert.throws(() => replay.prepare(JSON.stringify(corrupt)), /wrong combined successor/);
            assert.equal(replay.read(), before);
          }
          const stale = replay.prepare(frame);
          replay.prepare(frame).install();
          assert.throws(() => stale.install(), /obsolete binding or predecessor/);
        }
        const fresh = ignition(await (await fetch(origin + "/withheld", {headers: {"x-hson-witness": "withheld"}})).text());
        const freshReplay = openCanonical(fresh.cut, fresh.grant, fresh.opening);
        assert.equal(freshReplay.read().seal, replay.read().seal);
        assert.equal(freshReplay.read().events.records.length, 0);
        freshReplay.withdraw();
        replay.withdraw();
        t.diagnostic(JSON.stringify({assets: review.assets, authorityAndProjectionCpuUs, wireBytes,
          semanticMs: metrics.semanticMs, nativeMs: metrics.nativeMs, nativeAllocations: metrics.nativeAllocations,
          listeners: [metrics.listenerAdds, metrics.listenerRemoves], cuts: metrics.cuts, updates: metrics.updates}));
        const revision = await a.evaluate("__p14.realizedRev");
        await open(b, origin, "/closed", reviewer, "fresh");
        assert.equal(await b.evaluate("__p14.realizedRev"), revision);
        assert.equal(await b.evaluate("__p14.metrics.registeredEvents"), 5);
        assert.equal(await b.evaluate("document.querySelector('#version').title"), "published");
        await a.evaluate("new Promise(resolve => setTimeout(resolve, 775))");
        assert.equal(await a.evaluate("__p14.settlements.filter(x => x.name === 'OPEN').length"), 3);
        const suspend = "dispatchEvent(new PageTransitionEvent('pagehide', {persisted:true}))";
        const resume = "dispatchEvent(new PageTransitionEvent('pageshow', {persisted:true}))";
        await a.evaluate(suspend);
        await advance("withdraw-events");
        await a.evaluate(resume);
        await a.until("__p14.phase === 'ready' && __p14.metrics.registeredEvents === 0", "withdrawn Event grant takes effect at recovery");
        await a.evaluate(dispatch("slot-0", "Review:Pin"));
        await a.evaluate(suspend);
        const regrant = await advance("regrant-events");
        await a.evaluate(resume);
        await a.until(`__p14.phase === 'ready' && __p14.realizedRev === ${regrant} && __p14.metrics.registeredEvents === 9`,
          "regrant opens fresh native lifetimes after the gap");
        await a.evaluate(dispatch("slot-0", "Review:Pin"));
        await a.until("__p14.settlements.filter(x => x.name === 'PIN').length === 2", "new grant gets its own once state");
        assert.equal((await observed()).pinned, 2);
        await a.evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); true");
        assert.equal(await a.evaluate("__p14.metrics.registeredEvents"), 0);
      });
    });
    await withChrome(async browser => {
      await open(browser, origin, "/general", reviewer, "ordinary");
      assert.deepEqual(await browser.evaluate(itemOrder), ["item-blue"]);
      await browser.evaluate(dispatch("item-blue", "click"));
      await advance("visible-general");
      await browser.until("document.querySelector('#version').title === 'ordinary live'", "ordinary live successor");
      assert.equal(await browser.evaluate("firstSlot === document.querySelector('#slot-0')"), true);
      const deadline = performance.now() + 5000;
      while ((await observed()).calls.length < 3) {
        assert.ok(performance.now() < deadline, "ordinary receiver dispatched the authored target");
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      assert.deepEqual((await observed()).calls.at(-1), {request: {itemId: "blue"}, itemId: "blue"});
    });
  } finally {
    try { await host?.dispose(); }
    finally { await rm(directory, {recursive: true, force: true}); }
  }
});

test("reviewed registration evidence provisions managed iterators before closed delivery", {timeout: 90_000}, async t => {
  const directory = await mkdtemp(join(process.cwd(), ".rc02-g2-managed-"));
  const reviewer = randomUUID(), harness = randomUUID();
  const priorEnv = process.env;
  process.env = {...priorEnv, HSON_RC02_G2_REVIEWER: reviewer, HSON_RC02_G2_HARNESS: harness};
  t.after(() => { process.env = priorEnv; });
  let host;
  try {
    const {id: receiver} = load_installed_hosted_generation();
    const source = await readFile(new URL("./fixtures/rc02-g2-reviewed-iterator-application.mjs", import.meta.url));
    const application = digest(source);
    async function releaseEntry(entry, valid, additions = false) {
      await writeFile(join(directory, entry), source);
      const routes = [];
      const selected = additions ? [["mixed", "mixed"], ["nested", undefined]] : [["slots", "slot"], ["items", "item"]];
      for (const [document, role] of selected) {
        const path = "/" + document, events = "authorized";
        const bindings = role === "mixed" ? [
          {path: [0, 0], attachment: "bySlot", role: "slot"},
          {path: [0, 0], attachment: "byItem", role: "item"},
        ] : [{path: [0, 0], attachment: valid ? "open" : "absent", role}];
        const iteratorRegistrations = role === undefined ? undefined : {source: "source", bindings};
        const record = JSON.stringify({format: 1, receiver, application, path, document, events, iteratorRegistrations,
          ordinaryCpuMsPerSecond: 2, economicalCpuMsPerSecond: 1, cpuBudgetMsPerSecond: 2});
        const evidence = digest(record);
        await writeFile(join(directory, evidence + ".json"), record);
        routes.push({path, document, events, evidence});
      }
      const record = encode_hosted_release(receiver, [{entry, digest: application, name: "rc02-g2-reviewed-iterators", routes}]);
      const pathname = join(directory, entry + ".json");
      await writeFile(pathname, record);
      return start_node_hosted_release(pathname, digest(record), {port: 0});
    }
    await assert.rejects(() => releaseEntry("unqualified.mjs", false), /Unqualified reviewed iterator Event attachment/);
    host = await releaseEntry("reviewed.mjs", true);
    const origin = host.httpUrl;
    const headers = {"x-hson-witness": harness};
    const observed = async () => (await fetch(origin + "/observed", {headers})).json();
    await withChrome(async slot => {
      await open(slot, origin, "/slots", reviewer, "slot visitor");
      assert.equal(await slot.evaluate("__p14.metrics.registeredEvents"), 2);
      await slot.evaluate("globalThis.firstButton = document.querySelector('article button')");
      await withChrome(async item => {
        await open(item, origin, "/items", reviewer, "independent reader");
        assert.equal(await item.evaluate("__p14.metrics.registeredEvents"), 0);
        const visitors = [slot, item];
        const wires = await Promise.all(visitors.map(captureClosedUpdates));
        const before = await Promise.all(visitors.map(browser => browser.evaluate("({ ...__p14.metrics })")));
        await slot.evaluate("firstButton.click()");
        const move = await fetch(origin + "/move", {method: "POST", headers});
        assert.equal(move.status, 204);
        const authorityAndProjectionCpuUs = Number(move.headers.get("x-test-cpu-us"));
        assert.ok(authorityAndProjectionCpuUs > 0);
        await Promise.all([slot, item].map(browser => browser.until(
          "__p14.realizedRev === 1 && document.querySelector('article span').textContent === 'Blue'", "reviewed visible move")));
        assert.equal(await slot.evaluate("firstButton === document.querySelector('article button')"), true);
        const after = await Promise.all(visitors.map(browser => browser.evaluate("({ ...__p14.metrics })")));
        assert.equal(after[0].listenerAdds, before[0].listenerAdds);
        assert.equal(after[0].listenerRemoves, before[0].listenerRemoves);
        assert.equal(after[1].registeredEvents, 0);
        await slot.until("__p14.settlements.some(x => x.name === 'OPEN' && x.state === 'succeeded')", "slot authorization");
        assert.deepEqual((await observed()).calls, ["private-blue-target"]);
        assert.deepEqual(await Promise.all([slot, item].map(browser => browser.evaluate("document.querySelector('#draft').value"))),
          ["slot visitor", "independent reader"]);
        const frames = wires.map(read => read().find(record => record.type === "closed-update").frame);
        assert.deepEqual(JSON.parse(frames[1])[5], []);
        for (const frame of frames) assert.doesNotMatch(frame, /private-(?:amber|blue)-target/);
        const costs = after.map((metrics, index) => ({
          bytes: Buffer.byteLength(frames[index]),
          semanticMs: metrics.semanticMs - before[index].semanticMs,
          nativeMs: metrics.nativeMs - before[index].nativeMs,
          nativeAllocations: metrics.nativeAllocations - before[index].nativeAllocations,
          listenerAdds: metrics.listenerAdds - before[index].listenerAdds,
          listenerRemoves: metrics.listenerRemoves - before[index].listenerRemoves,
        }));
        t.diagnostic(JSON.stringify({ authorityAndProjectionCpuUs, slot: costs[0], itemWithheld: costs[1] }));
      });
    });
    await host.dispose();
    host = await releaseEntry("mixed.mjs", true, true);
    const mixedOrigin = host.httpUrl;
    const change = async turn => {
      const response = await fetch(mixedOrigin + "/change", {method: "POST", headers, body: JSON.stringify(turn)});
      assert.equal(response.status, 204, await response.text());
    };
    const state = async () => (await fetch(mixedOrigin + "/observed", {headers})).json();
    await withChrome(async mixed => {
      await open(mixed, mixedOrigin, "/mixed", reviewer, "mixed visitor");
      await mixed.evaluate("globalThis.mixedButton = document.querySelector('article button')");
      const wire = await captureClosedUpdates(mixed);
      await change("capture");
      await mixed.until("document.querySelector('article span').textContent === 'Changed'", "mixed successor");
      assert.deepEqual(await mixed.evaluate("[__p14.metrics.registeredEvents, mixedButton === document.querySelector('article button')]"), [0, false]);
      assert.doesNotMatch(JSON.stringify(wire()), /private-changed-target|bySlot|byItem/);
      const moved = await fetch(mixedOrigin + "/move", {method: "POST", headers});
      assert.equal(moved.status, 204);
      await mixed.until("__p14.realizedRev === 2 && document.querySelector('article span').textContent === 'Blue'", "source-hidden move");
      assert.deepEqual(await mixed.evaluate("[__p14.metrics.registeredEvents, document.querySelector('#draft').value]"), [0, "mixed visitor"]);
      assert.doesNotMatch(JSON.stringify(wire()), /private-changed-target|bySlot|byItem|move-content/);
      assert.equal((await state()).revision, 2);
    });
    await withChrome(async nested => {
      await open(nested, mixedOrigin, "/nested", reviewer, "nested visitor");
      await nested.evaluate(`globalThis.fixed = document.querySelector("#fixed");
        document.querySelector("#draft").focus();
        document.querySelector("#pin").dispatchEvent(new Event("Pin"));
        document.querySelector("#use").click(); true`);
      await nested.until("__p14.settlements.some(s => s.name === 'PIN' && s.state === 'succeeded')", "initial once");
      const wire = await captureClosedUpdates(nested);
      await change("nested-add");
      await nested.until("document.querySelector('#detail')?.textContent === 'Optional'", "nested CSS insertion");
      const added = await nested.evaluate(`(() => {
        globalThis.oldDetail = document.querySelector("#detail");
        return [getComputedStyle(oldDetail).color, getComputedStyle(fixed).color, fixed === document.querySelector("#fixed")];
      })()`);
      assert.deepEqual(added, ["rgb(0, 128, 128)", "rgb(128, 0, 0)", true]);
      await change("nested-retire");
      await nested.until("__p14.realizedRev === 4 && !document.querySelector('#detail')", "nested CSS retirement");
      await nested.evaluate('document.querySelector("#pin").dispatchEvent(new Event("Pin"))');
      await nested.until("__p14.settlements.some(s => s.name === 'OPEN' && s.state === 'succeeded')", "continuing delayed Event");
      assert.equal((await state()).pins, 1);
      assert.deepEqual(await nested.evaluate(`[oldDetail.isConnected, fixed === document.querySelector("#fixed"),
        document.activeElement.id, document.querySelector("#draft").value]`), [false, true, "draft", "nested visitor"]);
      t.diagnostic(JSON.stringify({nestedFrames: wire().filter(record => record.type === "closed-update")
        .map(record => Buffer.byteLength(record.frame)), nestedWork: await nested.evaluate("({ ...__p14.metrics })")}));
    });
  } finally {
    try { await host?.dispose(); }
    finally { await rm(directory, {recursive: true, force: true}); }
  }
});
