import { safeOrdinal } from "./interchange.js";

// A local proof for the fixed, already checked built-in Event Schema and legacy codec.
// Its path rule is a list of nonnegative integers. Keeping the ordered shape, every
// other field and the decimal widths preserves successful branches, exact node/depth
// charges, and the encoded UTF-8 length. The cut/commit byte ceilings differ.
export function carryEventCharge(before,after,bytes,m) {
  if(!Number.isSafeInteger(bytes)||bytes>4*1024*1024||before.length!==after.length)return false;
  for(let i=0;i<before.length;i++){
    const old=before[i],next=after[i];if(old===next)continue;
    const a=old.spec,b=next.spec;
    if(old.operand!==next.operand||Object.keys(a).join()!==Object.keys(b).join()||
      Object.keys(a).some(k=>k!=="subject"&&a[k]!==b[k]))return false;
    const x=a.subject,y=b.subject;
    if(x.library!==y.library||Object.keys(x).join()!==Object.keys(y).join()||
      !Array.isArray(x.path)||!Array.isArray(y.path)||x.path.length!==y.path.length)return false;
    for(let j=0;j<x.path.length;j++){
      if(!safeOrdinal(x.path[j])||!safeOrdinal(y.path[j])||String(x.path[j]).length!==String(y.path[j]).length)return false;
      m.eventPathSegments=(m.eventPathSegments??0)+1;
    }
  }
  return true;
}
