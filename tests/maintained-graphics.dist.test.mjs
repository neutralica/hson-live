import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { provision_local_app_browser_actions } from "../scripts/local-app-browser-actions.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { start_node_application_host } from "../dist/api/livehost/node/livehost.node-application-host.js";
import { create } from "./fixtures/maintained-graphics-application.mjs";

const entry = fileURLToPath(new URL("./fixtures/maintained-graphics-application.mjs", import.meta.url));

async function withGraphics(run) {
  const specimen = await create();
  const options = {host: "127.0.0.1", port: 0, applications: [specimen.application]};
  let host;
  try {
    await provision_local_app_browser_actions(options, entry, process.cwd());
    host = await start_node_application_host(options);
    await withChrome(browser => run(specimen, host, browser));
  } finally {
    if (host) await host.dispose();
    else await specimen.application.dispose();
  }
}

test("ordinary hosted HTML and SVG maintain occurrence-local attributes and text", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until, events}) => {
      await command("Network.enable");
      for (const event of ["Network.requestWillBeSent", "Network.webSocketFrameSent"]) events.set(event, []);
      const navigate = () => command("Page.navigate", {url: host.httpUrl});
      const ready = () => until('globalThis.__p14?.phase === "ready"', "ordinary receiver ready");
      const settled = () => until(`__p14.phase === "ready" && __p14.realizedRev === ${specimen.locus.rev}`, "authority change realized");
      const read = () => evaluate(`[...document.querySelectorAll(".panel")].map(panel => {
        const svg = panel.querySelector("svg"), circle = svg.querySelector("circle");
        const readout = panel.querySelector(".readout"), button = panel.querySelector("button");
        const input = panel.querySelector("input");
        return {x:circle.cx.baseVal.value,y:circle.cy.baseVal.value, radius:circle.r.baseVal.value,
          fill:circle.getAttribute("fill"), transform:circle.transform.baseVal.getItem(0).matrix.e,
          text:readout.textContent, title:readout.title, nested:panel.querySelector("output").getAttribute("data-x"),
          disabled:button.disabled, level:button.title, directLevel:button.getAttribute("data-level"),
          value:input.value, defaultValue:input.defaultValue,
          lang:circle.getAttributeNS("http://www.w3.org/XML/1998/namespace","lang"),
          link:svg.querySelector("use").getAttributeNS("http://www.w3.org/1999/xlink","href"),
          href:svg.querySelector("use").getAttribute("href"),
          detail:circle.getAttribute("data-detail"), opacity:getComputedStyle(circle).opacity,
          intensity:getComputedStyle(circle).getPropertyValue("--intensity").trim(),
          viewBox:svg.viewBox.baseVal.width};
      })`);
      const move = async (index, x, y) => {
        const [left, top] = await evaluate(`(() => {
          const b = document.querySelectorAll("svg")[${index}].getBoundingClientRect();
          return [b.left, b.top];
        })()`);
        await command("Input.dispatchMouseEvent", {type: "mouseMoved", x: left + x, y: top + y});
      };
      const pressRange = async () => {
        for (const type of ["keyDown", "keyUp"]) {
          await command("Input.dispatchKeyEvent", {type,key:"ArrowRight",code:"ArrowRight",windowsVirtualKeyCode:39});
        }
      };
      await command("Emulation.setScriptExecutionDisabled", {value: true});
      await navigate();
      await until('document.querySelectorAll(".panel").length === 2', "static HTML and SVG parsed");
      const initial = {x:0, y:0, radius:5, fill:"red", transform:0, text:"X: 0, Y: 0", title:"X: 0, Y: 0; first",
        nested:"0", disabled:false, level:"Level 0", directLevel:"0", value:"10", defaultValue:"10", lang:"en",
        link:"#legacy", href:"#plain", detail:null, opacity:"0.1", intensity:"0", viewBox:180};
      assert.deepEqual(await read(), [initial, initial]);
      await command("Emulation.setScriptExecutionDisabled", {value: false});
      await navigate();
      await ready();
      await evaluate(`globalThis.held = [...document.querySelectorAll(".panel, svg, circle, input, button, output")];
        globalThis.heldText = document.querySelector(".readout").firstChild;
        globalThis.heldStyle = document.querySelector("style");
        globalThis.trustedGraphics = [];
        document.addEventListener("input", event => trustedGraphics.push(["input", event.isTrusted]));
        document.addEventListener("pointermove", event => trustedGraphics.push(["pointermove", event.isTrusted]));
        document.querySelector("input").focus();`);
      const revision = specimen.locus.rev;
      const metrics = () => evaluate(`Object.fromEntries([
        "graphOperations", "nativeAttributeWrites", "nativeCharacterWrites", "nativePlacements", "nativeAllocations",
        "localRevision", "updates", "localCompositionMs", "localQueryMs", "nativeMs",
      ].map(key => [key, __p14.metrics[key]]))`);
      const beforeMetrics = await metrics();
      const network = [...events.values()].map(entries => entries.length);
      await pressRange();
      await until('document.querySelector("button").title === "Level 11"', "trusted keyboard changed the range");
      await move(0, 60, 25);
      await until('document.querySelector(".readout").textContent === "X: 60, Y: 25"', "both lexical results updated one slot");
      const left = {...initial,x:60,y:25,text:"X: 60, Y: 25",title:"X: 60, Y: 25; first",nested:"60",
        disabled:true,level:"Level 11",directLevel:"11",value:"11",detail:"inside",opacity:"0.4",intensity:"60"};
      await until('document.querySelector("circle").getAttribute("data-detail") === "inside"', "optional local attribute appeared");
      assert.deepEqual(await read(), [left,initial]);
      await move(1, 30, 40);
      await until('document.querySelectorAll(".readout")[1].textContent === "X: 30, Y: 40"', "second occurrence updated independently");
      const right = {...initial,x:30,y:40,text:"X: 30, Y: 40",title:"X: 30, Y: 40; first",nested:"30",opacity:"0.25",intensity:"30"};
      assert.deepEqual(await read(), [left,right]);
      assert.equal(specimen.locus.rev, revision);
      assert.deepEqual([...events.values()].map(entries => entries.length), network);
      const contribution = Object.fromEntries(Object.entries(await metrics())
        .map(([key, after]) => [key, after - beforeMetrics[key]]));
      assert.deepEqual([contribution.nativePlacements, contribution.nativeAllocations, contribution.updates], [0,0,0]);
      console.log("GFX01 local interaction", JSON.stringify(contribution));
      assert.deepEqual(await evaluate("trustedGraphics"), [["input",true],["pointermove",true],["pointermove",true]]);
      await specimen.update({radius:8, fill:"blue", shift:2, start:20, caption:"next", lang:undefined, link:undefined});
      await settled();
      const updated = {radius:8,fill:"blue",transform:2,defaultValue:"20",lang:null,link:null};
      assert.deepEqual(await read(), [
        {...left,...updated,title:"X: 60, Y: 25; next"},
        {...right,...updated,title:"X: 30, Y: 40; next",value:"20"},
      ]);
      assert.equal(await evaluate(`held.every((element,i) => element === document.querySelectorAll(".panel, svg, circle, input, button, output")[i])
        && heldText === document.querySelector(".readout").firstChild && heldStyle === document.querySelector("style")`), true);
      await assert.rejects(() => specimen.update({caption:{bad:true}}), /requires a primitive/);
      await specimen.update({lang:"fr",link:"#next"});
      await settled();
      assert.deepEqual((await read()).map(state => state.lang), ["fr","fr"]);
      assert.deepEqual((await read()).map(({link, href}) => [link, href]), [["#next", "#plain"], ["#next", "#plain"]]);
      await move(0, 25, 33);
      await until('document.querySelector("circle").getAttribute("data-detail") === null && !document.querySelector("button").disabled',
        "optional local value and flag disappeared");
      await specimen.replaceLeft();
      await settled();
      assert.equal(await evaluate('!held[0].isConnected && held.findLast(element => element.localName === "circle") === document.querySelectorAll("circle")[1]'), true);
      assert.deepEqual((await read()).map(state => [state.x,state.y]), [[0,0],[30,40]]);
      await navigate();
      await ready();
      assert.deepEqual((await read()).map(state => [state.x,state.y]), [[0,0],[0,0]]);
      await evaluate('document.querySelector("input").focus()');
      await pressRange();
      await until('document.querySelector("button").title === "Level 21"', "fresh range receives input");
      const recoveredRevision = specimen.locus.rev;
      // The setter writes, then fails. The existing native compensator must
      // restore both attribute writes before the recovery feed resumes.
      const errors = await evaluate("__p14.errors.length");
      const requests = events.get("Network.requestWillBeSent").length;
      await evaluate(`(() => {
        const button = document.querySelector("button");
        const observation = new MutationObserver(() => {
          globalThis.compensated = [button.getAttribute("data-level"), button.title];
          observation.disconnect();
        });
        observation.observe(button, {attributes:true});
        button.setAttribute = function(name, value) {
          Element.prototype.setAttribute.call(this, name, value);
          if (name === "title" && value === "Level 22") {
            delete this.setAttribute;
            throw new Error("GFX01 native setter witness");
          }
        };
      })()`);
      await pressRange();
      await until(`__p14.errors.length > ${errors} && globalThis.compensated !== undefined`, "failed native realization was compensated");
      assert.deepEqual(await evaluate("compensated"), ["21","Level 21"]);
      await ready();
      assert.ok(events.get("Network.requestWillBeSent").length > requests, "the receiver reopened its feed");
      assert.equal(specimen.locus.rev, recoveredRevision);
      const nextPosition = await evaluate('Number(document.querySelector("input").value) + 1');
      await evaluate('document.querySelector("input").focus()');
      await pressRange();
      await until(`document.querySelector("button").title === "Level ${nextPosition}"`, "recovered input publishes again");
  }));

test("unchanged maintained attributes leave native text and once-registration continuity intact", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: new URL("/budget", host.httpUrl).href});
    await until('globalThis.__p14?.phase === "ready"', "continuity receiver ready");
    assert.equal(await evaluate("__p14.metrics.registeredEvents"), 2);
    const handle = specimen.locus.doc.must("budget").q("fixed").q("target");
    await evaluate(`globalThis.panel = document.querySelector("#continuing");
      globalThis.leaf = panel.firstChild;
      globalThis.edits = [];
      new MutationObserver(records => edits.push(...records.map(record => [record.type, record.target === leaf])))
        .observe(panel, {subtree:true, childList:true, attributes:true, characterData:true});
      panel.click();`);
    await until('__p14.settlements.some(entry => entry.name === "CHECK")', "once Event dispatched");
    assert.equal(await evaluate('__p14.settlements.find(entry => entry.name === "CHECK").state'), "succeeded");
    assert.equal(specimen.checks(), 1);
    const metrics = () => evaluate(`[__p14.metrics.nativeCharacterWrites, __p14.metrics.nativeAttributeWrites,
      __p14.metrics.nativePlacements, __p14.metrics.nativeAllocations, __p14.metrics.listenerAdds, __p14.metrics.listenerRemoves]`);
    const before = await metrics();
    await specimen.update({shown: "After"});
    await until(`__p14.realizedRev === ${specimen.locus.rev} && panel.textContent === "After"`, "continuing text updated");
    assert.equal(handle.active, true);
    assert.equal(await evaluate('panel === document.querySelector("#continuing") && leaf === panel.firstChild && panel.title === "Public"'), true);
    assert.deepEqual(await evaluate("edits"), [["characterData", true]]);
    assert.deepEqual((await metrics()).map((value, index) => value - before[index]), [1, 0, 0, 0, 0, 0]);
    await evaluate("panel.click()");
    assert.equal(specimen.checks(), 1);
  }));

test("ordinary scalar destinations share the Document budget and reject oversized results atomically", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: new URL("/budget", host.httpUrl).href});
    await until('globalThis.__p14?.phase === "ready"', "budget receiver ready");
    await evaluate(`globalThis.sized = document.querySelector("#sized");
      globalThis.leaf = sized.firstChild;
      globalThis.samples = [];
      new MutationObserver(() => samples.push([sized.dataset.bare.length, sized.dataset.quoted.length, leaf.length]))
        .observe(sized, {subtree:true, attributes:true, characterData:true});`);
    const sample = count => evaluate(`sized.dispatchEvent(new MouseEvent("click", {detail:${count}}))`);
    const verify = async (value, marker, compareEntireValue = false) => {
      const length = value.length;
      await until(`sized.dataset.bare.length === ${length} && sized.textContent.endsWith("|${marker}")`, "scalar display published");
      assert.equal(await evaluate(`sized.dataset.quoted === sized.textContent && sized.firstChild === leaf
        && sized.textContent === sized.dataset.bare + "|" + sized.dataset.bare + "|${marker}"`), true);
      if (compareEntireValue) assert.equal(await evaluate("sized.dataset.bare"), value);
    };
    await verify("ready", "first");
    for (const [sampleIndex, length] of [65535, 65536, 65537].entries()) {
      await sample(sampleIndex + 1);
      await verify("x".repeat(length), "first", true);
    }
    const unicode = '😀é"\\\n<&>'.repeat(11000);
    await sample(4);
    await verify(unicode, "first", true);
    await specimen.update({caption: "changed"});
    await verify(unicode, "changed", true);

    for (const [count, message] of [[5, "UTF-8 byte limit"], [6, "Document material budget"]]) {
      const errors = await evaluate("__p14.errors.length");
      await evaluate("samples.length = 0");
      await sample(count);
      await until(`__p14.errors.slice(${errors}).some(error => error.includes(${JSON.stringify(message)}))`, "oversized sample rejected");
      await verify("ready", "changed");
      assert.deepEqual(await evaluate("samples"), [[5, 19, 19]], "only the established fallback reached the browser");
      await sample(3);
      await verify("x".repeat(65537), "changed", true);
    }
    await command("Page.navigate", {url: new URL("/fallback", host.httpUrl).href});
    await until('location.pathname === "/fallback" && globalThis.__p14?.phase === "ready"', "large fallback route linked");
    const consistent = `(() => {
      const target = document.querySelector("#fallback"), value = target.textContent;
      return target.dataset.bare === value && target.dataset.quoted === "prefix " + value + " suffix";
    })()`;
    assert.equal(await evaluate(consistent), true);
    assert.equal(await evaluate('document.querySelector("#fallback").textContent === "q".repeat(540000)'), true);
    await evaluate('document.querySelector("#fallback").dispatchEvent(new MouseEvent("click", {detail:3}))');
    await until('document.querySelector("#fallback").textContent === "x".repeat(65537)', "local result replaces the large fallback");
    assert.equal(await evaluate(consistent), true);
  }));
