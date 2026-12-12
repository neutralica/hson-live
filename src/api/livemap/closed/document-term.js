// Closed JSON value grammar for a private, projected Document or graph operand.
// The envelope owns UTF-8 byte limits and lexical JSON admission before this module.
import { STR_TAG, ELEM_TAG, ROOT_TAG } from "../../../core/constants.js";
import { decode_public_attrs, decode_public_attr_value } from "../../../core/public-attrs.js";
import { canonical_portable_document_css_op } from "../../../internal/css/portable-document-operations.js";
import { validate_document_path, compare_document_paths } from "../livemap.document.path.js";

export class CompactDocumentLimit extends TypeError {}

export function check(pass, message) { if (!pass) throw new TypeError(message); }
export function tuple(value, ...lengths) {
  check(Array.isArray(value) && (!lengths.length || lengths.includes(value.length)), 'unexpected tuple');
  return value;
}
function record(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function ownFields(obj, ...names) {
  check(record(obj) && Object.keys(obj).length === names.length && names.every(k=>Object.hasOwn(obj,k)), 'unexpected graph fields');
}
function scalar(value) { return value === null || ['string','boolean'].includes(typeof value) || Number.isFinite(value); }
const minusZero = value => Array.isArray(value) && value.length === 1 && value[0] === 3;
function packScalar(value) { check(scalar(value),'expected finite primitive'); return Object.is(value,-0) ? [3] : value; }
function unpackScalar(value) { if(minusZero(value)) return -0; check(scalar(value) && !Object.is(value,-0),'invalid scalar slot'); return value; }
function pairs(value, fn) {
  check(record(value),'expected record');
  return Object.keys(value).sort().flatMap(k=>[k,fn(value[k],k)]);
}
function entries(list, fn) {
  tuple(list); check(list.length%2===0,'unpaired field'); const result=Object.create(null);
  for(let i=0;i<list.length;i+=2) {
    const key=list[i]; check(typeof key==='string' && (!i || list[i-2] < key),'duplicate or unordered field');
    result[key]=fn(list[i+1],key);
  }
  return result;
}
function packAttribute(v,name) {
  check(decode_public_attr_value(name,v)!==undefined,'invalid attribute');
  if(!record(v)) return packScalar(v);
  return [1,...pairs(v,leaf=>{
    if(!record(leaf)) return packScalar(leaf);
    const result=[2,packScalar(leaf.value)];
    if(Object.hasOwn(leaf,'unit')) result.push(leaf.unit===undefined ? null : leaf.unit);
    return result;
  })];
}
function unpackAttribute(v,name) {
  let attr;
  if(Array.isArray(v) && v[0]===1) {
    check(name==='style','style map at ordinary attribute');
    attr=entries(v.slice(1),leaf=>{
      if(!Array.isArray(leaf) || leaf[0]!==2) return unpackScalar(leaf);
      tuple(leaf,2,3); const value=unpackScalar(leaf[1]);
      check(['number','string'].includes(typeof value),'invalid typed value');
      if(leaf.length===2) return {value};
      check(leaf[2]===null || typeof leaf[2]==='string','invalid unit');
      return {value,unit:leaf[2]??undefined};
    });
  } else attr=unpackScalar(v);
  check(decode_public_attr_value(name,attr)!==undefined,'invalid attribute value'); return attr;
}
function unpackAttrs(t) {
  const attrs=entries(t,unpackAttribute);
  check(decode_public_attrs(attrs)!==undefined,'invalid attribute names'); return attrs;
}
const shell=(tag,content)=>({$_tag:tag,$_content:content});
function meter(m,mode,limits) {
  let count=0;
  return (depth,n=1)=>{
    if (depth > (limits?.maxDepth ?? 256) || (count += n) > (limits?.maxNodes ?? 100000)) {
      throw new CompactDocumentLimit('Document term resource limit');
    }
    if(m) m[mode]=(m[mode]??0)+n;
  };
}
// Strings in branch slots mean STR. A string used as the whole operand is raw.
// ROOT/GROUP/STR are explicit only when the operand needs that outer role.
export function packTerm(input,m,limits) {
  const visit=meter(m,'encodedNodeTerms',limits);
  function encode(v,depth,branch=false) {
    if(!record(v)) { check(!branch,'bare primitive in branch'); return packScalar(v); }
    const tag=v.$_tag, children=v.$_content;
    check(typeof tag==='string' && Array.isArray(children),'invalid semantic node');
    visit(depth);
    const hasAttrs=Object.hasOwn(v,'$_attrs');
    ownFields(v,'$_tag','$_content',...(hasAttrs ? ['$_attrs']:[]));
    if(tag===STR_TAG) {
      check(!hasAttrs && children.length===1 && typeof children[0]==='string','invalid STR');
      return branch ? children[0] : [2,children[0]];
    }
    if(tag===ROOT_TAG || tag===ELEM_TAG) {
      check(!branch && !hasAttrs && children.length>0,'invalid relationship or ROOT');
      return [tag===ROOT_TAG ? 0 : 1,...children.map(x=>encode(x,depth+1,true))];
    }
    check(tag.length>0 && !tag.startsWith('_hson_') && children.length<=1,'not a Document element');
    if(hasAttrs) check(Object.keys(v.$_attrs).length>0 && decode_public_attrs(v.$_attrs)!==undefined,'invalid attribute bag');
    const t=[tag,hasAttrs ? pairs(v.$_attrs,packAttribute) : 0];
    if(children.length) {
      const group=children[0]; ownFields(group,'$_tag','$_content');
      check(group.$_tag===ELEM_TAG && Array.isArray(group.$_content) && group.$_content.length>0,'invalid element relationship'); visit(depth+1);
      for(const child of group.$_content) t.push(encode(child,depth+2,true));
    }
    return t;
  }
  return encode(input,0);
}
export function unpackTerm(input,m,limits) {
  const visit=meter(m,'decodedNodeTerms',limits);
  function decode(t,depth,branch=false) {
    if(!Array.isArray(t)) {
      if(!branch) return unpackScalar(t);
      check(typeof t==='string','invalid child'); visit(depth); return shell(STR_TAG,[t]);
    }
    const [tag]=t;
    if(tag===3) {check(!branch,'primitive role');return unpackScalar(t);}
    visit(depth);
    if(tag===2) {tuple(t,2);check(!branch && typeof t[1]==='string','invalid STR operand');return shell(STR_TAG,[t[1]]);}
    if(tag===0 || tag===1) {
      check(!branch && t.length>1,'invalid ROOT or group');
      return shell(tag===0 ? ROOT_TAG : ELEM_TAG,t.slice(1).map(x=>decode(x,depth+1,true)));
    }
    check(typeof tag==='string' && tag.length>0 && !tag.startsWith('_hson_') && t.length>=2,'invalid element');
    const node=shell(tag,[]);
    if(t[1]!==0) { check(Array.isArray(t[1]) && t[1].length>0,'empty attrs are noncanonical'); node.$_attrs=unpackAttrs(t[1]); }
    if(t.length>2) { visit(depth+1); node.$_content=[shell(ELEM_TAG,t.slice(2).map(x=>decode(x,depth+2,true)))]; }
    return node;
  }
  return decode(input,0);
}
const names=['set-attr','remove-attr','replace-attrs','replace-content','insert-content','remove-content','move-content','replace-root'];
function portableAttributeOp(attrs) {
  const style=attrs?.style;
  if(record(style)) for(const leaf of Object.values(style)) {
    check(!record(leaf) || !Object.hasOwn(leaf,'unit') || leaf.unit!==undefined,
      'current portable explicit attribute writes exclude own undefined unit');
  }
  return attrs;
}
export function packOperation(op,m,encodeValue=packTerm) {
  if(op.op==='set-attr')portableAttributeOp({[op.name]:op.value});
  if(op.op==='replace-attrs')portableAttributeOp(op.attrs);
  if(op.domain==='css') return [8,op];
  const code=names.indexOf(op.op), path=op.target?.path;
  switch(code) {
    case 0:return [code,path,op.name,packAttribute(op.value,op.name)];
    case 1:return [code,path,op.name];
    case 2:return [code,path,pairs(op.attrs,packAttribute)];
    case 3:{const pairs=[...(op.lineage??[])].sort((a,b)=>compare_document_paths(a.source,b.source)).map(e=>[e.source,e.destination]);
      return [code,path,op.index,encodeValue(op.replacement,m),...(pairs.length?[pairs]:[])];}
    case 4:return [code,path,op.index,encodeValue(op.content,m)];
    case 5:return [code,path,op.index];
    case 6:return [code,path,op.from,op.to];
    case 7:return [code,encodeValue(op.root,m)];
    default:throw Error('unsupported Document operation');
  }
}
export function unpackOperation(t,m,limits,decodeValue=unpackTerm) {
  tuple(t); const [code,p,i,v]=t;
  if(code===8) {tuple(t,2);return canonical_portable_document_css_op(p);}
  if(code===7) {tuple(t,2);return {domain:'graph',op:names[7],mode:'document',root:decodeValue(p,m,limits)};}
  const path=v=>{check(Array.isArray(v) && v.length<=256 && v.every(n=>!Object.is(n,-0)),'path budget or negative-zero index'); return validate_document_path(v);};
  const base={domain:'graph',op:names[code],target:{kind:'path',path:path(p)}};
  if(code===0) {tuple(t,4);const value=unpackAttribute(v,i);portableAttributeOp({[i]:value});return {...base,name:i,value};}
  if(code===1) {tuple(t,3);return {...base,name:i};}
  if(code===2) {tuple(t,3);return {...base,attrs:portableAttributeOp(unpackAttrs(i))};}
  const index=n=>{check(Number.isSafeInteger(n) && n>=0 && !Object.is(n,-0),'invalid index');return n;};
  if(code===6) {tuple(t,4);return {...base,from:index(i),to:index(v)};}
  if(code===5) {tuple(t,3);return {...base,index:index(i)};}
  if(code===4) {tuple(t,4);return {...base,index:index(i),content:decodeValue(v,m,limits)};}
  check(code===3,'unknown operation');tuple(t,4,5);
  const lineage=[];
  if(t.length===5) {
    check(tuple(t[4]).length>0,'noncanonical empty lineage');
    for(const e of t[4]) {tuple(e,2);const source=path(e[0]),destination=path(e[1]);
      check(!lineage.length || compare_document_paths(lineage.at(-1).source,source)<0,'unordered or duplicate lineage');lineage.push({source,destination});}
  }
  return {...base,index:index(i),replacement:decodeValue(v,m,limits),lineage};
}
// Price the whole accepted Document without constructing its JSON term. The size is
// exact for [ROOT, ...] and branch shorthand; current Hson exact-value tariffs differ.
export function checkDocumentBudget(root,m,limits={}) {
  const utf8=new TextEncoder();const size=value=>utf8.encode(JSON.stringify(value)).length;
  let count=0,bytes=0;
  const add=n=>{bytes+=n;check(bytes<=(limits.maxBytes??4*1024*1024),'Document byte budget');};
  function charge(depth){count++;check(count<=(limits.maxNodes??100000) && depth<=(limits.maxDepth??256),'Document root node/depth budget');}
  function walk(node,depth){charge(depth);
    if(node.$_tag===STR_TAG) {add(size(node.$_content[0]));return;}
    if(node.$_tag===ROOT_TAG) {
      add(3);for(const child of node.$_content){add(1);walk(child,depth+1);}return;
    }
    const attrs=node.$_attrs ? pairs(node.$_attrs,packAttribute) : 0;
    add(3+size(node.$_tag)+size(attrs));
    if(node.$_content.length) {charge(depth+1);for(const child of node.$_content[0].$_content){add(1);walk(child,depth+2);}}
  }
  walk(root,0);if(m){m.rootBudgetVisits=(m.rootBudgetVisits??0)+count;m.rootBudgetBytes=(m.rootBudgetBytes??0)+bytes;}return {count,bytes};
}
