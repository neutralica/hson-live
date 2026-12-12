import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { add_interaction, remove_interaction } from "../../src/index.ts";
import { poll, setup, withChrome } from "../hson-p14-m7/driver.mjs";
import { host } from "../hson-p14-m7/host.mjs";
const mode = process.argv[3] ?? "canonical";
const pause = ms => new Promise(resolve => setTimeout(resolve,ms));
const awaitAuthority = async fn => {
  for (let i = 0; i < 200; i++) { if (fn()) return; await pause(25); }
  assert.fail("Authority observation expired");
};
const once = {id:"once",kind:"locus",key:"ONCE",subject:{kind:"document",library:"page"},
  listener:{event:"once-proof",target:"document",once:true,capture:false,passive:false,missingTarget:"throw",
    preventDefault:false,stopPropagation:false,stopImmediatePropagation:false}};
const result = {};
let calls = 0;
const app = await host("lifetime",mode,undefined,{
  definitions:{page:{access:"shared",document:'<html <head/> <body <main <button id="inc" "Go"/> <aside id="untouched" "owned"/>/>/>/>',
    stylesheet:"main { color: red }"}},
  interactions:[once],
  actions:{ONCE:{target:"locus",authorize:()=>true,handler(){calls++;}}},
});
try {
  const browser = await withChrome(async c => {
    await setup(c);
    await c.command("Page.addScriptToEvaluateOnNewDocument", {source:`
      globalThis.onceRegistration = 0;
      const add = EventTarget.prototype.addEventListener;
      EventTarget.prototype.addEventListener = function(event, ...args) {
        if (event === "once-proof") onceRegistration++;
        return add.call(this,event,...args);
      };
    `});
    await c.command("Page.navigate", {url:app.url});
    await poll(c, "globalThis.onceRegistration >= 1", "Initial once registration");
    if (mode === "canonical") await poll(c, '__p14.phase === "ready"', "Initial recovery");
    const fire = () => c.evaluate('document.dispatchEvent(new Event("once-proof"));true');
    await fire();
    await awaitAuthority(() => calls === 1);
    await c.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));true");
    await awaitAuthority(() => app.locus.session.debug().disconnectedSessionCount === 1);
    await app.locus.stage(w => remove_interaction(w,"once"));
    await app.locus.stage(w => add_interaction(w,once));
    const caughtUp = app.records.filter(row => row.type === "recovery-caught-up").length;
    await c.evaluate("dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true");
    await awaitAuthority(() => app.records.filter(row => row.type === "recovery-caught-up").length > caughtUp);
    if (mode === "canonical") await poll(c, '__p14.phase === "ready"', "Identical-endpoint recovery");
    await pause(150);
    await fire();
    await pause(100);
    assert.equal(calls,1,"Missed identical readmission rearmed consumed state");
    result.missedReadmission = calls;

    const current = await c.evaluate("onceRegistration");
    await app.locus.stage(w => remove_interaction(w,"once"));
    await pause(120);
    await app.locus.stage(w => add_interaction(w,once));
    await poll(c, `onceRegistration > ${current}`, "Observed retirement did not rearm");
    await fire();
    await awaitAuthority(() => calls === 2);
    result.observedReadmission = calls;

    await c.evaluate(`(()=>{
      globalThis.foreign = document.createElement("span");
      foreign.id = "foreign";
      foreign.textContent = "untouched";
      document.querySelector("#inc").append(foreign);
      globalThis.unrelated = document.querySelector("#untouched");
      return true;
    })()`);
    await app.session().revoke();
    if (mode === "canonical") await poll(c, '__p14.phase === "withdrawn"', "Authorized withdrawal");
    await poll(c, '!document.querySelector("#untouched")', "Independent withdrawal");
    const overlap = await c.evaluate(`({
      foreignConnected: foreign === document.querySelector("#foreign"),
      foreignParentPreserved: foreign.parentNode?.id === "inc",
      safePeerWithdrawn: !unrelated.isConnected,
      stylesheetReleased: !document.querySelector("[data-hson-managed-document-css]"),
      concealed: getComputedStyle(document.documentElement).display === "none"
    })`);
    if (mode === "canonical") assert.deepEqual(overlap, {
      foreignConnected: true, foreignParentPreserved: true, safePeerWithdrawn: true, stylesheetReleased: true, concealed: true,
    });
    if (mode === "control") assert(overlap.safePeerWithdrawn && overlap.stylesheetReleased);
    await fire();
    await pause(100);
    assert.equal(calls,2);
    result.foreignOverlap = overlap;
  });
  result.browser = browser.version;
} finally { await app.close(); }
await writeFile(process.argv[2],JSON.stringify(result,null,2)+"\n");
