import { authored_event_attachment, sign_authored_event_occurrence } from "../../../internal/authored-event-occurrence.js";
import { hostedPartExecutionOpenings } from "./authority-part-execution.js";
import { hostedDocumentRolePaths } from "./authority-document-roles.js";
import { emitBrowserQueryData, isBrowserQueryLayout } from "../../../internal/browser-query-plan.js";
import { captureBrowserQueryInputs, compileBrowserQueries, iteratorQueryPlacements } from "./compile-browser-queries.js";
import { isBrowserStandingPlan } from "../../../internal/browser-local-plan.js";
import { iteratorPublication } from "../../livemap/livemap.iterator-publication.js";
// Compact publication for the retained ordinary Document profile.
import { projected_value_from_hson_node } from "../../../core/projected-value-graph.js";
import { portable_document_scoped_effect } from "../../livemap/livemap.document.scoped-effects.js";
import { canonical_flat_correspondence } from "../../livemap/livemap.document.flat-effects.js";
import { document_path_effect_for_graph_operation,map_document_operation_path } from "../../livemap/livemap.document.path.js";
import { encode_portable_document_stylesheet } from "../../../internal/css/portable-document-stylesheet.js";
import { scoped_disposable_subject_label } from "../../livemap/livemap.document.scoped-quad-codec.js";
import { map_scoped_css_operation } from "../../livemap/livemap.document.scoped-css.js";
import { remap_portable_document_css_identities } from "../../../internal/css/css-identity-translation.js";
import { project_authority_interaction_state_internal } from "../../interactions/interactions.projection.js";
import { interaction_descriptors_from_root } from "../../../internal/interaction-partitions.js";
import { matchBrowserInformation, matchBrowserLocal, matchHostedOutcomes, qualifyBrowserLocalRoles, selectHostedOccurrences, relocateEventPlacements, samePlacementPath } from "../../livemap/closed/browser-local-binding.js";
import { eventFingerprint, admitEventCut, fromEventCarrier, isBrowserInformationEvent, relocateEvents } from "../../livemap/closed/events-core.js";
import { encode_exact_hson_value } from "../../livemap/livemap.document.view-state-codec.js";
import { HOSTED_MAX_SNAPSHOT_BYTES } from "../../livemap/livemap.hosted-limits.internal.js";
import { CompactDocumentLimit, packOperation, packTerm } from "../../livemap/closed/document-term.js";
import { commitment, packState, packedStateSeal, position, digest, check } from "../../livemap/closed/interchange.js";
import { encodeEventEdits } from "../../livemap/closed/event-terms.js";
import { schemaOffer } from "./schema-authority.js";
import { admitRules } from "../../livemap/closed/schema-rules.js";
import { COMPILER_REVISION } from "../../livemap/closed/canonical-profile.js";

export function exceedsCompactDocumentProfile(error) { return error instanceof CompactDocumentLimit; }

function events(root,grant,ordinary,browserLocal,execute,placements,strict = false) {
  if(!grant.disclose)return [];
  if (isBrowserStandingPlan(browserLocal) && browserLocal.query === undefined && browserLocal.graph?.edit === undefined && !browserLocal.graph?.returns?.length && !browserLocal.graph?.hostedOutcomes?.length) browserLocal = undefined;
  check(root,"Missing authorized Event state");
  const returns = browserLocal?.graph?.returns;
  const occurrenceNames = new Set(returns?.map(site => site.name));
  const occurrences = !returns || grant.standingExecution === undefined ? undefined : selectHostedOccurrences(browserLocal,
    interaction_descriptors_from_root(projected_value_from_hson_node(root)).map(fromEventCarrier));
  const route = browserLocal === undefined ? ordinary : { ...ordinary,
    hostedOutcomes(descriptor) {
      return grant.standingExecution !== undefined && matchHostedOutcomes(browserLocal, fromEventCarrier(descriptor)) !== undefined;
    },
    browserLocal(descriptor) {
    const spec = fromEventCarrier(descriptor);
    if (grant.eventInformation !== false && matchBrowserInformation(browserLocal, spec, placements) !== undefined) return true;
    if (isBrowserInformationEvent(spec)) return false;
    if (!execute) return false;
    if (occurrenceNames.has(spec.key)) return occurrences?.has(spec.id) === true;
    const permitted = matchBrowserLocal(browserLocal, spec, placements) !== undefined;
    if (!permitted && strict && placements === undefined) throw new Error("Unresolved or incompatible browser-local Event for " + spec.key);
    return permitted;
  }};
  const selected=project_authority_interaction_state_internal(root,new Set([grant.document]),route);
  return interaction_descriptors_from_root(projected_value_from_hson_node(selected)).map(descriptor => {
    const spec = fromEventCarrier(descriptor);
    const id = occurrences?.get(spec.id);
    return id === undefined ? spec : {...spec, id};
  });
}

function capture(aggregate,effective,ordinary,registryDigest,system,browserLocal,strict,cut = false) {
  check(ordinary && ordinary.eventActions === undefined && effective.libraries.length===1&&effective.libraries[0].name===ordinary.document
    && effective.libraries[0].mode==="document" && !effective.writableDocuments.length && !effective.local.length,
  "Selected closed receiving profile");
  const entry=effective.libraries[0], disclosure=effective.hasSystemFeature("interactions");
  const captured=aggregate.captureSelectedLibraries([entry.name],system===undefined&&disclosure,true);
  const source=captured.libraries[0];
  check(source?.name===entry.name,"Selected Document unavailable");
  const identity=aggregate.libraryBindings().find(binding=>binding.name===entry.name)?.identity;
  check(identity,"Selected Document binding");
  const css=source.css??encode_portable_document_stylesheet(aggregate.stylesheet(identity));
  const doc=source.scopes?{root:source.root,scopes:source.scopes,css}
    :{root:source.root,...canonical_flat_correspondence(source.root,css,source.quads)};
  const execute = effective.standingExecution !== undefined;
  const information = disclosure ? effective.informationLibraries : undefined;
  const reviewedIterator = browserLocal?.query?.events.some(event => event.subject !== undefined);
  if (!execute && information === undefined || reviewedIterator && !disclosure) browserLocal = undefined;
  const ownedExecution = isBrowserStandingPlan(browserLocal) || browserLocal?.observations !== undefined;
  const eventSource = aggregate.iteratorEventSources()?.get(entry.name);
  const registrationsVisible = eventSource === undefined || effective.includesLibrary(eventSource);
  let heldBrowserLocal;
  let queryInputs, placements, queryLayout, currentQuery;
  const qualifyRoles = ownedExecution || disclosure && registrationsVisible;
  if (qualifyRoles && browserLocal && (strict || cut && browserLocal.abi === 2 || browserLocal.query !== undefined)) {
    try {
      qualifyBrowserLocalRoles(browserLocal, doc.root, browserLocal.abi === 2 && !reviewedIterator ? aggregate.maintainedCoordinates(entry.name) : undefined,
        doc.scopes?.subjects ?? doc.subjects);
      if (browserLocal.query !== undefined) {
        const signatures = new Map(browserLocal.query.sites.map(site => [site.name, site.signature]));
        if (browserLocal.query.parts !== undefined) {
          for (const definition of browserLocal.definitions) if (definition.signature !== undefined) signatures.set(definition.name, definition.signature);
          currentQuery = compileBrowserQueries(aggregate, entry.name, name => signatures.get(name), undefined,
            {captureOwners: true, execute, discloseEvents: disclosure && effective.eventInformation !== false});
          const approved = new Set(browserLocal.definitions.map(definition => definition.name));
          const libraries = new Set(browserLocal.query.inputs.flatMap(input => input.libraries));
          check(currentQuery.sites.every(site => approved.has(site.name))
            && currentQuery.inputs.every(input => input.libraries.every(library => libraries.has(library))), "Unlinked hosted Query relationship");
          queryLayout = emitBrowserQueryData(currentQuery);
          check(isBrowserQueryLayout(queryLayout), "Hosted Query layout exceeds its receiving budget");
        } else if (reviewedIterator) placements = iteratorQueryPlacements(aggregate, entry.name, browserLocal.query, cut);
        else {
          const current = compileBrowserQueries(aggregate, entry.name, name => signatures.get(name));
          check(current !== undefined && emitBrowserQueryData(current) === emitBrowserQueryData(browserLocal.query),
            "Displaced hosted Query relationship");
        }
        queryInputs = captureBrowserQueryInputs(aggregate, currentQuery ?? browserLocal.query, execute ? undefined : information);
      }
    } catch (cause) {
      if (strict) throw cause;
      browserLocal = undefined;
      heldBrowserLocal = true;
      placements = currentQuery = queryLayout = queryInputs = undefined;
    }
  }
  const standingExecution = ownedExecution && !heldBrowserLocal ? effective.standingExecution : undefined;
  const documentRoles = cut && standingExecution !== undefined ? hostedDocumentRolePaths(browserLocal, captured.revision) : undefined;
  const partExecution = cut && standingExecution !== undefined ? hostedPartExecutionOpenings(browserLocal, captured.revision) : undefined;
  const grantFields = {...effective.authority,document:entry.name,revision:captured.revision,schemaDigest:entry.schemaDigest,
    registryDigest,projectionDigest:effective.digest,disclose:disclosure,
    ...(standingExecution === undefined ? {} : { standingExecution }),
    ...(effective.eventInformation === false ? {eventInformation: false} : {}),
    ...(effective.eventContinuity && (placements !== undefined || browserLocal?.query?.continuity && queryLayout !== undefined) ? {eventContinuity: true} : {}),
    ...(documentRoles === undefined ? {} : { documentRoles }),
    ...(partExecution === undefined ? {} : {partExecution}),
    ...(!cut || queryLayout === undefined ? {} : {queryLayout}),
    ...(!cut || queryInputs === undefined ? {} : {queryInputs})};
  const activeBrowserLocal = currentQuery === undefined ? browserLocal : {...browserLocal, query: currentQuery};
  const specs=registrationsVisible ? events(system??captured.system,grantFields,ordinary,activeBrowserLocal,execute,placements,strict) : [];
  if (placements !== undefined) placements = placements.filter(([, id]) => specs.some(spec => spec.id === id));
  return {grant:grantFields,identity,doc,specs,registrationsVisible,heldBrowserLocal,queryInputs,queryLayout,placements,schema:()=>aggregate.librarySchema(identity)};
}

function samePlacement(a,b) {
  return a[0] === b[0] && samePlacementPath(a[2],b[2]) && samePlacementPath(a[3],b[3]);
}

function publishPlacements(grant,specs,placements,relocated,prior) {
  if (placements === undefined) return {specs};
  const sourceFor = new Map(), wireFor = new Map();
  const selected = placements.map(placement => {
    const [recipe, source, subject, text, ...lexicalSpans] = placement;
    const continuing = relocated?.find(candidate => prior.eventOrigins?.get(candidate[1]) === source && samePlacement(placement,candidate));
    const id = continuing?.[1] ?? sign_authored_event_occurrence(
      "event-" + digest([grant.incarnationId,grant.document,grant.revision,recipe,subject,text]).slice(0,32),
      grant.document, authored_event_attachment(source));
    sourceFor.set(id, source);
    wireFor.set(source, id);
    return [recipe,id,subject,text,...lexicalSpans];
  }).sort((a,b) => a[1] < b[1] ? -1 : 1);
  return {specs:specs.map(spec => wireFor.has(spec.id) ? {...spec,id:wireFor.get(spec.id)} : spec),
    eventPlacements:selected,eventOrigins:sourceFor};
}

function documentPathSteps(steps) {
  return steps.map(step => {
    const effect = document_path_effect_for_graph_operation(step.operation);
    return {operation:step.operation,root:step.after,mapPath:path=>map_document_operation_path(path,effect,step.operation.lineage)};
  });
}

function permitsLayoutMovement(rows, before, after, steps) {
  const successor = new Map(after.map(spec => [spec.id, spec]));
  return rows.every(row => {
    const sources = before.filter(spec => isBrowserInformationEvent(spec) && spec.subject.path !== undefined
      && row.every((part, index) => part === spec.subject.path[index]));
    return sources.length > 0 && sources.every(spec => {
      let path = spec.subject.path;
      for (const step of steps) {
        path = step.mapPath(path);
        if (path === undefined) return false;
      }
      const next = successor.get(spec.id);
      return next !== undefined && next.subject.library === spec.subject.library
        && samePlacementPath(path, next.subject.path) && eventFingerprint(spec) === eventFingerprint(next);
    });
  });
}

function permitsItemMovement(view, prior, next, steps) {
  if (prior.grant.eventContinuity !== true || !view.eventRows.length || !next?.length) return false;
  const successor = relocateEventPlacements(prior.eventPlacements, steps);
  return view.eventRows.every(row => prior.eventPlacements?.some(([, id, subject]) =>
    row.every((part,index) => part === subject[index]) && successor?.some(candidate =>
      candidate[1] === id && next.some(pair => prior.eventOrigins?.get(id) === pair[1] && samePlacement(pair,candidate)))));
}

/**
 * @internal
 * @param {import("../../livemap/livemap.internal.js").InternalLiveMapAggregateAuthority} aggregate
 * @param {import("../locus.projection.js").LocusEffectiveProjection} effective
 * @param {import("../../../internal/ordinary-hosted-locus.js").OrdinaryEventProjection | undefined} ordinary
 * @param {string} registryDigest
 * @param {string} id
 * @param {number} sequence
 * @param {import("./closed-publication.types.js").ClosedRulePin} [pin]
 * @param {import("./closed-publication.types.js").ClosedProfile} [profile]
 * @returns {import("./closed-publication.types.js").ClosedCut}
 */
export function publishClosedCut(aggregate,effective,ordinary,registryDigest,id,sequence,pin,profile="compact",browserLocal,strictBrowserLocal = false) {
  const captured=capture(aggregate,effective,ordinary,registryDigest,undefined,browserLocal,strictBrowserLocal,true);
  const {doc,schema,heldBrowserLocal}=captured;
  const {specs,eventPlacements,eventOrigins}=publishPlacements(captured.grant,captured.specs,captured.placements);
  const grant=Object.freeze({...captured.grant,...(eventPlacements === undefined ? {} : {eventPlacements})});
  const opening={id,sequence}, offer=schemaOffer(schema());
  check(offer.pin.definition===grant.schemaDigest,"Unqualified rule association");
  check(pin === undefined || pin.document === grant.document, "Unqualified rule Library binding");
  admitRules(offer.wire,grant.schemaDigest,pin);
  const packed = packState(doc, specs, grant.document, undefined, encoder(profile, true));
  const seal = packedStateSeal(packed);
  return {grant,opening,seal,scoped:!!doc.scopes,profile,...(heldBrowserLocal && {heldBrowserLocal}),
    ...(browserLocal?.graph?.returns?.length || grant.eventPlacements !== undefined || grant.queryLayout !== undefined ? {occurrenceEvents: specs} : {}),
    ...(eventPlacements === undefined ? {} : {eventPlacements,eventOrigins}),cut:JSON.stringify([0,position(grant,opening,profile),grant.revision,
    [COMPILER_REVISION,offer.wire],...packed,seal])};
}

function encoder(profile, cut = false) {
  if (profile !== "exact") return undefined;
  if (cut) return value => encode_exact_hson_value(value, { maxPayloadBytes: HOSTED_MAX_SNAPSHOT_BYTES });
  // The broader profile can still carry compact operands under its live limit.
  return value => {
    try { return packTerm(value); }
    catch (cause) {
      if (!(cause instanceof CompactDocumentLimit)) throw cause;
      return { exact: encode_exact_hson_value(value) };
    }
  };
}

function packedScoped(operation,effect,encodeValue) {
  const portable=portable_document_scoped_effect(effect);
  const styles=portable.styles.map(({css,subjects})=>{
    const rename=new Map(subjects.map((s,i)=>[s.name,scoped_disposable_subject_label(i)]));
    return {css:remap_portable_document_css_identities(css,rename),paths:subjects.map(s=>s.path)};
  });
  if(operation.domain==="css"){
    let index=0;
    operation=map_scoped_css_operation(operation,()=>styles[index++].css);
    check(index===styles.length,"Authority stylesheet contribution count");
  }
  const packed=packOperation(operation,undefined,encodeValue);
  if(!portable.created.length&&!portable.added.length&&!styles.length)return [packed];
  return [packed,portable.created,portable.added,styles.map(row=>operation.domain==="css"?row.paths:[row.css,row.paths])];
}

/**
 * @internal
 * @param {import("./closed-publication.types.js").ClosedTransition} transition
 * @returns {{frame: string, next: import("./closed-publication.types.js").ClosedPosition}}
 */
export function publishClosedTransition({aggregate,effective,ordinary,browserLocal,registryDigest,id,sequence,prior,commit,beforeSystem,afterSystem,graphSteps}) {
  const execute = effective.standingExecution !== undefined;
  if (prior.heldBrowserLocal || !execute && effective.informationLibraries === undefined) browserLocal = undefined;
  const {grant: nextGrant,doc,specs: authored,identity,registrationsVisible,queryInputs,queryLayout,placements}=capture(aggregate,effective,ordinary,registryDigest,afterSystem,browserLocal);
  const grant = {...nextGrant,
    ...(prior.grant.documentRoles === undefined ? {} : {documentRoles: prior.grant.documentRoles}),
    ...(prior.grant.partExecution === undefined ? {} : {partExecution: prior.grant.partExecution}),
    ...(prior.grant.queryLayout === undefined ? {} : {queryLayout: prior.grant.queryLayout}),
    ...(prior.grant.queryInputs === undefined ? {} : {queryInputs: prior.grant.queryInputs}),
    ...(prior.grant.eventPlacements === undefined ? {} : {eventPlacements: prior.grant.eventPlacements})};
  check(prior.grant.projectionDigest===grant.projectionDigest && prior.grant.standingExecution===grant.standingExecution
    && prior.grant.eventInformation === grant.eventInformation && prior.grant.eventContinuity === grant.eventContinuity
    && prior.opening.id===id
    && prior.opening.sequence===sequence && prior.grant.revision===commit.prevRev && grant.revision===commit.rev,
    "Prepared authority position changed");
  const beforeEvents=registrationsVisible ? prior.occurrenceEvents ?? events(beforeSystem,grant,ordinary,browserLocal,execute) : [];
  const eventGrant = browserLocal === undefined ? grant : {...grant, browserLocal: spec =>
    prior.occurrenceEvents?.includes(spec) === true || grant.eventInformation !== false && matchBrowserInformation(browserLocal, spec) !== undefined
    || execute && (matchBrowserLocal(browserLocal, spec) !== undefined || matchHostedOutcomes(browserLocal, spec) !== undefined)};
  const view=iteratorPublication.get(commit)?.get(grant.document);
  const structural=graphSteps?.get(identity)??[];
  const structuralPaths=documentPathSteps(structural);
  const layoutContinuity = view?.eventRows !== undefined && browserLocal?.query?.continuity === true
    && prior.grant.eventContinuity === true && queryLayout !== undefined && grant.eventInformation !== false
    && permitsLayoutMovement(view.eventRows, beforeEvents, authored, structuralPaths);
  const stock=view!==undefined && (view.eventRows === undefined ? !effective.includesLibrary(view.source)
    : !layoutContinuity && !permitsItemMovement(view,prior,placements,structuralPaths)) ? view : undefined;
  const steps=stock===undefined?structural:stock.alternative===undefined?[]:[stock.alternative];
  const oldRoot=steps[0]?.before??doc.root;
  const pathSteps=stock===undefined?structuralPaths:documentPathSteps(steps);
  const mapped=relocateEventPlacements(prior.eventPlacements,pathSteps);
  const {specs,eventPlacements,eventOrigins}=publishPlacements(grant,authored,placements,
    stock?.eventRows === undefined ? mapped : undefined,prior);
  const automatic=relocateEvents(admitEventCut(beforeEvents,eventGrant,oldRoot,{}).records,pathSteps);
  const encodeValue = encoder(prior.profile);
  const edits=encodeEventEdits(automatic,specs,grant.document), scoped=[], operations=[];
  const evidence=stock===undefined?commit.operations.flatMap((entry,index)=>entry.library!==grant.document
    || entry.operation.op==="ensure-quid"?[]:[{operation:entry.operation,witness:commit.replay.operations[index]}])
    :stock.alternative===undefined?[]:[{operation:stock.alternative.operation,witness:{scoped:stock.alternative.effect}}];
  const flat=evidence.find(({witness})=>witness.flat)?.witness.flat;
  if(flat) {
    operations.push(["f",evidence.filter(({operation})=>operation.domain==="graph").map(({operation})=>packOperation(operation,undefined,encodeValue)),flat.css,flat.subjects]);
  } else for (const {operation,witness} of evidence) {
    check(operation.domain==="graph"||operation.domain==="css","Invalid authority Document operation");
    if(witness.scoped){scoped.push(witness.scoped);operations.push(packedScoped(operation,witness.scoped,encodeValue));}
    else operations.push(["p",packOperation(operation,undefined,encodeValue)]);
  }
  const opening=prior.opening, tag=position(grant,opening,prior.profile);
  const seal=commitment(doc,{records:specs.map(spec=>({spec}))},grant.document,undefined,encoder(prior.profile,true));
  let body;
  if(!operations.length&&!edits.length){
    check(seal===prior.seal,"Hidden revision changed selected state");
    body=[2,tag,commit.prevRev,seal];
  } else {
    body=[1,tag,commit.prevRev,prior.seal,operations,edits,seal];
    const prefixes=scoped.slice(0,-1).map(effect=>effect.after);
    if(!prior.scoped&&scoped.length)prefixes.unshift(scoped[0].before);
    if(prefixes.length)body.push(digest(["P14D/scoped-prefixes/1",...prefixes]));
  }
  const previousInputs = prior.queryInputs ?? prior.grant.queryInputs;
  const changedInputs = queryInputs !== undefined && queryInputs.some((value,index) => value !== previousInputs?.[index]);
  const previousLayout = prior.queryLayout ?? prior.grant.queryLayout;
  const inherited = mapped?.filter(([,id]) => specs.some(spec => spec.id === id));
  if (queryLayout !== undefined && (queryLayout !== previousLayout || changedInputs)) {
    body = [3,body,digest([previousInputs,queryInputs,previousLayout,queryLayout]),queryInputs,null,queryLayout];
  } else if (eventPlacements !== undefined && JSON.stringify(inherited) !== JSON.stringify(eventPlacements)) {
    const inputs = queryInputs ?? null;
    body = [3,body,digest([previousInputs,inputs,prior.eventPlacements,eventPlacements]),inputs,eventPlacements];
  } else if (changedInputs) {
    body = [3,body,digest([previousInputs,queryInputs]),queryInputs];
  }
  return {frame:JSON.stringify(body), next:{grant,opening,seal,scoped:!!doc.scopes,profile:prior.profile,...(prior.occurrenceEvents === undefined ? {} : {occurrenceEvents: specs}),...(prior.heldBrowserLocal && {heldBrowserLocal:true}),
    ...(queryInputs === undefined ? {} : {queryInputs}), ...(queryLayout === undefined ? {} : {queryLayout}), ...(eventPlacements === undefined ? {} : {eventPlacements,eventOrigins})}};
}
