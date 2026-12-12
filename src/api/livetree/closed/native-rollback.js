// Borrow the production effect journal. These placement adapters supply a
// predicate for the exact affected parent sequences before and after a call.
import { NativeEffects, write_native_attribute } from "../../../internal/browser-realization/native-effects.js";

const identical=(a,b)=>a.length===b.length&&a.every((node,index)=>node===b[index]);
const children=node=>Array.from(node.childNodes);
export function createNativeRollback(ownsMount, current, claim, ownsBranch) {
  const effects=new NativeEffects();
  function ownsTopology(peers, expected, claims) {
    try { return ownsMount() && peers.every((parent,index)=>claims[index]() && identical(children(parent),expected[index])); }
    catch { return false; }
  }
  function place(parent, child, anchor, remove) {
    const old=child.parentNode, oldAnchor=child.nextSibling;
    const involved=[...new Set([parent,old].filter(Boolean))];
    const claims=involved.map(claim);
    const before=involved.map(children);
    const after=before.map((list,index)=>{
      const order=list.filter(node=>node!==child);
      if (!remove&&involved[index]===parent) {
        const at=anchor===null ? order.length : order.indexOf(anchor);
        if (at<0) throw new Error("Unqualified native placement anchor");
        order.splice(at,0,child);
      }
      return order;
    });
    const proto=parent.ownerDocument.defaultView?.Node?.prototype;
    const reinsert=proto?.insertBefore ?? parent.insertBefore;
    const detach=proto?.removeChild ?? parent.removeChild;
    const target=remove?null:parent;
    const originDocument=child.ownerDocument, targetDocument=target?.ownerDocument ?? originDocument;
    effects.write(
      ()=>child.parentNode===old&&child.ownerDocument===originDocument&&ownsBranch(child)&&ownsTopology(involved,before,claims),
      ()=>child.parentNode===target&&child.ownerDocument===targetDocument&&ownsBranch(child)&&ownsTopology(involved,after,claims),
      ()=>{
        current();
        if(remove)parent.removeChild(child);
        else if(child.isConnected&&parent.isConnected&&typeof parent.moveBefore==="function")parent.moveBefore(child,anchor);
        else parent.insertBefore(child,anchor);
      },
      ()=>{
        if(old)reinsert.call(old,child,oldAnchor);
        else detach.call(parent,child);
      },
    );
  }
  return {
    attr(peer,name,value) { current(); write_native_attribute(effects,peer,name,value,claim(peer)); },
    data(peer,value) {
      const owns = claim(peer);
      const before=peer.data;
      const prototype=peer.ownerDocument.defaultView?.CharacterData?.prototype;
      const set=prototype&&Object.getOwnPropertyDescriptor(prototype,"data")?.set;
      effects.write(()=>owns()&&peer.data===before,()=>owns()&&peer.data===value,
        ()=>{current();peer.data=value;},()=>{if(set)set.call(peer,before);else peer.data=before;});
    },
    place, compensate:failure=>effects.compensate(failure),
  };
}
