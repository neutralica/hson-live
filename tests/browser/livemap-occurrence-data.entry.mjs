import { Hson, hsonLiveMap, hsonLiveTree } from "hson-live";
import { internal_livemap_aggregate_authority as authority } from "../../dist/api/livemap/livemap.internal.js";
import { remove_interaction } from "../../dist/api/interactions/interactions.js";
import { register_live_map_authoring } from "../../dist/api/livemap/livemap.authoring-capability.js";
import { document_authoring } from "../../dist/api/livemap/livemap.document.authoring.js";
import { executable_query_control } from "../../dist/api/livemap/livemap.executable-queries.js";
import { install_libraries_snapshot } from "../../dist/api/livemap/livemap.install.js";
import { acquire_livemap_projected_identity as acquire } from "../../dist/api/livemap/livemap.projected.identity-handle.js";
import { get_dom_for_node, get_node_for_dom } from "../../dist/api/livetree/utils/node-map-helpers.js";
import { attached_subject_for_tree, runtime_for_node, runtime_for_tree } from "../../dist/api/livetree/runtime/livetree-runtime.js";
import { is_receiving_document_subject } from "../../dist/api/livetree/lifecycle/document-binding-state.js";
import { CssRuntimeManager } from "../../dist/api/livetree/managers/css-manager.js";

function check(ok,msg) { if(!ok) throw Error(msg); }
function refused(fn,re) {
  try {fn();} catch(e) {check(re.test(e.message),"unexpected error "+e.message);return;}
  throw Error("expected rejection "+re);
}
const point=`<x ?{page/move «x»}
 y ?{page/move «y»}>`;
const move=`<hson:event on:pointer:move window passive
  num:x=^{pointer.clientX}
  num:y=^{pointer.clientY} throttle=16
  :x:num=^{x} :y:num=^{y}>`;
const readout='<hson:part:output <span part:optional "x: ?{pos «x»} y: ?{pos «y»}"/>/>';
const pointer=()=>({
  pos:{hson:point},
  ui:{parts:{xy:{document:readout}}},
  page:{document:"<hson-part lib:at=ui/xy/>",events:{move}}
});
const install=(map,errors=[])=>hsonLiveTree.attach(map.doc.page,{mount:document.body,interactions:{
  onFailure:f=>errors.push(f.cause.message)
}});
export function start(){
  const map=hsonLiveMap.create(pointer());
  const tree=install(map);
  return {map,dispose(){tree.disposeAttachment();}};
}

export async function executableQueryText() {
  const next = Promise.withResolvers();
  const authorization = register_live_map_authoring({ ...document_authoring, executableReceiving: {
    resolve: name => name === "WRITE" ? {
      signature: { parameters: [{name: "title", type: "str"}], result: "str", successive: true },
      async *invoke(title) { yield title.slice(0, 1); await next.promise; yield title.slice(0, 2); },
    } : undefined,
  } });
  const map = hsonLiveMap.create({
    input: {json: {title: "Deck"}},
    view: {queries: {title: Hson.query`<hson:query ?{local:WRITE(?{input «title»}) OR ?{input «title»}}>`}},
    ui: {parts: {
      heading: Hson.part`<hson:part:h1 "?{view/title}"/>`,
      caption: Hson.part`<hson:part:p "?{view/title}"/>`,
    }},
    page: {document: Hson.document`<main <hson-part lib:at=ui/heading/> <input value="initial"/>/>`},
    copy: {document: Hson.document`<aside <hson-part lib:at=ui/caption/>/>`},
  }, authorization);
  const page = map.doc.must("page"), copy = map.doc.must("copy");
  const left = hsonLiveTree.attach(page, {mount: document.body});
  const right = hsonLiveTree.attach(copy, {mount: document.body});
  const mount = left.dom.must.el(), heading = mount.querySelector("h1"), caption = right.dom.must.el().querySelector("p");
  const input = mount.querySelector("input");
  input.value = "draft";
  input.focus();
  input.setSelectionRange(1, 3);
  const originalText = heading.firstChild;
  const sample = () => JSON.stringify(map.capture());
  const original = sample();
  async function until(value) {
    for (let i = 0; i < 32 && heading.textContent !== value; i++) await Promise.resolve();
    check(heading.textContent === value && caption.textContent === value, "both native Query consumers must continue");
    check(left.realization.status === "active" && right.realization.status === "active", "Query realizations remain attached");
    check(heading === mount.querySelector("h1") && caption === right.dom.must.el().querySelector("p")
      && heading.firstChild === originalText, "Query realization retains native peers");
    check(document.activeElement === input && input.value === "draft" && input.selectionStart === 1 && input.selectionEnd === 3,
      "Query realization preserves unrelated native state");
  }
  try {
    await until("D");
    check(sample() === original && map.rev === 0, "derived answer changed persistent state");
    page.document.attrs.set({kind: "path", path: [0]}, "title", "Edited");
    check(mount.title === "Edited" && map.rev === 1, "authoritative edit did not reach the effective Document");
    await until("D");
    const edited = sample();
    next.resolve();
    await until("De");
    check(sample() === edited && map.rev === 1, "successive answer changed persistent state after an authored edit");
    executable_query_control(map).dispose();
    await until("Deck");
    check(sample() === edited && map.rev === 1, "fallback changed persistent state");
    return "retained both native consumers, Text identity and editor focus";
  } finally {
    next.resolve();
    executable_query_control(map).dispose();
    right.disposeAttachment();
    left.disposeAttachment();
  }
}

const immediate=move.replace(' throttle=16','');
const schema=Hson.schema`<hson:schema:data <root <'x' optional <number max=100> 'y' optional <number>>>>`;
const emit=(x,y)=>window.dispatchEvent(new PointerEvent("pointermove",{clientX:x,clientY:y}));
const shown=()=>Array.from(document.querySelectorAll("output"),n=>n.textContent);
const flat=()=>({pos:{hson:point},page:{document:"<main/>",events:{move:immediate}}});

function display(mode) {
  const views={
    flat:'<hson:part:output "x: ?{pos «x»} y: ?{pos «y»}"/>',
    nested:readout,
    pair:'<hson:part:output <span part:optional "x: ?{pos «x»}"/> <span " y: ?{pos «y»}"/>/>',
    iterated:'<hson:part:output data:items=?{pos «items»} <span for:item=^{items} "x: ?{pos «x»} y: ?{pos «y»}"/>/>',
  };
  const fallback=mode==="fallback";
  const iterated=mode==="iterated" || fallback;
  const extra=fallback ? '<hson-part lib:at=ui/other/>' : "";
  const map=hsonLiveMap.create({
    pos:iterated?{json:{x:0,y:0,items:[1]}}:{hson:"<x 0 y 0>"},
    stable:{json:{text:"constant"}},
    ui:{parts:{
      xy:{document:views[fallback?"iterated":mode]},
      other:{document:'<hson:part:aside <span part:optional "?{stable «text»}"/>/>'},
    }},
    page:{document:`<main <hson-part lib:at=ui/xy/> <input value="initial"/> <p "other"/> ${extra}/>`,
      events:{move:`<hson:event on:pointer:move window num:x=^{pointer.clientX} num:y=^{pointer.clientY} {local:TRACK(<'x' ^{x} 'y' ^{y}>)}>`}}
  });
  map.actions.define("TRACK",(_,args)=>{map.data.pos.at([]).set(args);});
  const tree=install(map), main=document.querySelector("main");
  return {tree,map,main,p:main.querySelector("p"),output:main.querySelector("output")};
}

export async function displayCorrespondence() {
  for (const mode of ["flat","nested","pair","iterated","fallback"]) {
    // The multiple-owner case still exercises replacement and its native
    // fault path. With one owner the undisturbed iterator ordinal continues.
    const replace=mode==="fallback";
    const {map,tree,main,p,output}=display(mode), runtime=runtime_for_tree(tree);
    const input=main.querySelector("input");
    const texts=element=>mode==="flat"?[element.firstChild]:Array.from(element.children,n=>n.firstChild);
    const initial=texts(output);
    check(initial.length===(mode==="pair"?2:1),"carrier count "+mode);
    const handle=tree.find.must.byTag("output"), token=attached_subject_for_tree(handle);
    const paragraph=tree.find.must.byTag("p"), quid=paragraph.quid, first=handle.quid;
    const retired=[], peer=get_node_for_dom(p);
    try {
      input.value="draft";input.focus();input.setSelectionRange(1,4,"backward");
      for(let x=1;x<=25;x++) {
        for (const node of texts(main.querySelector("output"))) retired.push(get_node_for_dom(node));
        emit(x,x+35);
        check(map.rev===x && tree.realization.realizedRevision===x && tree.realization.status==="active","publication");
        const live=main.querySelector("output");
        const current=texts(live);
        check(live.textContent==="x: "+x+" y: "+(x+35) && (live!==output)===replace
          && current.length===initial.length && initial.every((n,i)=>n.isConnected!==replace && (current[i]!==n)===replace),"display continuity "+mode);
        check(token.retired()===replace && retired.every(old=>old && !get_dom_for_node(old) && !runtime_for_node(old)
          && !is_receiving_document_subject(old)),"retired carrier or handle "+mode);
        check(replace?!runtime.quidToNode.has(first):runtime.quidToNode.get(first)===get_node_for_dom(live),"output identity");
        check(get_node_for_dom(p)===peer && paragraph.dom.must.el()===p && runtime.quidToNode.get(quid)===peer
          && runtime.nodeToQuid.get(peer)===quid,"unrelated QUID and routing");
        const walk=node=>{
          const subject=get_node_for_dom(node);
          check(subject && get_dom_for_node(subject)===node && runtime_for_node(subject)===runtime
            && is_receiving_document_subject(subject),"current correspondence "+mode+" "+node.nodeName+" "+node.textContent);
          node.childNodes.forEach(walk);
        };
        walk(tree.dom.must.el());
      }
      check(document.activeElement===input && input.value==="draft" && input.selectionStart===1
        && input.selectionEnd===4 && input.selectionDirection==="backward","draft or selection");
      for (const change of ["attribute","identity","text","clone"]) {
        const original=p.firstChild;
        if(change==="attribute")p.setAttribute("extra","");
        if(change==="identity")p.setAttribute("hson:quid","wrong");
        if(change==="text")original.nodeValue="wrong";
        if(change==="clone")original.replaceWith(original.cloneNode());
        emit(99,99);check(map.rev===25,"unrelated "+change+" admitted");
        p.removeAttribute("extra");p.setAttribute("hson:quid",quid);
        original.nodeValue="other";if(!original.isConnected)p.firstChild.replaceWith(original);
      }
      emit(26,61);check(map.rev===26,"restored identity did not recover");
    } finally {tree.disposeAttachment();}
    check(!main.isConnected && !runtime_for_node(peer) && !get_node_for_dom(p) && !runtime.quidToNode.has(quid),"disposal");

    for (const fault of ["reenter","silent","drift","after","dispose"]) {
      const {map,tree,main,p,output}=display(mode);
      const old=get_node_for_dom(main);
      let called=false;
      const intervene=()=>{
        called=true;
        if(fault==="drift")p.firstChild.nodeValue="changed";
        if(fault==="dispose")tree.disposeAttachment();
        emit(9,9);
      };
      if(fault==="after"){
        p.getAttributeNames=function(){
          if(!called && get_node_for_dom(main)!==old){intervene();this.setAttribute("extra","");}
          return Element.prototype.getAttributeNames.call(this);
        };
      } else if(replace){
        main.replaceChild=function(fresh,prior){
          intervene();
          return fault==="silent"?prior:Node.prototype.replaceChild.call(this,fresh,prior);
        };
      } else {
        const value=Object.getOwnPropertyDescriptor(Node.prototype,"nodeValue");
        Object.defineProperty(texts(output).at(-1),"nodeValue",{...value,set(v){
          intervene();if(fault!=="silent")value.set.call(this,v);
        }});
      }
      try {
        map.data.pos.at([]).set({x:1,y:2});
        await Promise.resolve();
        const expected=fault==="reenter"?"active":fault==="dispose"?"disposed":"failed";
        check(called && map.rev===1 && tree.realization.status===expected
          && tree.realization.realizedRevision===(expected==="active"?1:0),"fault "+mode+" "+fault);
        if(expected!=="active"){emit(2,2);check(map.rev===1,"dispatch after "+fault);}
      } finally {tree.disposeAttachment();}
      check(!main.isConnected && !get_node_for_dom(p),"fault cleanup "+fault);
    }
  }
  const {map, tree, output, main, p} = display("iterated");
  const row = output.firstElementChild, text = row.firstChild;
  const draft = main.querySelector("input"), paragraph = get_node_for_dom(p);
  try {
    draft.value = "draft";
    draft.focus();
    map.data.pos.at(["items"]).replace([1]);
    const successor = output.firstElementChild, successorText = successor.firstChild;
    check(tree.realization.realizedRevision === 1 && main.querySelector("output") === output
      && successor !== row && !row.isConnected && !text.isConnected, "equal collection replacement retires only the iterated branch");
    emit(4, 5);
    check(tree.realization.realizedRevision === 2 && output.firstElementChild === successor
      && successor.firstChild === successorText && successorText.nodeValue === "x: 4 y: 5",
      "an Event continues the admitted replacement's peers");
    check(get_node_for_dom(p) === paragraph && document.activeElement === draft && draft.value === "draft",
      "replacement and Event leave unrelated peers in place");
  } finally {tree.disposeAttachment();}
  return "stable and fresh display correspondence, drift, reentry and disposal";
}

export function admission(){
  const test=(hson,re)=>refused(()=>hsonLiveMap.create({...flat(),pos:{hson}}),re);
  test(point.replace("page/move","wrong/move"),/Unknown or ineligible Event/);
  test(point.replace("page/move","page/other"),/Unknown or ineligible Event/);
  test(point.replace("«x»","«missing»"),/no outgoing field/);
  refused(()=>hsonLiveMap.create({...flat(),page:{queries:{move:Hson.query`<hson:query ?{pos}>`}}}),/dependency cycle/);
  const required=Hson.schema`<hson:schema:data <root <'x' <number> 'y' <number>>>>`;
  refused(()=>hsonLiveMap.create({...flat(),pos:{hson:point,schema:required}}),/Schema/);
  refused(()=>hsonLiveMap.create({...flat(),view:{hson:"<x ?{pos «x»}>"}}),/required source path/);
  refused(()=>hsonLiveMap.create({...flat(),calc:{queries:{x:Hson.query`<hson:query ?{pos «x»}>`}}}),/required source or path/);
  const defs=pointer();
  defs.ui.parts.xy.document='<hson:part:output "?{pos «x»}"/>';
  refused(()=>hsonLiveMap.create(defs),/Required maintained Part path/);
  const mix=hsonLiveMap.create({...flat(),pos:{hson:'<visible true horizontal ?{page/move «y»} vertical ?{page/move «x»} data <flag true> nil null>'}});
  const tree=install(mix);
  const identity=acquire(mix.data.pos,["data"]);
  try {
    check(mix.data.pos.hson().includes("nil null") && mix.data.pos.at(["horizontal"]).kind()==="missing","explicit null lost");
    mix.data.pos.at(["visible"]).set(false);
    refused(()=>mix.data.pos.at([]).asObject().object.renameKey("visible","horizontal"),/maintained Data/);
    emit(4,6);
    const v=mix.data.pos.snap();
    check(v.horizontal===6 && v.vertical===4 && v.nil===null && !v.visible,"projection by name");
    check(identity.active && mix.data.pos.at([]).asObject().object.keys().join(",")
      === "visible,horizontal,vertical,data,nil","authored position or unaffected identity");
    return v;
  } finally {tree.disposeAttachment();}
}

export function transfer(){
  const defs=pointer();
  defs.pos.schema=schema;
  defs.view={hson:'<point ?{pos}>',schema:Hson.schema`<hson:schema:data <root <'point' <'x' optional <number> 'y' optional <number max=50>>>>> `};
  defs.calc={queries:{p:Hson.query`<hson:query ?{view «point»}>`}};
  defs.ui.parts.other={document:'<hson:part:output <span part:optional "x: ?{calc/p «x»} y: ?{calc/p «y»}"/>/>'};
  defs.page.document="<main <hson-part lib:at=ui/xy/> <hson-part lib:at=ui/other/>/>";
  defs.page.events.move=immediate;
  const map=hsonLiveMap.create(defs), errors=[], observed=[];
  const pos=map.data.pos, o=pos.at([]).asObject().object;
  const stop=map.commits.observe(c=>{
    const values=[pos.snap(),map.data.view.snap().point,map.queries.read("calc/p").materialize()];
    observed.push([c.rev,...values,shown()]);
  });
  const tree=install(map,errors);
  try {
    const initial=map.capture();
    refused(()=>install(map),/active native owner/i);
    const absent=()=>check(map.rev===0 && pos.hson()==="<>" && !o.hasKey("x") && !o.hasKey("y")
      && shown().join("|")==="|" && !document.querySelector("span") && !observed.length,"expected absence");
    absent();
    for(const attempt of [()=>o.setKey("x",0),()=>o.deleteKey("x"),()=>o.deleteMany(["y"]),
      ()=>pos.at([]).set({x:0}),()=>pos.at([]).replace({})]) refused(attempt,/maintained Data/);
    const late={projection:{hson:"<x ?{pos «x»} y ?{pos «y»}>"}};
    refused(()=>map.admit(late),/required source path/);
    window.dispatchEvent(new Event("pointermove"));
    absent();
    emit(101,9); absent();
    emit(8,51); absent();
    check(errors.length===3 && errors.slice(1).every(s=>/Schema/.test(s)),"capture, receiving and downstream diagnostics");
    emit(0,0);
    check(map.rev===1 && shown().join("|")==="x: 0 y: 0|x: 0 y: 0","zero not first accepted sample");
    emit(0,0); emit(102,1);
    check(map.rev===1 && observed.length===1 && errors.length===4,"unexpected equal or failed update");
    refused(()=>pos.at(["x"]).set(0),/maintained Data/);
    emit(12.5,20.25);
    check(map.rev===2 && observed.length===2 && shown().every(s=>s==="x: 12.5 y: 20.25"),"atomic successor");
    const expected=[[0,0],[12.5,20.25]];
    for(const [index,[rev,p,v,q]] of observed.entries()) {
      check(rev===index+1 && [p,v,q].every(a=>a.x===expected[index][0] && a.y===expected[index][1]),"partial observation");
    }
    const history=observed.slice();
    const saved=map.capture();
    map.restore(structuredClone(initial)); absentAfterRestore();
    function absentAfterRestore(){
      check(pos.hson()==="<>" && !document.querySelector("span") && map.queries.read("calc/p",["x"])===undefined,"pre-sample restore");
    }
    map.restore(structuredClone(saved));
    check(pos.snap(["x"])===12.5 && shown().every(s=>s==="x: 12.5 y: 20.25"),"post-sample restore");
    map.admit(late);
    check(map.data.must("projection").snap().x===12.5,"late admission");
    return {errors:errors.length,history,late:map.data.must("projection").snap()};
  } finally {stop();tree.disposeAttachment();}
}

export function restore(){
  const map=hsonLiveMap.create({...flat(),pos:{hson:point,schema}});
  const empty=map.capture();
  const partial=hsonLiveMap.create({pos:{hson:"<x 1>",schema}}).capture();
  const altered=structuredClone(empty);
  altered.libraries.find(l=>l.name==="pos").root=partial.libraries.find(l=>l.name==="pos").root;
  refused(()=>map.restore(altered),/is incomplete/);
  const unordered=hsonLiveMap.create({pos:{hson:"<y 2 x 1>",schema}}).capture();
  altered.libraries.find(l=>l.name==="pos").root=unordered.libraries.find(l=>l.name==="pos").root;
  refused(()=>map.restore(altered),/out of authored order/);
  check(map.rev===0 && map.data.pos.hson()==="<>","partial restore");
  const tree=install(map);
  try {emit(7,8);} finally {tree.disposeAttachment();}
  const saved=map.capture();
  map.restore(structuredClone(empty));
  check(map.data.pos.hson()==="<>","restore absence");
  map.restore(structuredClone(saved));
  const imported=install_libraries_snapshot(structuredClone(saved)).map;
  imported.data.must("pos").at(["x"]).set(23);
  check(map.data.pos.snap(["x"])===7 && imported.data.must("pos").snap(["x"])===23,"material-only install");
  return {partial:"rejected",reordered:"rejected",saved:map.data.pos.snap(),ordinary:imported.data.must("pos").snap()};
}

export function lifetime(){
  const map=hsonLiveMap.create(flat());
  const engine=authority(map);
  const retire=(...names)=>engine.accept(engine.prepareRetirement({libraries:names.map(name=>engine.libraryBindings().find(b=>b.name===name)),queries:[]}));
  const protect=()=>{
    refused(()=>remove_interaction(map,"document-event/page/move"),/required by a surviving receiver/);
    refused(()=>retire("page"),/required by a surviving receiver/);
  };
  protect();
  const tree=install(map);
  try {emit(1,2);}finally{tree.disposeAttachment();}
  emit(3,4);
  check(map.rev===1 && map.data.pos.snap().x===1,"detached listener or value loss");
  protect();
  const next=install(map);
  try {
    emit(5,6);check(map.rev===2 && map.data.pos.snap().x===5,"remount");
    const joint=retire("page","pos").commit;
    emit(7,8);check(joint.rev===3 && map.rev===3 && !map.data("pos") && !map.doc("page"),"joint retirement");
  }finally{next.disposeAttachment();}
  const copy="<hson:event on:pointer:move window {local:ORDINARY()}>";
  map.admit({pos:{hson:"<>"},page:{document:"<main/>",events:{move:copy}}});
  let count=0;
  map.actions.define("ORDINARY",()=>{count++;});
  const reused=install(map);
  try{
    emit(9,10);
    check(count===1 && map.data.must("pos").hson()==="<>","old association crossed owner lifetime");
    return {refusedSourceChanges:4,jointRevision:3,reusedName:"ordinary Action only"};
  }finally{reused.disposeAttachment();}
}

export function ambiguity(){
  const map=hsonLiveMap.create(flat());
  const priorNames = map.queries.names();
  const query={page:{queries:{move:Hson.query`<hson:query ?{pos}>`}}};
  refused(()=>map.admit(query),/Ambiguous maintained source/);
  refused(()=>map.admit({...query,extra:{hson:"<>"}}),/Ambiguous maintained source/);
  check(!map.data("extra") && JSON.stringify(map.queries.names()) === JSON.stringify(priorNames) && map.rev===0,"partial conflicting admission");
  map.admit({page:{queries:{summary:Hson.query`<hson:query ?{pos}>`}}});
  const tree=install(map);
  try{
    emit(3,4);
    check(map.queries.read("page/summary",["x"]).scalar()===3,"over-broad reservation");
    return {refused:2,allowed:map.queries.names()};
  }finally{tree.disposeAttachment();}
}

export async function selection(){
  // The first correspondence guard can cross a throttle deadline.
  const clocked=hsonLiveMap.create({pos:{hson:point},page:{document:'<main <p "other"/>/>',events:{move}}});
  const mounted=install(clocked);
  let now=100;
  try {
    const p=document.querySelector("p");
    performance.now=()=>now;
    emit(1,1);
    now=115;
    p.getAttributeNames=function(){
      now=117;
      return Element.prototype.getAttributeNames.call(this);
    };
    emit(2,2);
    check(clocked.rev===2 && clocked.data.pos.snap().x===2,"selection ran before native qualification");
  } finally {delete performance.now;mounted.disposeAttachment();}
  const defs=pointer();
  defs.page.events.move=immediate;
  defs.page.document='<main <hson-part lib:at=ui/xy/> <p "other"/>/>';
  const nested=hsonLiveMap.create(defs), live=install(nested);
  const clientX=Object.getOwnPropertyDescriptor(MouseEvent.prototype,"clientX");
  try {
    emit(1,1);
    const text=document.querySelector("p").firstChild, clone=text.cloneNode();
    let intervene=()=>text.replaceWith(clone);
    Object.defineProperty(MouseEvent.prototype,"clientX",{...clientX,get(){
      const action=intervene;
      intervene=undefined;
      action?.();
      return clientX.get.call(this);
    }});
    emit(2,2);
    check(nested.rev===1,"an expected plan hid swapped native identity during capture");
    clone.replaceWith(text);
    intervene=()=>emit(3,3);
    emit(4,4);
    check(nested.rev===3 && nested.data.pos.snap().x===4 && shown()[0]==="x: 4 y: 4",
      "outer dispatch reused a superseded root after nested delivery");
  } finally {
    Object.defineProperty(MouseEvent.prototype,"clientX",clientX);
    live.disposeAttachment();
  }
  const wait=()=>new Promise(resolve=>setTimeout(resolve,115));
  const timed=timing=>hsonLiveMap.create({pos:{hson:point,schema},page:{document:"<main/>",events:{move:move.replace('throttle=16',timing)}}});
  const a=timed('throttle=75'), errors=[], tree=install(a,errors);
  try{
    emit(101,8); emit(1,2);
    check(a.rev===0 && a.data.pos.hson()==="<>" && errors.length===1,"suppressed packet changed absence");
    await wait();emit(0,0);
    check(a.rev===1 && a.data.pos.snap().x===0,"first selected zero");
  } finally {tree.disposeAttachment();}
  const b=timed('debounce=65'), delayed=install(b);
  const empty=b.capture();
  try{
    emit(4,5); b.restore(structuredClone(empty)); await wait();
    check(b.rev===0 && b.data.pos.hson()==="<>","pending capture escaped restore");
    emit(7,8);
  } finally {delayed.disposeAttachment();}
  await wait();
  check(b.rev===0 && b.data.pos.hson()==="<>","pending capture escaped detach");
  return {afterThrottle:a.data.pos.snap(),afterCancellation:b.data.pos.snap()};
}

export function multipleReceivers(){
  const map=hsonLiveMap.create({...flat(),
    limits:{hson:"<x ?{page/move «x»} y ?{page/move «y»}>",schema}
  });
  const errors=[], tree=install(map,errors);
  try{
    emit(101,9);
    check(map.data.pos.hson()==="<>" && map.data.limits.hson()==="<>" && map.rev===0 && errors.length===1,
      "another receiver rejected but a partial state was exposed");
    emit(0,0);
    check(map.data.pos.snap().x===0 && map.data.limits.snap().y===0 && map.rev===1,"first shared acceptance");
    map.admit({later:{hson:"<fresh ?{page/move «y»}>"}});
    check(map.data.must("later").hson()==="<>","late receiver unexpectedly copied history");
    const saved=map.capture();
    emit(3,4);
    check(map.data.must("later").snap().fresh===4,"existing attachment lost late receiver");
    const skipped = structuredClone(map.capture());
    const initialReceiver = hsonLiveMap.create({pos:{hson:"<>"}}).capture().libraries[0];
    skipped.libraries.find(library=>library.name==="pos").root = initialReceiver.root;
    refused(()=>map.restore(skipped),/skipped an earlier receiver|incomplete/);
    map.restore(structuredClone(saved));
    check(map.data.must("later").hson()==="<>" && map.data.pos.snap().x===0,"restore after late admission");
    emit(5,6);
    check(map.data.must("later").snap().fresh===6 && map.data.limits.snap().y===6,"late receiver lost upon restore");
    return map.rev;
  } finally {tree.disposeAttachment();}
}

export function once(){
  const cfg=flat();
  cfg.page.events.move=immediate.replace("window","window once");
  cfg.pos.schema=schema;
  const map=hsonLiveMap.create(cfg);
  const errors=[], tree=install(map,errors);
  try{
    emit(101,9);
    emit(2,3);
    check(map.rev===0 && map.data.pos.hson()==="<>" && errors.length===1,"once must consume selected rejection");
    return errors.length;
  } finally {tree.disposeAttachment();}
}

export function interleavedQueries() {
  const inputs = pointer();
  inputs.page.events.move = immediate;
  inputs.motion = { queries: { latest: Hson.query`<hson:query ?{pos}>` } };
  inputs.view = {
    hson: '<kind "Pointer" point ?{motion/latest} visible true>',
    schema: Hson.schema`<hson:schema:data <
  root <
      'kind' <string> 'point' <'x' optional <number max=100> 'y' optional <number>> 'visible' <boolean>
    >
>>`,
  };
  inputs.output = { queries: { point: Hson.query`<hson:query ?{view «point»}>` } };
  inputs.display = { hson: "<pair ?{output/point}>" };
  inputs.ui.parts.xy.document = '<hson:part:output <span part:optional "x: ?{display «pair.x»} y: ?{display «pair.y»}"/>/>';
  const required = { scalar: { hson: "<x ?{motion/latest «x»}>" } };
  refused(() => hsonLiveMap.create({ ...inputs, ...required }), /required source path/);
  const map = hsonLiveMap.create(inputs);
  const errors = [], seen = [];
  const stop = map.commits.observe(({ rev }) => {
    seen.push([rev, map.queries.read("motion/latest").materialize(), map.data.display.snap().pair, shown()[0]]);
  });
  const tree = install(map, errors);
  try {
    const empty = map.capture();
    refused(() => map.admit(required), /required source path/);
    check(Object.keys(map.data.display.snap().pair).length === 0 && shown()[0] === "", "whole-object chain starts from exact empty material");
    emit(101, 2);
    check(map.rev === 0 && seen.length === 0 && errors.length === 1 && shown()[0] === "", "initial rejection");
    emit(0, 0);
    emit(0, 0);
    emit(9, 11);
    emit(101, 23);
    check(errors.length === 2 && map.rev === 2, "one revision per distinct accepted sample");
    const expected = [
      [1, { x: 0, y: 0 }, { x: 0, y: 0 }, "x: 0 y: 0"],
      [2, { x: 9, y: 11 }, { x: 9, y: 11 }, "x: 9 y: 11"],
    ];
    check(JSON.stringify(seen) === JSON.stringify(expected), "browser observed a partial candidate");
    const after = map.capture();
    map.restore(structuredClone(empty));
    check(Object.keys(map.data.display.snap().pair).length === 0 && shown()[0] === "", "first cut restore");
    map.restore(structuredClone(after));
    check(shown()[0] === "x: 9 y: 11", "post-delivery restore");
    map.admit(required);
    check(map.data.must("scalar").snap().x === 9, "late strict read uses retained values");
    return { accepted: seen.slice(0, 2), rejected: errors.length };
  } finally {
    stop();
    tree.disposeAttachment();
  }
}
export async function completeIteratorContinuity() {
  const row = { label: "same", private: "withheld" };
  const evidence = [];
  for (const fault of [false, true]) {
    const map = hsonLiveMap.create({
      source: { json: { rows: [row, row, row] } },
      parts: { parts: { view: { document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <input/> <span "^{item.label}"/>/>/>' } } },
      page: { document: '<hson-part @:view lib:at=parts/view/>' },
    });
    const tree = hsonLiveTree.attach(map.doc.page, { mount: document.body });
    const main = document.querySelector("main");
    const [first, second, last] = main.querySelectorAll("article");
    const input = first.querySelector("input");
    input.value = "draft";
    input.focus();
    input.setSelectionRange(1, 4);
    const animation = input.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 100000 });
    let insertions = 0;
    if (fault) for (const method of ["insertBefore","moveBefore"]) {
      const insert = main[method];
      if (typeof insert !== "function") continue;
      main[method] = function (child, before) {
        const result = insert.call(this, child, before);
        if (++insertions === 1) throw Error("fixture fault after native move");
        return result;
      };
    }
    try {
      const moved = map.batch(w => w.data.must("source").at(["rows"]).asArray().array.move(0,2));
      check(moved.rev === 1 && moved.operations.length === 2, "authority kept both effective moves");
      await Promise.resolve();
      const visible = [...main.querySelectorAll("article")];
      const expected = fault ? [first, second, last] : [second, last, first];
      check(expected.every((node, i) => visible[i] === node), "unexpected native row order");
      check(input.value === "draft" && input.selectionStart === 1 && input.selectionEnd === 4 && document.activeElement === input,
        "draft, selection or focus lost");
      check(input.getAnimations().includes(animation), "animation replaced");
      if (fault) {
        check(insertions >= 1 && tree.realization.status === "failed", "native fault did not fence realization");
      } else {
        map.batch(w => w.data.must("source").at(["rows",2,"label"]).set("updated"));
        await Promise.resolve();
        check(main.querySelectorAll("article")[2] === first && first.querySelector("span").textContent === "updated", "interior write recreated its row");
        map.batch(w => w.data.must("source").at(["rows",2]).replace({ ...row, label: "updated" }));
        await Promise.resolve();
        check(!first.isConnected && main.querySelectorAll("article")[0] === second, "equal replacement retained the old row or replaced a sibling");
      }
      evidence.push({ fault, authority: map.rev, keptDraft: true, keptSelection: true, keptFocus: true, keptAnimation: true });
    } finally {
      tree.disposeAttachment();
      animation.cancel();
      main.remove();
    }
  }
  return evidence;
}

export async function resourceBearingIterator() {
  const row = label => ({ label });
  const map = hsonLiveMap.create({
    source: { json: { rows: [row("A"), row("B"), row("C")] } },
    parts: { parts: {
      view: {
        document: '<hson:part:main data:rows=?{source «rows»} <article for:item:i=^{rows} event:order <input/> <div class="scroller" <div class="long"/>/> <button class="once" event:once/> <button class="item" event:item/> <button class="later" event:later/> <button class="index" event:index/> <button class="throttle" event:throttle/> <button class="pending" event:pending/> <span "^{item.label}"/>/>/>',
        events: {
          order: "<hson:event on:click window str:argument_name=^{item.label} {local:ORDER(<'name' ^{argument_name}>)}>",
          once: "<hson:event on:click once {local:ONCE()}>",
          item: "<hson:event on:click data:argument_row=^{item} {local:ITEM(<'row' ^{argument_row}>)}>",
          index: "<hson:event on:click num:argument_index=^{i} {local:INDEX(<'index' ^{argument_index}>)}>",
          later: "<hson:event on:click str:argument_name=^{item.label} num:argument_detail=^{click.detail} debounce=40 {local:LATER(<'name' ^{argument_name} 'detail' ^{argument_detail}>)}>",
          throttle: "<hson:event on:click str:argument_name=^{item.label} throttle=5000 {local:THROTTLE(<'name' ^{argument_name}>)}>",
          pending: "<hson:event on:click {local:PENDING()} ok {local:SETTLED()}>",
        },
        css: { '& .scroller': { height: '20px', overflowY: 'scroll' }, '& .long': { height: '140px' } },
      },
      footer: {
        document: '<hson:part:footer event:after/>',
        events: { after: "<hson:event on:click window {local:AFTER()}>" },
      },
    } },
    page: { document: '<section <hson-part lib:at=parts/view/> <hson-part lib:at=parts/footer/>/>' },
  });
  const calls = { once: 0, item: [], index: [], order: [], later: [], throttle: [], settled: 0 };
  const debounces = Promise.withResolvers();
  const settlement = Promise.withResolvers();
  let finish;
  map.actions.define("ONCE", () => { calls.once++; });
  map.actions.define("ITEM", (_, args) => { calls.item.push(args.materialize().row.label); });
  map.actions.define("INDEX", (_, args) => { calls.index.push(args.materialize().index); });
  map.actions.define("ORDER", (_, args) => { calls.order.push(args.materialize().name); });
  map.actions.define("AFTER", () => { calls.order.push("footer"); });
  map.actions.define("LATER", (_, args) => {
    const { name, detail } = args.materialize();
    calls.later.push([name, detail]);
    if (calls.later.length === 2) debounces.resolve();
  });
  map.actions.define("THROTTLE", (_, args) => { calls.throttle.push(args.materialize().name); });
  map.actions.define("PENDING", () => new Promise(resolve => { finish = resolve; }));
  map.actions.define("SETTLED", () => {
    calls.settled++;
    settlement.resolve();
  });
  const errors = [], tree = install(map, errors);
  await Promise.resolve();
  const shell = document.querySelector("section"), main = shell.querySelector("main");
  const rows = () => [...main.querySelectorAll("article")];
  const [a, b, c] = rows(), input = a.querySelector("input"), scroller = a.querySelector(".scroller");
  const handle = tree.find.must.byTag("article"), quid = handle.quid;
  const css = CssRuntimeManager.forRuntime(runtime_for_tree(tree));
  const click = (node, name, detail = 0) => node.querySelector("." + name).dispatchEvent(new MouseEvent("click", { detail }));
  const order = () => {
    calls.order.length = 0;
    window.dispatchEvent(new MouseEvent("click"));
    return calls.order.join(",");
  };
  const data = w => w.data.must("source");
  const edit = (w, f) => f(data(w).at(["rows"]).asArray().array);
  input.value = "draft";
  input.focus();
  input.setSelectionRange(1, 4, "backward");
  scroller.scrollTop = 47;
  const animation = input.animate([{ opacity: 0.4 }, { opacity: 1 }], { duration: 100000 });
  const sheet = document.querySelector("style[data-hson-managed-document-css]");
  try {
    check(sheet && scroller.scrollTop === 47 && order() === "A,B,C,footer", "initial scoped resources");
    handle.css.set.color("red");
    css.syncNow();
    click(a, "once");
    click(a, "item");
    click(a, "index");
    click(a, "later", 19);
    click(b, "later", 23);
    click(a, "throttle");
    click(a, "pending");
    map.batch(w => edit(w, array => array.move(0, 2)));
    check(rows()[0] === b && rows()[1] === c && rows()[2] === a, "resource-bearing row did not move");
    const native = { moveBefore: typeof main.moveBefore === "function", focus: document.activeElement === input,
      value: input.value, start: input.selectionStart, end: input.selectionEnd, direction: input.selectionDirection,
      scroll: scroller.scrollTop, animation: input.getAnimations().includes(animation) };
    check(native.value === "draft" && native.start === 1 && native.end === 4, "draft or selection lost on continuing node");
    check(document.querySelector("style[data-hson-managed-document-css]") === sheet, "unchanged owner stylesheet was replaced");
    check(handle.dom.must.el() === a && css.getForQuid(quid, "color") === "red" && getComputedStyle(a).color === "rgb(255, 0, 0)",
      "row runtime stylesheet did not follow its native owner");
    click(a, "once");
    click(a, "item");
    click(a, "index");
    check(calls.once === 1 && calls.item.join(",") === "A,A" && calls.index.join(",") === "0,2", "retained and changed captures");
    check(order() === "B,C,A,footer", "shared target order after move");
    click(a, "throttle");
    check(calls.throttle.join(",") === "A", "reordered listener reset its throttle window");
    finish("continuing result");
    // The timers belong to separate registrations. Native dispatch order
    // above does not impose an order on their deferred Action deliveries.
    let deadline;
    try {
      await Promise.race([
        Promise.all([debounces.promise, settlement.promise]),
        new Promise((_, reject) => {
          deadline = setTimeout(() => reject(Error("continuing Event work did not complete: " + JSON.stringify(calls))), 2000);
        }),
      ]);
    } finally { clearTimeout(deadline); }
    check(JSON.stringify(calls.later.toSorted()) === '[["A",19],["B",23]]',
      "reordered listener lost its selected timer or arguments: " + JSON.stringify(calls.later));
    check(calls.settled === 1, "reordered registration lost a continuing settlement");

    handle.css.set.color("blue");
    css.syncNow();
    check(getComputedStyle(a).color === "rgb(0, 0, 255)", "changed row CSS did not apply");
    click(a, "later", 27);
    map.batch(w => {
      edit(w, array => array.splice(1, 0, row("New")));
      data(w).at(["rows", 3, "label"]).set("A2");
    });
    check(rows()[3] === a && order() === "B,New,C,A2,footer", "compound insertion and changed capture order");
    click(a, "item");
    click(a, "index");
    click(a, "pending");
    click(a, "later", 31);
    check(typeof finish === "function", "pending local invocation did not start");
    map.batch(w => {
      data(w).at(["rows", 3]).replace(row("A2"));
      edit(w, array => array.move(3, 0));
    });
    finish("retired result");
    await new Promise(resolve => setTimeout(resolve, 80));
    check(calls.later.length === 2, "updated capture or retired listener delivered stale work");
    check(!a.isConnected && rows()[0] !== a && rows()[1] === b && handle.isDisposed, "retired row retained or siblings recreated");
    check(css.getAllForQuid(quid) === undefined && getComputedStyle(rows()[0]).color !== "rgb(0, 0, 255)", "retired row CSS remained");
    click(a, "item");
    click(rows()[0], "once");
    check(calls.once === 2 && calls.item.join(",") === "A,A,A2" && calls.index.join(",") === "0,2,3"
      && calls.settled === 1, "retired row dispatched or inherited resource state");
    const retired = rows()[0];
    map.batch(w => edit(w, array => array.splice(0, 1)));
    map.batch(w => edit(w, array => array.splice(0, 0, row("A2"))));
    click(rows()[0], "once");
    check(!retired.isConnected && calls.once === 3 && errors.length === 0, "reappearance or attachment error");
    const beforeFault = rows(), previousRevision = map.rev;
    const method = native.moveBefore ? "moveBefore" : "insertBefore";
    const place = main[method];
    let attempts = 0;
    main[method] = function (child, before) {
      const placed = place.call(this, child, before);
      if (++attempts === 1) {
        click(beforeFault[0], "item");
        throw Error("fixture fault during resource-bearing placement");
      }
      return placed;
    };
    map.batch(w => edit(w, array => array.move(0, 3)));
    check(attempts > 0 && map.rev === previousRevision + 1 && tree.realization.status === "failed"
      && rows().every((node, index) => node === beforeFault[index]), "native fault did not compensate placement");
    click(beforeFault[0], "item");
    check(calls.item.join(",") === "A,A,A2", "failed or reentrant realization dispatched");
    tree.disposeAttachment();
    check(!sheet.isConnected, "attachment disposal left the authored stylesheet");
    return { native, calls, revision: map.rev, compensated: true };
  } finally {
    tree.disposeAttachment();
    animation.cancel();
    shell.remove();
  }
}
