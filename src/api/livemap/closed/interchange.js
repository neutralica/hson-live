// Canonical framing and portable Document resources for closed reception.
import {sha256_sync} from "../../../core/sha256-sync.js";
import {scoped_disposable_subject_label as label} from "../livemap.document.scoped-quad-codec.js";
import {remap_portable_document_css_identities as relabel} from "../../../internal/css/css-identity-translation.js";
import {packTerm} from "./document-term.js";
import {encodeEvent} from "./event-terms.js";
const utf8=new TextEncoder();
export const byteLength=text=>utf8.encode(text).length;
export function check(ok,why){if(!ok) throw new TypeError(why);}
export function tuple(v,n){check(Array.isArray(v)&&v.length===n,"tuple arity");return v;}
export function safeOrdinal(v){return Number.isSafeInteger(v)&&v>=0&&!Object.is(v,-0);}
export function digest(value,work){
  const payload=JSON.stringify(value);
  if(work){work.hashes=(work.hashes??0)+1;work.hashInputBytes=(work.hashInputBytes??0)+byteLength(payload);}
  return sha256_sync(payload);
}
export function position(grant,opening,profile="compact"){
  // Authenticated feed supplies this immutable context independently on both ends.
  return digest(["P14C/binding/1",grant.logicalMapId,grant.incarnationId,grant.registryDigest,grant.projectionDigest,
    grant.document,grant.schemaDigest,grant.disclose,grant.allowed??null,grant.mixed??false,opening.id,opening.sequence,profile,
    ...(grant.standingExecution === undefined ? [] : [grant.standingExecution]),
    ...(grant.documentRoles === undefined ? [] : [grant.documentRoles]),
    ...(grant.partExecution === undefined ? [] : [["partExecution", grant.partExecution]]),
    ...(grant.queryLayout === undefined ? [] : [["queryLayout", grant.queryLayout]]),
    ...(grant.queryInputs === undefined ? [] : [["queryInputs", grant.queryInputs]]),
    ...(grant.eventPlacements === undefined ? [] : [["eventPlacements", grant.eventPlacements]]),
    ...(grant.eventInformation === false ? [["eventInformation", false]] : []),
    ...(grant.eventContinuity === true ? [["eventContinuity", true]] : [])]);
}
export function parseFrame(text,maxBytes){
  check(typeof text==="string" && text.length<=maxBytes && byteLength(text)<=maxBytes,"transport byte budget");
  let depth=0,quoted=false,escaped=false;
  for(const c of text){
    if(quoted){if(escaped) escaped=false;else if(c==="\\") escaped=true;else if(c==='"') quoted=false;}
    else if(c==='"') quoted=true;
    else if(c==="["||c==="{"){check(++depth<=1024,"transport depth budget");}
    else if(c==="]"||c==="}") depth--;
  }
  const value=JSON.parse(text);
  // Also rejects duplicate keys, nonfinite numbers, raw negative zero and alternate spellings.
  check(JSON.stringify(value)===text,"noncanonical JSON");return value;
}
function packBinding(b){return [b.name,b.kind==="part"?1:0,b.path];}
function unpackBinding(t){
  const [name,part,path]=tuple(t,3);check(part===0||part===1,"binding kind");
  return {name,kind:part?"part":"element",path};
}
export function resources(doc){
  if(!doc.scopes) return [0,doc.subjects??[],doc.css];
  const {document,occurrences,subjects}=doc.scopes;
  const css=relabel(doc.css,new Map(subjects.map((s,i)=>[s.name,label(i)])));
  return [1,document.map(packBinding),occurrences.map(o=>[o.root,o.bindings.map(packBinding)]),
    subjects.map(s=>s.path),css];
}
function prefix(a,b){return a.length<b.length&&a.every((n,i)=>b[i]===n);}
export function readResources(r){
  if(r[0]===0){const [,subjects,css]=tuple(r,3);check(Array.isArray(subjects)&&css!==null&&typeof css==="object"&&!Array.isArray(css),"flat resources");return {subjects,css};}
  const [kind,doc,rows,paths,css]=tuple(r,5);check(kind===1 && css!==null && typeof css==="object" && !Array.isArray(css),"scoped resources");
  const stack=[];
  const occurrences=rows.map(t=>{
    const [root,bindings]=tuple(t,2);
    while(stack.length && !prefix(stack.at(-1),root))stack.pop();
    const parent=stack.at(-1)??null;stack.push(root);
    return {root,parent,bindings:bindings.map(unpackBinding)};
  });
  return {scopes:{document:doc.map(unpackBinding),occurrences,subjects:paths.map((path,i)=>({path,name:label(i),disposition:"disposable"}))},css};
}
export function packState(doc, specs, library, metrics, encodeRoot = packTerm) {
  return [encodeRoot(doc.root, metrics), resources(doc), specs.map(spec => encodeEvent(spec, library))];
}
export function packedStateSeal(packed, metrics) {
  return digest(["P14C/state/1", ...packed], metrics);
}
export function commitment(doc, events, library, metrics, encodeRoot) {
  return packedStateSeal(packState(doc, events.records.map(record => record.spec), library, metrics, encodeRoot), metrics);
}
