import assert from "node:assert/strict";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { provision_local_app_browser_actions } from "../scripts/local-app-browser-actions.mjs";
import { withChrome } from "../scripts/pilot/chrome.mjs";
import { start_node_application_host } from "../dist/api/livehost/node/livehost.node-application-host.js";
import { locus_map_internal } from "../dist/internal/governor-maps.js";
import { internal_livemap_aggregate_authority } from "../dist/api/livemap/livemap.internal.js";
import { projected_value_from_hson_node } from "../dist/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../dist/internal/interaction-partitions.js";
import { fromEventCarrier } from "../dist/api/livemap/closed/events-core.js";
import { hsonTransform } from "../dist/api/transform/index.js";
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

test("an unsigned hosted executable Query keeps the documented string and successive result contract", {timeout: 30000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: host.httpUrl + "/unsigned"});
    const text = 'document.querySelector("#unsigned")?.textContent';
    await until(`globalThis.__p14?.phase === "ready" && ${text} === "[FIRST]"`, "unsigned Query realizes its successive string result");
    await evaluate('globalThis.unsignedPeer = document.querySelector("#unsigned").firstChild');
    await specimen.update({caption: "next unsigned"});
    await until(text + ' === "[NEXT UNSIGNED]"', "unsigned Query reads the current qualified string input");
    assert.equal(await evaluate('unsignedPeer === document.querySelector("#unsigned").firstChild'), true);
  }));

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
          viewBox:svg.viewBox.baseVal.width, rawViewBox:svg.getAttribute("viewBox"),
          display:getComputedStyle(readout).display, style:readout.getAttribute("style")};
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
        link:"#legacy", href:"#plain", detail:null, opacity:"0.1", intensity:"0", viewBox:180,
        rawViewBox:"0 0\n    180 100", display:"grid", style:"\n    display: grid;\n    gap: 1rem;\n  "};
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
      await specimen.update({radius:8, fill:"blue", shift:2, start:20, caption:"next", viewWidth:"180.0", lang:undefined, link:undefined});
      await settled();
      const updated = {radius:8,fill:"blue",transform:2,defaultValue:"20",lang:null,link:null,rawViewBox:"0 0\n    180.0 100"};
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

test("ordinary scalar destinations reject oversized results atomically", {timeout: 60_000}, () =>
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

    for (const count of [5, 6]) {
      const errors = await evaluate("__p14.errors.length");
      await evaluate("samples.length = 0");
      await sample(count);
      await until(`__p14.errors.slice(${errors}).some(error => error.includes(${JSON.stringify("UTF-8 byte limit")}))`, "oversized sample rejected");
      await verify("ready", "changed");
      assert.deepEqual(await evaluate("samples"), [[5, 19, 19]], "only the established fallback reached the browser");
      await sample(3);
      await verify("x".repeat(65537), "changed", true);
    }
    await command("Page.navigate", {url: new URL("/fallback", host.httpUrl).href});
    await until('location.pathname === "/fallback" && globalThis.__p14?.phase === "ready"', "fallback route linked");
    const consistent = `(() => {
      const target = document.querySelector("#fallback"), value = target.textContent;
      return target.dataset.bare === value && target.dataset.quoted === "prefix " + value + " suffix";
    })()`;
    assert.equal(await evaluate(consistent), true);
    assert.equal(await evaluate('document.querySelector("#fallback").textContent === "q".repeat(60000)'), true);
    await evaluate('document.querySelector("#fallback").dispatchEvent(new MouseEvent("click", {detail:3}))');
    await until('document.querySelector("#fallback").textContent === "x".repeat(65537)', "local result replaces the fallback");
    assert.equal(await evaluate(consistent), true);
  }));

test("text-only authority updates retain local scalar sources and pending occurrence work", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: new URL("/continuity", host.httpUrl).href});
    await until('globalThis.__p14?.phase === "ready"', "continuity receiver ready");
    const page = specimen.locus.doc.must("continuity");
    const left = page.q("left").q("target"), right = page.q("right").q("target");
    const authority = internal_livemap_aggregate_authority(locus_map_internal(specimen.locus));
    const registrations = () => interaction_descriptors_from_root(
      projected_value_from_hson_node(authority.systemRoot(authority.interactionSystem())))
      .map(fromEventCarrier).filter(event => event.subject.library === "continuity").map(event => event.id);
    const continuing = registrations();
    assert.equal(continuing.length, 4);
    await evaluate(`globalThis.panels = [...document.querySelectorAll(".continuity")];
      globalThis.leaves = panels.map(panel => [...panel.querySelectorAll("span")].map(span => span.firstChild));
      globalThis.mutations = [];
      panels.forEach((panel,index) => new MutationObserver(records => mutations.push(...records.map(record =>
        [index, record.type, leaves[index].indexOf(record.target)])))
        .observe(panel.parentNode, {subtree:true,childList:true,attributes:true,characterData:true}));
      panels[0].click(); panels[1].click();`);
    await until('__p14.settlements.filter(entry => entry.name === "CHECK" && entry.state === "succeeded").length === 2',
      "both once registrations consumed");
    const revision = () => until(`__p14.phase === "ready" && __p14.realizedRev === ${specimen.locus.rev}`, "authority revision realized");
    const values = () => evaluate(`[...document.querySelectorAll(".continuity")].map(panel =>
      [panel.title,panel.getAttribute("data-absent"),panel.dataset.sample,panel.dataset.answer,panel.querySelector(".local").textContent])`);
    const metrics = () => evaluate(`["nativeCharacterWrites","nativeAttributeWrites","nativePlacements","nativeAllocations",
      "listenerAdds","listenerRemoves"].map(name => __p14.metrics[name])`);
    const textOnly = async shown => {
      await evaluate("mutations.length = 0");
      const before = await metrics(), previous = await values();
      await specimen.update({shown});
      await revision();
      assert.equal(await evaluate(`panels.every((panel,index) => panel === document.querySelectorAll(".continuity")[index]
        && [...panel.querySelectorAll("span")].every((span,slot) => span.firstChild === leaves[index][slot]))`), true);
      assert.deepEqual(await evaluate('[...document.querySelectorAll(".authority")].map(node => node.textContent)'), [shown,shown]);
      assert.deepEqual(await evaluate("mutations.sort((a,b) => a[0]-b[0])"), [[0,"characterData",0],[1,"characterData",0]]);
      assert.deepEqual((await metrics()).map((value,index) => value-before[index]), [2,0,0,0,0,0]);
      assert.deepEqual(await values(), previous);
      assert.ok(left.active && right.active);
      assert.deepEqual(registrations(), continuing);
    };
    const sample = (index, value) => evaluate(`(() => {
      const panel = panels[${index}];
      return panel.dispatchEvent(new PointerEvent("pointermove", {bubbles:true,
        clientX:panel.getBoundingClientRect().left+${value}}));
    })()`);
    const pending = value => until(`globalThis.graphicsPending?.has(${value})`, "sample launched the executable");
    const release = value => evaluate(`graphicsPending.get(${value})(); graphicsPending.delete(${value});`);
    const settled = (index, value) => until(`document.querySelectorAll(".continuity")[${index}].dataset.answer === "answer-${value}"`,
      "the continuing executable published");
    await textOnly("Before samples");
    await sample(0,15);
    await sample(1,25);
    await pending(15);
    await pending(25);
    await release(25);
    await settled(1,25);
    assert.deepEqual(await values(), [
      ["Public",null,"15","waiting","15/waiting"], ["Public",null,"25","answer-25","25/answer-25"],
    ]);
    await textOnly("With pending work");
    assert.deepEqual(await evaluate("graphicsStarts"), [15,25]);
    await release(15);
    await settled(0,15);
    await textOnly("After settlement");
    await sample(0,35);
    await pending(35);
    await specimen.replaceContinuityLeft();
    await revision();
    assert.equal(left.active, false);
    assert.equal(right.active, true);
    assert.equal(registrations().filter(id => continuing.includes(id)).length, 2);
    assert.equal(await evaluate('!panels[0].isConnected && panels[1] === document.querySelectorAll(".continuity")[1]'), true);
    await release(35);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    assert.deepEqual(await values(), [
      ["Public",null,"0","waiting","0/waiting"], ["Public",null,"25","answer-25","25/answer-25"],
    ]);
    await evaluate('document.querySelectorAll(".continuity")[1].click(); document.querySelector(".continuity").click();');
    await until('__p14.settlements.filter(entry => entry.name === "CHECK" && entry.state === "succeeded").length === 3',
      "replacement once registration dispatched");
    assert.equal(specimen.checks(), 3);
  }));

test("GFX02 pointer-driven CSS inherits, rolls back and retires without replacing continuing native elements", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    const url = new URL("/pointer", host.httpUrl).href;
    await command("Page.enable");
    const read = () => evaluate(`[...document.querySelectorAll(".pointer-meter")].map(element => {
      const child = element.firstElementChild, css = getComputedStyle(child);
      return [element.className, css.opacity, css.transform, css.getPropertyValue("--track-color").trim(),
        css.getPropertyValue("--distance").trim(), element.style.background];
    })`);
    const move = async (index, offsetX, offsetY) => {
      const [left, top] = await evaluate(`(() => {
        const box = document.querySelectorAll(".pointer-meter")[${index}].getBoundingClientRect();
        return [box.left, box.top];
      })()`);
      await command("Input.dispatchMouseEvent", {type: "mouseMoved", x: left + offsetX, y: top + offsetY});
    };
    await specimen.update({lang: "red"});
    await command("Emulation.setScriptExecutionDisabled", {value: true});
    await command("Page.navigate", {url});
    await until('document.querySelectorAll("#meters .interactive").length === 2', "static shorthand subjects");
    const initial = ["pointer-meter interactive", "0.1", "matrix(1, 0, 0, 1, 0, 0)", "red", "0", "white"];
    assert.deepEqual(await read(), [initial, initial]);
    await command("Emulation.setScriptExecutionDisabled", {value: false});
    await command("Page.navigate", {url});
    await until('globalThis.__p14?.phase === "ready"', "pointer route connected");
    const readLocalStyles = () => evaluate('[...document.querySelectorAll(".event-property-probe")].map(node => [node.hasAttribute("style"), node.style.getPropertyValue("--sample").trim()])');
    assert.deepEqual(await readLocalStyles(), [[true, ""], [true, ""]]);
    await evaluate(`globalThis.meters = [...document.querySelectorAll(".pointer-meter")];
      globalThis.markers = meters.map(node => node.firstElementChild);
      globalThis.sheet = document.querySelector("style");
      globalThis.gfxStart = [__p14.metrics.nativePlacements, __p14.metrics.nativeAllocations];`);
    await move(0, 60, 25);
    await until('getComputedStyle(markers[0]).opacity === "0.4"', "executable intensity and direct distance settled");
    await move(1, 20, 40);
    await until('getComputedStyle(markers[1]).opacity === "0.2"', "second occurrence settled separately");
    assert.deepEqual(await readLocalStyles(), [[true, "60"], [true, "20"]]);
    assert.deepEqual(await read(), [
      [initial[0], "0.4", "matrix(1, 0, 0, 1, 0, 25)", "red", "25", "white"],
      [initial[0], "0.2", "matrix(1, 0, 0, 1, 0, 40)", "red", "40", "white"],
    ]);

    const localStyle = () => evaluate(`[...meters[0].querySelectorAll(".local-style-probe")].map(node =>
      [node.hasAttribute("style"), node.style.getPropertyValue("--sample")])`);
    const localAbsent = [[true, ""], [true, ""], [false, ""]];
    const localPresent = [[true, "inside"], [true, "inside"], [true, "inside"]];
    const localRevision = specimen.locus.rev;
    assert.deepEqual(await localStyle(), localPresent);
    await evaluate('globalThis.localProbes = [...meters[0].querySelectorAll(".local-style-probe")]');
    await move(0, 25, 25);
    await until('!localProbes[2].hasAttribute("style")', "browser-local result withdraws the last property");
    assert.deepEqual(await localStyle(), localAbsent);
    await move(0, 60, 25);
    await until('localProbes[2].style.getPropertyValue("--sample") === "inside"', "browser-local result reinserts the property");
    assert.deepEqual(await localStyle(), localPresent);
    assert.equal(await evaluate('localProbes.every((node, index) => node === meters[0].querySelectorAll(".local-style-probe")[index])'), true);
    assert.equal(specimen.locus.rev, localRevision);

    await specimen.update({lang: undefined, shift: 4});
    await until(`__p14.realizedRev === ${specimen.locus.rev}`, "authority removes a property and changes one composed value");
    assert.deepEqual(await read(), [
      [initial[0], "0.4", "matrix(1, 0, 0, 1, 0, 29)", "gray", "25", "white"],
      [initial[0], "0.2", "matrix(1, 0, 0, 1, 0, 44)", "gray", "40", "white"],
    ]);
    assert.equal(await evaluate(`meters.every((node, index) =>
      node === document.querySelectorAll(".pointer-meter")[index] && markers[index] === node.firstElementChild)
      && sheet === document.querySelector("style")
      && gfxStart.join() === [__p14.metrics.nativePlacements, __p14.metrics.nativeAllocations].join()`), true);

    await specimen.replacePointerLeft();
    await until(`__p14.realizedRev === ${specimen.locus.rev} && !meters[0].isConnected`, "only the replaced occurrence retires");
    assert.equal(await evaluate('meters[1] === document.querySelectorAll(".pointer-meter")[1]'), true);
    assert.deepEqual((await read()).map(row => row.slice(1, 5)), [
      ["0.1", "matrix(1, 0, 0, 1, 0, 4)", "gray", "0"],
      ["0.2", "matrix(1, 0, 0, 1, 0, 44)", "gray", "40"],
    ]);

    const errors = await evaluate("__p14.errors.length");
    await evaluate(`{
      const set = meters[1].setAttribute, previous = meters[1].getAttribute("style");
      meters[1].setAttribute = function(name, value) {
        set.call(this, name, value);
        if (name === "style" && value !== previous) {
          delete this.setAttribute;
          queueMicrotask(() => globalThis.gfxRollback = [this.getAttribute("style"), previous]);
          throw new Error("GFX02 style write witness");
        }
      };
    }`);
    await move(1, 48, 17);
    await until(`__p14.errors.length > ${errors} && globalThis.gfxRollback !== undefined`, "failed style write compensated");
    assert.equal(await evaluate("gfxRollback[0] === gfxRollback[1]"), true);
  }));

test("GFX02 remediation preserves native URL siblings and structured var() fallback", {timeout: 30_000}, () =>
  withChrome(async ({evaluate}) => {
    const html = source => hsonTransform.fromHson(source).toHtml().serialize();
    const inspect = markup => evaluate(`(() => {
      document.body.innerHTML = ${JSON.stringify(markup)};
      const node = document.body.firstElementChild;
      const style = getComputedStyle(node);
      return [style.opacity, node.style.backgroundImage, node.style.getPropertyValue("--level").trim()];
    })()`);
    assert.deepEqual(await inspect(html(`<div style=<'--level' "" opacity "var(--level, .5)">/>`)),
      ["0.5", "", ""]);
    const result = await inspect(html('<div style="background-image:url(data:,a[b);opacity:var(--level,.5)" --level=".25"/>'));
    assert.equal(result[0], "0.25");
    assert.match(result[1], /^url\("data:,a\[b"\)$/);
    assert.equal(result[2], ".25");
  }));

test("GFX02 R5 static direct values have the same native effect across style forms", {timeout: 30_000}, () =>
  withChrome(async ({evaluate}) => {
    for (const style of ['', 'style=<color "red">', 'style="color:red"']) {
      const sources = [undefined, "", " \t\r\n", ".25"].map(value =>
        `<div ${style} ${value === undefined ? "" : "--probe=" + JSON.stringify(value)}/>`);
      const markup = '<style>div{opacity:var(--probe,.5)}</style>'
        + sources.map(source => hsonTransform.fromHson(source).toHtml().serialize()).join("");
      assert.deepEqual(await evaluate(`(() => {
        document.body.innerHTML = ${JSON.stringify(markup)};
        return [...document.querySelectorAll("div")].map(node => getComputedStyle(node).opacity);
      })()`), ["0.5", "1", "1", "0.25"], style);
    }
  }));

test("GFX02 R5 and R6 maintained CSS retains native value and authored presence", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: new URL("/pointer", host.httpUrl).href});
    await until('globalThis.__p14?.phase === "ready"', "pointer route connected");
    await evaluate('globalThis.probes = [...document.querySelectorAll(".property-probe")]');
    const read = () => evaluate(`probes.map(node => [node.hasAttribute("style"), getComputedStyle(node).opacity])`);
    const absent = [[true, "0.5"], [true, "0.5"], [false, "0.5"]];
    assert.deepEqual(await read(), [...absent, ...absent]);
    for (const [probe, opacity] of [["", "1"], [" \t", "1"], [".25", "0.25"], [undefined, "0.5"], ["", "1"], [undefined, "0.5"]]) {
      await specimen.update({probe});
      await until(`__p14.realizedRev === ${specimen.locus.rev}`, "probe update realized");
      const expected = probe === undefined ? absent : Array.from({length: 3}, () => [true, opacity]);
      assert.deepEqual(await read(), [...expected, ...expected], JSON.stringify(probe));
    }
    assert.equal(await evaluate('probes.every((node, index) => node === document.querySelectorAll(".property-probe")[index])'), true);
  }));

test("GFX02 R9 hosted withdrawal follows the authored style through qualified sibling edits", {timeout: 60_000}, () =>
  withGraphics(async (specimen, host, {command, evaluate, until}) => {
    await command("Page.navigate", {url: new URL("/pointer", host.httpUrl).href});
    await until('globalThis.__p14?.phase === "ready"', "pointer route connected");
    await evaluate('globalThis.leftProbes = [...document.querySelector(".pointer-meter").querySelectorAll(".property-probe")]');
    const read = () => evaluate(`leftProbes.map(node => [node.hasAttribute("style"), getComputedStyle(node).opacity])`);
    const settled = () => until(`__p14.realizedRev === ${specimen.locus.rev}`, "style changes realized");
    const paths = ["structured", "opaque", "synthesized"].map(name =>
      specimen.locus.doc.must("pointer").q("left").q(name).path());
    async function rewrite(styles) {
      await specimen.locus.stage(writer => {
        const page = writer.doc.must("pointer");
        paths.forEach((path, index) => page.at(path).asElement().attrs.set("style", styles[index]));
      });
      await settled();
    }
    await specimen.update({probe: ".25"});
    await settled();
    await rewrite(["color:green;--probe:.25", {color: "blue", "--probe": ".25"}, "color:purple;--probe:.25"]);
    assert.deepEqual(await read(), [[true, "0.25"], [true, "0.25"], [true, "0.25"]]);
    assert.deepEqual(await evaluate('leftProbes.map(node => node.style.color)'), ["green", "blue", "purple"]);
    await rewrite(["--probe:.25", {"--probe": ".25"}, "--probe:.25; \t;"]);
    await specimen.update({probe: undefined});
    await settled();
    assert.deepEqual(await read(), [[true, "0.5"], [true, "0.5"], [false, "0.5"]]);
    assert.deepEqual(await evaluate('leftProbes.map(node => node.getAttribute("style"))'), ["", "", null]);
    await rewrite([{color: "green"}, "color:blue", "color:purple"]);
    await specimen.update({probe: " \t"});
    await settled();
    assert.deepEqual(await read(), [[true, "1"], [true, "1"], [true, "1"]]);
    await specimen.update({probe: undefined});
    await settled();
    assert.deepEqual(await read(), [[true, "0.5"], [true, "0.5"], [true, "0.5"]]);
    assert.deepEqual(await evaluate('leftProbes.map(node => node.style.color)'), ["green", "blue", "purple"]);
    assert.equal(await evaluate('leftProbes.every((node, index) => node === document.querySelectorAll(".property-probe")[index])'), true);
  }));

test("oversized hosted Query input is rejected during provisioning", async () => {
  const specimen = await create({includeOversizedFallback: true});
  try {
    await assert.rejects(
      provision_local_app_browser_actions({host: "127.0.0.1", port: 0, applications: [specimen.application]}, entry, process.cwd()),
      /Hosted Query inputs exceed the Data disclosure budget/,
    );
  } finally {
    await specimen.application.dispose();
  }
});
