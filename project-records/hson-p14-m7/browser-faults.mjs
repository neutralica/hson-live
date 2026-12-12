import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {issuer,withChrome,setup,poll,ready,click} from "./driver.mjs";

const results=[];
const modes=process.argv.slice(3);
const failures=["ssr-mismatch","interrupt","malformed","lost-settlement","displacement","refusal","reentry","compensation","failed-withdrawal"];
function markFault(fault){
  const t=globalThis.trialFault={writes:0,reentered:0,gated:0,pre:[],gate:false,unblock:null};
  if(fault==="ssr-mismatch"){
    const obs=new MutationObserver(()=>{const el=document.querySelector("#count");if(el){obs.disconnect();el.setAttribute("data-wrong","1");}});
    obs.observe(document,{subtree:true,childList:true});
  }
  const fetcher=globalThis.fetch.bind(globalThis);
  globalThis.fetch=async(...args)=>{
    const body=args[1]?.body;
    if(t.gate && body && JSON.parse(body).type==="recover"){t.gated++;await new Promise(r=>t.unblock=r);}
    return fetcher(...args);
  };
}
function arm(fault){
  const text=document.querySelector("#count").firstChild,button=document.querySelector("#inc"),t=globalThis.trialFault;
  t.gate=fault!=="lost-settlement";
  t.document=document;
  if(fault==="displacement"){text.replaceWith(text.cloneNode(true));return;}
  if(!["refusal","reentry","compensation","failed-withdrawal"].includes(fault))return;
  const d=Object.getOwnPropertyDescriptor(CharacterData.prototype,"data");
  Object.defineProperty(text,"data",{get(){return d.get.call(this);},set(v){
    t.writes++;t.pre.push({accepted:__p14.acceptedRev,realized:__p14.realizedRev,was:d.get.call(this)});
    if(fault==="compensation"){d.set.call(this,v);if(t.writes===1)throw Error("injected failure after native write");}
    if(fault==="reentry"){d.set.call(this,v);button.click();t.reentered++;
      this.parentNode.replaceChild(document.createTextNode("changed in hook"),this);}
  }});
}
const snapshot='(()=>({phase:__p14.phase,accepted:__p14.acceptedRev,realized:__p14.realizedRev,visible:getComputedStyle(document.documentElement).display!=="none",value:document.querySelector("#count")?.textContent??null,events:__p14.metrics.registeredEvents,peers:__p14.metrics.admittedPeers,errors:[...__p14.errors],settlements:__p14.settlements,writes:trialFault.writes,reentered:trialFault.reentered,pre:trialFault.pre}))()';
const browser=await withChrome(async c=>{
 await setup(c);
 for(const mode of modes.length?modes:["existing","canonical"]){
  for(const fault of failures){
   const app=await issuer("counter",mode);
   let init;
   try{
    init=await c.command("Page.addScriptToEvaluateOnNewDocument",{source:"("+markFault.toString()+")("+JSON.stringify(fault)+")"});
    await c.command("Page.navigate",{url:app.url});
    if(fault==="ssr-mismatch"){
      await poll(c,'globalThis.__p14?.phase==="failed"',"SSR mismatch");
      const observed=await c.evaluate(snapshot);assert.equal(observed.events,0);assert.equal(observed.peers,0);assert.equal(observed.accepted,null);
      results.push({mode,fault,observed});continue;
    }
    await poll(c,ready(mode),"hosted initial cut");
    await c.evaluate("("+arm.toString()+")("+JSON.stringify(fault)+");true");
    if(["interrupt","malformed","lost-settlement"].includes(fault))await app.send("fault",fault==="lost-settlement"?"loseAck":fault);
    if(fault==="displacement")await app.send("tick");else await click(c,"#inc");
    if(fault==="lost-settlement"){
      await poll(c,'__p14.settlements.some(s=>s.state==="succeeded"&&s.via==="status")',"lost Action settlement");
      const observed=await c.evaluate(snapshot),authority=await app.send("status");
      assert.equal(observed.value,"1");assert.deepEqual(authority.calls,[1]);assert.equal(authority.rev,1);
      results.push({mode,fault,observed,calls:authority.calls});continue;
    }
    await poll(c,"trialFault.gated===1","fresh attach after fault");
    const stopped=await c.evaluate(snapshot),before=await app.send("status");
    const semanticFailure=["malformed","interrupt"].includes(fault);
    assert.equal(stopped.accepted,semanticFailure?0:1);assert.equal(stopped.realized,0);
    await c.evaluate("document.querySelector('#inc')?.click();true");
    assert.deepEqual((await app.send("status")).calls, before.calls, "Gated peers cannot invoke authority");
    if(!semanticFailure)assert.equal(stopped.visible,false);
    if(fault==="reentry"){assert.equal(stopped.reentered,1);assert.deepEqual(before.calls,[1]);}
    if(fault==="compensation")assert.equal(stopped.value,"0");
    if(fault==="failed-withdrawal")await app.send("revoke");
    await c.evaluate("trialFault.gate=false;trialFault.unblock();true");
    if(fault==="failed-withdrawal"){
      await poll(c,'__p14.phase==="withdrawn"',"read loss during failed realization");
      const after=await c.evaluate(snapshot);assert.equal(after.visible,true);assert.equal(after.events,0);assert.equal(after.peers,0);assert.equal(after.value,null);
      results.push({mode,fault,stopped,after});continue;
    }
    if(["displacement","reentry"].includes(fault)){
      // The new cut can replace an old owned subtree including a displaced leaf.
      // A still overlapping foreign subtree may instead leave the mount concealed.
      await poll(c,'__p14.phase==="ready"||(__p14.phase==="failed" && __p14.errors.length>=2)',"bounded native recovery");
    }else await poll(c,ready(mode),"fresh current recovery");
    assert(await c.evaluate("trialFault.document===document"));
    const after=await c.evaluate(snapshot);if(after.phase==="ready"){assert.equal(after.realized,1);assert.equal(after.value,fault==="displacement"?"2":"1");}
    else assert.equal(after.visible,false);
    results.push({mode,fault,stopped,after,calls:before.calls});
   }finally{
    if(init)await c.command("Page.removeScriptToEvaluateOnNewDocument",init);
    await c.command("Page.navigate",{url:"about:blank"});await app.close();
   }
  }
 }
});
await writeFile(process.argv[2]??"audit-reports/p14-d/browser-faults.json",JSON.stringify({browser:browser.version,results},null,2)+"\n");
