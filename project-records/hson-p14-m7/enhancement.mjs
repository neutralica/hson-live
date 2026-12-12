import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";
import {issuer,withChrome,setup,click,poll,ready} from "./driver.mjs";
import {setTimeout as pause} from "node:timers/promises";
const results=[];
for(const mode of (process.env.P14_MODES??"control,canonical").split(",")){
 const app=await issuer("native",mode), r={mode};
 try{await withChrome(async c=>{
  await setup(c);const requests=[];c.events.set("Network.requestWillBeSent",requests);
  await c.command("Emulation.setScriptExecutionDisabled",{value:true});
  await c.command("Page.navigate",{url:app.url});await poll(c,'document.readyState==="complete"&&!!document.querySelector("#send")',"form absent");
  await click(c,"#inc");assert.equal((await app.send("status")).rev,0);
  await click(c,"#send");await poll(c,'location.pathname==="/print"',"native POST");
  r.form=(await app.send("status")).posts;assert.deepEqual(r.form,["draft=base"]);
  await c.command("Page.navigate",{url:app.url});await poll(c,'location.pathname==="/witness" && !!document.querySelector("#native-link")',"link absent");
  await click(c,"#native-link");await poll(c,'location.pathname==="/print"',"native link");
  r.navigations=requests.filter(x=>x.type==="Document").map(x=>x.request.method+" "+new URL(x.request.url).pathname);
  r.noJsLiveRequests=requests.filter(x=>["Fetch","XHR","WebSocket","EventSource"].includes(x.type)).length;assert.equal(r.noJsLiveRequests,0);
  await c.command("Emulation.setScriptExecutionDisabled",{value:false});
  const paused=[];c.events.set("Fetch.requestPaused",paused);await c.command("Fetch.enable",{patterns:[{urlPattern:"*.js",requestStage:"Request"}]});
  await c.command("Page.navigate",{url:app.url});await poll(c,'!!document.querySelector("#draft")',"draft absent");
  await c.evaluate("globalThis.original=document.querySelector('#draft');original.select();true");
  await c.command("Input.insertText",{text:"local draft"});await c.evaluate("original.setSelectionRange(2,6,'backward');true");
  await click(c,"#inc");assert.equal((await app.send("status")).rev,0);
  await c.evaluate("original.focus();original.setSelectionRange(2,6,'backward');true");
  for(let i=0;!paused.length&&i<100;i++)await pause(10);assert.equal(paused.length,1);
  await app.send("delayedAttribute");
  await c.command("Fetch.continueRequest",{requestId:paused[0].requestId});await c.command("Fetch.disable");
  await poll(c,ready(mode),"did not activate after module delay");
  await poll(c,'document.documentElement.getAttribute("data-during-delay")==="yes"',"stale SSR missed authority update");
  r.delayedAuthorityChange=true;
  r.draft=await c.evaluate('({same:original===document.querySelector("#draft"),value:original.value,authored:original.defaultValue,selection:[original.selectionStart,original.selectionEnd,original.selectionDirection],focused:document.activeElement===original})');
  assert.deepEqual(r.draft,{same:true,value:"local draft",authored:"base",selection:[2,6,"backward"],focused:true});
  await click(c,"#inc");await poll(c,'document.querySelector("#count")?.textContent==="1"',"trusted increment");
  assert.deepEqual((await app.send("status")).calls,[1]);
  await app.send("revoke");await poll(c,"!document.querySelector('#inc')","known withdrawal");
  r.withdrawn=await c.evaluate('({bodyRemoved:!document.body,styleReleased:!document.querySelector("style"),phase:globalThis.__p14?.phase})');assert(r.withdrawn.bodyRemoved&&r.withdrawn.styleReleased);
 });results.push(r);await writeFile((process.argv[2] ?? "enhancement.json"),JSON.stringify(results,null,2)+"\n");}finally{await app.close();}
}
