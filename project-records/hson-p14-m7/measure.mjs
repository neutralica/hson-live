import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {setTimeout as pause} from "node:timers/promises";
import {withChrome,issuer,click,setup,advance,poll,metrics,delta,verifySettled,independentAction} from "./driver.mjs";
const dir="project-records/hson-p14-m7/evidence",assets=JSON.parse(await readFile(process.env.P14_ASSET_LEDGER ?? dir+"/assets.json","utf8"));
const out=process.env.P14_RESULTS??dir+"/measurements.json";
const kinds=(process.env.P14_KINDS??"counter,wide,deep,deck,custom").split(",");
const modes=(process.env.P14_MODES??"control,canonical").split(",");
const rounds=Number(process.env.P14_ROUNDS??5),samples=[];
const rotate=(items,n)=>[...items.slice(n%items.length),...items.slice(0,n%items.length)];
for(let round=0;round<rounds;round++)for(const kind of rotate(kinds,round))for(const mode of rotate(modes,round+kinds.indexOf(kind))){
 const app=await issuer(kind,mode),s={round,kind,mode};
 try{
 const env=await withChrome(async c=>{
  await setup(c);const selector=kind==="deck"?"#next":"#inc", label=kind==="deck"?"Hson":"1";
  const before=await metrics(c);
  await app.send("snapshot","initial");await advance(c,app.url,mode);
  const initialMetrics=await metrics(c);
  const initialHost=await app.send("snapshot","instrumentation");
  const responses=c.events.get("Network.responseReceived"),finished=c.events.get("Network.loadingFinished");
  const scripts=responses.filter(r=>r.type==="Script");assert.equal(scripts.length,1);
  const js=await c.command("Network.getResponseBody",{requestId:scripts[0].requestId});
  const sha=createHash("sha256").update(Buffer.from(js.body,js.base64Encoded?"base64":"utf8")).digest("hex");
  assert.equal(sha,assets[mode].sha256);
  assert(new URL(scripts[0].response.url).pathname.endsWith("/bootstrap-"+sha+".js"));
  const he=responses.find(r=>r.type==="Document"),html=(await c.command("Network.getResponseBody",{requestId:he.requestId})).body;
  const carrier=html.match(/data-(?:hson|p14)-ignition="([^"]+)"/);assert(carrier);assert(!/PRIVATE_(DECK|SLIDE)/.test(html));
  const loaded=await c.evaluate('(()=>{const j=performance.getEntriesByType("resource").find(x=>x.initiatorType==="script");return {transfer:j.transferSize,encoded:j.encodedBodySize,decoded:j.decodedBodySize,fetchEnd:j.responseEnd,fcp:performance.getEntriesByName("first-contentful-paint")[0]?.startTime,ssr:__lab.changes[0]?.t,ready:globalThis.__p14?.readyMs??__lab.listener,semantic:globalThis.__p14?.metrics};})()');
  const completed=finished.find(x=>x.requestId===scripts[0].requestId);assert(completed);
  s.initial={...loaded,sha,htmlBytes:Buffer.byteLength(html),ignitionAttributeBytes:carrier[1].length,scriptResponseBytes:completed.encodedDataLength,cpu:delta(before,initialMetrics),heapAtReady:initialMetrics.used,host:initialHost};
  // Weak test handles avoid keeping removed nodes and their listeners alive.
  await c.evaluate('globalThis.b=new WeakRef(document.querySelector('+JSON.stringify(selector)+'));globalThis.r=new WeakRef(document.documentElement);globalThis.t=new WeakRef((document.querySelector("#count")??document.querySelector(".slide>h1")).firstChild);b.deref().focus();true');
  await app.send("snapshot","action");const pre=await metrics(c);await click(c,selector);
  await poll(c,'__lab.changes.at(-1)?.label==='+JSON.stringify(label),"visible consequence absent");
  const post=await metrics(c);await verifySettled(c,mode);await independentAction(app,1);
  const actionHost=await app.send("snapshot","qualification");
  assert(actionHost.outcomes.some(o=>o.type==="ack"&&o.state==="succeeded"&&o.completionRev===1));
  s.update=await c.evaluate('({trustedToVisibleMs:__lab.changes[1].t-__lab.clicks[0].t,root:r.deref()===document.documentElement,button:b.deref()===document.querySelector('+JSON.stringify(selector)+'),focus:document.activeElement===b.deref(),sameText:t.deref()===document.querySelector("#count")?.firstChild,semantic:globalThis.__p14?.metrics,settlements:globalThis.__p14?.settlements})');
  assert(s.update.root&&s.update.button&&s.update.focus, JSON.stringify({update:s.update,state:await c.evaluate("globalThis.__p14")}));if(kind!=="deck")assert(s.update.sameText);
  Object.assign(s.update,{cpu:delta(pre,post),heapAtUpdate:post.used,host:actionHost});
  if(kind==="deck"){
   assert.equal(await c.evaluate("getComputedStyle(document.querySelector('nav')).marginLeft"),"7px");
   assert.equal(await c.evaluate("getComputedStyle(document.querySelector('.column h1')).color"),"rgb(0, 0, 128)");
   await click(c,".column h1");await c.evaluate("globalThis.n=new WeakRef(document.querySelector('nav'));true");
   await app.send("move");await poll(c,"document.querySelector('nav').parentElement.firstElementChild===document.querySelector('nav')","Deck nav did not move");
   assert(await c.evaluate("n.deref()===document.querySelector('nav') && b.deref()===document.querySelector('#next')"));
   assert((await app.send("status")).calls.includes("read"));s.update.retainedDeckMove=true;
  }
  if(kind==="custom"){
   await app.send("compound");await poll(c,'document.querySelector("aside")?.textContent==="after compound"',"governed compound missing");s.update.compound=true;
  }
  const held=await c.evaluate('__lab.changes.at(-1).label');
  await c.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));true");
  for(let i=0;i<150;i++){const st=await app.send("status");if(st.resources.disconnectedSessionCount>0)break;await pause(12);}
  assert((await app.send("status")).resources.disconnectedSessionCount>0);
  await app.send("tick");assert.equal(await c.evaluate('__lab.changes.at(-1).label'),held);
  await app.send("snapshot","recovery");const resuming=await metrics(c);
  await c.evaluate("globalThis.restartAt=performance.now();dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true");
  await poll(c,'__lab.changes.at(-1).label==='+JSON.stringify(kind==="deck"?"H.S.O.N":"2"),"resume lost mutation");
  if(mode!=="control")await poll(c,'__p14.phase==="ready"',"recovering receiver lacks live readiness");
  const resumed=await metrics(c);
  s.recovery={cpu:delta(resuming,resumed),host:await app.send("snapshot","post-recovery"),
   ...await c.evaluate('({ms:__lab.changes.at(-1).t-restartAt,sameButton:b.deref()===document.querySelector('+JSON.stringify(selector)+'),semantic:globalThis.__p14?.metrics})')};
  await click(c,selector);await poll(c,'__lab.changes.at(-1).label==='+JSON.stringify(kind==="deck"?"HTML <=> Hson":"3"),"recovered action failed");
  // Diagnostic GC after the timed interaction. The maximum is sampled and excludes transient peaks.
  const beforeGC=await metrics(c);await c.command("HeapProfiler.collectGarbage");const retained=await metrics(c);
  await c.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false}));true");
  if(mode!=="control")await poll(c,"__p14.phase==='disposed'","receiver did not dispose");
  await pause(60);await c.command("HeapProfiler.collectGarbage");const afterGC=await metrics(c);
  const calls=(await app.send("status")).calls;await click(c,selector);await pause(45);assert.deepEqual((await app.send("status")).calls,calls);
  s.memory={sampledHighWater:Math.max(initialMetrics.used,post.used,resumed.used,beforeGC.used,retained.used),baseline:before,liveAfterGC:retained,disposedAfterGC:afterGC,disposedNativeInert:true,disposedMetrics:await c.evaluate("globalThis.__p14?.metrics??null")};
 });
 s.browser=env.version;samples.push(s);await writeFile(out,JSON.stringify(samples,null,2)+"\n");console.log(round,kind,mode,s.initial.ready,s.update.trustedToVisibleMs);
 }catch(e){console.error("FAILED",kind,mode,JSON.stringify(await app.send("status")));throw e;}finally{await app.close();}
}
