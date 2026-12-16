// Parsed private trial JSON. The caller supplies accepted document, route and generation.
import {parse_ordered_json_text, emit_ordered_json} from "../../../core/exact-data-codec.js";
import {ordered_projected_object, ordered_projected_array} from "../../../core/ordered-projected-value.js";
import {read_event_argument_plan} from "../../../internal/event-argument-plan.js";
import {read_event_outcomes} from "../../../internal/event-outcome-plan.js";
import {read_interaction_timing} from "../../../internal/event-timing.js";

function check(ok, message) { if (!ok) throw new TypeError("Event term: " + message); }
import {is_element_listener_target, NATIVE_LISTENER_TARGETS as targets} from "../../../internal/native-listener-placement.js";
const legacyLimit = 1152;
const legacyExtendedSize = 7;
const legacyExtendedLimit = legacyLimit + legacyExtendedSize * 6 * 128;
const missing = ["throw", "ignore", "warn"];
const flags = ["capture","once","passive","preventDefault","stopPropagation","stopImmediatePropagation"];
const timingKeys = ["kind", "milliseconds"];
const listenerKeys = ["event","target","capture","once","passive","missingTarget","preventDefault","stopPropagation","stopImmediatePropagation"];
const index = value => Number.isSafeInteger(value) && value >= 0 && !Object.is(value,-0);

function packData(value) {
  if (Object.is(value,-0)) return [2];
  if (Array.isArray(value)) return [0,...value.map(packData)];
  if (value !== null && typeof value === "object") return [1,...value.entries.flatMap(([name,item])=>[name,packData(item)])];
  return value;
}
function unpackData(term, depth, meter) {
  check(depth <= 256 && ++meter.visits <= 131072, "operand budget");
  if (!Array.isArray(term)) {
    check(term===null || ["string","boolean"].includes(typeof term) || (Number.isFinite(term) && !Object.is(term,-0)), "scalar");
    return term;
  }
  if (term[0]===2 && term.length===1) return -0;
  if (term[0]===0) return ordered_projected_array(term.slice(1).map(item=>unpackData(item,depth+1,meter)));
  check(term[0]===1 && term.length%2===1, "object term");
  const entries=[], seen=new Set();
  for(let i=1;i<term.length;i+=2) {
    const key=term[i]; check(typeof key==="string" && !seen.has(key), "object key");
    seen.add(key); entries.push([key,unpackData(term[i+1],depth+1,meter)]);
  }
  return ordered_projected_object(entries);
}
function permutation(record, keys) {
  const actual=Object.keys(record);
  check(actual.length===keys.length && actual.every(k=>keys.includes(k)), "envelope fields");
  return actual.every((key,i)=>keys[i]===key) ? "" : actual.map(key=>keys.indexOf(key)).join("");
}
function restoreOrder(record, code) {
  if(code==="") return record;
  const keys=Object.keys(record);
  check(typeof code==="string" && code.length===keys.length && /^[0-9]+$/.test(code) &&
    new Set(code).size===keys.length && [...code].every(d=>+d<keys.length), "envelope order");
  const reordered=Object.fromEntries([...code].map(d=>[keys[+d],record[keys[+d]]]));
  check(permutation(reordered,keys)===code, "redundant order");
  return reordered;
}
export function encodeEvent(spec, library="page") {
  const {listener,subject}=spec;
  check(subject.library===library, "wrong library");
  const route=spec.kind==="locus"?0:spec.kind==="browser"?1:-1;
  const placement=targets.indexOf(listener.target), absent=missing.indexOf(listener.missingTarget);
  check(route>=0 && placement>=0 && absent>=0 && flags.every(k=>typeof listener[k]==="boolean" || k==="passive" && listener[k]===null), "listener fields");
  const bits=flags.reduce((sum,k,b)=>sum+(Number(listener[k])<<b),0);
  const location=subject.kind==="document"?null:subject.path.map(i=>Object.is(i,-0)?"-":i);
  const options=placement<3 && listener.passive!==null
    ? ((route*3+placement)*3+absent)*64+bits
    : (placement < legacyExtendedSize
      ? legacyLimit+((route*legacyExtendedSize+placement)*3+absent)*128
      : legacyExtendedLimit+(((placement-legacyExtendedSize)*2+route)*3+absent)*128)
      +bits+(listener.passive===null?64:0);
  const term=[spec.id,location,listener.event,options,spec.key];
  const field=["eventArgs","args","payload"].find(k=>Object.hasOwn(spec,k));
  if(field) {
    check(field==="eventArgs" || field===(route?"args":"payload"), "operand destination");
    const value=parse_ordered_json_text(spec[field]);
    if(field==="eventArgs") read_event_argument_plan(listener.event,value);
    term.push([field==="eventArgs"?1:0,packData(value)]);
  }
  const hasTiming=Object.hasOwn(listener,"timing"), hasOutcomes=Object.hasOwn(spec,"eventOutcomes");
  const orders=[permutation(spec,["id","subject","listener","kind","key",...(field?[field]:[]),...(hasOutcomes?["eventOutcomes"]:[])]),
    permutation(subject,["library",location===null?"kind":"path"]),
    permutation(listener,hasTiming?[...listenerKeys,"timing"]:listenerKeys)];
  const hasOrders=orders.some(Boolean);
  if (hasOrders || hasTiming || hasOutcomes) {
    if (!field) term.push(null);
    term.push(hasOrders?orders:null);
  }
  if (hasTiming) {
    const timing=read_interaction_timing(listener.timing);
    const policy=[timing.kind==="debounce"?0:1,timing.milliseconds];
    const order=permutation(listener.timing,timingKeys);
    if (order!=="") policy.push(order);
    term.push(policy);
  }
  if (hasOutcomes) {
    check(route===1, "outcome destination");
    const value = parse_ordered_json_text(spec.eventOutcomes);
    read_event_outcomes(value, "browser");
    if (!hasTiming) term.push(null);
    term.push(packData(value));
  }
  return term;
}
export function decodeEvent(term, library="page") {
  check(Array.isArray(term) && term.length>=5 && term.length<=9, "arity");
  const [id,location,event,options,key,operand,orders,policy,outcomeTerm]=term;
  check([id,event,key,library].every(s=>typeof s==="string") && index(options), "header");
  const extended=options>=legacyLimit, added=options>=legacyExtendedLimit;
  const packed=added?options-legacyExtendedLimit:extended?options-legacyLimit:options;
  const size=extended?legacyExtendedSize:3, fields=Math.floor(packed/(extended?128:64));
  const group=Math.floor(fields/3);
  const placement=added?legacyExtendedSize+Math.floor(group/2):group%size, target=targets[placement];
  const defaultPassive=extended && Boolean(packed&64);
  check((added ? target!==undefined : fields<size*6) && (!extended || placement>=3 || defaultPassive)
    && (!defaultPassive || !(packed&4)), "listener options");
  const kind=(added?group%2:Math.floor(group/size))?"browser":"locus";
  const values={event,target,missingTarget:missing[fields%3],
    ...Object.fromEntries(flags.map((name,b)=>[name,name==="passive" && defaultPassive?null:Boolean((packed>>b)&1)]))};
  const listener=Object.fromEntries(listenerKeys.map(k=>[k,values[k]]));
  if (term.length===8 || (term.length===9 && policy!==null)) {
    check(Array.isArray(policy) && (policy.length===2 || (policy.length===3 && policy[2]==="10"))
      && (policy[0]===0 || policy[0]===1), "timing term");
    const timing={kind:policy[0]===0?"debounce":"throttle",milliseconds:policy[1]};
    read_interaction_timing(timing);
    listener.timing=policy.length===2?timing:restoreOrder(timing,policy[2]);
  }
  check(location===null ? !is_element_listener_target(target) : Array.isArray(location) && location.every(i=>i==="-"||index(i)), "subject");
  const subject=location===null?{library,kind:"document"}:{library,path:location.map(i=>i==="-"?-0:i)};
  const spec={id,subject,listener,kind,key};
  if(term.length>5 && operand!==null) {
    check(Array.isArray(operand) && operand.length===2 && [0,1].includes(operand[0]), "operand");
    const value=unpackData(operand[1],0,{visits:0});
    if(operand[0]===1) read_event_argument_plan(event,value);
    spec[operand[0]===1?"eventArgs":kind==="locus"?"payload":"args"]=emit_ordered_json(value);
  }
  check(term.length!==6 || operand!==null, "redundant operand");
  if (term.length===9) {
    check(kind==="browser", "outcome destination");
    const outcome = unpackData(outcomeTerm,0,{visits:0});
    read_event_outcomes(outcome, "browser");
    spec.eventOutcomes = emit_ordered_json(outcome);
  }
  if(term.length===7 || (term.length>=8 && orders!==null)) {
    check(Array.isArray(orders) && orders.length===3 && orders.some(Boolean), "orders");
    spec.subject=restoreOrder(subject,orders[1]); spec.listener=restoreOrder(listener,orders[2]);
    return restoreOrder(spec,orders[0]);
  }
  return spec;
}
export function encodeEventEdits(automaticRecords, projectedSpecs, library="page") {
  const working=automaticRecords.map(r=>encodeEvent(r.spec,library)), final=projectedSpecs.map(s=>encodeEvent(s,library));
  const ids=new Set(final.map(t=>t[0])); check(ids.size===final.length, "duplicate final id");
  const edits=[];
  for(let i=working.length-1;i>=0;i--) if(!ids.has(working[i][0])) {
    edits.push([0,working[i][0]]); working.splice(i,1);
  }
  for(let i=0;i<final.length;i++) {
    const term=final[i], pos=working.findIndex(t=>t[0]===term[0]);
    if(pos===-1) { edits.push([1,i,term]); working.splice(i,0,term); continue; }
    if(pos!==i) { edits.push([3,term[0],i]); working.splice(i,0,working.splice(pos,1)[0]); }
    if(JSON.stringify(working[i])!==JSON.stringify(term)) { edits.push([2,term]); working[i]=term; }
  }
  return edits;
}
export function decodeEventEdits(operations, library="page") {
  check(Array.isArray(operations), "operations");
  return operations.map(op=>{
    check(Array.isArray(op), "instruction");
    if(op.length===2 && op[0]===0 && typeof op[1]==="string") return ["remove",op[1]];
    if(op.length===3 && op[0]===1 && index(op[1])) return ["add",op[1],decodeEvent(op[2],library)];
    if(op.length===2 && op[0]===2) { const spec=decodeEvent(op[1],library); return ["set",spec.id,spec]; }
    if(op.length===3 && op[0]===3 && typeof op[1]==="string" && index(op[2])) return ["move",op[1],op[2]];
    throw new TypeError("Event term: instruction fields");
  });
}
