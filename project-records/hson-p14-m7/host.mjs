// Loopback-only experiment. The same LiveHost issues all SSR, attachment capabilities,
// checked actions, settlement responses, and ordered synchronization publications.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {randomUUID,createHash} from "node:crypto";
import {readFile} from "node:fs/promises";
import {once} from "node:events";
import {Hson,hsonLiveMap,hsonLiveHost,add_interaction} from "../../src/index.ts";
import {start_node_application_host} from "../../src/api/livehost/node/index.ts";
import {read_echo_http_records_internal as readLines} from "../../src/api/echo/echo.http-framing.internal.ts";
import {HOSTED_MAX_SNAPSHOT_BYTES} from "../../src/api/livemap/livemap.hosted-limits.internal.ts";
import {deck} from "../../tests/fixtures/hson-queries-deck.mts";
import {counter} from "../../audit-reports/p14-a-ordinary-recipient/counter.mjs";
export const hash=x=>createHash("sha256").update(x).digest("hex");
function definitions(kind){
 if(kind==="deck")return deck;
 const d=counter(Hson,kind==="wide"?128:kind==="custom"?1:0);
 if(kind==="deep")d.page.document=d.page.document.replace("<hson-part at=controls/counter/>","<hson-part at=controls/counter/><aside "+"<section ".repeat(14)+'<i "same"/>'+"/>".repeat(15));
 if(kind==="custom")d.page.schema=Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">,<tag "body" content <sequence [<tag "main">,<tag "aside" content "string">]>>]>>');
 if(kind==="native")d.page.document=d.page.document.replace("<hson-part at=controls/counter/>",'<hson-part at=controls/counter/><a id="native-link" href="/print" "Print"/><form action="/confirm" method="post" <input id="draft" name="draft" value="base"/> <button id="send" "Send"/>/>');
 return d;
}
export async function host(kind,mode,assetDir="dist",options={}){
 if (mode === "canonical") process.env.HSON_P14_M7_CANDIDATE = "1";
 else delete process.env.HSON_P14_M7_CANDIDATE;
 const publications = mode === "canonical"
   ? (await import("../../src/api/locus/closed/authority-publication.js")).publications : [];
 const file=await readFile(mode==="control"?"dist/hosted-document-ordinary.js":"dist/hosted-document-closed.js");
 const declared = options.definitions ?? definitions(kind);
 const authorizeProjection = ({requested}) => requested;
 let locus;
 if (options.maxWireBytes === undefined) {
   locus = hsonLiveMap.locus.create(declared,{...(options.interactions && {interactions:options.interactions}),authorizeProjection});
 } else {
   const {create_registry_locus_internal} = await import("../../src/api/locus/locus.registry.ts");
   const entries = Object.entries(declared);
   const map = hsonLiveMap.create(Object.fromEntries(entries.map(([name, {access, ...definition}]) => [name, definition])));
   for (const interaction of options.interactions ?? []) add_interaction(map, interaction);
   locus = create_registry_locus_internal({map, libraries: entries.map(([name, definition]) =>
     ({name, ownership: definition.access ?? "private"})), authorizeProjection},
   {scopedDocuments: "auto", maxWireBytes: options.maxWireBytes}).locus;
 }
 const calls=[],posts=[],log=[],errors=[],bridges=[],records=[],sessions=new Map(),fault={};
 let phase="initial",lastSession;
 const action=kind==="deck"?"NEXT_SLIDE":"INCREMENT";
 const app=hsonLiveHost.create({name:"p14d-"+kind,actions:{
  ...(options.actions??{}),
  [action]:{target:"locus",authorize:({session})=>{lastSession=session.sessionId;return true;},handler({data,stage}){const key=kind==="deck"?"deckState":"tally",p=kind==="deck"?["currentSlide"]:[];
   const next=data.must(key).snap(p)+1;stage.data.must(key).at(p).set(next);options.afterAction?.(stage,next);calls.push(next);}},
  READ_BLOCK:{target:"locus",authorize:()=>true,handler(){calls.push("read");}},
  INVALID_SLIDE:{target:"locus",authorize:()=>true,handler({stage}){stage.data.must("deckState").at(["currentSlide"]).set(99);}},
  DENIED_SLIDE:{target:"locus",authorize:()=>false,handler(){throw Error("denied action executed");}}
 }});
 app.bind(locus);app.GET("/witness",options.dynamic ? () => locus.doc.must("page") : locus.doc.must("page"));
 app.GET("/print",()=>new Response("Printable",{headers:{"content-type":"text/plain"}}));
 app.POST("/confirm",async req=>{posts.push(await req.text());return new Response(null,{status:303,headers:{location:"/print"}});});
 const upstream=await start_node_application_host({applications:[app],host:"127.0.0.1",port:0});
 const listeners=new Set(),outcomes=[];
 const responseHeaders=(head)=>Object.fromEntries([...head.entries()].filter(([k])=>!["date","connection","keep-alive","transfer-encoding","content-length","content-encoding"].includes(k)));
 function charge(kind,dir,bytes){log.push({phase,kind,dir,bytes});}
 async function serve(req,res){
  const controller=new AbortController(),signal=controller.signal;
  res.once("close",()=>controller.abort());listeners.add(controller);res.once("close",()=>listeners.delete(controller));
  const chunks=[];let count=0;for await(const chunk of req){count+=chunk.length;assert(count<=HOSTED_MAX_SNAPSHOT_BYTES);chunks.push(chunk);}
  const body=Buffer.concat(chunks),path=new URL(req.url,"http://localhost").pathname;
  let type=path.endsWith(".js")?"script":path==="/witness"?"html":path.endsWith("/sync")?"sync":path.endsWith("/feed")?"feed":path;
  const parsed=path.endsWith("/session")||path.endsWith("/feed")?JSON.parse(body.toString()):undefined;
  if(path.endsWith("/session"))type=parsed.type;
  if(type==="sync")await fault.beforeSync?.(JSON.parse(body),signal);
  if(body.length)charge(type,"request",body.length);
  const header=req.headers["x-hson-attachment"];
  const send=data=>{if(res.destroyed||res.writableEnded)return;charge(type,"response",Buffer.byteLength(data));res.write(data);};
  const headers={...(body.length?{"content-type":req.headers["content-type"]??"application/json"}:{}),...(header?{"x-hson-attachment":header}:{})};
  const response=await fetch(upstream.httpUrl+path,{method:req.method,headers,body:body.length?body:undefined,signal,redirect:"manual"});
  const outgoing=responseHeaders(response.headers);
  if(type==="sync"&&response.ok){
   res.writeHead(response.status,outgoing);res.flushHeaders();
   const reader=response.body.getReader();
   try {
    await readLines(reader,HOSTED_MAX_SNAPSHOT_BYTES,raw=>{
     const row=JSON.parse(raw);
     records.push({ type: row.type, id: row.id, outcome: row.outcome, profile: row.closedProfile,
       code: row.code, digest: row.projectionDigest, revision: row.headRev ?? row.throughRev, bytes: Buffer.byteLength(raw) });
     if (row.type === "recovery-plan" && fault.endAfterPlan) {
       delete fault.endAfterPlan;
       send(raw+"\n");res.end();return;
     }
     if (row.type === "closed-cut" && fault.cutEnvelope) {
       const mutate=fault.cutEnvelope;delete fault.cutEnvelope;
       send(JSON.stringify(mutate(row))+"\n");return;
     }
     if (row.type === "closed-cut" && fault.cut) {
       const mutate=fault.cut;delete fault.cut;row.cut=mutate(row.cut);
       send(JSON.stringify(row)+"\n");return;
     }
     if(row.type==="closed-update" || row.type==="commit"){
      if(fault.interrupt){delete fault.interrupt;res.destroy();return;}
      if(fault.mutate){const mutate=fault.mutate;delete fault.mutate;
       if(row.type==="closed-update")row.frame=mutate(row.frame);
       else {send(JSON.stringify(mutate(row))+"\n");return;}
       send(JSON.stringify(row)+"\n");return;
      }
     }
     send(raw+"\n");
    });
   } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
   res.end();return;
  }
  if(type==="session-attach"){
   const b=await response.text(),a=JSON.parse(b);
   if(a.type==="session-attached"){lastSession=a.sessionId;
    for(const [k,v] of sessions)if(v.sid===lastSession)sessions.delete(k);
    sessions.set(response.headers.get("x-hson-attachment"),{sid:lastSession,epoch:a.epoch,mapId:a.logicalMapId,endpoint:path,credential:parsed.credential});}
   res.writeHead(response.status,outgoing);send(b);res.end();return;
  }
  if(type==="action"&&fault.loseAck){delete fault.loseAck;await response.arrayBuffer();res.writeHead(503,{"cache-control":"no-store"});res.end();return;}
  if(type==="action-status") await fault.beforeStatus?.(signal);
  if(type==="action"||type==="action-status"){
   const raw=await response.text(),o=response.ok ? JSON.parse(raw) : {type:"http-error",state:"refused"};
   outcomes.push({type:o.type,via:type,state:o.state??(o.ok===true?"succeeded":"failed"),completionRev:o.completionRev??o.outcome?.completionRev,delivery:o.delivery});
   res.writeHead(response.status,outgoing);send(raw);res.end();return;
  }
  if(type==="session-detach"||type==="session-goodbye")sessions.delete(header);
  res.writeHead(response.status,outgoing);res.flushHeaders();
  for await(const data of response.body??[])send(data);
  res.end();
 }
 const server=createServer((req,res)=>void serve(req,res).catch(err=>{
  if(!res.destroyed&&!res.writableEnded){errors.push(String(err.stack??err));if(!res.headersSent)res.writeHead(500);res.end();}
 }));
 const sockets=new Set();let closedRead=0,closedWritten=0;
 server.on("connection",s=>{sockets.add(s);s.once("close",()=>{closedRead+=s.bytesRead;closedWritten+=s.bytesWritten;sockets.delete(s);});});
 const wire=()=>{let request=closedRead,response=closedWritten;for(const s of sockets){request+=s.bytesRead;response+=s.bytesWritten;}return {request,response};};
 server.listen(0,"127.0.0.1");await once(server,"listening");
 return {locus,file,log,bridges,records,publications,calls,posts,fault,errors,wire,outcomes,phase:v=>{phase=v;},session:()=>locus.session.get(lastSession),url:"http://127.0.0.1:"+server.address().port+"/witness",
 upstreamUrl:upstream.httpUrl+"/witness",
 async close(){for(const c of listeners)c.abort();server.closeAllConnections();await new Promise(r=>server.close(r));sessions.clear();await upstream.dispose();await app.dispose();locus.dispose();}};
}
