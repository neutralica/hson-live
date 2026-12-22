import { is_sealed_livemap_graph } from "../../livemap/livemap.node-admission.js";
import { get_node_for_dom } from "../utils/node-map-helpers.js";
/* browser-local:start */import { STR_TAG } from "../../../core/constants.js";
/* browser-local:end */
import { NativeEffects, write_native_attribute } from "../../../internal/browser-realization/native-effects.js";
// The semantic owner supplies the path correspondence. Every native write uses an
// admitted browser plan and local peers. Only this module indexes output peers.
import { createNativeRollback } from "./native-rollback.js";
import {canonical_hson_graph_equal} from "../../../core/canonical-hson-equal.js";
import {plan_browser_realization, BROWSER_HTML_NAMESPACE, BROWSER_SVG_NAMESPACE} from "../../../internal/browser-realization/browser-realization-plan.js";
import {plan_managed_document_css, MANAGED_DOCUMENT_CSS_MARKER} from "../../../internal/browser-realization/managed-document-css.js";
import {render_portable_document_stylesheet_carriers} from "../../../internal/css/portable-document-stylesheet.js";
import { browser_realization_content_target, child_target, locally_editable_leaf, matches_native_kind } from "../../../internal/browser-realization/browser-realization-dom.js";
import {is_document_quad_name, PORTABLE_DOCUMENT_QUAD_ATTRIBUTE as marker} from "../../../internal/document-quad-name.js";

const check=(ok,why)=>{if(!ok)throw Error(why);};
const key=JSON.stringify;
const target = child_target;
function kind(plan, node, document = node?.ownerDocument) {
  return node !== undefined && node !== null && matches_native_kind(plan, node, document);
}
const localEditable = plan => !!plan.children && locally_editable_leaf(plan);
function nativeChildren(node) {
  return (node.nodeType === 1 ? browser_realization_content_target(node) : node).childNodes;
}
// Browser edits are part of an installed editable leaf's native footprint.
// They carry no semantic identity. Independently mapped material still
// prevents retirement or compensation, even inside an editable leaf.
function branchCustody(entries, editableOwners = entries, canRetire = () => true) {
  function owns(node, insideEdit) {
    if (get_node_for_dom(node) !== undefined || !canRetire(node) || (!insideEdit && !entries.has(node))) return false;
    const plan = editableOwners.get(node)?.plan;
    const editableChildren = insideEdit || (plan !== undefined && localEditable(plan));
    return [...nativeChildren(node)].every(child => owns(child, editableChildren));
  }
  return node => owns(node, false);
}
function getSubjects(doc){return doc.scopes?.subjects??doc.subjects??[];}
// Placement is temporary to this native transaction. Reentrant DOM hooks can
// invalidate an ancestor without changing the accepted semantic generation.
function custody(mount,peers,checkSemantic,ownsMount) {
  const topology=new Map(),parents=new Map(),documents=new Map(),attributes=new Map(),characters=new Map(),tables=new Map();
  const childrenOf=n=>Array.from(n.childNodes);
  for(const {peer,plan} of peers.values()){
    if(peer.nodeType===1){
      const t=target(peer,plan);
      topology.set(t,childrenOf(t));
      if(t!==peer)tables.set(t,peer);
      attributes.set(peer,new Map(peer.getAttributeNames().map(k=>[k,peer.getAttribute(k)])));
    }else characters.set(peer,peer.data);
    parents.set(peer,peer.parentNode);
    documents.set(peer,peer.ownerDocument);
  }
  const assertMount = () => check(ownsMount(), "Document custody lost");
  // The captured ancestor chain is independent of later writes in this journal.
  // Undo reverses those writes before it tests this chain.
  function claim(n) {
    assertMount();
    const chain = [];
    for (let node = n; node && node !== mount;) {
      if (tables.has(node)) {
        const template = tables.get(node);
        const fragment = node;
        chain.push(() => template.content === fragment);
        node = template;
        continue;
      }
      check(parents.has(node), "Unowned transaction peer");
      const peer = node, parent = parents.get(node);
      const position = topology.get(parent)?.indexOf(peer);
      const document=parent?.ownerDocument ?? documents.get(peer);
      chain.push(() => get_node_for_dom(peer) === undefined && peer.parentNode === parent
        && peer.ownerDocument === document && (!parent || (position >= 0 && parent.childNodes[position] === peer)));
      if (!parent) break;
      node = parent;
    }
    return () => { assertMount(); return chain.every(owns => owns()); };
  }
  const guard = node => { checkSemantic(); check(claim(node)(), "Native hook changed ancestry"); };
  function checkChildren(t){
    guard(t);
    const nodes=topology.get(t);
    check(nodes && t.childNodes.length===nodes.length && nodes.every((n,i)=>t.childNodes[i]===n),"native hook changed child sequence");
  }
  const rollback = createNativeRollback(ownsMount,checkSemantic,claim,branchCustody(peers));
  return {
    compensate:rollback.compensate,
    attr(peer,name,value){
      guard(peer);
      const attrs=attributes.get(peer);
      check(peer.getAttribute(name)===(attrs.get(name)??null),"native hook changed attribute predecessor");
      rollback.attr(peer,name,value);
      if(value===null)attrs.delete(name);else attrs.set(name,value);
      guard(peer);
    },
    data(peer,value){
      guard(peer);check(peer.data===characters.get(peer),"native hook changed data predecessor");
      rollback.data(peer,value);guard(peer);characters.set(peer,value);
    },
    place(t,child,anchor) {
      guard(child);checkChildren(t);const old=parents.get(child);
      if(old && old!==t)checkChildren(old);
      rollback.place(t,child,anchor,false);
      if(old){const list=topology.get(old);list.splice(list.indexOf(child),1);}
      const list=topology.get(t);list.splice(anchor===null?list.length:list.indexOf(anchor),0,child);
      parents.set(child,t);
      if(old && old!==t)checkChildren(old);checkChildren(t);guard(child);
    },
    remove(t,child){
      guard(child);checkChildren(t);
      rollback.place(t,child,null,true);
      const list=topology.get(t);list.splice(list.indexOf(child),1);parents.set(child,null);
      documents.set(child,child.ownerDocument);
      checkChildren(t);guard(child);
    },
  };
}

export function nativeOwner(dom,m) {
  const mount=dom.documentElement;
  let model,pending,qualifying,labelsIssued=0,masked=false,withdrawalMask;
  const unresolved = new Map();
  const coordinates = new WeakMap();
  function coordinateOf(plan) {
    if (!plan.canonicalNode) return undefined;
    let coordinate = coordinates.get(plan);
    if (coordinate === undefined) {
      const parts = plan.path.split(".").slice(1).filter(part => part !== "c").map(Number);
      check(parts.every(Number.isSafeInteger), "unavailable planned canonical coordinate");
      coordinate = key(parts);
      coordinates.set(plan, coordinate);
    }
    return coordinate;
  }

  function assertDocumentMount() {
    check(ownsMount() && dom.doctype?.name === "html", "displaced Document mount or doctype");
  }

  function ownsMount(){return dom.documentElement===mount && mount.isConnected && mount.parentNode===dom
    && get_node_for_dom(mount)===undefined;}
  function make(state,old,steps,adopting,staticReuse=false) {
/* browser-local:start */    const start = performance.now();
    try {
/* browser-local:end */    m.nativePlanningPasses++;
    assertDocumentMount();
    const sealed = is_sealed_livemap_graph(state.doc.root);
    // Keep the undecorated SSR plans separate from CSS labels and native peers.
    // The planner checks coordinate and namespace before reusing a fragment,
    // and still validates parser closure in the successor's ancestor context.
    const plan = plan_browser_realization(state.doc.root, {priorElements: sealed ? old?.elements : undefined});
    const elements = sealed ? new Map() : undefined;
    check(plan.roots.length===1 && plan.roots[0].localName==="html","full hosted Document required");
    const samePaths = old !== undefined && steps?.length === 0;
    const from = samePaths ? old.byPath : new Map();
    if(old && steps && !samePaths) for(const [coordinate,entry] of old.byPath) {
      let path=JSON.parse(coordinate);
      for(const step of steps){if(path===undefined)break;path=step.mapPath(path);}
      if(path!==undefined){const k=key(path);check(!from.has(k),"native correspondence collision");from.set(k,entry);}
    }
    // Before first activation the old subtree is inert SSR. Exact graph, anchor
    // ownership and same coordinate can justify retaining its physical peer.
    // This map cannot contribute semantic lineage or a registration token.
    const staticPeers=new Map();
    const resourceNames=doc=>getSubjects(doc).map(s=>[s.path,s.disposition,s.name]);
    if(staticReuse && old && key(resourceNames(old.state.doc))===key(resourceNames(state.doc)) &&
      key(old.state.doc.css)===key(state.doc.css)){
      function find(p,certified=false) {
        const coord=coordinateOf(p), prior=old.byPath.get(coord);
        const same=prior && (certified || canonical_hson_graph_equal(prior.plan.canonicalNode,p.canonicalNode));
        if(same)staticPeers.set(coord,prior);
        for(const child of p.children??[])find(child,Boolean(same));
      }
      find(plan.roots[0]);
    }
    const subjects = getSubjects(state.doc);
    const subjectSignature = key(subjects);
    const labelInputs=new Map(subjects.map(s=>[key(s.path),s]));
    const labels=new Map(), used=new Set(), byPath=new Map(), peers=new Map();
    // Establish all declared names before issuing one for a newly introduced
    // disposable subject. Previously bound peers keep their SSR name across moves.
    const reserved=new Set([...labelInputs.values()].filter(s=>s.disposition!=="disposable").map(s=>s.name));
    if(old) for(const entry of old.byPath.values()) if(entry.label)reserved.add(entry.label);
    function decorate(p,native) {
      const coord=coordinateOf(p), subject=labelInputs.get(coord);
      let attrs=p.attrs;
      if(subject) {
        check(p.kind==="element" && !attrs.some(a=>a.name===marker),"invalid native CSS subject");
        let label=adopting?native?.getAttribute(marker):subject.disposition==="disposable"?(from.get(coord)??staticPeers.get(coord))?.label:subject.name;
        if(label===undefined && !adopting) {
          do{label="_p14d"+(++labelsIssued).toString(36);}while(used.has(label)||reserved.has(label));
        }
        check(is_document_quad_name(label) && !used.has(label) &&
          (subject.disposition==="disposable"||label===subject.name),"missing, conflicting or incorrect native CSS subject");
        used.add(label);labels.set(subject.name,label);
        attrs=[...attrs,{name:marker,value:label}];
      }
      if(!p.children)return p;
      const children=adopting && native && kind(p,native)?[...target(native,p).childNodes]:[];
      if (p.kind === "element") elements?.set(p.canonicalNode, p);
      let changed = attrs !== p.attrs;
      const decorated = p.children.map((child, index) => {
        const next = decorate(child, children[index]);
        changed ||= next !== child;
        return next;
      });
      if (!changed) return p;
      const result = {...p, attrs, children: decorated};
      if (coord !== undefined) coordinates.set(result, coord);
      return result;
    }
    const decorated=decorate(plan.roots[0],adopting?mount:undefined);
    check(labels.size===labelInputs.size,"missing rendered subject");
    const css=render_portable_document_stylesheet_carriers(state.doc.css,s=>{
      const name=labels.get(s.name);check(s.space==="portable" && name,"unresolved stylesheet subject");
      return '[hson\\:quad="'+name+'"]';
    });
    const root=plan_managed_document_css({...plan,roots:[decorated]},css).roots[0];
    const taken=new Set();
    // Derived wrappers own no semantic subject. A compatible text carrier may
    // accept replacement character data without inheriting its old semantic life.
    function build(p,parent,oldAtPosition,actual) {
      const coordinate=coordinateOf(p);
      let peer=adopting?actual:(from.get(coordinate)??staticPeers.get(coordinate))?.peer;
      if(!peer && !adopting && parent===null)peer=mount;
      const reusableText=p.kind==="text" && oldAtPosition?.plan.kind==="text" &&
        !fromHasPeer(oldAtPosition.peer);
      if(!peer && !adopting && oldAtPosition && (!p.canonicalNode && !oldAtPosition.plan.canonicalNode || reusableText))
        peer=oldAtPosition.peer;
      if(!(peer && kind(p,peer))||taken.has(peer)) {
        check(!adopting,"incorrect SSR native kind, duplicate or missing peer at "+p.path);
        peer=p.kind==="text"?dom.createTextNode(p.value):p.kind==="marker"?dom.createComment(p.value):
          dom.createElementNS(p.namespace==="html"?BROWSER_HTML_NAMESPACE:BROWSER_SVG_NAMESPACE,p.localName);
        m.nativeAllocations++;
      }
      taken.add(peer);
      const entry={plan:p,peer,parent,children:[]};
      peers.set(peer,entry);
      if(coordinate !== undefined){
        const s=labelInputs.get(coordinate);if(s)entry.label=labels.get(s.name);
        byPath.set(coordinate,entry);
      }
      const prior=old?.peers.get(peer);

      if(p.children)entry.children=p.children.map((c,i)=>build(c,entry,prior?.children[i],
        adopting?target(peer,p).childNodes[i]:undefined));
      return entry;
    }
    const mappedPeers = samePaths ? undefined : new Set([...from.values(),...staticPeers.values()].map(e=>e.peer));
    function fromHasPeer(peer) {
      return samePaths ? old.peers.get(peer)?.plan.canonicalNode !== undefined : mappedPeers.has(peer);
    }
    const rootEntry=build(root,null,old?.root,mount);
    return {root:rootEntry,byPath,peers,elements,state,subjectSignature};
/* browser-local:start */    } finally { m.nativePlanningMs += performance.now() - start; }
/* browser-local:end */  }
  function qualify(next,initial=false) {
/* browser-local:start */    const start = performance.now();
    try {
/* browser-local:end */    m.nativeVerificationPasses++;
    check(ownsMount() && next.root.peer===mount,"native mount custody");
    const independent = node => get_node_for_dom(node) === undefined && [...nativeChildren(node)].every(independent);
    function visit(e) {
      const {plan:p,peer:n}=e;m.nativeQualifications++;
      const expectedDocument = e.parent === null ? dom : target(e.parent.peer, e.parent.plan).ownerDocument;
      if (!kind(p,n,expectedDocument) || get_node_for_dom(n) !== undefined) throw Error("native kind or custody at "+p.path);
      if(!p.children){
        if (n.data !== p.value) throw Error("native data at "+p.path);
        return;
      }
      const attrs=n===mount && masked ? maskedAttrs(p) : p.attrs;
      if (n.attributes.length !== attrs.length || !attrs.every(a=>n.getAttribute(a.name)===a.value)) {
        throw Error("native attributes at "+p.path);
      }
      if(!initial && localEditable(p)){
        check([...nativeChildren(n)].every(independent),"foreign custody inside editable peer");
        return;
      }
      const content=target(n,p);
      if (content.childNodes.length !== e.children.length) throw Error("native child count at "+p.path);
      for(let i=0;i<e.children.length;i++){
        const child=e.children[i];
        if (content.childNodes[i] !== child.peer) throw Error("native peer displaced at "+child.plan.path);
        visit(child);
      }
      if(p.kind==="wrapper" && n.hasAttribute(MANAGED_DOCUMENT_CSS_MARKER)){
        check(n.sheet && !n.sheet.disabled,"inactive managed CSS");
        const want=new CSSStyleSheet();want.replaceSync(n.textContent);
        const seen=[...n.sheet.cssRules].map(r=>r.cssText);
        check(JSON.stringify(seen)===JSON.stringify([...want.cssRules].map(r=>r.cssText)),"managed CSSOM changed");
      }
    }
    visit(next.root);
/* browser-local:start */    } finally { m.nativeQualificationMs += performance.now() - start; }
/* browser-local:end */  }
  function maskedAttrs(plan) {
    const scratch=dom.createElement("div"),style=plan.attrs.find(a=>a.name==="style")?.value;
    if(style!==undefined)scratch.setAttribute("style",style);
    scratch.style.setProperty("display","none","important");
    return [...plan.attrs.filter(a=>a.name!=="style"),{name:"style",value:scratch.getAttribute("style")}];
  }
  function install(state,steps,fence,recover=false,staticReuse=false,qualifyResources/* browser-local:start */,holdMask=false/* browser-local:end */) {
    fence();
    if(!model){const next=make(state,undefined,undefined,true);qualify(next,true);fence();model=next;return;}
    const prior=model;if(!recover)qualify(prior);fence();
    if (!recover && !masked /* browser-local:start */ && !holdMask /* browser-local:end */
      && !staticReuse && pending === undefined && unresolved.size === 0
      && steps?.length === 0 && state.doc === prior.state.doc
      && Object.isFrozen(state.doc) && Object.isFrozen(state.doc.css)
      && prior.elements !== undefined && key(getSubjects(state.doc)) === prior.subjectSignature) {
      // Same accepted Document and explicit identity correspondence. No DOM
      // writes or planning happen between the predecessor and resource entry.
      // The pre-resource check still observes any interference from the fence.
      assertDocumentMount();
      qualify(prior);
      fence();
      qualifyResources?.();
      qualify(prior);
      fence();
      model = {...prior, state};
      m.nativeReusedModels++;
      return;
    }
    const previousPending=pending;
    const next=make(state,prior,steps,false,staticReuse);pending=next;
    if(!recover)qualify(prior);
    masked=recover/* browser-local:start */||holdMask/* browser-local:end */;
    const previousPeers=new Map([...prior.peers,...(previousPending?.peers??[]),...unresolved]);
    // Retiring peers need their own snapshot. A continuing peer's transaction
    // snapshot uses the successor entry, as it does during placement.
    const retiringPeers = [...previousPeers].filter(([peer]) => !next.peers.has(peer));
    const writes=custody(mount,new Map([...retiringPeers,...next.peers]),fence,ownsMount);
    const removals=[];
    const safeRemoval=branchCustody(previousPeers,prior.peers,node=>!next.peers.has(node));
    function write(e){
      m.nativeApplicationVisits++;
      fence();
      const {plan:p,peer:n}=e,old=prior.peers.get(n);
      if(!p.children){
        if(n.data!==p.value){m.nativeCharacterWrites++;writes.data(n,p.value);}return;
      }
      const attrs=n===mount && masked?maskedAttrs(p):p.attrs;
      for(const a of n.getAttributeNames())if(!attrs.some(attr=>attr.name===a)){
        m.nativeAttributeWrites++;writes.attr(n,a,null);
      }
      for(const a of attrs)if(n.getAttribute(a.name)!==a.value){
        m.nativeAttributeWrites++;writes.attr(n,a.name,a.value);
      }
      if(localEditable(p)&&old&&localEditable(old.plan))return;
      const t=target(n,p), desired=new Set(e.children.map(child=>child.peer));
      for(const c of e.children)write(c);
      let anchor=null;
      for(let i=e.children.length-1;i>=0;i--){
        const child=e.children[i].peer;
        let sibling=child.nextSibling;while(sibling && !desired.has(sibling))sibling=sibling.nextSibling;
        if(child.parentNode!==t || sibling!==anchor){m.nativePlacements++;writes.place(t,child,anchor);}
        anchor=child;
      }
      // Transfer all surviving children, including cross-parent movement,
      // before retiring old containers. A stationary sibling keeps native focus.
      for(const node of t.childNodes)if(!desired.has(node))removals.push({t,node});
    }
    try {
      write(next.root);
      for(const {t,node} of removals)if(node.parentNode===t){
        check(safeRemoval(node),"unowned native removal");
        m.nativePlacements++;writes.remove(t,node);
      }
      qualify(next);
      fence();
      qualifying = next;
      qualifyResources?.();
      qualify(next);
      fence();
      model=next;pending=undefined;unresolved.clear();
    } catch (cause) {
      const failure = writes.compensate(cause);
      for (const [peer, entry] of previousPeers) if (peer.isConnected) unresolved.set(peer, entry);
      // Detached allocations from failed attempts can be collected.
      for (const [peer, entry] of next.peers) if (peer.isConnected) unresolved.set(peer, entry);
      throw failure;
    } finally { qualifying = undefined; }
  }
  return {
    install,
    conceal(conceal){
      check(ownsMount(),"Lost Document custody before concealment");
      conceal();
      check(ownsMount(),"Lost Document custody during concealment");
    },
    verify(){check(model,"uninstalled native state");qualify(model);},
/* browser-local:start */    realizedText(path) {
      const node = path.reduce((parent, index) => parent?.$_content?.[index], model?.state.doc.root);
      return node?.$_tag === STR_TAG && typeof node.$_content[0] === "string" ? node.$_content[0] : undefined;
    },
/* browser-local:end */
    reveal(release,fence){
      if(!masked)return;
      qualify(model);fence();
      const style = model.root.plan.attrs.find(attr => attr.name === "style")?.value ?? null;
      const effects = new NativeEffects();
      try {
        write_native_attribute(effects, mount, "style", style, ownsMount);
        masked = false;
        qualify(model);
        fence();
        release(false);
      } catch (cause) {
        masked = true;
        throw effects.compensate(cause);
      }
    },
    at(path){return (qualifying ?? model)?.byPath.get(key(path))?.peer;},
    get size(){return model?.peers.size??0;},
    withdraw(reveal){
      if(!ownsMount())throw Error("lost Document withdrawal custody");
      const owned=new Map([...(model?.peers??[]),...(pending?.peers??[]),...unresolved]);
      owned.delete(mount);
      // Detach independently qualified peers even when another reentrant
      // hook has obstructed part of the withdrawn presentation.
      const safe = branchCustody(owned,model?.peers ?? new Map());
      const failures = [];
      const attempt = operation => { try { operation(); } catch (cause) { failures.push(cause); } };
      const templateHosts=new Map();
      for(const peer of owned.keys()) if(peer.nodeType===1) {
        const target=browser_realization_content_target(peer);
        if(target!==peer)templateHosts.set(target,peer);
      }
      const connectedHere = peer => {
        if (peer.isConnected && peer.ownerDocument === dom) return true;
        const host=templateHosts.get(dom.defaultView.Node.prototype.getRootNode.call(peer));
        return host!==undefined && connectedHere(host);
      };
      for (const peer of owned.keys()) {
        if (!connectedHere(peer) || !safe(peer)) continue;
        attempt(() => {
          check(ownsMount() && connectedHere(peer) && safe(peer), "Lost withdrawal custody");
          const parent = peer.parentNode;
          try { parent?.removeChild(peer); }
          catch (cause) {
            if (peer.parentNode === parent && ownsMount() && connectedHere(peer) && safe(peer)) {
              dom.defaultView.Node.prototype.removeChild.call(parent, peer);
            } else if (connectedHere(peer)) {
              throw cause;
            }
          }
          check(!connectedHere(peer), "An owned peer remained connected after withdrawal");
        });
      }
      for (const version of [model, pending]) for (const attr of version?.root.plan.attrs ?? []) {
        if (attr.name === "style" || mount.getAttribute(attr.name) !== attr.value) continue;
        attempt(() => {
          check(ownsMount(), "Lost root attribute withdrawal custody");
          mount.removeAttribute(attr.name);
          check(!mount.hasAttribute(attr.name), "Withdrawn root attribute remained installed");
        });
      }
      // Retire an authored root style independently of an overlapping branch.
      // Compare the qualified masked form before CSSOM reveal normalizes it.
      const style = mount.getAttribute("style");
      const maskedStyle = plan => maskedAttrs(plan).find(attr => attr.name === "style").value;
      if ([model, pending].some(version => version?.root.plan.attrs.some(attr => attr.name === "style")
        && style === maskedStyle(version.root.plan))) {
        attempt(() => {
          check(ownsMount() && mount.getAttribute("style") === style, "Lost root style withdrawal custody");
          const mask = maskedStyle({attrs:[]});
          withdrawalMask = mask;
          mount.setAttribute("style", mask);
          check(ownsMount() && mount.getAttribute("style") === mask, "Cannot isolate the Document concealment style");
        });
      }
      if ([...owned.keys()].some(connectedHere)) failures.push(new Error("Withdrawn peers overlap unowned native content."));
      if (failures.length) throw new AggregateError(failures, "Document withdrawal did not finish.");
      check(ownsMount(), "Lost withdrawal custody before reveal");
      if (withdrawalMask !== undefined) {
        if (mount.getAttribute("style") === withdrawalMask) {
          mount.removeAttribute("style");
          check(ownsMount() && !mount.hasAttribute("style"), "Withdrawn presentation style remained installed");
        }
        reveal(false);
      } else reveal();
      check(ownsMount(), "Lost withdrawal custody during reveal");
    },
    release(){model=undefined;pending=undefined;unresolved.clear();},
  };
}
