import {host} from "./host.mjs";
import {hsonTransform} from "../../src/index.ts";
const [kind,mode]=process.argv.slice(2);
const app=await host(kind,mode,process.env.P14_ASSETS??"dist");
let cpu=process.cpuUsage(),log=0,bridges=0,published=0,traffic=app.wire();
const actions={
 snapshot(phase){const now=process.cpuUsage(),slice=app.log.slice(log),b=app.bridges.slice(bridges);log=app.log.length;bridges=app.bridges.length;
  const wire=app.wire();const httpBytes={request:wire.request-traffic.request,response:wire.response-traffic.response};traffic=wire;
  const publication=app.publications.slice(published);published=app.publications.length;
  const result={publication,httpBytes,hostCpuMs:(now.user+now.system-cpu.user-cpu.system)/1000,net:slice,bridges:b,errors:app.errors,outcomes:app.outcomes.slice(),rev:app.locus.rev,calls:app.calls.slice(),posts:app.posts.slice(),resources:app.locus.session.debug()};
  cpu=now;app.phase(phase);return result;},
 delayedAttribute(){return app.locus.stage(w=>w.doc.must("page").at([]).asElement().attrs.set("data-during-delay","yes")).then(()=>true);},
 tick(){return app.locus.stage(w=>{const key=kind==="deck"?"deckState":"tally",p=kind==="deck"?["currentSlide"]:[];w.data.must(key).at(p).set(2);}).then(()=>true);},
 move(){return app.locus.stage(w=>w.doc.must("page").at([1,0]).asElement().move(1,0)).then(()=>true);},
 compound(){return app.locus.stage(w=>{const d=w.doc.must("page");d.at([1,1]).delete();d.at([1]).asElement().insert(1,hsonTransform.fromHson('<aside "after compound"/>').toNode().$_content[0]);}).then(()=>true);},
 fault(name){if(name==="malformed")app.fault.mutate=frame=>{if(mode==="canonical"){const t=JSON.parse(frame);t[4].push([44]);return JSON.stringify(t);}const f=structuredClone(frame);f.commit.commit.operations.push({domain:"invalid"});return f;};else app.fault[name]=true;return true;},
 revoke(){return app.session().revoke();},status(){return {rev:app.locus.rev,calls:app.calls,posts:app.posts,resources:app.locus.session.debug(),errors:app.errors};},
 async close(){await app.close();return true;}
};
process.on("message",async ({id,op,arg})=>{try{const result=await actions[op](arg);process.send({id,result},()=>{if(op==="close")process.disconnect();});}catch(err){process.send({id,error:String(err.stack??err)});}});
process.send({url:app.url});
