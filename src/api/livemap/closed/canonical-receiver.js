import { unpackTerm } from "./document-term.js";
// Only this adapter sees the closed wire. Document preparation and path/lineage
// receipts are shared with the current wire. Every install checks local custody.
import { canonical_hson_graph_equal } from "../../../core/canonical-hson-equal.js";
import { acceptPackedDocument, preparePackedDocument, createDocumentMetrics } from "./semantic-document.js";
import { existingFingerprint } from "./semantic-agreement.js";
import { COMPILER_REVISION, matchedPin } from "./canonical-profile.js";
import { admitRules, INTERACTION_DEFINITION } from "./schema-rules.js";
import { carryEventCharge } from "./event-charge.js";
import { decodeEvent, decodeEventEdits, encodeEventEdits } from "./event-terms.js";
import { admitEventCut, prepareEventDelta, relocateEvents, eventCarrier } from "./events-core.js";
import { ordered_projected_object, ordered_projected_array } from "../../../core/ordered-projected-value.js";
import { projected_value_to_hson_root } from "../../../core/projected-value-graph.js";
import { encode_closed_exact_hson_value } from "../livemap.document.view-state-codec.js";
import { isBrowserQueryInputs } from "../../../internal/browser-query-plan.js";
import { byteLength, check, tuple, parseFrame, position, readResources, resources,
  commitment, digest, safeOrdinal } from "./interchange.js";

/* browser-local:start */
import { relocateEventPlacements, samePlacementPath } from "./browser-local-binding.js";
import { isEventPlacements } from "./closed-grant.js";
import { STR_TAG } from "../../../core/constants.js";
import { resolve_document_path } from "../livemap.document.path.js";

function checkPlacementLeaves(placements, root, qualify) {
  const leaves = new Set();
  for (const placement of placements ?? []) {
    const [, , , path, spans] = placement;
    const leaf = resolve_document_path(root, "document", path);
    const key = JSON.stringify(path);
    check(leaf?.$_tag === STR_TAG && typeof leaf.$_content[0] === "string" && !leaves.has(key)
      && (spans === undefined || spans.at(-1)[1] <= leaf.$_content[0].length), "Unqualified hosted Event text placement");
    if (qualify !== undefined) check(qualify(placement, leaf.$_content[0]), "Unbound hosted Event placement");
    leaves.add(key);
  }
}
/* browser-local:end */

const cutLimit = 64 * 1024 * 1024;
const commitLimit = 4 * 1024 * 1024;
function verifyEvents(events, cut, work) {
  const value = ordered_projected_object([["descriptors", ordered_projected_array(events.records.map(eventCarrier))]]);
  admitRules(1, INTERACTION_DEFINITION).validateData(value);
  const text = encode_closed_exact_hson_value(projected_value_to_hson_root(value), cut ? { maxPayloadBytes: cutLimit } : undefined);
  work.legacyEventBudgetBytes = byteLength(text);
  return work.legacyEventBudgetBytes;
}

function admitCut(text, external, opening, metrics, continuing, options) {
  const grant = Object.freeze({...external, ...(external.allowed && {allowed: Object.freeze([...external.allowed])})});
  check(!grant.mixed, "mixed registration custody");
  const profile = options.profile ?? "compact";
  const decodeExact = options.decodeValue;
  check(profile === "compact" || profile === "exact" && typeof decodeExact === "function", "Unavailable closed profile");
  const decodeValue = profile === "exact" ? (value, work, limits) => {
    if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      check(Object.keys(value).length === 1 && typeof value.exact === "string", "Invalid compatibility operand");
      return decodeExact(value.exact);
    }
    return unpackTerm(value, work, limits);
  } : undefined;
  const encodeRoot = profile === "exact" ? root => encode_closed_exact_hson_value(root, { maxPayloadBytes: cutLimit }) : undefined;
  const binding = position(grant, opening, profile);
  const [kind, tag, rev, qualification, term, owned, eventTerms, expected] = tuple(parseFrame(text, cutLimit), 8);
  check(kind === 0 && binding === tag && safeOrdinal(rev) && rev === grant.revision, "cut position");
  const [compiler, program] = tuple(qualification, 2);
  check(compiler === COMPILER_REVISION, "unmatched contract compiler");
  const rules = admitRules(program, grant.schemaDigest, matchedPin(grant.schemaDigest, grant.document, options.pins));
  check(Array.isArray(eventTerms) && (grant.disclose || !eventTerms.length), "cut disclosure");
  const specs = eventTerms.map(t => decodeEvent(t, grant.document));
  const doc = acceptPackedDocument({term, ...readResources(owned)}, rules.validate, {metrics, issued: continuing?.doc.ledger, decodeValue: decodeExact});
  check(JSON.stringify(resources(doc)) === JSON.stringify(owned), "noncanonical Document resources");
  const generation = Object.freeze({});
  const samePresentation = continuing !== undefined && canonical_hson_graph_equal(continuing.doc.root, doc.root)
    && JSON.stringify(resources(continuing.doc)) === JSON.stringify(owned);
/* browser-local:start */  const placements = grant.eventPlacements;
  if (placements !== undefined) {
    check(options.browserLocal && grant.disclose && isEventPlacements(placements), "Unqualified hosted Event continuity cut");
    checkPlacementLeaves(placements, doc.root);
  }
/* browser-local:end */  const events = admitEventCut(specs, /* browser-local:start */options.browserLocal ? {...grant,
    browserLocal: spec => options.browserLocal(spec, placements, grant, undefined, grant.queryLayout)} : /* browser-local:end */grant, doc.root, generation);
  const firstCharge = grant.disclose ? verifyEvents(events, true, metrics) : 0;
  const first = commitment(doc, events, grant.document, metrics, encodeRoot);
  check(first === expected, "wrong cut commitment");
  const queryInputs = external.queryInputs;
  check(queryInputs === undefined && grant.queryLayout === undefined
    /* browser-local:start */|| options.qualifyQuery?.(queryInputs, grant.queryLayout)/* browser-local:end */,
    "Unlinked hosted Query cut");
  check(queryInputs === undefined || (grant.standingExecution !== undefined || grant.disclose) && isBrowserQueryInputs(queryInputs), "Invalid hosted Query input cut");
/* browser-local:start */  if (placements !== undefined) {
    for (const placement of placements) {
      const fallback = placement[4] === undefined ? undefined : resolve_document_path(doc.root, "document", placement[3]).$_content[0];
      check(events.records.some(record => record.token && record.spec.id === placement[1]
        && options.browserLocal(record.spec, placements, grant, [placement, fallback])), "Unbound hosted Event cut placement");
    }
  }
/* browser-local:end */  const current = Object.freeze({doc, events, revision: rev, seal: first, generation, eventCharge: firstCharge,
    /* browser-local:start */...(placements === undefined ? {} : {eventPlacements: placements}),/* browser-local:end */
    ...(queryInputs === undefined ? {} : {queryInputs: Object.freeze([...queryInputs])}),
    /* browser-local:start */...(grant.queryLayout === undefined ? {} : {queryLayout: grant.queryLayout})/* browser-local:end */});
  return { current, grant, binding, profile, decodeValue, encodeRoot, continuesPresentation: samePresentation };
}

export function openCanonical(text, grant, opening, metrics = createDocumentMetrics(), previous = undefined, options = {}) {
/* browser-local:start */  const {browserLocal, qualifyQuery} = options;
/* browser-local:end */  let installed = admitCut(text, grant, opening, metrics, previous?.read(), options);
  function at(state) { check(installed?.current === state && state !== undefined, "obsolete binding or predecessor"); }
  return Object.freeze({
    withdraw() { installed = undefined; },
    read() { return installed?.current; },
    get profile() { return installed?.profile; },
    confirm(opening) {
      at(installed?.current);
      installed = { ...installed, binding: position(installed.grant, opening, installed.profile) };
    },
    installCut(text, grant, opening, work, options) {
      const prior = installed;
      at(prior?.current);
      check(grant.logicalMapId === prior.grant.logicalMapId && grant.incarnationId === prior.grant.incarnationId
        && grant.document === prior.grant.document && grant.schemaDigest === prior.grant.schemaDigest, "Displaced Document contract");
      const next = admitCut(text, grant, opening, work, prior.current, options/* browser-local:start */ && {...options, browserLocal, qualifyQuery}/* browser-local:end */);
      at(prior.current);
      check(installed === prior, "obsolete cut owner");
      // Validate the offered cut in full before retaining a predecessor. Only
      // an authority-qualified gap with identical effective evidence can do so.
      const current = prior.current;
      const continues = options?.continuous === true && next.continuesPresentation
        && next.profile === prior.profile && next.current.seal === current.seal
        && JSON.stringify(next.current.queryInputs) === JSON.stringify(current.queryInputs)
        /* browser-local:start */&& JSON.stringify(next.current.eventPlacements) === JSON.stringify(current.eventPlacements)
        && JSON.stringify(next.current.queryLayout) === JSON.stringify(current.queryLayout)/* browser-local:end */
        && Object.keys(grant).every(key => key === "revision" || key === "queryInputs"
          /* browser-local:start */|| key === "eventPlacements" || key === "queryLayout"/* browser-local:end */
          || JSON.stringify(grant[key]) === JSON.stringify(prior.grant[key]))
        && Object.keys(prior.grant).length === Object.keys(grant).length;
      if (continues) next.current = current.revision === next.current.revision ? current
        : Object.freeze({ ...current, revision: next.current.revision });
      installed = next;
      return Object.freeze({ successor: next.current, continues, continuesPresentation: next.continuesPresentation,
        assertCurrent() { at(next.current); } });
    },
    prepare(text, work = createDocumentMetrics(), options = {}) {
      const accepted = installed;
      const base = accepted?.current;
      at(base);
      const { grant, binding, decodeValue, encodeRoot } = accepted;
      const { generation } = base;
      let packet = parseFrame(text, commitLimit);
      let queryInputs = base.queryInputs;
/* browser-local:start */      let offeredPlacements, queryLayout = base.queryLayout;
      if (packet[0] === 3 && packet.length === 6) {
        const [, revision, proof, inputs, placements, layout] = packet;
        check(browserLocal && queryLayout !== undefined && placements === null
          && isBrowserQueryInputs(inputs) && qualifyQuery?.(inputs, layout)
          && proof === digest([queryInputs, inputs, queryLayout, layout]), "Invalid hosted Query layout successor");
        queryLayout = layout;
        queryInputs = Object.freeze(inputs);
        packet = revision;
      } else if (packet[0] === 3 && packet.length === 5) {
        const [, revision, proof, inputs, placements] = packet;
        check(browserLocal && base.eventPlacements !== undefined && isEventPlacements(placements)
          && (inputs === null ? queryInputs === undefined : isBrowserQueryInputs(inputs) && inputs.length === queryInputs?.length)
          && proof === digest([queryInputs, inputs, base.eventPlacements, placements]), "Invalid hosted Event placement successor");
        offeredPlacements = placements;
        queryInputs = inputs === null ? undefined : Object.freeze(inputs);
        packet = revision;
      } else /* browser-local:end */if (packet[0] === 3) {
        const [, revision, proof, inputs] = tuple(packet, 4);
        check(queryInputs !== undefined && isBrowserQueryInputs(inputs) && inputs.length === queryInputs.length
          && proof === digest([queryInputs, inputs]), "Invalid hosted Query input successor");
        queryInputs = Object.freeze(inputs);
        packet = revision;
      }
      const progress = packet[0] === 2;
      const prefix = packet.length === 8;
      const [, tag, prev, seal, docs, edits, want, fold] = tuple(packet, progress ? 4 : prefix ? 8 : 7);
      check((progress || packet[0] === 1) && binding === tag && base.revision === prev &&
        safeOrdinal(prev + 1) && seal === base.seal, "wrong predecessor, generation or grant");
/* browser-local:start */      let placements = offeredPlacements ?? base.eventPlacements;
      if (progress && offeredPlacements !== undefined) {
        // This successor can update slice boundaries on the exact installed relationships.
        check(offeredPlacements.length === base.eventPlacements.length
          && offeredPlacements.every(([recipe, id, subject, text], index) => {
            const previous = base.eventPlacements[index];
            return previous[0] === recipe && previous[1] === id
              && samePlacementPath(previous[2], subject) && samePlacementPath(previous[3], text);
          }), "Unqualified hosted Event placement lifetime");
      }
/* browser-local:end */      let doc = base.doc, events = base.events, eventCharge = base.eventCharge, after = seal, steps = [], suppressed = false;
      if (!progress) {
        check(Array.isArray(docs) && Array.isArray(edits) && docs.length + edits.length > 0 &&
          docs.length + edits.length <= 100000 && (grant.disclose || !edits.length), "operation count or disclosure");
        const eventEdits = decodeEventEdits(edits, grant.document);
        const foldedStates = [];
        const scopedCount = docs.filter(record => Array.isArray(record) && Array.isArray(record[0])).length;
        const promotion = !base.doc.scopes && scopedCount > 0;
        const prefixCount = Math.max(scopedCount - 1, 0) + Number(promotion);
        const hasPrefixes = prefixCount > 0;
        check(prefix === hasPrefixes, "scoped agreement arity");
        if (docs.length) {
          const prepared = preparePackedDocument(base.doc, docs, {...options, decodeValue, metrics: work,
            checkBefore(candidate, record) {
              if (promotion && !foldedStates.length && record.type === "scoped") foldedStates.push(existingFingerprint(candidate, work));
            },
            observeScopedPrefix(candidate, _i, ordinal) {
              if (ordinal < scopedCount - 1) foldedStates.push(existingFingerprint(candidate, work));
            }});
          doc = prepared.state;
          steps = prepared.steps;
          suppressed = prepared.changed === false && edits.length === 0;
        }
        if (hasPrefixes) {
          check(foldedStates.length === prefixCount &&
            digest(["P14D/scoped-prefixes/1", ...foldedStates], work) === fold, "wrong ordered scoped agreement");
        }
        const relocated = relocateEvents(base.events.records, steps, work);
/* browser-local:start */        const inherited = relocateEventPlacements(base.eventPlacements, steps);
        placements = offeredPlacements ?? inherited;
        if (offeredPlacements !== undefined) {
          const previous = new Set(base.eventPlacements.map(([,id]) => id));
          const additions = new Set(eventEdits.filter(edit => edit[0] === "add").map(edit => edit[2].id));
          check(offeredPlacements.every(([recipe,id,subject,text]) => previous.has(id)
            ? inherited.some(pair => pair[0] === recipe && pair[1] === id
              && samePlacementPath(pair[2],subject) && samePlacementPath(pair[3],text))
            : additions.has(id)), "Unqualified hosted Event placement lifetime");
        }
        const qualify = browserLocal && (spec => browserLocal(spec, placements, grant, undefined, queryLayout));
/* browser-local:end */        events = prepareEventDelta({generation, records: relocated}, [], eventEdits,
          {generation, grant/* browser-local:start */: qualify ? {...grant, browserLocal: qualify} : grant/* browser-local:end */, root: doc.root}, work);
/* browser-local:start */        if (placements !== undefined && offeredPlacements === undefined) {
          placements = placements.filter(placement => events.records.some(record =>
            record.token && record.spec.id === placement[1] && browserLocal(record.spec, placements, grant, [placement])));
        }
        if (qualify) check(events.records.every(r => r.spec.kind !== "browser" || qualify(r.spec)), "Unqualified local Event successor.");
/* browser-local:end */
        if (edits.length) {
          const canonical = encodeEventEdits(relocated, events.records.map(r => r.spec), grant.document);
          check(JSON.stringify(edits) === JSON.stringify(canonical), "noncanonical Event edits");
          work.checkedExplicitEventEdits = edits.length;
        }
        if (grant.disclose && events.records !== base.events.records) {
          if (!options.fullEventCheck && carryEventCharge(base.events.records, events.records, eventCharge, work)) {
            work.carriedEventBudgetBytes = eventCharge;
          } else {
            eventCharge = verifyEvents(events, false, work);
          }
        }
        after = commitment(doc, events, grant.document, work, encodeRoot);
        check(after === want, "wrong combined successor");
        if (suppressed) { check(after === seal, "suppressed operation changed state"); steps = []; }
      }
/* browser-local:start */      if (placements !== undefined && (!progress || offeredPlacements !== undefined)) {
        checkPlacementLeaves(placements, doc.root, (placement, fallback) => events.records.some(record =>
          record.token && record.spec.id === placement[1] && browserLocal(record.spec, placements, grant, [placement, fallback])));
      }
/* browser-local:end */      const successor = Object.freeze({doc, events, generation, revision: prev + 1, seal: after, eventCharge,
        /* browser-local:start */...(placements === undefined ? {} : {eventPlacements: placements}),/* browser-local:end */
        ...(queryInputs === undefined ? {} : {queryInputs}), /* browser-local:start */...(queryLayout === undefined ? {} : {queryLayout})/* browser-local:end */});
      // Proposals and receipts remain private to the browser lifecycle owner.
      let consumed = false;
      return Object.freeze({ install() {
        check(!consumed, "proposal already installed");
        at(base);
        consumed = true;
        check(installed === accepted, "obsolete synchronization context");
        installed = { ...accepted, current: successor };
        return Object.freeze({base, successor, steps, /* browser-local:start */progress, /* browser-local:end */assertCurrent() { at(successor); }});
      }});
    }
  });
}
