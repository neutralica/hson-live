import { emitBrowserQueryData, readBrowserQueryLayout } from "../../../internal/browser-query-plan.js";
import { action_event_arguments } from "../../../internal/action-args.js";
import { deliverReviewedOutcome } from "./browser-reviewed-outcomes.js";
import { matchHostedOutcomes } from "../../livemap/closed/browser-local-binding.js";
import { matchesBrowserQueryFallback } from "./browser-query-results.js";
import { browserPartExecution } from "./browser-part-execution.js";
import { browserLocalArgumentSignature } from "../../../internal/browser-local-plan.js";
import { make_local_actions } from "../../../internal/local-actions.js";
import { browserOccurrenceReturns } from "./browser-occurrence-returns.js";
import { decode_hson_data_internal, hson_data_from_value } from "../../data/hson-data.js";
import { hson_data_value } from "../../data/hson-data-state.js";
import { matchBrowserInformation, matchBrowserLocal } from "../../livemap/closed/browser-local-binding.js";

import { invocationDiagnostic, settleInvocation } from "./browser-invocation.js";

const now = performance.now.bind(performance);

/** The existing closed attachment owns the accepted position and sole native installation. */
export function provisionBrowserLocal(plan, handlers, maintain, standingPlan, bindGraph, bindQueries) {
  const standing = bindGraph !== undefined || bindQueries !== undefined;
  if (typeof standingPlan !== "string") throw new TypeError("Missing reviewed local execution identity.");
  const catalog = [...plan.definitions].sort((a, b) => a.name < b.name ? -1 : 1);
  const definitions = new Map(catalog.map(definition => {
    const handler = handlers[definition.name];
    if (!Object.hasOwn(handlers, definition.name) || typeof handler !== "function") {
      throw new TypeError("Unresolved browser-local definition " + definition.name);
    }
    return [definition.name, { definition, handler }];
  }));
  const ordinaryParts = plan.query?.parts !== undefined;
  const layouts = new Map();
  function layoutAt(text) {
    if (!ordinaryParts || text === undefined) return plan.query;
    const remembered = layouts.get(text);
    if (remembered !== undefined) return remembered;
    const layout = readBrowserQueryLayout(text);
    if (layout.sites.some(site => !definitions.has(site.name))
      || layout.parts[0].some(site => {
        const signature = definitions.get(site.name)?.definition.signature;
        return signature === undefined || emitBrowserQueryData(signature) !== emitBrowserQueryData(site.signature);
      })) {
      throw new TypeError("Unlinked ordinary Part execution layout.");
    }
    if (layouts.size >= 2) layouts.delete(layouts.keys().next().value);
    layouts.set(text, layout);
    return layout;
  }
  const informationAt = (spec, state) => matchBrowserInformation(
    ordinaryParts ? {...plan, query: layoutAt(state?.queryLayout)} : plan, spec, state?.eventPlacements);
  const qualify = (spec, placements, grant, placement, queryLayout) => {
    const information = matchBrowserInformation(ordinaryParts ? {...plan, query: layoutAt(queryLayout)} : plan, spec, placements);
    if (placement !== undefined) {
      const [[recipe, id, , , spans], fallback] = placement;
      if (information !== id) return false;
      if (fallback !== undefined && spans !== undefined && !matchesBrowserQueryFallback(plan.query.outputs[recipe], fallback, spans)) {
        throw new TypeError("Unqualified hosted Event fallback text");
      }
      return true;
    }
    return (grant?.eventInformation !== false && information !== undefined
        && (grant === undefined || grant.queryInputs !== undefined))
      || (grant === undefined || !standing || grant.standingExecution === standingPlan)
        && (matchBrowserLocal(plan, spec, placements) !== undefined || matchHostedOutcomes(plan, spec) !== undefined);
  };
  return { plan, qualify, attach({ current, ready, publicationReady, publish, native, report, metrics, record }) {
    let part;
    const query = bindQueries?.(plan.query, handlers, { ready: publicationReady, report,
      publish(pending, check, installed) {
        if (!publicationReady() || accepting) throw new Error("Unavailable executable Query publication.");
        const state = current();
        accepting = true;
        try { acceptGraph(state, maintained.preparePart(state, pending), check, installed); }
        finally { accepting = false; }
      },
    });
    const maintained = maintain?.(plan.maintained, metrics, plan.graph,
      query !== undefined || plan.graph?.parts !== undefined
        ? (pending, root) => [...query?.text(pending?.lane === undefined ? pending : undefined, root,
          index => part?.read(index, pending)) ?? [],
          ...part?.textResults(pending) ?? []] : undefined, plan.document,
      (id, pending) => part?.visitorText(id, pending) ?? []);
    let active, localRevision = 0;
    let accepting = false, queryExecutionGranted = false, queryInformationGranted = false;
    const executor = make_local_actions(source => source.context);
    for (const [name, { definition, handler }] of definitions) {
      const requiresArgs = definition.bindings.length === 0
        || browserLocalArgumentSignature(definition.bindings[0], name, plan.extraction, definition.signature) !== "[]";
      if (definition.signature === undefined) executor.registry.define(name, handler, { args: { required: requiresArgs } });
      else executor.registry.define(name, (_context, data) => {
        const args = definition.signature.parameters.map(parameter => {
          const value = data?.entries()?.find(([key]) => key === parameter.name)?.[1];
          return parameter.exactData ? value : value?.materialize();
        });
        return Reflect.apply(handler, undefined, args);
      }, { signature: definition.signature });
    }

    let graph;
    if (ordinaryParts || plan.graph?.parts !== undefined || plan.graph?.regions?.some(region => region.branches.some(branch => branch.parts?.length))) {
      part = browserPartExecution(plan.graph?.parts ?? [], handlers, {
      ready: () => publicationReady() && (!ordinaryParts || queryExecutionGranted), report,
      sourceLost: ordinaryParts ? query.sourceLost : maintained.sourceLost,
      select(operand, type) {
        if (ordinaryParts) {
          const sample = query.select(operand);
          return sample.producers.length && !query.producersReady(sample.producers) ? {producers: [], pending: true}
            : {...sample, producers: []};
        }
        const sample = maintained.select(operand, type);
        // Standalone Part code cannot receive provisional results from the Data graph.
        if (sample === undefined) return;
        if (!sample.withdrawn && sample.producers.some(source => graph?.current(source) !== true)) return {producers: [], pending: true};
        return {...sample, producers: []};
      },
      publish(lane, result, check, installed) {
        const path = maintained.partNativePath(lane);
        if (!publicationReady() || accepting || path === undefined || native.at(path) === undefined) throw new Error("Unavailable Part executable proposal.");
        const state = current();
        accepting = true;
        try { acceptGraph(state, maintained.preparePart(state, {lane, result}), check, installed); }
        finally { accepting = false; }
      },
      });
    }
    function refreshParts() {
      if (part === undefined || !publicationReady()) return;
      if (!ordinaryParts) part.visitor(maintained.visitorParts());
      part.refresh();
    }
    const returns = plan.graph?.returns?.length ? browserOccurrenceReturns(plan, handlers, {
      discard: maintained.discard,
      report,
      materialize: value => hson_data_from_value(value).materialize(),
      destination(site) {
        const state = current();
        return state === undefined ? undefined : maintained.documentDestination(state, site)?.epoch;
      },
      snapshot(site) {
        const state = current();
        return state === undefined ? undefined : maintained.documentSnapshot(state, site.document.input.role);
      },
      current(record) {
        return current()?.events.records.some(item => item.token === record.token && item.spec.id === record.spec.id);
      },
      publish(site, value, check, lifetime, record, currentNative) {
        const subject = maintained.eventSubject(record);
        if (!publicationReady() || accepting || subject === undefined || !currentNative()) {
          throw new Error("Unavailable one-shot Event publication.");
        }
        const state = current();
        accepting = true;
        try { acceptGraph(state, maintained.prepareField(state, site, value, lifetime), () => {
          check();
          if (!currentNative()) throw new Error("Displaced one-shot native placement.");
        }, () => graph?.refresh()); }
        finally { accepting = false; }
      },
    }) : undefined;
    function closeGraph() {
      graph?.dispose(false);
      graph = undefined;
    }

    function acceptGraph(state, prepared, check, installed) {
      native.verify();
      check();
      if (current() !== state || !publicationReady()) throw new Error("Obsolete authored executable proposal.");
      if (prepared !== undefined) prepared.accept();
      installed();
      if (part !== undefined) queueMicrotask(refreshParts);
      if (prepared === undefined) return;
      if (prepared.changed) metrics.localRevision = ++localRevision;
      if (!prepared.unchanged) publish(prepared.state, () => {
        check();
        if (current() !== state) throw new Error("Displaced authored executable result.");
      }, () => {}, prepared.projection);
    }

    function refreshGraph() {
      if (!bindGraph) return;
      graph ??= bindGraph(plan.graph, handlers, {
        ready: publicationReady, select: maintained.select, producers: maintained.producers, report,
        publish(site, value, check, installed) {
          if (!publicationReady() || accepting) throw new Error("Unavailable authored executable proposal.");
          const state = current();
          accepting = true;
          try { acceptGraph(state, maintained.prepareField(state, site, value), check, installed); }
          finally { accepting = false; }
        },
        fail(site) {
          this.publish(site, undefined, () => {}, () => graph.refresh());
        },
      });
      graph.refresh();
    }

    // No handler, cleanup or native call runs while acceptance changes rights.
    function revoke(reason, compatibleCut = false, continuingExecution = false, continues) {
      const pauseParts = part !== undefined && (reason === "connection" || continuingExecution);
      const pauseGraph = bindGraph !== undefined && (reason === "connection" || continuingExecution && compatibleCut);
      if (pauseParts) part.pause();
      if (reason !== "settled" && reason !== "superseded") {
        if (reason !== "authority") {
          query?.clear();
          maintained?.retireVisitorOutcomes();
          if (!pauseParts) part?.clear();
          returns?.clear();
          if (pauseGraph) graph?.pause();
          else closeGraph();
        }
        if (!((pauseParts || pauseGraph) && (reason === "connection" || compatibleCut))
          && (!bindGraph || reason !== "authority")) maintained?.invalidate(reason);
      }
      const previous = active;
      if (previous === undefined || previous.occurrence && continues?.(previous.occurrence)) return;
      active = undefined;
      previous.slot.finish = undefined;
      previous.slot.report = undefined;
      metrics.localAttempts = 0;
      if (reason !== "settled") {
        record(previous.name, { execution: "cancelled", proposal: "none", native: "none", reason });
      }
      queueMicrotask(() => previous.abort.abort(reason));
    }

    return {
      hostOutcomes(record, currentNative) {
        const link = matchHostedOutcomes(plan, record.spec);
        if (link === undefined || !ready()) return;
        const currentOccurrence = () => ready() && currentNative()
          && current()?.events.records.some(item => item.token === record.token && item.spec.id === record.spec.id
            && matchHostedOutcomes(plan, item.spec) === link);
        return (status, args, result) =>
          deliverReviewedOutcome(record, link.effects, handlers, args, status, result, currentOccurrence, report);
      },
      get accepting() { return accepting; },
      schedule() { graph?.refresh(); graph?.resume(); query?.schedule(); refreshParts(); },
      get ownsAuthoredExecution() { return bindGraph !== undefined || ordinaryParts; },
      get retainsDerivedDisplay() { return maintained !== undefined; },
      get restoresQueryFallback() { return query !== undefined; },
      revoke,
      continueAuthority({base, successor}) {
        const continues = record => {
          if (!ordinaryParts && (base.eventPlacements === undefined || successor.eventPlacements === undefined)) return false;
          const predecessor = base.events.records.find(item => item.token === record.token && item.spec.id === record.spec.id);
          const index = predecessor && informationAt(predecessor.spec, base);
          return index !== undefined && successor.events.records.some(item => item.token === record.token
            && informationAt(item.spec, successor) === index);
        };
        revoke("authority", false, false, continues);
        return continues;
      },
      release() { revoke("disposed"); localRevision = 0; },
      advance(steps, cut, preserveVisitor) { maintained?.advance(steps, cut, preserveVisitor); part?.advance(steps, cut, preserveVisitor); },
      display(state, disclosed, fallbackOnly = false, standingExecution, documentRoles, partExecution, eventInformation = true) {
        const eventReady = disclosed && (!maintained || state.events.records.some(record => qualify(record.spec, state.eventPlacements, undefined, undefined, state.queryLayout)));
        const ownershipGranted = standingExecution === standingPlan;
        const informationGranted = eventInformation && query !== undefined && disclosed && state.queryInputs !== undefined
          && state.events.records.some(record => informationAt(record.spec, state) !== undefined);
        const granted = informationGranted || (standing ? ownershipGranted : eventReady);
        queryExecutionGranted = ownershipGranted && !fallbackOnly;
        queryInformationGranted = informationGranted && !fallbackOnly;
        if (!granted) {
          query?.clear();
          part?.clear();
          returns?.clear();
          closeGraph();
          maintained?.invalidate("grant");
          return { state, ready: false };
        }
        try {
          const layout = layoutAt(state.queryLayout);
          if (!fallbackOnly) query?.display(state.queryInputs, queryInformationGranted ? state.events.records : [], queryExecutionGranted, state.eventPlacements, layout);
          if (fallbackOnly) {
            part?.pause();
            returns?.clear();
            graph?.pause();
          } else {
            maintained?.prepareDocumentRoles(state.generation, documentRoles);
            if (ordinaryParts && state.queryLayout !== undefined) {
              if (queryExecutionGranted) part.prepare(state, layout.parts[1], layout.parts[0]);
              else part.clear();
            }
            else part?.prepare(state, partExecution);
            returns?.reconcile(state.events.records);
          }
          const display = maintained?.present(state, fallbackOnly, disclosed) ?? {state};
          if (!fallbackOnly) refreshGraph();
          return {...display, ready: !fallbackOnly};
        }
        catch (cause) {
          part?.clear();
          query?.clear();
          returns?.clear();
          closeGraph();
          if (bindGraph) maintained.invalidate("grant");
          report(cause);
          return { state, ready: false, blocked: maintained !== undefined };
        }
      },
      mayApply(rec) {
        if (!ready() || query !== undefined && !queryExecutionGranted) return false;
        if (maintained?.visitorEvent(rec) !== undefined) return true;
        const state = current();
        const record = state?.events.records.find(candidate => candidate.spec.id === rec.spec.id && candidate.token === rec.token);
        return record !== undefined && (returns?.binding(record) ?? matchBrowserLocal(plan, record.spec, state.eventPlacements)) !== undefined;
      },
      mayPublish(rec) {
        return queryInformationGranted && informationAt(rec.spec, current()) !== undefined;
      },
      publish(rec, payload, currentNative) {
        if (!ready() || query === undefined || !queryInformationGranted) return;
        const {spec} = rec;
        const state = current();
        const authorityRecord = state?.events.records.find(record => record.spec.id === spec.id);
        const information = informationAt(spec, state);
        if (information !== undefined && payload !== undefined && authorityRecord?.token === rec.token && currentNative()) {
          query.capture(information, rec.token, hson_data_value(decode_hson_data_internal(payload)), () => {
            if (current() !== state || !currentNative()) throw new Error("Obsolete informational Event.");
          });
          if (ordinaryParts) refreshParts();
        }
      },
      invoke(rec, payload, subject, currentNative) {
        const {spec} = rec;
        if (!ready()) return;
        const state = current();
        const visitor = maintained?.visitorEvent(rec);
        if (visitor !== undefined) {
          const args = payload === undefined ? undefined : decode_hson_data_internal(payload);
          maintained.invokeVisitor(visitor, args, handlers, () => ready()
            && maintained.visitorEvent(rec) !== undefined && currentNative(), report);
          return;
        }
        const authorityRecord = state?.events.records.find(record => record.spec.id === spec.id);
        if (query !== undefined && !queryExecutionGranted) return;
        const binding = authorityRecord === undefined ? undefined : returns?.binding(authorityRecord) ?? matchBrowserLocal(plan, authorityRecord.spec, state.eventPlacements);
        if (binding === undefined) return;
        const args = payload === undefined ? undefined : decode_hson_data_internal(payload);
        if (returns && Object.hasOwn(binding, "signature")) {
          returns.invoke(binding, authorityRecord, args, currentNative);
          return;
        }
        if (state && graph !== undefined && spec.key === plan.graph.edit?.name) {
          const activeGraph = graph;
          accepting = true;
          try {
            const selected = action_event_arguments(args, { parameters: [{ name: "value", type: "str" }] });
            acceptGraph(state, maintained.prepareEdit(state, selected?.materialize()?.value), () => {
            if (graph !== activeGraph || native.at(spec.subject.path) !== subject) throw new Error("Obsolete draft edit.");
          }, () => activeGraph.refresh()); }
          catch (cause) { report(cause); }
          finally { accepting = false; }
          return;
        }
        const resolved = executor.resolve(spec.key);
        if (!state || !resolved) return;
        const positional = Array.isArray(authorityRecord.operand) && authorityRecord.operand.some(row => row[0] === "@apply");
        revoke("superseded");
        const abort = new AbortController(), slot = {report};
        const authored = state.eventPlacements !== undefined && informationAt(authorityRecord.spec, state) !== undefined;
        const attempt = {abort, slot, name: spec.key, ...(authored ? {occurrence: authorityRecord} : {})};
        active = attempt;
        metrics.localAttempts = 1;
        slot.finish = outcome => {
          if (attempt.occurrence && (!ready() || !currentNative() || !current()?.events.records.some(item =>
            item.token === authorityRecord.token && matchBrowserLocal(plan, item.spec, current().eventPlacements) === binding))) {
            revoke("authority");
            return;
          }
          record(spec.key, { execution: outcome.ok ? "succeeded" : "failed", proposal: "none", native: "none" });
          revoke("settled");
        };
        const start = now();
        try {
          const result = resolved.invoke(args, { context: Object.freeze({signal: abort.signal}),
            onFailure: invocationDiagnostic(slot), positional });
          settleInvocation(result, slot);
        } finally { metrics.localInvocationMs += now() - start; }
      },
    };
  } };
}
