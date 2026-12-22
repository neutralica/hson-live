import { changes_equal_document_subjects } from "../livemap.document.lineage.js";
import { prepareSharedGraph as prepareGraph } from "./shared-graph.js";
import { scalarExactByteDelta } from "./document-charge.js";
import { capture_parsed_hson_graph } from "../../../internal/exact-node-qualification.js";
// Bounded successor verifier. The enclosing recipient owns cut/sequence/generation and publication.
// Resource reconciliation and sparse issuance extend the retained P14-B verifier.
import {createMetrics, requireFact as check} from "./verifier-core.js";
import {inducedFlat,movedFlatSubjects} from "./document-flat.js";
import {tuple,unpackOperation,unpackTerm} from "./document-term.js";
export {packTerm,unpackTerm} from "./document-term.js";

import {decode_portable_document_stylesheet} from "../../../internal/css/portable-document-stylesheet.js";
import { HOSTED_MAX_SNAPSHOT_BYTES, HOSTED_MAX_OPERATIONS } from "../livemap.hosted.js";
import { HOSTED_MAX_DOCUMENT_UPDATE_BYTES } from "../livemap.hosted-limits.internal.js";
import { STR_TAG } from "../../../core/constants.js";
import { assert_document_special_tags } from "../../../core/document-special-tags.js";
import { assert_invariants } from "../../../core/assert-invariants.js";
import { canonical_hson_graph_equal } from "../../../core/canonical-hson-equal.js";
import { is_persisted_quid,mint_hson_node_quid } from "../../../core/hson-node-quid.js";
import { LIVEMAP_QUID_MINT_RETRY_LIMIT } from "../livemap.quid-allocation.js";
import { has_part_connector } from "../livemap.document.construction-markers.js";
import { qualify_livemap_document, seal_livemap_graph } from "../livemap.node-admission.js";
import { assert_complete_document } from "../../../internal/complete-document-validation.js";
import { canonical_flat_correspondence } from "../livemap.document.flat-effects.js";
import { compare_document_paths, document_path_is_prefix } from "../livemap.document.path.js";
import { scoped_disposable_subject_label } from "../livemap.document.scoped-quad-codec.js";
import { qualify_document_scoped_companions } from "../livemap.document.scoped-portable.js";
import { map_scoped_css_operation } from "../livemap.document.scoped-css.js";
import { document_css_subject_identities, remap_portable_document_css_identities } from "../../../internal/css/css-identity-translation.js";
import { apply_portable_document_css_op, assert_subject_free_portable_css_operation } from "../../../internal/css/portable-document-operations.js";
import { empty_portable_document_stylesheet, render_portable_document_stylesheet_carriers } from "../../../internal/css/portable-document-stylesheet.js";
import { merge_part_stylesheets, retire_part_styles_by_owner } from "../../../internal/css/part-stylesheet.js";

import { encode_closed_exact_hson_value } from "../livemap.document.view-state-codec.js";
const key=JSON.stringify;
const byteLength=text=>new TextEncoder().encode(text).length;
function exactBudget(value,metrics,maxPayloadBytes,root=false) {
  const length=byteLength(encode_closed_exact_hson_value(value,{maxPayloadBytes}));
  metrics.exactRootBytes=(metrics.exactRootBytes??0)+length;
  if (root) {
    metrics.fullRootAccounting=(metrics.fullRootAccounting??0)+1;
    metrics.fullRootAccountingBytes=(metrics.fullRootAccountingBytes??0)+length;
  }
  return length;
}

const equal=(a,b)=>key(a)===key(b);
const sortNames=entries=>[...entries].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
// A charge belongs to this accepted Document version. Uncharged versions
// remain qualified, and a fresh cut earns its own full charge.
const qualified=new WeakMap();
function acceptVersion(state,bytes) {
  Object.freeze(state);
  qualified.set(state,bytes);
  return state;
}
export function createDocumentMetrics(){return {...createMetrics(),encodedNodeTerms:0,decodedNodeTerms:0,
  derivedOccurrenceRetirements:0,derivedBindingRemovals:0,exactRootBytes:0,
  fullRootAccounting:0,fullRootAccountingBytes:0,incrementalRootAccounting:0};}
function complete(state,validate,m) {
  m.completeChecks++;
  check(!has_part_connector(state.root),"canonical Document contains construction material");
  assert_complete_document(state.root,render_portable_document_stylesheet_carriers(state.css));
  if(validate){m.schemaChecks++; validate(state.root);}
}
function demands(state) {
  const s = state.scopes;
  return s ? [...s.document.map(e=>e.path), ...s.occurrences.flatMap(o=>[o.root,...o.bindings.map(e=>e.path)]),
    ...s.subjects.map(e=>e.path)] : state.subjects.map(e=>e.path);
}
function registerDemands(state,foreign,options,m,source) {
  for (const path of demands(state)) {
    m.demandVisits++;
    const coordinate = key(path);
    if (state.ids.has(coordinate)) continue;
    let id;
    for (let attempt=0; attempt<LIVEMAP_QUID_MINT_RETRY_LIMIT; attempt++) {
      m.mintAttempts++;
      const value = (options.issue ?? mint_hson_node_quid)();
      if (is_persisted_quid(value) && !state.ledger.has(value) && !foreign.has(value)
        && !options.unavailable?.(value)) {id=value;break;}
    }
    check(id !== undefined,"unavailable local identity");
    if (source && state.ledger === source.ledger) {
      m.copiedLedgerEntries+=state.ledger.size; state.ledger=new Set(state.ledger);
    }
    if (source && state.ids === source.ids) {
      m.copiedIdentityEntries+=state.ids.size; state.ids=new Map(state.ids);
    }
    state.ledger.add(id); state.ids.set(coordinate,id); m.issued++;
  }
}
export function acceptPackedDocument(material, validateFinal, options={}) {
  const decodeValue = options.decodeValue ?? unpackTerm;
  const decoded = decodeValue(material.term, options.metrics, options.limits);
  // The compact reader constructs private storage. An alternate reader's
  // result must be detached even if its outer node is already frozen.
  const root = seal_livemap_graph(decodeValue === unpackTerm ? decoded
    : capture_parsed_hson_graph(decoded,"Closed Document cut",false));
  qualify_livemap_document(root,'Closed Document cut');
  const m=options.metrics??createDocumentMetrics();
  assert_invariants(root);
  assert_document_special_tags(root);
  const css = decode_portable_document_stylesheet(material.css ?? empty_portable_document_stylesheet());
  check(!(material.scopes && material.subjects?.length),"mixed flat/scoped");
  const publicState = material.scopes ? qualify_document_scoped_companions(root,material.scopes,css) :
    {root,...canonical_flat_correspondence(root,css,material.subjects)};
  // A replacement cut may end occurrence continuity. Its runtime cannot
  // issue an identity that an earlier accepted cut already issued.
  const state = { ...publicState, ids: new Map(), ledger: new Set(options.issued), occurrenceLives: new Map(),
    identityEpoch: Object.freeze({}), validateFinal };
  complete(state,validateFinal,m);
  const bytes=exactBudget(state.root,m,options.exactBudget??HOSTED_MAX_SNAPSHOT_BYTES,true);
  const labels = [...(state.scopes?.subjects ?? state.subjects),...(material.scopes?.subjects??material.subjects??[])];
  registerDemands(state,new Set(labels.filter(s=>s.disposition === "disposable").map(s=>s.name.slice(1))),
    options,m);
  for (const occurrence of state.scopes?.occurrences ?? []) state.occurrenceLives.set(key(occurrence.root),Symbol());
  return acceptVersion(state,bytes);
}

function relabel(contributions) {
  const paths = new Map();
  for (const c of contributions) for (const s of c.subjects) paths.set(key(s.path),s.path);
  const subjects = [...paths.values()].sort(compare_document_paths).map((path,index) => ({
    path,name:scoped_disposable_subject_label(index),disposition:"disposable"
  }));
  const names = new Map(subjects.map(s=>[key(s.path),s.name]));
  return {subjects, remap: c => remap_portable_document_css_identities(c.css,
    new Map(c.subjects.map(s=>[s.name,names.get(key(s.path))])))};
}

function scopedCss(state,op,effect) {
  const {root,scopes} = state;
  check([effect.created,effect.added,effect.retired??[],effect.removed??[]].every(a=>a.length===0),"CSS changed graph bindings");
  for (const style of effect.styles) qualify_document_scoped_companions(root,{...scopes,subjects:style.subjects},style.css);
  const before = {css:state.css,subjects:scopes.subjects};
  const {subjects,remap} = relabel([before,...effect.styles]);
  let index = 0;
  const translated = map_scoped_css_operation(op,css => {
    const style = effect.styles[index++]; check(style && equal(style.css,css),"mismatched style contribution");
    return remap(style);
  });
  check(index===effect.styles.length,"extra CSS contribution");
  const stylesheet = apply_portable_document_css_op(remap(before),translated);
  const demanded = new Set(document_css_subject_identities(stylesheet,"inbound"));
  return qualify_document_scoped_companions(root,{...scopes,subjects:subjects.filter(s=>demanded.has(s.name))},stylesheet);
}

function scopedGraph(state, step, effect, scalarOnly, m) {
  const {scopes} = state, {mapPath,operation:op,root} = step;
  if (scalarOnly || op.op.endsWith("-attr") || op.op==="replace-attrs") {
    check([effect.added,effect.created,effect.styles,effect.retired??[],effect.removed??[]].every(a=>a.length===0),
      "nonstructural operation supplied resource changes");
    return {root,scopes,css:state.css,occurrenceLives:state.occurrenceLives};
  }
  const moveRoot = path => mapPath(path,false,false);
  const dead = scopes.occurrences.filter(o => moveRoot(o.root) === undefined);
  m.derivedOccurrenceRetirements += dead.length;
  if(effect.retired)check(equal(dead,effect.retired),"false occurrence retirement");
  const removed=[];
  const deadRoots = new Set(dead.map(o=>key(o.root)));
  const retained = (entries,owner) => entries.flatMap(binding => {
    const path = mapPath(binding.path);
    if (!path || binding.kind === "part" && deadRoots.has(key(binding.path))) {
      m.derivedBindingRemovals++; if(effect.removed) removed.push({owner,binding}); return [];
    }
    return [{...binding,path}];
  });
  const additions = owner => effect.added.filter(a=>equal(a.owner,owner)).map(a=>a.binding);
  const document = sortNames([...retained(scopes.document,null),...additions(null)]);
  const occurrenceLives = new Map();
  const occurrences = scopes.occurrences.filter(o=>!deadRoots.has(key(o.root))).map(o=>{
    const path = moveRoot(o.root);
    occurrenceLives.set(key(path),state.occurrenceLives.get(key(o.root)));
    return {root:path,parent:o.parent===null ? null : moveRoot(o.parent),bindings:
      sortNames([...retained(o.bindings,o.root),...additions(path)])};
  });
  if(effect.removed)check(equal(removed,effect.removed),"false binding retirement");
  check(effect.added.every(a=>a.owner===null || occurrenceLives.has(key(a.owner))),"added binding outside surviving owner");
  const incoming = op.op==="replace-root" ? [] : ["insert-content","replace-content"].includes(op.op) ?
    [...op.target.path,op.index] : undefined;
  for (const path of [...effect.created.map(o=>o.root),...effect.added.map(a=>a.binding.path)]) {
    check(incoming && document_path_is_prefix(incoming,path),"addition outside incoming material");
  }
  const freshRoots = new Set(effect.created.map(o=>key(o.root)));
  for (const o of effect.created) { occurrences.push(o); occurrenceLives.set(key(o.root),Symbol()); }
  occurrences.sort((a,b)=>compare_document_paths(a.root,b.root));
  const nextScopes = {document,occurrences,subjects:[]};
  const surviving = scopes.subjects.filter(s=>!deadRoots.has(key(s.path)) && mapPath(s.path));
  const active = new Set(surviving.map(s=>s.name));
  const css = retire_part_styles_by_owner(state.css,name=>active.has(name));
  const needed = new Set(document_css_subject_identities(css,"inbound"));
  const oldSubjects = scopes.subjects.filter(s=>needed.has(s.name)).map(s=>{
    const path = mapPath(s.path); check(path,"retired stylesheet subject"); return {...s,path};
  });
  for (const style of effect.styles) {
    qualify_document_scoped_companions(root,{...nextScopes,subjects:style.subjects},style.css);
    const owners = new Set(style.subjects.filter(s=>freshRoots.has(key(s.path))).map(s=>s.name));
    check(style.css.entries.every(e=>e.owner && owners.has(e.owner.name)),"new style outside created lifetime");
  }
  const contributions = [{css,subjects:oldSubjects},...effect.styles];
  const {subjects,remap} = relabel(contributions);
  return {...qualify_document_scoped_companions(root,{...nextScopes,subjects},merge_part_stylesheets(contributions.map(remap))),occurrenceLives};
}

function graphCandidate(state,op,m) {
  const step = prepareGraph(state.root,op,m);
  const scalarOnly = op.op==="replace-content" && step.owners[0].before.$_tag === STR_TAG &&
    op.index===0 && typeof op.replacement==="string";
  if (!scalarOnly) {
    if (op.op === "replace-root") {
      m.completeChecks++;
      assert_complete_document(step.root);
      qualify_livemap_document(seal_livemap_graph(step.root), "Closed Document replacement");
      assert_invariants(step.root);
    }
    // The shared LiveMap planner has already sealed and checked an ordinary
    // graph operation. Document special tags still need their own checks.
    m.structuralChecks++;
    assert_document_special_tags(step.root);
  } else if (step.owners[1]?.before.$_tag.toLowerCase()==="style") {
    check(op.replacement.length>0,"empty style leaf");
  }
  if (!scalarOnly && !op.op.endsWith("-attr") && op.op!=="replace-attrs") {
    const ids = new Map();
    for (const [coord,id] of state.ids) {
      m.identityVisits++;
      const path = step.mapPath(JSON.parse(coord));
      if (path) {
        check(!ids.has(key(path)),"local identity destination collision");
        ids.set(key(path),id);
      }
    }
    state.ids = ids;
  }
  return {step,scalarOnly};
}

export function decodePackedScoped(wire,m,limits,decodeValue) {
  tuple(wire,1,4);const op=unpackOperation(wire[0],m,limits,decodeValue);
  const created=wire[1]??[], added=wire[2]??[], inputStyles=wire[3]??[];
  if(wire.length===4){tuple(wire[1]);tuple(wire[2]);tuple(wire[3]);check(created.length || added.length || inputStyles.length,'redundant resource record');}
  for(const entry of added) check(entry && Object.keys(entry).length===2 && Object.hasOwn(entry,'owner') && Object.hasOwn(entry,'binding'),'unexpected addition');
  const style=(css,paths)=>({css:decode_portable_document_stylesheet(css),subjects:tuple(paths).map((path,i)=>({path,name:scoped_disposable_subject_label(i),disposition:'disposable'}))});
  const styles=[];
  if(op.domain==='css') {
    map_scoped_css_operation(op,css=>{styles.push(style(css,inputStyles[styles.length]));return css;});
    check(styles.length===inputStyles.length,'extra CSS correspondence');
  } else for(const item of inputStyles){ tuple(item,2);styles.push(style(...item)); }
  return {op,effect:{created,added,styles}};
}

function promote(candidate) {
  // The first scoped write starts from the surviving flat bindings and CSS.
  const demanded = new Set(document_css_subject_identities(candidate.css,"inbound"));
  const document = sortNames(candidate.subjects.filter(s=>s.disposition!=="disposable")
    .map(({name,path})=>({name,kind:"element",path})));
  const table = candidate.subjects.filter(s=>demanded.has(s.name)).sort((a,b)=>compare_document_paths(a.path,b.path));
  const subjects = table.map(({path},i)=>({name:scoped_disposable_subject_label(i),path,disposition:"disposable"}));
  const names = new Map(table.map((s,i)=>[s.name,subjects[i].name]));
  const css = remap_portable_document_css_identities(candidate.css,names);
  Object.assign(candidate,qualify_document_scoped_companions(candidate.root,{document,occurrences:[],subjects},css));
  delete candidate.subjects;
}

function applyFlat(candidate,record,steps,options,base,m) {
  check(!candidate.scopes,"flat operation cannot downgrade scoped provenance");
  const previous=candidate.subjects, source={root:candidate.root,css:candidate.css,subjects:previous};
  const start=steps.length;
  for(const op of record.operations){
    check(op.domain==="graph" && op.op!=="replace-root","unscoped replace-root has no pinned graph planner");
    const incoming=op.op==="replace-content"?op.replacement:op.op==="replace-root"?op.root:op.content;
    check(!incoming?.$_tag || !has_part_connector(incoming),"unresolved construction material");
    const priorIds=candidate.ids, {step}=graphCandidate(candidate,op,m);
    const moved=priorIds.size!==candidate.ids.size || [...priorIds].some(([p,q])=>candidate.ids.get(p)!==q);
    check(moved || !canonical_hson_graph_equal(step.owners[0].before,step.owners[0].after) || changes_equal_document_subjects(candidate.root,step.operation),"unaccepted flat no-op");
    candidate.root=step.root; steps.push(step);
  }
  const changes=steps.slice(start);
  const authored=movedFlatSubjects(previous.filter(s=>s.disposition!=="disposable"),changes);
  const next=record.subjects===undefined?inducedFlat(source,candidate.root,changes):
    canonical_flat_correspondence(candidate.root,decode_portable_document_stylesheet(record.css),record.subjects);
  if(record.subjects!==undefined)check(equal(next,{css:record.css,subjects:record.subjects}),"invalid explicit flat correspondence");
  check(equal(sortNames(authored),next.subjects.filter(s=>s.disposition!=="disposable")),"reassigned authored subject");
  if(!record.operations.length)check(!equal(next.css,candidate.css)||!equal(next.subjects,previous),"empty flat update");
  Object.assign(candidate,next);
  registerDemands(candidate,new Set(next.subjects.filter(s=>s.disposition==="disposable").map(s=>s.name.slice(1))),options,m,base);
}

// Gateways supply admitted operations, never a precomputed successor. Each graph
// step is performed once; its occurrence mapping is reused by Events and native.
export function prepareDecodedDocument(before,records,options={}) {
  check(qualified.has(before),"unaccepted Document predecessor");
  check(Array.isArray(records) && records.length && records.length<=HOSTED_MAX_OPERATIONS,"record budget");
  check(!options.validateFinal || options.validateFinal===before.validateFinal,"Schema binding changed");
  const m=options.metrics??createDocumentMetrics(), steps=[],candidate={...before};
  const foreign=new Set(records.flatMap(r=>(r.effect?.styles??[]).flatMap(s=>s.subjects.map(v=>v.name.slice(1)))));
  const limit=options.exactBudget??HOSTED_MAX_DOCUMENT_UPDATE_BYTES;
  let chargedRoot=before.root, bytes=qualified.get(before), incremental=false;
  let scopedOrdinal=0, changed=false;
  for(const [index,r] of records.entries()) {
    if(r.type==="scoped" && !candidate.scopes)promote(candidate);
    if(r.type!=="plain" && options.finalRootBudget && (index===0 || records[index-1].type==="plain")){
      // Reuse only the size of an independently verified unchanged root. A
      // plain predecessor may have changed since the last charged root.
      if (chargedRoot!==candidate.root || bytes===undefined) {
        bytes=exactBudget(candidate.root,m,limit,true);
        chargedRoot=candidate.root;
        incremental=false;
      }
      check(bytes<=limit,"predecessor exact root budget");
    }
    const start=steps.length;
    options.checkBefore?.(Object.freeze({...candidate}),r,index);
    if(r.type==="flat") {
      check(records.length===1,"flat effect requires one Document record");
      applyFlat(candidate,r,steps,options,before,m);changed=true;
    } else if(r.type==="plain"){
      check(!candidate.scopes,"unscoped operation on scoped Document");
      const op=r.op;
      check(op.op!=="replace-root","unscoped replace-root has no pinned graph planner");
      if(op.domain==="css"){
        assert_subject_free_portable_css_operation(op);
        const css=apply_portable_document_css_op(candidate.css,op);
        if(!equal(css,candidate.css)){candidate.css=css;changed=true;}
      } else {
        const incoming=op.op==="replace-content"?op.replacement:op.op==="replace-root"?op.root:op.content;
        check(!incoming?.$_tag || !has_part_connector(incoming),"unresolved plain operand");
        const ids=candidate.ids,{step}=graphCandidate(candidate,op,m);
        const moved=ids!==candidate.ids && (ids.size!==candidate.ids.size ||
          [...ids].some(([path,id])=>candidate.ids.get(path)!==id));
        if(!moved && canonical_hson_graph_equal(step.owners[0].before,step.owners[0].after)
          && !changes_equal_document_subjects(candidate.root,step.operation)) {
          candidate.ids=ids;continue;
        }
        changed=true;candidate.root=step.root;steps.push(step);
        if(candidate.subjects.length)candidate.subjects=movedFlatSubjects(candidate.subjects,[step]);
          }
    } else {
      check(r.type==="scoped" && candidate.scopes,"unknown record type");
      changed=true;const {op,effect}=r;
      m.resourceReconciliations++;
      if(op.domain==="css") {
        for(const style of effect.styles)for(const subject of style.subjects)
          check(candidate.ids.has(key(subject.path)),"scoped CSS contribution uses unissued subject");
        Object.assign(candidate,scopedCss(candidate,op,effect));
        for(const path of demands(candidate))check(candidate.ids.has(key(path)),"CSS requested unissued subject");
      }else{
        const {step,scalarOnly}=graphCandidate(candidate,op,m);steps.push(step);
        Object.assign(candidate,scopedGraph(candidate,step,effect,scalarOnly,m));
        if(!(scalarOnly || op.op.endsWith("-attr") || op.op==="replace-attrs"))registerDemands(candidate,foreign,options,m,before);
      }
      options.observeScopedPrefix?.(Object.freeze({...candidate}),index,scopedOrdinal++);
    }
    if (candidate.root!==chargedRoot) {
      if (!options.finalRootBudget || r.type==="plain") bytes=undefined;
      for (let i=start; bytes!==undefined && i<steps.length; i++) {
        const step=steps[i];
        const delta=step.predecessor===chargedRoot ? scalarExactByteDelta(step) : undefined;
        if (delta===undefined) {bytes=undefined;break;}
        bytes+=delta;
        incremental=true;
        chargedRoot=step.root;
        m.incrementalRootAccounting=(m.incrementalRootAccounting??0)+1;
      }
      if (candidate.root!==chargedRoot) bytes=undefined;
      chargedRoot=candidate.root;
    }
    options.checkAfter?.(Object.freeze({...candidate}),r,index);
  }
  if(!changed)return {state:before,steps,changed:false};
  if(!candidate.scopes) {
    Object.assign(candidate,canonical_flat_correspondence(candidate.root,candidate.css,candidate.subjects));
    if(records.every(r=>r.type==="plain"))check(![before.css,candidate.css].some(css=>
      document_css_subject_identities(css,"inbound").length),"subject-owned flat CSS requires flat correspondence");
  }
  complete(candidate,before.validateFinal,m);
  // Keep the original cap boundary. A flat batch may briefly grow and then
  // shrink. On overflow the full codec supplies the established diagnostic.
  if (options.finalRootBudget && (chargedRoot!==candidate.root || bytes===undefined
    || incremental && (bytes>limit || !Number.isInteger(limit) || limit<0))) {
    bytes=exactBudget(candidate.root,m,limit,true);
  }
  return {state:acceptVersion(candidate,bytes),steps,changed:true};
}

export function preparePackedDocument(before,records,options={}) {
  check(Array.isArray(records) && records.length && records.length<=HOSTED_MAX_OPERATIONS,"record budget");
  const m=options.metrics??createDocumentMetrics();
  function operation(term) {
    const op=unpackOperation(term,m,options.limits,options.decodeValue);
    const operand=op.op==="insert-content"?op.content:op.op==="replace-content"?op.replacement:op.op==="replace-root"?op.root:undefined;
    if(operand!==undefined) exactBudget(operand,m,options.exactBudget??HOSTED_MAX_DOCUMENT_UPDATE_BYTES);
    return op;
  }
  const decoded=records.map(wire=>{
    if(wire[0]==="p"){tuple(wire,2);return {type:"plain",op:operation(wire[1])};}
    if(wire[0]==="f"){
      tuple(wire,2,4);const [,ops,css,subjects]=wire;
      check(tuple(ops).length<=HOSTED_MAX_OPERATIONS && (ops.length || wire.length===4),"flat record bounds");
      if(wire.length===4)tuple(subjects);
      return {type:"flat",operations:ops.map(operation),css,subjects};
    }
    const record=decodePackedScoped(wire,m,options.limits,options.decodeValue);
    const op=record.op;
    const operand=op.op==="insert-content"?op.content:op.op==="replace-content"?op.replacement:op.op==="replace-root"?op.root:undefined;
    if(operand!==undefined)exactBudget(operand,m,options.exactBudget??HOSTED_MAX_DOCUMENT_UPDATE_BYTES);
    return {type:"scoped",...record};
  });
  return prepareDecodedDocument(before,decoded,{...options,metrics:m,finalRootBudget:decoded.at(-1).type!=="plain"});
}
