// A real held current-grant subscription permits the argument-bearing routes in
// this fixture. Programmatic unresolved registrations use missingTarget ignore.
import assert from "node:assert/strict";
import {setTimeout as sleep} from "node:timers/promises";
import {writeFile} from "node:fs/promises";
import {Hson,hsonTransform,add_interaction,replace_interaction,remove_interaction} from "../../src/index.ts";
import {counter} from "../../audit-reports/p14-a-ordinary-recipient/counter.mjs";
import {encode_hson_data_internal} from "../../src/api/data/hson-data-state.ts";
import {host} from "./host.mjs";
import {advance,click,setup,poll,withChrome} from "./driver.mjs";
const definitions=counter(Hson);
const part=definitions.controls.parts.counter;
part.document=Hson.document`<main hson:part <output id="count" "?{tally}"/> <button id="inc" event:plan "Invoke"/>/>`;
part.events={plan:Hson.event`<hson:event on:key:down host:PLAN code:str=^{key.code} version:num="-0" <>>`};
const group=[0,0,1,0,0,0], initially=1, moved=0;
const listener={event:"click",target:"element",capture:false,once:false,passive:false,missingTarget:"ignore",preventDefault:false,stopPropagation:false,stopImmediatePropagation:false};
function descriptor(id,index,more={}) {
  return {id,key:id,kind:"locus",subject:{library:"page",path:[...group,index]},listener,...more};
}
const once=(id,key,index)=>descriptor(id,index,{key,listener:{...listener,once:true},payload:Hson.data.fromSource('{"order":-0,"value":"real"}')});
async function wait(test,why) {const end=Date.now()+8000;while(!test()){assert(Date.now()<end,why);await sleep(15);}}
const output=[];
for(const mode of (process.env.P14_MODES??"canonical").split(",")) {
  const observations=[],auth=[],requests=[];
  const actions=Object.fromEntries(["ONCE","AFTER","FIRST","SECOND","PENDING","PLAN"].map(key=>[key,{
    target:"locus",authorize(_ctx,input){auth.push([key,input?encode_hson_data_internal(input):null]);return true;},
    handler(_ctx,input){observations.push([key,input?encode_hson_data_internal(input):null]);}
  }]));
  const interactions=[once("id-once","ONCE",initially),descriptor("FIRST",initially),descriptor("SECOND",initially),descriptor("PENDING",2)];
  const app=await host("events",mode,process.env.P14_ASSETS??"dist",{definitions,actions,interactions});
  try {
    const result=await withChrome(async c=>{
      await setup(c);
      c.events.set("Network.requestWillBeSent",requests);
      await advance(c,app.url,mode);
      await c.evaluate('globalThis.original=document.querySelector("#inc");true');
      const epoch=()=>c.evaluate("globalThis.__p14.realizedRev");
      const rev=await epoch();
      // Use the order of requests at the browser boundary. Server arrivals can race.
      const sent=()=>requests.flatMap(p=>{try{const v=JSON.parse(p.request.postData);return v.type==="action"?[v.name]:[];}catch{return [];}});
      async function clicked(selector,want) {
        const before=observations.length;
        await click(c,selector);
        await wait(()=>observations.length>=before+want.length,"authority missed click "+JSON.stringify({want,observations,sent:sent()}));
        await poll(c,'globalThis.__p14.settlements.length>='+observations.length,'settlement missing');
        await wait(()=>sent().length===observations.length,"network events did not settle");
        assert.deepEqual(sent().slice(before),want);
        assert.deepEqual(observations.slice(before).map(a=>a[0]).sort(),want.slice().sort());
      }
      await clicked("#inc",["ONCE","FIRST","SECOND"]);
      const literal=JSON.parse(observations.find(([key])=>key==="ONCE")[1]);
      assert.deepEqual(Object.keys(literal),["order","value"]);assert(Object.is(literal.order,-0));assert.equal(literal.value,"real");
      await c.command("Input.dispatchKeyEvent",{type:"rawKeyDown",key:"q",code:"KeyQ",windowsVirtualKeyCode:81});
      await c.command("Input.dispatchKeyEvent",{type:"keyUp",key:"q",code:"KeyQ",windowsVirtualKeyCode:81});
      await wait(()=>observations.some(([key])=>key==="PLAN"),"authoritative keyboard extraction missing");
      const plan=observations.find(([key])=>key==="PLAN")[1];
      assert.equal(JSON.parse(plan).code,"KeyQ");assert(Object.is(JSON.parse(plan).version,-0));
      await app.locus.stage(w=>w.doc.must("page").at([1,0]).asElement().move(1,0));
      await poll(c,`globalThis.__p14.realizedRev===${rev+1}`,"held movement");
      assert(await c.evaluate('original===document.querySelector("#inc")'));
      await clicked("#inc",["FIRST","SECOND"]);
      await c.evaluate("dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));true");
      await wait(()=>app.locus.session.debug().disconnectedSessionCount===1,"recipient did not detach");
      await c.evaluate("document.querySelector('#inc').click();dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));true");
      await poll(c,'__p14.phase==="ready"',"current proof failed on reattachment");
      await clicked("#inc",["FIRST","SECOND"]);
      assert(await c.evaluate('original===document.querySelector("#inc")'));

      await app.locus.stage(w=>{
        remove_interaction(w,"FIRST");
        add_interaction(w,descriptor("FIRST",moved));
        const node=hsonTransform.fromHson('<button id="later" "Added"/>').toNode().$_content[0];
        w.doc.must("page").at([1,0]).asElement().insert(2,node);
      });
      await poll(c,`globalThis.__p14.realizedRev===${rev+2}`,"register unresolved target");
      await clicked("#inc",["SECOND","FIRST"]);
      await clicked("#later",["PENDING"]);
      await app.locus.stage(w=>replace_interaction(w,once("id-once","AFTER",moved)));
      await poll(c,`globalThis.__p14.realizedRev===${rev+3}`,"changed intent missing");
      const before=observations.length;
      await click(c,"#inc"); await wait(()=>observations.length===before+3,"changed intent did not rearm");
      assert.deepEqual(observations.slice(before).map(x=>x[0]).sort(),["AFTER","FIRST","SECOND"]);
      await clicked("#inc",["SECOND","FIRST"]);
      await app.locus.stage(w=>{remove_interaction(w,"SECOND");w.doc.must("page").at([1,0,2]).delete();});
      await poll(c,`globalThis.__p14.realizedRev===${rev+4}`,"retirement");
      await clicked("#inc",["FIRST"]);
      assert(await c.evaluate('!document.querySelector("#later") && original===document.querySelector("#inc")'));
      assert.equal(observations.filter(x=>x[0]==="ONCE").length,1);
      assert.equal(observations.filter(x=>x[0]==="AFTER").length,1);
      assert.equal(observations.filter(x=>x[0]==="PENDING").length,1);
      for(const event of observations)assert(auth.some(a=>JSON.stringify(a)===JSON.stringify(event)));
      const browser=await c.evaluate('({state:__p14.phase,rev:__p14.realizedRev,errors:__p14.errors,settlements:__p14.settlements,gestures:__lab.clicks.length,resources:__p14.metrics.registeredEvents})');
      assert(browser.gestures>=7);assert(browser.settlements.every(s=>s.state==="succeeded"));
      output.push({mode,requests:sent(),authorityAuthorizations:auth.length,authorityCalls:observations,actualExtractedPayload:plan,preservedMovedButton:true,...browser});
      await c.command("Page.navigate",{url:"about:blank"});
    });
    output.at(-1).chrome=result.version;
  }finally{await app.close();}
}
await writeFile(process.argv[2]??"audit-reports/p14-d/canonical-event-browser.json",JSON.stringify(output,null,2)+"\n");
