import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";
import { hsonTransform } from "../../src/index.ts";
import { advance, poll, setup, withChrome } from "../hson-p14-m7/driver.mjs";
import { host } from "../hson-p14-m7/host.mjs";

const interaction = { id: "own", kind: "locus", key: "OWN",
  subject: { kind: "document", library: "page" },
  listener: { event: "ownership-proof", target: "document", missingTarget: "throw", once: false,
    capture: false, passive: false, preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } };
const results = [];
for (const variant of ["overlap", "clean"]) {
  let invocations = 0;
  const app = await host("custody", "canonical", undefined, {
    definitions: { page: { access: "shared", stylesheet: "main { color: red }",
      document: '<html style="display: block; color: green" <head/> <body <main <button id="overlap" "owned"/> <aside id="safe" "safe"/> <section <div id="adopted" "adoptable"/>/> <template id="inert" <span id="template-safe" "safe template peer"/>/>/>/>/>' } },
    interactions: [interaction],
    actions: { OWN: { target: "locus", authorize: () => true, handler() { invocations++; } } },
  });
  const gate = Promise.withResolvers();
  try {
    const browser = await withChrome(async c => {
      await setup(c);
      await c.command("Page.addScriptToEvaluateOnNewDocument", { source: `
        globalThis.releasedOwnListeners = 0;
        const remove = EventTarget.prototype.removeEventListener;
        EventTarget.prototype.removeEventListener = function(name, ...args) {
          if (this === document && name === "ownership-proof") releasedOwnListeners++;
          return remove.call(this, name, ...args);
        };
      ` });
      await advance(c, app.url, "canonical");
      assert(await c.evaluate('document.documentElement.style.color === "green"'));
      await c.evaluate('document.dispatchEvent(new Event("ownership-proof"));true');
      for (let i = 0; invocations < 1 && i < 100; i++) await pause(20);
      assert.equal(invocations, 1);
      let failed;
      if (variant === "overlap") {
        app.fault.beforeSync = (_, signal) => Promise.race([
          gate.promise, new Promise(resolve => signal.addEventListener("abort", resolve, { once: true })),
        ]);
        await c.evaluate(`(()=>{
          globalThis.rootAtStart = document.documentElement;
          globalThis.parentAtStart = document.querySelector("#overlap");
          globalThis.safeAtStart = document.querySelector("#safe");
          globalThis.adoptedAtStart = document.querySelector("#adopted");
          globalThis.inertAtStart = document.querySelector("#inert");
          globalThis.templateSafe = inertAtStart.content.querySelector("#template-safe");
          globalThis.foreignInvocations = 0;
          const main = document.querySelector("main"), insert = main.insertBefore.bind(main);
          main.insertBefore = (child, anchor) => {
            const written = insert(child, anchor);
            if (child.id !== "failed-placement") return written;
            globalThis.foreign = document.createElement("span");
            foreign.id = "independent";
            foreign.textContent = "independent material";
            foreign.addEventListener("foreign-proof", () => foreignInvocations++);
            parentAtStart.appendChild(foreign);
            globalThis.templateForeign = document.createElement("i");
            templateForeign.textContent = "inert independent material";
            inertAtStart.content.appendChild(templateForeign);
            globalThis.other = document.createElement("iframe");
            other.id = "other-owner";
            document.body.appendChild(other);
            other.contentDocument.body.appendChild(adoptedAtStart);
            throw Error("placement hook injected independent ownership");
          };
          return true;
        })()`);
        const node = hsonTransform.fromHson('<span id="failed-placement" "temporary"/>').toNode().$_content[0];
        await app.locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().insert(3, node));
        await poll(c, '__p14.errors.includes("placement hook injected independent ownership")', "Reentrant native failure");
        failed = await c.evaluate(`({
          sameRoot: rootAtStart === document.documentElement,
          connected: foreign.isConnected && foreign.parentNode === parentAtStart,
          outsideMountStyle: other.contentDocument.documentElement.style.display,
          display: document.documentElement.style.display,
          priority: document.documentElement.style.getPropertyPriority("display"),
          adoptedConnected: adoptedAtStart.isConnected && adoptedAtStart.ownerDocument === other.contentDocument,
          installed: document.querySelector("#failed-placement") !== null
        })`);
        assert.deepEqual(failed, { sameRoot:true, connected:true, outsideMountStyle:"", display:"none",
          priority:"important", adoptedConnected:true, installed:false });
        await c.evaluate('foreign.dispatchEvent(new Event("foreign-proof"));document.dispatchEvent(new Event("ownership-proof"));true');
        await pause(80);
        assert.equal(invocations, 1);
      } else await c.evaluate(`(()=>{
        const root = document.documentElement, write = root.setAttribute.bind(root);
        globalThis.maskWritesInterrupted = 0;
        root.setAttribute = (name, value) => {
          write(name, value);
          if (name === "style" && value === "display: none !important;" && !maskWritesInterrupted++) {
            throw Error("after applying the withdrawal mask");
          }
        };
        return true;
      })()`);
      await app.session().revoke();
      gate.resolve();
      await poll(c, '__p14.phase === "withdrawn" && __p14.metrics.registeredEvents === 0 && !document.querySelector("#safe")',
        "Independent withdrawal completion");
      await c.evaluate('document.dispatchEvent(new Event("ownership-proof"));true');
      await pause(80);
      assert.equal(invocations, 1);
      const retired = await c.evaluate(`({
        ownListenersReleased: releasedOwnListeners,
        managedCSS: !!document.querySelector("[data-hson-managed-document-css]"),
        color: document.documentElement.style.color,
        display: document.documentElement.style.display,
        priority: document.documentElement.style.getPropertyPriority("display"),
        maskWritesInterrupted: globalThis.maskWritesInterrupted ?? 0,
        visible: getComputedStyle(document.documentElement).display !== "none"
      })`);
      assert(retired.ownListenersReleased > 0);
      assert.equal(retired.managedCSS, false);
      assert.equal(retired.color, "");
      assert.equal(retired.visible, variant === "clean");
      let independent;
      if (variant === "overlap") {
        independent = await c.evaluate(`(()=>{
          foreign.dispatchEvent(new Event("foreign-proof"));
          return { connected:foreign.isConnected && foreign.parentNode === parentAtStart,
            material: foreign.textContent, foreignInvocations, safePeerReleased:!safeAtStart.isConnected,
            adoptedConnected:adoptedAtStart.isConnected && adoptedAtStart.ownerDocument===other.contentDocument,
            outsideMountStyle:other.contentDocument.documentElement.style.display,
            templateForeignPreserved:inertAtStart.isConnected && templateForeign.parentNode===inertAtStart.content,
            templateSafeReleased:templateSafe.parentNode===null };
        })()`);
        assert.deepEqual(independent, { connected:true, material:"independent material", foreignInvocations:2,
          safePeerReleased:true, adoptedConnected:true, outsideMountStyle:"", templateForeignPreserved:true,
          templateSafeReleased:true });
        assert.equal(retired.display, "none");
        assert.equal(retired.priority, "important");
      } else {
        assert.equal(retired.display, "");
        assert.equal(retired.maskWritesInterrupted, 1);
      }
      results.push({ variant, failed, retired, independent, authorityInvocations: invocations });
    });
    results.at(-1).browser = browser.version;
  } finally {
    gate.resolve();
    await app.close();
  }
}
await writeFile(process.argv[2], JSON.stringify(results, null, 2) + "\n");
