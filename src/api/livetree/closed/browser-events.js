import { eventFingerprint } from "../../livemap/closed/events-core.js";
import {read_event_argument_plan,extract_event_arguments} from "../../../internal/event-argument-plan.js";
import {encode_hson_data_internal} from "../../data/hson-data-state.js";

export function eventOwner(native,canInvoke,send,metrics,report) {
  let installed=[],active=false;
  const retiring = new Set();
  function remove(r){
    r.live=false;
    if (!r.bound) return;
    retiring.add(r);
    try {
      r.target.removeEventListener(r.listener.event,r.callback,r.listener.capture);
    } catch (cause) {
      const nativeRemove = document.defaultView?.EventTarget.prototype.removeEventListener;
      if (nativeRemove === undefined) throw cause;
      nativeRemove.call(r.target, r.listener.event, r.callback, r.listener.capture);
    }
    r.bound = false;
    retiring.delete(r);
    metrics.listenerRemoves++;
  }
  function release(){
    active=false;
    const old=installed;installed=[];
    const failures = [];
    for (const r of new Set([...retiring, ...old])) {
      try { remove(r); } catch (cause) { failures.push(cause); }
    }
    if (failures.length) throw new AggregateError(failures, "Listener withdrawal did not finish.");
  }
  function reconcile(events,fence) {
    active=false;
    const desired=[];
    for(const rec of events.records){
      const {spec}=rec;
      const subject=spec.subject.kind==="document"?document:native.at(spec.subject.path);
      if(!rec.token||!subject || (spec.subject.kind!=="document" && subject.nodeType!==1)){
        if(spec.listener.missingTarget!=="ignore")report("Event subject unavailable");continue;
      }
      const target=spec.listener.target==="window"?window:spec.listener.target==="document"?document:subject;
      desired.push({rec,subject,target,fingerprint:eventFingerprint(spec)});
    }
    const retain=new Set();
    // Native listeners of one event type and capture phase run in insertion
    // order. Consumed once records survive coordinate movement and reordering.
    const phases=new Map();
    for(const item of desired){
      const r=installed.find(old=>old.id===item.rec.spec.id && old.token===item.rec.token &&
        old.subject===item.subject && old.target===item.target && old.fingerprint===item.fingerprint);
      if(r?.consumed){retain.add(r);item.old=r;continue;}
      let groups=phases.get(item.target);
      if(!groups){groups=new Map();phases.set(item.target,groups);}
      const l=item.rec.spec.listener, group=JSON.stringify([l.event,l.capture]);
      const prior=groups.get(group)??-1, index=installed.indexOf(r);
      if(r && index>prior){retain.add(r);item.old=r;groups.set(group,index);}
      else groups.set(group,Infinity);
    }
    const former=installed;installed=installed.filter(r=>retain.has(r));
    for (const r of former) if (!retain.has(r)) retiring.add(r);
    for (const r of retiring) { remove(r); retiring.delete(r); fence(); }
    for(const item of desired){
      fence();
      if(item.old){item.old.rec=item.rec;continue;}
      const {rec,subject,target,fingerprint}=item, {spec}=rec,l=spec.listener;
      const plan=spec.eventArgs===undefined?undefined:read_event_argument_plan(l.event,rec.operand);
      const r={id:spec.id,listener:l,token:rec.token,subject,target,fingerprint,rec,consumed:false,live:true,bound:true};
      let dispatching = false;
      r.callback=event=>{
        if (!active || !r.live || r.consumed || dispatching || !canInvoke()) return;
        dispatching = l.once;
        try {
          const current=r.rec.spec.subject;
          if(current.kind!=="document" && native.at(current.path)!==subject)return;
          native.verify();
          if(!active || !r.live || !canInvoke())return;
          if(l.preventDefault)event.preventDefault();
          if(l.stopPropagation)event.stopPropagation();
          if(l.stopImmediatePropagation)event.stopImmediatePropagation();
          let payload;
          try { payload = plan ? encode_hson_data_internal(extract_event_arguments(plan, event)) : spec.payload; }
          catch (cause) {
            if (l.once && active && r.live && canInvoke()) r.consumed = true;
            report(cause);
            return;
          }
          if (!active || !r.live || !canInvoke()) return;
          if (l.once) r.consumed = true;
          send(spec.key,payload);
        } catch(cause) { report(cause); }
        finally {
          dispatching = false;
          if (r.consumed && r.bound) {
            try { remove(r); } catch (cause) { report(cause); }
          }
        }
      };
      installed.push(r);
      try {
        target.addEventListener(l.event,r.callback,{capture:l.capture,passive:l.passive});
      } catch (cause) {
        try { remove(r); }
        catch (cleanup) { throw new AggregateError([cause, cleanup], "Listener installation rollback failed."); }
        throw cause;
      }
      metrics.listenerAdds++;fence();
    }
    active=true;
  }
  return {reconcile,release,get size(){return installed.length;}};
}
