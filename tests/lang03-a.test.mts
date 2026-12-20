import { observe_authored_query } from "../src/internal/authored-queries.js";
import assert from "node:assert/strict";
import { test } from "node:test";
import { Hson, hsonLiveMap } from "../src/index.js";
import { observe_authored_event } from "../src/api/transform/parsers/tokenize-hson.js";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.js";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.js";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.js";
import { parse_ordered_json_text } from "../src/core/exact-data-codec.js";
import { extract_event_arguments, read_event_argument_plan } from "../src/internal/event-argument-plan.js";
import { fromEventCarrier } from "../src/api/livemap/closed/events-core.js";
import { complete_authored_event } from "../src/internal/editor-introspection/event-completion.js";
import { complete_query_predicate } from "../src/internal/editor-introspection/predicate.js";

test("portable Event guards preserve optional absence, exact scalar values and runtime faults", () => {
  const guarded = Hson.event`<hson:event on="predicate"
    data:actual=^{event.detail.payload} data:expected=^{event.detail.target}
    when={^{actual."a.b"?} IS ^{expected.0?}} :passed:bool=true
  >`;
  const folded = Hson.event`<hson:event on="predicate"
    obj:constant={<present null>}
    when={^{event.detail.payload} IS ^{constant.missing?}} :passed:bool=true
  >`;
  const delivery = (source: typeof guarded) => {
    const map = hsonLiveMap.create({ page: { document: "<main/>", events: { guarded: source } } });
    const authority = internal_livemap_aggregate_authority(map);
    const [descriptor] = interaction_descriptors_from_root(projected_value_from_hson_node(authority.systemRoot(authority.interactionSystem())));
    const spec = fromEventCarrier(descriptor!);
    const plan = read_event_argument_plan("predicate", parse_ordered_json_text(spec.eventArgs!));
    return (payload: unknown, target: unknown) => extract_event_arguments(plan, new CustomEvent("predicate", {detail: {payload, target}}));
  };
  const send = delivery(guarded);
  for (const value of [false, null, "", -0, 0, "^{stillLiteral}"]) {
    assert.deepEqual(send({"a.b": value}, [value])?.materialize(), {passed: true});
  }
  assert.equal(send({"a.b": -0}, [0]), null);
  assert.equal(send({"a.b": false}, [0]), null);
  assert.equal(send({}, []), null);
  assert.equal(send({"a.b": null}, []), null);
  assert.throws(() => send({"a.b": 0}, {"0": 0}), /incompatible Data container/);
  assert.throws(() => send({"a.b": []}, [[]]), /requires a scalar/);
  assert.throws(() => send(null, []), /incompatible Data container/);
  const absent = delivery(folded);
  assert.equal(absent(false, 4), null);
  assert.throws(() => absent({}, 4), /requires a scalar/);
});

test("Event predicates admit both scalar positions and preserve the native and host cutoffs", () => {
  assert.doesNotThrow(() => Hson.event`<hson:event on:key:down when={true IS ^{key.shiftKey}} preventDefault>`);
  assert.doesNotThrow(() => Hson.event`<hson:event on:formdata str:email=^{formdata:get("email")}
    when={null IS ^{email}} preventDefault>`);
  assert.throws(() => Hson.event`<hson:event on:formdata when={null IS ^{formdata:get("email")}} preventDefault>`);
  assert.throws(() => Hson.event`<hson:event on:key:down debounce=10 when={true IS ^{key.shiftKey}} :passed:bool=true>`, /must precede debounce/);
  assert.throws(() => Hson.event`<hson:event on:key:down when={^{key.shiftKey} IS ^{later}} bool:later=true preventDefault>`, /earlier|unavailable|reference/i);
  assert.doesNotThrow(() => Hson.event`<hson:event on:key:down when={true IS true} preventDefault>`);
  const text = "true";
  for (const use of [
    () => Hson.document`<button event:pick={<hson:event on:click when={"${text}" IS "true"} preventDefault>}/>`,
    () => Hson.document`<button event:pick={<hson:event on:click when={true I${text}S true} preventDefault>}/>`,
    () => Hson.document`<button event:pick={<hson:event on:click when={^{cli${text}ck.detail} IS 0} preventDefault>}/>`,
  ]) assert.throws(use, /interpolation|literal source/i);
});

test("the two readers expose operand slots and completions from actual predicate recognition", () => {
  const source = '<hson:event on:key:down bool:expected=true when={^{key.shiftKey} IS ';
  const observation = observe_authored_event(source, source.length);
  assert.deepEqual(observation.predicates.map(fact => fact.role), ["open", "left", "operator", "right"]);
  assert.equal(observation.close, undefined);
  const right = observation.predicates.at(-1)!;
  assert.ok("occupancy" in right && right.occupancy === "empty" && !right.confirmed);
  const completions = complete_authored_event(source, source.length);
  for (const expected of ["expected", "key", "true", "null"]) assert.ok(completions.some(({candidate}) => candidate.label === expected), expected);
  const query = '<hson:query arr:rows=?{rows} num:wanted=?{state} <pick for:r:ix=^{rows} where={^{ix} IS ';
  assert.deepEqual(complete_query_predicate(query, query.length).map(({candidate}) => candidate.label),
    ["true", "false", "null", "0", '""', "ix", "r", "wanted", "rows"]);
});

test("predicate checkpoints keep the reached operator and provisional occupied barriers distinct", () => {
  const query = '<hson:query arr:rows=?{rows} <pick for:r=^{rows} where={';
  const event = '<hson:event on:key:down when={';
  for (const operand of ["true", '""', "^{r}"]) {
    const source = query + operand;
    const [completion] = complete_query_predicate(source, source.length);
    assert.equal(completion?.candidate.insertText, " IS ");
    assert.deepEqual(completion?.range, {start: source.length, end: source.length});
  }
  for (const barrier of ["[", "]", "<", "="]) {
    const querySource = query + "true IS " + barrier;
    const eventSource = event + "true IS " + barrier;
    const queryFact = observe_authored_query(querySource, "construct").at(-1)?.predicate;
    const eventFact = observe_authored_event(eventSource).predicates.at(-1);
    for (const [fact, source] of [[queryFact, querySource], [eventFact, eventSource]] as const) {
      assert.ok(fact?.role === "right" && "occupancy" in fact && !fact.confirmed);
      assert.equal(fact.occupancy, "occupied");
      assert.equal(fact.start, source.length - 1);
      assert.equal(fact.end, fact.start);
    }
    assert.deepEqual(complete_query_predicate(querySource, querySource.length - 1), []);
    assert.deepEqual(complete_authored_event(eventSource, eventSource.length - 1), []);
  }
});
