import { emitBrowserQueryData, readBrowserQueryLayout } from "../../../internal/browser-query-plan.js";
import { action_event_arguments } from "../../../internal/action-args.js";
import { deliverReviewedOutcome } from "./browser-reviewed-outcomes.js";
import { matchHostedOutcomes } from "../../livemap/closed/browser-local-binding.js";
import { matchesBrowserQueryFallback } from "./browser-query-results.js";
import { browserPartExecution } from "./browser-part-execution.js";
import { browserLocalArgumentSignature } from "../../../internal/browser-local-plan.js";
import { qualify_receiving_selection } from "../../../internal/receiving-selection.js";
import { make_local_actions } from "../../../internal/local-actions.js";
import { browserOccurrenceReturns } from "./browser-occurrence-returns.js";
import { admit_data_input, decode_hson_data_internal, hson_data_from_value } from "../../data/hson-data.js";
import { hson_data_value } from "../../data/hson-data-state.js";
import { browserLocalCollection, browserLocalLabel, browserLocalOutput, matchBrowserInformation, matchBrowserLocal } from "../../livemap/closed/browser-local-binding.js";
import { prepareDecodedDocument } from "../../livemap/closed/semantic-document.js";

import { cancelInvocation, invocationDiagnostic, settleInvocation } from "./browser-invocation.js";

const now = performance.now.bind(performance);

// Escaped contexts and asynchronous settlements hold only a revocable slot.
function context(slot, binding) {
  const {capabilities, reads} = binding;
  const use = (operation, value) => {
    if (!slot.active) throw new Error("Obsolete browser-local execution.");
    return slot.active(operation, value);
  };
  return Object.freeze({
    signal: slot.signal,
    ...(reads?.length > 0 && { query: name => use("query", name) }),
    ...(capabilities.includes("publish") && { publish: value => use("publish", value) }),
    ...(capabilities.includes("read") && { read: () => use("read") }),
    ...(capabilities.includes("select") && { select: index => use("select", index) }),
    ...(capabilities.includes("propose") && { propose: index => use("propose", index) }),
    ...(capabilities.includes("focus") && { focus: () => use("focus") }),
  });
}

/** The existing closed attachment owns the accepted position and sole native installation. */
export function provisionBrowserLocal(plan, handlers, maintain, assign, observe, standingPlan, bindGraph, bindQueries) {
  const standing = plan.assignment?.standing === true || bindGraph !== undefined || bindQueries !== undefined;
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
  return { plan, qualify, attach({ current, ready, publicationReady, publish, native, report, metrics, record, informationReady }) {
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
    const maintained = maintain?.(plan.maintained, metrics, plan.assignment?.inputs, plan.graph,
      query !== undefined || plan.graph?.parts !== undefined
        ? (pending, root) => [...query?.text(pending?.lane === undefined ? pending : undefined, root,
          index => part?.read(index, pending)) ?? [],
          ...part?.textResults(pending) ?? []] : undefined, plan.document,
      (id, pending) => part?.visitorText(id, pending) ?? []);
    let data = plan.abi === 1 ? admit_data_input({index: 0}) : undefined, active, localRevision = 0;
    let accepting = false, queryExecutionGranted = false, queryInformationGranted = false;
    const selection = () => hson_data_value(data).entries[0][1];
    const executor = make_local_actions(source => source.context);
    for (const [name, { definition, handler }] of definitions) {
      const requiresArgs = definition.bindings.length === 0 || plan.assignment?.name === name && plan.assignment.mode !== "return"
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

    const observationOnly = observe !== undefined && catalog.every(definition => definition.bindings.length === 0);
    const observations = observe?.(plan.observations, {
      resolve: executor.resolve, report, metrics, informationReady,
    });
    const sampleInformation = () => {
      if (maintained) observations?.information(index => maintained.observed(index));
    };

    const result = assign?.(plan.assignment, {
      resolve: executor.resolve(plan.assignment.name), ready: publicationReady, current, report, record, metrics,
      prepare: (state, value, contract) => maintained.prepare(state, value, contract),
      verify() {
        const start = now();
        try { native.verify(); }
        finally { metrics.localVerifyMs += now() - start; }
      },
      install(prepared, fence, failed) {
        sampleInformation();
        localRevision++;
        metrics.localRevision = localRevision;
        if (prepared.unchanged) return;
        const start = now();
        try { publish(prepared.state, fence, failed, prepared.projection); }
        finally { metrics.localPublicationMs += now() - start; }
      },
    });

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
      if (!["settled", "superseded", "authority"].includes(reason)) {
        observations?.reset(compatibleCut ? "compatible-cut" : reason);
      }
      if (reason !== "settled" && reason !== "superseded") {
        if (reason !== "authority") {
          query?.clear();
          maintained?.retireVisitorOutcomes();
          if (!pauseParts) part?.clear();
          result?.reset(reason);
          returns?.clear();
          if (pauseGraph) graph?.pause();
          else closeGraph();
        }
        if (!((pauseParts || pauseGraph) && (reason === "connection" || compatibleCut))
          && ((!result && !bindGraph) || reason !== "authority")) maintained?.invalidate(reason);
      }
      const previous = active;
      if (previous === undefined || previous.occurrence && continues?.(previous.occurrence)) return;
      active = undefined;
      previous.slot.active = undefined;
      previous.slot.finish = undefined;
      previous.slot.report = undefined;
      metrics.localAttempts = 0;
      if (reason !== "settled") {
        record(previous.name, { execution: "cancelled", proposal: previous.proposal, native: previous.native, reason });
      }
      const { abort } = previous;
      cancelInvocation(abort, reason);
    }

    const collection = state => browserLocalCollection(plan, state.doc.root);
    const selectedLabel = (rows, index) => browserLocalLabel(plan, rows, index);

    function presentation(state, index = selection()) {
      const rows = collection(state);
      if (rows === undefined) throw new Error("Unavailable browser-local projected collection.");
      const label = selectedLabel(rows, index);
      const records = [];
      for (const output of plan.outputs) {
        const previous = browserLocalOutput(state.doc.root, output);
        if (previous === undefined) throw new Error("Unavailable browser-local presentation role.");
        const value = output.kind === "index" ? String(index) : label ?? previous;
        if (previous === value) continue;
        records.push({ domain: "graph", op: "replace-content", target: { kind: "path", path: [...output.path, 0, 0] },
          index: 0, replacement: value });
      }
      if (records.length === 0) return state;
      const changes = state.doc.scopes
        ? records.map(op => ({type: "scoped", op, effect: {added: [], created: [], styles: []}}))
        : [{type: "flat", operations: records}];
      const {state: doc} = prepareDecodedDocument(state.doc, changes, {metrics});
      return {...state, doc};
    }

    function planned(state, index) {
      const start = now();
      try { return presentation(state, index); }
      finally { metrics.localPlanMs += now() - start; }
    }
    function eventBinding(state) {
      const anchors = state.events.records.filter(({spec, token}) => token && spec.key === plan.assignment.name && qualify(spec));
      return anchors.length === 1 ? anchors[0] : undefined;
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
      get accepting() { return accepting || result?.busy === true; },
      schedule() { result?.schedule(); graph?.refresh(); graph?.resume(); query?.schedule(); refreshParts(); observations?.schedule(); },
      get ownsAuthoredExecution() { return bindGraph !== undefined || ordinaryParts; },
      get retainsDerivedDisplay() { return maintained !== undefined && !observationOnly; },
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
      release() { revoke("disposed"); data = undefined; localRevision = 0; },
      advance(steps, cut, preserveVisitor) { maintained?.advance(steps, cut, preserveVisitor); part?.advance(steps, cut, preserveVisitor); },
      display(state, disclosed, fallbackOnly = false, standingExecution, documentRoles, partExecution, eventInformation = true) {
        const eventReady = disclosed && (!maintained || state.events.records.some(record => qualify(record.spec, state.eventPlacements, undefined, undefined, state.queryLayout)));
        const ownershipGranted = standingExecution === standingPlan;
        const informationGranted = eventInformation && query !== undefined && disclosed && state.queryInputs !== undefined
          && state.events.records.some(record => informationAt(record.spec, state) !== undefined);
        const granted = informationGranted || (standing || observe !== undefined ? ownershipGranted && (standing || observationOnly || eventReady) : eventReady);
        queryExecutionGranted = ownershipGranted && !fallbackOnly;
        queryInformationGranted = informationGranted && !fallbackOnly;
        if (!granted) {
          query?.clear();
          part?.clear();
          observations?.information();
          result?.reset("grant");
          returns?.clear();
          closeGraph();
          maintained?.invalidate("grant");
          return { state, ready: false };
        }
        try {
          const layout = layoutAt(state.queryLayout);
          if (!fallbackOnly) query?.display(state.queryInputs, queryInformationGranted ? state.events.records : [], queryExecutionGranted, state.eventPlacements, layout);
          const binding = result && (standing ? standingPlan : eventBinding(state));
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
          const display = maintained ? maintained.present(state, fallbackOnly,
            result && ((sample, lifetime) => result.observe(sample, lifetime, binding)), disclosed) : {state: planned(state, selection())};
          if (!fallbackOnly) { sampleInformation(); refreshGraph(); }
          return {...display, ready: !fallbackOnly};
        }
        catch (cause) {
          part?.clear();
          query?.clear();
          result?.reset("grant");
          returns?.clear();
          closeGraph();
          if (result || bindGraph) maintained.invalidate("grant");
          observations?.information();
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
        if (plan.assignment?.name === spec.key) {
          if (plan.assignment.mode === "return") result.start(args, authorityRecord, positional);
          return;
        }
        revoke("superseded");
        const abort = new AbortController(), slot = { signal: abort.signal, report };
        const authored = state.eventPlacements !== undefined && informationAt(authorityRecord.spec, state) !== undefined;
        const attempt = { abort, slot, name: spec.key, proposal: "none", native: "none",
          ...(authored && binding.capabilities.length === 0 ? {occurrence: authorityRecord} : {}) };
        active = attempt;
        metrics.localAttempts = 1;
        // A verified progress frame keeps the exact admitted Document and
        // Event evidence. Every use still requires a current realized position.
        const check = position => {
          if (active !== attempt || !ready() || current() !== position || position.generation !== state.generation
            || position.doc !== state.doc || position.events !== state.events
            || (spec.subject.kind !== "document" && native.at(spec.subject.path) !== subject)) {
            throw new Error("Obsolete browser-local execution.");
          }
        };
        const verify = position => {
          check(position);
          const start = now();
          try { native.verify(); }
          finally { metrics.localVerifyMs += now() - start; }
          check(position);
        };
        slot.active = (operation, value) => {
          const position = current();
          check(position);
          if (operation === "query") {
            const entry = binding.reads.find(row => row[0] === value);
            if (entry === undefined) throw new Error("Unauthorized browser-local Query.");
            return maintained.query(entry[1]);
          }
          if (operation === "read") {
            const index = selection();
            return Object.freeze({ index, label: selectedLabel(collection(state), index) });
          }
          if (operation === "focus") {
            if (spec.subject.kind === "document" || !(subject instanceof HTMLElement)
              || !["button", "input", "select", "textarea"].includes(subject.localName)) {
              throw new Error("Unqualified browser-local focus subject.");
            }
            verify(position);
            HTMLElement.prototype.focus.call(subject, {preventScroll: true});
            verify(position);
            return;
          }
          if (attempt.proposal !== "none") throw new Error("Browser-local proposal already used.");
          attempt.proposal = "rejected";
          const start = now();
          try {
            let display, projection;
            try {
              if (operation === "publish") {
                const prepared = maintained.prepare(position, value);
                verify(position);
                if (prepared === undefined) { attempt.proposal = "unchanged"; return; }
                accepting = true;
                prepared.accept();
                sampleInformation();
                localRevision++;
                metrics.localRevision = localRevision;
                attempt.proposal = "mutation-accepted";
                if (prepared.unchanged) { attempt.native = "realized"; return; }
                display = prepared.state;
                projection = prepared.projection;
              } else {
                const selected = selection();
                qualify_receiving_selection(selected, value, index => selectedLabel(collection(state), index) !== undefined);
                if (value === selected) { verify(position); attempt.proposal = "unchanged"; return; }
                display = planned(position, value);
                const candidate = admit_data_input({index: value});
                verify(position);
                // No foreign code between the final fence and acceptance.
                accepting = true;
                data = candidate;
                localRevision++;
                metrics.localRevision = localRevision;
                attempt.proposal = operation === "propose" ? "result-accepted" : "mutation-accepted";
              }
            } finally { metrics.localAcceptanceMs += now() - start; }
            const installed = localRevision;
            const publishing = now();
            try {
              publish(display, () => {
                if (active !== attempt || current() !== position || installed !== localRevision) {
                  throw new Error("Displaced browser-local presentation.");
                }
              }, () => { attempt.native = "failed"; }, projection);
              attempt.native = "realized";
            } catch (cause) {
              attempt.native = "failed";
            } finally {
              if (maintained) metrics.localPublicationMs += now() - publishing;
            }
          } finally { accepting = false; }
        };
        slot.finish = outcome => {
          if (attempt.occurrence && (!ready() || !currentNative() || !current()?.events.records.some(item =>
            item.token === authorityRecord.token && matchBrowserLocal(plan, item.spec, current().eventPlacements) === binding))) {
            revoke("authority");
            return;
          }
          record(spec.key, { execution: outcome.ok ? "succeeded" : "failed", proposal: attempt.proposal, native: attempt.native });
          revoke("settled");
        };
        const start = now();
        try {
          let pending = false;
          const result = resolved.invoke(args, { context: context(slot, binding), onFailure: invocationDiagnostic(slot),
            positional,
            onPending() { pending = true; } });
          if (!pending) slot.active = undefined;
          settleInvocation(result, slot);
        } finally { metrics.localInvocationMs += now() - start; }
      },
    };
  } };
}
