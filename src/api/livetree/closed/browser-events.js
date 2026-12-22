import { is_related_listener_target, resolve_related_listener_target } from "../../../internal/native-listener-placement.js";
import { eventFingerprint } from "../../livemap/closed/events-core.js";
import {read_event_argument_plan,run_event_occurrence,event_argument_origin,event_occurrence_policy} from "../../../internal/event-argument-plan.js";
import {encode_hson_data_internal} from "../../data/hson-data-state.js";
import { make_event_timing } from "../../../internal/event-timing.js";

export function eventOwner(native,canInvoke,send,metrics,report/* browser-local:start */, browserLocal/* browser-local:end */) {
  let installed=[],active=false,settledEvents;
/* browser-local:start */  const consumedVisitors = new WeakMap();
/* browser-local:end */
  const retiring = new Set();
  function detach(r){
    if (!r.bound) return;
    retiring.add(r);
    try {
      r.target.removeEventListener(r.listener.event,r.callback,r.listener.capture);
    } catch (cause) {
      try {
        const nativeRemove = document.defaultView?.EventTarget.prototype.removeEventListener;
        if (nativeRemove === undefined) throw cause;
        nativeRemove.call(r.target, r.listener.event, r.callback, r.listener.capture);
      } catch (failure) {
        // Recovery must clean up an uncertain edge before admitting it again.
        if (!r.consumed) {
          r.live=false;
          r.timing?.cancel();
        }
        throw failure;
      }
    }
    r.bound = false;
    retiring.delete(r);
    metrics.listenerRemoves++;
  }
  function remove(r){
    r.live=false;
    r.timing?.cancel();
    detach(r);
  }
  function bind(r, continuing=false){
    const l=r.listener;
    r.bound=true;
    try {
      r.target.addEventListener(l.event,r.callback,{capture:l.capture,...(l.passive===null?{}:{passive:l.passive})});
    } catch (cause) {
      try { if (continuing) detach(r); else remove(r); }
      catch (cleanup) { throw new AggregateError([cause, cleanup], "Listener installation rollback failed."); }
      throw cause;
    }
    metrics.listenerAdds++;
  }
  function release(){
    active=false;
    settledEvents = undefined;
    const old=installed;installed=[];
    const failures = [];
    for (const r of new Set([...retiring, ...old])) {
      try { remove(r); } catch (cause) { failures.push(cause); }
    }
    if (failures.length) throw new AggregateError(failures, "Listener withdrawal did not finish.");
  }
  function reconcile(events,fence) {
    // Only fixed placements can reuse the registration. Related targets
    // must resolve against the live browser even for the same Event records.
    if (events === settledEvents && active && retiring.size === 0 && installed.every(r => {
      const {subject} = r.rec.spec;
      return r.live && (r.bound || r.consumed)
        && (subject.kind === "document" || native.at(subject.path) === r.subject);
    })) return false;
    settledEvents = undefined;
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
    const retain=new Set(), reorder=new Set();
    // Native listeners of one event type and capture phase run in insertion
    // order. Consumed once records survive coordinate movement and reordering.
    const phases=new Map();
    for(const item of desired){
      const r=installed.find(old=>old.live && old.id===item.rec.spec.id && old.token===item.rec.token &&
        old.subject===item.subject && old.target===item.target && old.fingerprint===item.fingerprint);
      if(r){
        retain.add(r);
        item.old=r;
        if(r.consumed) continue;
      }
      let groups=phases.get(item.target);
      if(!groups){groups=new Map();phases.set(item.target,groups);}
      const l=item.rec.spec.listener, group=JSON.stringify([l.event,l.capture]);
      const prior=groups.get(group)??-1, index=installed.indexOf(r);
      if(r?.bound && index>prior) groups.set(group,index);
      else {
        groups.set(group,Infinity);
        if(r) reorder.add(r);
      }
    }
    const former=installed;installed=installed.filter(r=>retain.has(r));
    for (const r of former) if (!retain.has(r)) retiring.add(r);
    for (const r of retiring) {
      if (retain.has(r) && r.consumed) detach(r);
      else remove(r);
      retiring.delete(r);
      fence();
    }
    for (const r of reorder) { detach(r); fence(); }
    for(const item of desired){
      fence();
      if(item.old){
        item.old.rec=item.rec;
        if(reorder.has(item.old)) {
          bind(item.old, true);
          installed=installed.filter(r=>r!==item.old);
          installed.push(item.old);
          fence();
        }
        item.registration=item.old;
        continue;
      }
      const {rec,subject,target,fingerprint}=item, {spec}=rec,l=spec.listener;
      const plan=spec.eventArgs===undefined?undefined:read_event_argument_plan(l.event,rec.operand);
      const matchesOccurrence = event_argument_origin(plan);
      const policy=event_occurrence_policy(plan);
      const related=is_related_listener_target(l.target);
      const timing=policy.timing===undefined?undefined:make_event_timing(policy.timing);
      const consumed = false/* browser-local:start */ || consumedVisitors.get(rec.token)?.has(spec.id) === true/* browser-local:end */;
      const r={id:spec.id,listener:l,token:rec.token,subject,target,fingerprint,rec,consumed,live:true,bound:false,timing};
/* browser-local:start */      r.dispatch = 0;
/* browser-local:end */      const consume = () => {
        r.consumed = true;
/* browser-local:start */        if (rec.visitor === true) {
          const used = consumedVisitors.get(rec.token) ?? new Set();
          used.add(spec.id);
          consumedVisitors.set(rec.token, used);
        }
/* browser-local:end */      };
      const mayDispatch = () => active && r.live && (/* browser-local:start */spec.kind === "browser"
        ? browserLocal !== undefined ? browserLocal.ready() : canInvoke() : /* browser-local:end */canInvoke());
      const hasCurrentSubject = () => {
        const current = r.rec.spec.subject;
        return (current.kind === "document" || native.at(current.path) === subject)
          && (!related
            || resolve_related_listener_target(l.target, document, subject === document ? undefined : subject) === target);
      };
      const finishDispatch = () => {
        if (r.consumed && r.bound) {
          try { detach(r); } catch (cause) { report(cause); }
        }
      };
      const sendSelected = payload => {
/* browser-local:start */        if (spec.kind === "browser") { browserLocal?.invoke(r.rec, payload, subject, () => r.live && hasCurrentSubject()); return; }
        if (r.rec.outcomes !== undefined) {
          send(spec.key, payload, browserLocal?.hostOutcomes(r.rec, () => r.live && hasCurrentSubject()));
          return;
        }
/* browser-local:end */        send(spec.key, payload);
      };
      const encode = data => data === undefined ? undefined : encode_hson_data_internal(data);
      const informational = spec.key === "";
      const effects = {
/* browser-local:start */        mayApply: () => browserLocal?.mayApply?.(r.rec) !== false,
        mayPublish: () => browserLocal?.mayPublish?.(r.rec) === true,
/* browser-local:end */        apply(data) { if (mayDispatch() && hasCurrentSubject()) sendSelected(encode(data)); },
        publish(data) {
/* browser-local:start */          if (mayDispatch() && hasCurrentSubject()) {
            browserLocal?.publish(r.rec, encode(data), () => r.live && hasCurrentSubject());
          }
/* browser-local:end */        },
      };
      const deferred = (selected, resume) => capture => {
        let reserved = policy.once === "prefix";
        const current = () => (!r.consumed || reserved) && mayDispatch() && hasCurrentSubject()
          /* browser-local:start */ && (selected === undefined || selected === r.dispatch) /* browser-local:end */;
        try {
          if (!current()) return;
          native.verify();
          if (current()) resume(capture, undefined, { current, consume() { reserved=true; consume(); } });
        } catch (cause) { report(cause); }
        finally { finishDispatch(); }
      };
      r.callback=event=>{
        if (r.consumed || !mayDispatch()) return;
        try {
          const occurrence = timing?.begin(true);
          if (matchesOccurrence?.(event) === false || !hasCurrentSubject()) return;
          const selected = undefined/* browser-local:start */ ?? (spec.kind === "browser" ? r.dispatch : undefined)/* browser-local:end */;
          let reserved=false;
          const current=()=> (!r.consumed || reserved) && mayDispatch()
            /* browser-local:start */ && (selected === undefined || selected === r.dispatch) /* browser-local:end */;
          native.verify();
          if (!current()) return;
          const access = {
            current: related ? () => hasCurrentSubject() && current() : current,
            consume(){ reserved=true; consume(); },
          };
          if (plan === undefined) {
            const payload = /* browser-local:start */spec.kind === "browser" ? spec.args : /* browser-local:end */spec.payload;
            if (hasCurrentSubject() && current()) {
              if (informational) {
/* browser-local:start */                browserLocal?.publish(r.rec, payload, () => r.live && hasCurrentSubject());
/* browser-local:end */              } else sendSelected(payload);
            }
          } else run_event_occurrence(plan, event, access, (capture, resume) => {
            if (!current() || !hasCurrentSubject()) return;
            if (timing.select(occurrence, capture, deferred(selected, resume))) resume(capture, event, access);
          }, effects);
        } catch(cause) { report(cause); }
        finally { finishDispatch(); }
      };

      installed.push(r);
      item.registration=r;
      if (!r.consumed) bind(r);
      fence();
    }
    installed=desired.map(item=>item.registration);
    active=true;
    if (Object.isFrozen(events) && Object.isFrozen(events.records) && installed.length === events.records.length
      && installed.every(r => !is_related_listener_target(r.listener.target))) settledEvents = events;
    return true;
  }
  return {reconcile,release, cancelHosted() {
    for (const r of installed) if (r.rec.spec.kind === "locus") r.timing?.cancel();
  }, /* browser-local:start */fenceLocal(continues) {
    for (const r of installed) if (r.rec.spec.kind === "browser" && !continues?.(r.rec)) r.dispatch++;
  },cancelLocal() {
    for (const r of installed) if (r.rec.spec.kind === "browser") { r.dispatch++; r.timing?.cancel(); }
  },/* browser-local:end */get size(){return installed.length;}};
}
