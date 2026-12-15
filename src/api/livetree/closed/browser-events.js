import { is_related_listener_target, resolve_related_listener_target } from "../../../internal/native-listener-placement.js";
import { eventFingerprint } from "../../livemap/closed/events-core.js";
import {read_event_argument_plan,extract_event_arguments,event_argument_origin} from "../../../internal/event-argument-plan.js";
import {encode_hson_data_internal} from "../../data/hson-data-state.js";
import { make_event_timing } from "../../../internal/event-timing.js";

export function eventOwner(native,canInvoke,send,metrics,report/* browser-local:start */, browserLocal/* browser-local:end */) {
  let installed=[],active=false;
/* browser-local:start */  let localDispatch = 0;
/* browser-local:end */
  const retiring = new Set();
  function detach(r){
    if (!r.bound) return;
    try {
      r.target.removeEventListener(r.listener.event,r.callback,r.listener.capture);
    } catch (cause) {
      const nativeRemove = document.defaultView?.EventTarget.prototype.removeEventListener;
      if (nativeRemove === undefined) throw cause;
      nativeRemove.call(r.target, r.listener.event, r.callback, r.listener.capture);
    }
    r.bound = false;
    metrics.listenerRemoves++;
  }
  function retire(r){
    r.live=false;
    r.timing?.cancel();
    retiring.add(r);
  }
  function remove(r){
    retire(r);
    detach(r);
    retiring.delete(r);
  }
  function attach(r){
    const {target,listener:l,callback}=r;
    r.bound=true;
    try {
      target.addEventListener(l.event,callback,{capture:l.capture,...(l.passive===null?{}:{passive:l.passive})});
    } catch (cause) {
      try { remove(r); }
      catch (cleanup) { throw new AggregateError([cause, cleanup], "Listener installation rollback failed."); }
      throw cause;
    }
    metrics.listenerAdds++;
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
    const desired=[];
    for(const rec of events.records){
      const {spec}=rec;
      const subject=spec.subject.kind==="document"?document:native.at(spec.subject.path);
      if(!rec.token||!subject || (spec.subject.kind!=="document" && subject.nodeType!==1)){
        if (is_related_listener_target(spec.listener.target)) throw new Error("Required native Event subject is unavailable.");
        if(spec.listener.missingTarget!=="ignore")report("Event subject unavailable");continue;
      }
      const placement=spec.listener.target;
      const target=placement==="window"?window:placement==="document"?document:placement==="element"?subject
        : resolve_related_listener_target(placement, document, subject === document ? undefined : subject);
      if (!target) throw new Error("Required native Event placement is unavailable: " + placement);
      desired.push({rec,subject,target,fingerprint:eventFingerprint(spec)});
    }
    active=false;
    const continuing=new Set(), retain=new Set();
    // Within each native phase keep the prefix that is already in order.
    // Reattach other continuing registrations with their original timing state.
    const phases=new Map();
    for(const item of desired){
      const r=installed.find(old=>(old.live || old.consumed) &&
        old.id===item.rec.spec.id && old.token===item.rec.token &&
        old.subject===item.subject && old.target===item.target && old.fingerprint===item.fingerprint);
      if(r){
        continuing.add(r);
        item.registration=r;
        if(r.consumed){retain.add(r);continue;}
      }
      let groups=phases.get(item.target);
      if(!groups){groups=new Map();phases.set(item.target,groups);}
      const l=item.rec.spec.listener, group=JSON.stringify([l.event,l.capture]);
      const prior=groups.get(group)??-1, index=installed.indexOf(r);
      if(r?.bound && index>prior){retain.add(r);groups.set(group,index);}
      else groups.set(group,Infinity);
    }
    const former=installed;installed=installed.filter(r=>continuing.has(r));
    for (const r of former) if (!continuing.has(r)) retiring.add(r);
    for (const r of retiring) { remove(r); fence(); }
    for (const r of installed) {
      if (retain.has(r)) continue;
      try { detach(r); }
      catch (cause) {
        // The native edge may have disappeared before removal reported failure.
        // Recover it through retirement instead of trusting its bound flag.
        retire(r);
        throw cause;
      }
      fence();
    }
    for(const item of desired){
      fence();
      if(item.registration){
        const r=item.registration;
        r.rec=item.rec;
        if(!retain.has(r)){
          // Keep installation order accurate if a later native call fails.
          installed.splice(installed.indexOf(r),1);
          installed.push(r);
          attach(r);
          fence();
        }
        continue;
      }
      const {rec,subject,target,fingerprint}=item, {spec}=rec,l=spec.listener;
      const plan=spec.eventArgs===undefined?undefined:read_event_argument_plan(l.event,rec.operand);
      const matchesOccurrence = event_argument_origin(plan);
      const timing = l.timing === undefined ? undefined : make_event_timing(l.timing);
      const r={id:spec.id,listener:l,token:rec.token,subject,target,fingerprint,rec,consumed:false,live:true,bound:false,timing};
      let dispatching = false;
      const mayDispatch = () => active && r.live && !r.consumed && canInvoke()/* browser-local:start */ && (spec.kind !== "browser" || browserLocal?.ready())/* browser-local:end */;
      const hasCurrentSubject = () => {
        const current = r.rec.spec.subject;
        return (current.kind === "document" || native.at(current.path) === subject)
          && (!is_related_listener_target(l.target)
            || resolve_related_listener_target(l.target, document, subject === document ? undefined : subject) === target);
      };
      const finishDispatch = () => {
        dispatching = false;
        if (r.consumed && r.bound) {
          try { remove(r); } catch (cause) { report(cause); }
        }
      };
      const sendSelected = payload => {
        if (l.once) r.consumed = true;
/* browser-local:start */        if (spec.kind === "browser") { browserLocal?.invoke(r.rec, payload, subject); return; }
/* browser-local:end */        send(spec.key, payload);
      };
      const sendDeferred = payload => {
        if (dispatching || !mayDispatch()) return;
        dispatching = l.once;
        try {
          if (!hasCurrentSubject()) return;
/* browser-local:start */          const selectedLocal = spec.kind === "browser" ? ++localDispatch : undefined;
/* browser-local:end */          native.verify();
          if (mayDispatch()/* browser-local:start */ && (selectedLocal === undefined || selectedLocal === localDispatch)/* browser-local:end */) sendSelected(payload);
        } catch (cause) { report(cause); }
        finally { finishDispatch(); }
      };
      r.callback=event=>{
        if (dispatching || !mayDispatch()) return;
        dispatching = l.once && l.timing?.kind !== "debounce";
        try {
          if (matchesOccurrence?.(event) === false) return;
          const occurrence = timing?.begin();
/* browser-local:start */          const selectedLocal = spec.kind === "browser" ? ++localDispatch : undefined;
/* browser-local:end */
          if (!hasCurrentSubject()) return;
          native.verify();
          if (!mayDispatch()) return;
          if(l.preventDefault)event.preventDefault();
          if(l.stopPropagation)event.stopPropagation();
          if(l.stopImmediatePropagation)event.stopImmediatePropagation();
          if (timing !== undefined && occurrence === undefined) return;
          let payload;
          try {
            const data = plan === undefined ? undefined : extract_event_arguments(plan, event);
            payload = plan === undefined ? spec.payload : data === undefined ? undefined : encode_hson_data_internal(data);
          }
          catch (cause) {
            if (timing === undefined && l.once && mayDispatch()) r.consumed = true;
            report(cause);
            return;
          }
          if (!mayDispatch()/* browser-local:start */ || selectedLocal !== undefined && selectedLocal !== localDispatch/* browser-local:end */) return;
          if (timing !== undefined && !timing.select(occurrence, payload, sendDeferred)) return;
          sendSelected(payload);
        } catch(cause) { report(cause); }
        finally { finishDispatch(); }
      };

      installed.push(r);
      attach(r);
      fence();
    }
    active=true;
  }
  return {reconcile,release,/* browser-local:start */cancelLocal(){localDispatch++;for(const r of installed) if(r.rec.spec.kind === "browser") r.timing?.cancel();},/* browser-local:end */get size(){return installed.length;}};
}
