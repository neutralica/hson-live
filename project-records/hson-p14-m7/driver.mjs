import {fork} from "node:child_process";
import {once} from "node:events";
import {fileURLToPath} from "node:url";
import {setTimeout as pause} from "node:timers/promises";
import assert from "node:assert/strict";
export {withChrome} from "../../scripts/pilot/chrome.mjs";
export async function issuer(kind,mode){
 const child=fork(fileURLToPath(new URL("./serve-child.mjs",import.meta.url)),[kind,mode],{stdio:["ignore","inherit","inherit","ipc"],execArgv:["--import=tsx"],env:process.env});
 const exit=once(child,"exit");let next=0;
 const pending=new Map();
 child.on("message",msg=>{const p=pending.get(msg.id);if(p){pending.delete(msg.id);if(msg.error)p.reject(Error(msg.error));else p.resolve(msg.result);}});
 const send=(op,arg)=>{const id=++next;const p=Promise.withResolvers();pending.set(id,p);child.send({op,arg,id});return p.promise;};
 const {url}=await Promise.race([once(child,"message").then(([m])=>m),exit.then(()=>{throw Error("Issuer exited during startup");})]);
 return {url,send,async close(){try{if(child.connected)await send("close");}finally{await exit;}}};
}
export async function click(c,selector){
 const point=await c.evaluate('(()=>{const el=document.querySelector('+JSON.stringify(selector)+');el.scrollIntoView({block:"center"});const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()');
 for(const type of ["mousePressed","mouseReleased"])await c.command("Input.dispatchMouseEvent",{type,...point,button:"left",clickCount:1});
}
export function observe(){
 const a=globalThis.__lab={listener:null,changes:[],clicks:[]};
 const add=EventTarget.prototype.addEventListener;
 EventTarget.prototype.addEventListener=function(type,cb,opt){const v=add.call(this,type,cb,opt);if(type==="click"&&["inc","next"].includes(this.id)&&a.listener===null)queueMicrotask(()=>{a.listener??=performance.now();});return v;};
 add.call(document,"click",e=>{if(e.isTrusted)a.clicks.push({id:e.target.id,t:performance.now()});},true);
 new MutationObserver(()=>{const label=(document.querySelector("#count")??document.querySelector(".slide>h1"))?.textContent;
 if(label&&label!==a.changes.at(-1)?.label)a.changes.push({label,t:performance.now()});}).observe(document,{subtree:true,characterData:true,childList:true});
}
export async function setup(c){
 for(const cmd of ["Page.enable","Runtime.enable","Network.enable"])await c.command(cmd);
 await c.command("Network.setCacheDisabled",{cacheDisabled:true});
 await c.command("Page.addScriptToEvaluateOnNewDocument",{source:"("+observe.toString()+")()"});
 await c.command("Performance.enable",{timeDomain:"threadTicks"});
 for(const name of ["Network.responseReceived","Network.loadingFinished","Runtime.exceptionThrown"])c.events.set(name,[]);
}
export async function poll(c,test,what){
 for(let i=0;i<200;i++){if(await c.evaluate(test))return;await pause(25);}
 const diag=await c.evaluate('({state:globalThis.__p14,lab:globalThis.__lab,dom:document.body?.innerText.slice(0,350)})');
 throw Error(what+" "+JSON.stringify(diag)+" "+JSON.stringify(c.events.get("Runtime.exceptionThrown")?.map(e=>e.exceptionDetails.exception?.description)));
}
export const ready=mode=>mode==="control"?"globalThis.__lab?.listener!==null && !!globalThis.__lab":"globalThis.__p14?.phase==='ready'";
export async function metrics(c){
 const {metrics}=await c.command("Performance.getMetrics");
 const m=Object.fromEntries(metrics.map(x=>[x.name,x.value]));
 return {scriptMs:m.ScriptDuration*1000,taskMs:m.TaskDuration*1000,layoutMs:m.LayoutDuration*1000,used:m.JSHeapUsedSize,total:m.JSHeapTotalSize,documents:m.Documents,nodes:m.Nodes,listeners:m.JSEventListeners};
}
export const delta=(a,b)=>Object.fromEntries(["scriptMs","taskMs","layoutMs"].map(k=>[k,b[k]-a[k]]));
export async function advance(c,url,mode){
 await c.command("Page.navigate",{url});await poll(c,ready(mode),"not ready");
}
export async function verifySettled(c,mode){
 if(mode==="control")return;
 await poll(c,'globalThis.__p14?.settlements?.some(s=>s.state==="succeeded")',"Action settlement absent");
}
export async function independentAction(app,n){
 const state=await app.send("status");assert.equal(state.calls.filter(x=>typeof x==="number").at(-1),n);assert.equal(state.rev,n);return state;
}
