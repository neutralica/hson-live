// Bounded P14-C Schema transport. The public decoder receives private JSON-parsed
// tuples inside the already byte-bounded outer message, never caller objects.
import {is_ordered_projected_object, ordered_projected_array, ordered_projected_object} from "../../../core/ordered-projected-value.js";
import {CANONICAL_CAPABILITY_KEYS, CANONICAL_SCHEMA_FORMAT, CANONICAL_SCHEMA_FORMAT_LIMITS} from "../../../internal/canonical-schema/graph.js";
import {verify_canonical_schema_graph} from "../../../internal/canonical-schema/verify.js";

export class SchemaTermLimit extends TypeError {}

function requireThat(value,message) { if (!value) throw new TypeError("Schema term: "+message); }
const shapes = [
  ["projected-any"],["projected-string"],["projected-number"],["projected-boolean"],["projected-null"],
  ["projected-literal","values"],["projected-object","exact","properties","additional?"],
  ["projected-array","item?"],["projected-tuple","items"],["projected-record","value"],
  ["projected-union","choices"],["projected-optional","base"],["projected-nullable","base"],
  ["projected-ref","target"],["projected-refinement","base","rule","label?"],
  ["document-any-item"],["document-text"],["document-element","content","tag?","attrs?"],
  ["document-item-union","choices"],["document-broad-content"],["document-sequence","items"],
  ["document-repeat","item","count?"],["document-content-union","choices"],["document-root","content"],
  ["document-attrs","exact","properties"],
];
const refinements = [
  ["number-lower-bound","value","inclusive"],["number-upper-bound","value","inclusive"],
  ["integer"],["string-length","minimum?","maximum?"],["string-pattern","dialect","mode","pattern"],
  ["string-repertoire","repertoire"],["collection-length","minimum?","maximum?"],
  ["array-unique"],["array-unique-by-cases","by","cases"],
];
const docFields=["description","sourceLocation","authoringProvenance","generatedFrom","typescriptOrigin"];
const identity=x=>x;
function trim(a) { while (a.length && a[a.length-1]===null) a.pop(); return a; }
function encodeSlots(fields,obj,convert=identity) {
  return trim(fields.map(spec=>{
    const name=spec.replace(/\?$/,"");
    if (Object.hasOwn(obj,name)) return convert(obj[name],name);
    requireThat(spec.endsWith("?"),"missing "+name);
    return null;
  }));
}
function decodeSlots(fields,slots,convert=identity) {
  requireThat(Array.isArray(slots) && slots.length<=fields.length && slots.at(-1)!==null,"slot count or trailing null");
  const obj={};
  fields.forEach((spec,i)=>{
    const name=spec.replace(/\?$/,""),slot=slots[i];
    if (slot===null || slot===undefined) {requireThat(spec.endsWith("?"),"missing "+name);return;}
    obj[name]=convert(slot,name);
  });
  return obj;
}
function encodeRecord(table,record,convert) {
  const index=table.findIndex(([kind])=>kind===record.kind);
  requireThat(index>=0,"unknown instruction");
  return [index,...encodeSlots(table[index].slice(1),record,(v,f)=>convert(v,f,record.kind))];
}
function decodeRecord(table,term,convert) {
  requireThat(Array.isArray(term) && Number.isInteger(term[0]) && term[0]>=0 && term[0]<table.length,"opcode");
  const [kind,...fields]=table[term[0]];
  return {kind,...decodeSlots(fields,term.slice(1),(v,f)=>convert(v,f,kind))};
}
function scalarOut(x) {return Object.is(x,-0)?[0]:x;}
function scalarIn(x) {
  if (Array.isArray(x)) {requireThat(x.length===1 && x[0]===0,"scalar escape");return -0;}
  return x;
}
function valueOut(x) {
  if (Array.isArray(x)) return [1,...x.map(valueOut)];
  if (is_ordered_projected_object(x)) return [2,...x.entries.map(([k,v])=>[k,valueOut(v)])];
  return scalarOut(x);
}
function pair(p) {requireThat(Array.isArray(p) && p.length===2,"pair");return p;}
function valueIn(x) {
  if (!Array.isArray(x) || x[0]===0) return scalarIn(x);
  if (x[0]===1) return ordered_projected_array(x.slice(1).map(valueIn));
  requireThat(x[0]===2,"typed literal");
  return ordered_projected_object(x.slice(1).map(p=>{const [k,v]=pair(p);return [k,valueIn(v)];}));
}
function mapCaseNumbers(v,map) {
  return v.map(row=>{const [k,keys]=pair(row);return [map(k),keys.map(map)];});
}
function encField(v,f,k) {
  if (f==="values") return v.map(valueOut);
  if (f==="rule") return encodeRecord(refinements,v,encField);
  if (f==="cases") return mapCaseNumbers(v,scalarOut);
  if (k==="document-attrs" && f==="properties") return v.map(p=>p.flag?[p.name,p.optional]:[p.name,p.optional,p.value]);
  return scalarOut(v);
}
function decField(v,f,k) {
  if (f==="values") return v.map(valueIn);
  if (f==="rule") return decodeRecord(refinements,v,decField);
  if (f==="cases") return mapCaseNumbers(v,scalarIn);
  if (k==="document-attrs" && f==="properties") return v.map(p=>{
    requireThat(Array.isArray(p) && (p.length===2 || p.length===3),"attribute declaration");
    return {name:p[0],optional:p[1],flag:p.length===2,...(p.length===3&&{value:p[2]})};
  });
  if ((f==="value" && k.startsWith("number-")) || ["count","minimum","maximum"].includes(f)) return scalarIn(v);
  return v;
}
const opt=names=>names.map(k=>k+"?");
export function encodeProgram(graph) {
  return trim([
    encodeSlots(opt(CANONICAL_CAPABILITY_KEYS),graph.capabilities),
    graph.nodes.map(node=>encodeRecord(shapes,node,encField)),
    graph.semanticDiagnosticMetadata?.labels??null,
    graph.documentationMetadata===undefined?null:encodeSlots(opt(docFields),graph.documentationMetadata),
  ]);
}
function bounded(term,depth,charge) {
  if (depth > 512 || ++charge.slots > 500000) throw new SchemaTermLimit("Schema term: input nesting or slot budget");
  if (Array.isArray(term)) {
    for (const value of term) bounded(value,depth+1,charge);
  } else requireThat(term===null || typeof term==="string" || typeof term==="boolean" || (typeof term==="number" && Number.isFinite(term) && !Object.is(term,-0)),"unexpected JSON scalar");
}
export function checkProgramBudget(term) {
  requireThat(Array.isArray(term) && term.length>=2 && term.length<=4 && term.at(-1)!==null,"graph fields");
  requireThat(Array.isArray(term[1]),"graph size");
  if (term[1].length > CANONICAL_SCHEMA_FORMAT_LIMITS.maxGraphNodes) throw new SchemaTermLimit("Schema term: graph size");
  bounded(term,0,{slots:0});
}
export function decodeProgram(term) {
  checkProgramBudget(term);
  const candidate={format:CANONICAL_SCHEMA_FORMAT,capabilities:decodeSlots(opt(CANONICAL_CAPABILITY_KEYS),term[0]),
    nodes:term[1].map(row=>decodeRecord(shapes,row,decField))};
  if (term[2]!=null) candidate.semanticDiagnosticMetadata={labels:term[2]};
  if (term[3]!==undefined) candidate.documentationMetadata=decodeSlots(opt(docFields),term[3]);
  const result=verify_canonical_schema_graph(candidate);
  requireThat(result.ok,result.issues?.[0]?.message);
  return result.graph;
}
