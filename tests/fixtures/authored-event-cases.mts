import { qualify_authored_document_source } from "../../src/api/document/hson-authored.ts";
import { publish_test_topology, project_test_transition, open_test_projected_replica } from "../helpers/authority-current.mts";
import { scoped_candidate_fixture } from "../helpers/scoped-candidate-fixture.mts";
import { capture_semantic_state } from "../helpers/semantic-state.mts";
import { restore_test_semantic_state } from "../helpers/semantic-restore.mts";
import assert from "node:assert/strict";
import { Hson, add_interaction, hsonLiveHost, hsonLiveMap, hsonTransform, remove_interaction, replace_interaction, type LiveMap, type LiveMapDocumentPart } from "../../src/index.ts";
import { internal_livemap_aggregate_authority } from "../../src/api/livemap/livemap.internal.ts";
import { resolve_document_path, validate_document_path } from "../../src/api/livemap/livemap.document.path.ts";
import { is_Node } from "../../src/core/node-guards.ts";
import { INTERACTION_RESERVED_LIBRARY_KEY } from "../../src/internal/interaction-storage.ts";
import { locus_map_internal } from "../../src/internal/governor-maps.ts";
import { hson_data_from_value, hson_data_value } from "../../src/api/data/hson-data.ts";
import type { DataValueInput } from "../../src/core/data-value.types.ts";
import { projected_value_from_hson_node, projected_value_to_hson_root } from "../../src/core/projected-value-graph.ts";
import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object, type OrderedProjectedValue } from "../../src/core/ordered-projected-value.ts";
import { parse_authored_document_library } from "../../src/api/livemap/livemap.document.quad-authoring.ts";
import { read_transform_error_details } from "../../src/core/errors.ts";
import { hson_schema_digest, HsonSchema as SchemaHandle } from "../../src/api/schema/hson-schema.ts";
import { interaction_schema_internal } from "../../src/api/interactions/interactions.projection.ts";
import { interaction_descriptors_from_root } from "../../src/internal/interaction-partitions.ts";
import { install_libraries_snapshot } from "../../src/api/livemap/index.ts";
import { decode_livemap_replay_payload, encode_livemap_replay_transport } from "../../src/api/livemap/livemap.transport.ts";
import { admit_authority_projection_snapshot, capture_selected_authority_projection_snapshot } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../../src/api/locus/locus.projection.ts";
import { decode_locus_live_projected_envelope_internal, LOCUS_LIVE_PROJECTED_WIRE_FORMAT } from "../../src/api/locus/locus.live-projection.ts";
import { install_test_client_local_initializers, local_initializers } from "../helpers/client-projection.mts";
import { decode_hosted_root, encode_hosted_root, registry_from_entries, type HostedAggregateCommit } from "../../src/api/livemap/livemap.hosted.ts";
import { plan_browser_realization } from "../../src/internal/browser-realization/browser-realization-plan.ts";
import { assertCanonicalClosure, assertCanonicalSerializedClosure, TransformOracleAssertionError } from "../../src/diagnostics/transform-test-oracle.ts";
import type { HsonNode } from "../../src/core/types.ts";
import type { LocusProjectionAuthorizer } from "../../src/types/locus.types.ts";
import { parse_authored_event, parse_named_document_event } from "../../src/internal/authored-events.ts";
import { authored_event_selectors } from "../../src/internal/authored-event-selectors.ts";
import { action_event_arguments } from "../../src/internal/action-args.ts";
import { fixed_event_application, native_event_paths, native_event_root, native_event_scalar_qualifier, read_event_argument_plan } from "../../src/internal/event-argument-plan.ts";
import { native_placement_family, NATIVE_LISTENER_TARGETS } from "../../src/internal/native-listener-placement.ts";
import { native_origin_rule } from "../../src/internal/native-event-profiles.ts";

const advance = "<hson:event once stopProp document capture passive preventDefault stopImmediateProp on:click num:argument_step=3 {host:ADVANCE_SLIDE(<'step' ^{argument_step}>)}>";
const literal = { document: Hson.document`<button hson:part event:advance id="literal" "Next"/>`,
  events: { advance } } satisfies LiveMapDocumentPart;
const typed = { document: Hson.document`<section hson:part data:args=%{args}
  <button event:advance class="one"/> <button event:advance class="two"/>/>`,
  events: { advance: "<hson:event on:click data:argument_panel=^{args} {local:OPEN_PANEL(<'panel' ^{argument_panel}>)}>" } } satisfies LiveMapDocumentPart;
const incoming = { document: Hson.document`<button hson:part event:advance id="incoming"/>`,
  events: { advance: "<hson:event on:click str:argument_title=%{text} {local:OPEN_PANEL(<'title' ^{argument_title}>)}>" } } satisfies LiveMapDocumentPart;
const withoutInput = { ...literal, events: { advance: "<hson:event window capture preventDefault on:click {local:RESET_PANEL()}>" } };
const collection = { parts: { literal, typed, incoming, withoutInput } };
const invocation = '<hson-part lib=parts lib:at=literal/>';
const connector = (source: string) => {
  const node = hsonTransform.fromHson(source).toNode().$_content[0];
  assert.ok(is_Node(node));
  return node;
};
const parent = { kind: "path", path: validate_document_path([0, 0, 1, 0, 0, 0]) } as const;
const authority = internal_livemap_aggregate_authority;

function descriptor_data(root: HsonNode) {
  const value = hson_data_from_value(projected_value_from_hson_node(root));
  const entries = value.entries()?.find(([key]) => key === "descriptors")?.[1].items();
  assert.ok(entries);
  return entries;
}

function descriptors(map: LiveMap, library = "page") {
  const system = authority(map).systemState(INTERACTION_RESERVED_LIBRARY_KEY);
  assert.ok(system);
  return descriptor_data(authority(map).systemRoot(system)).flatMap(entry => {
    const fields = new Map(entry.entries());
    const subject = new Map(fields.get("subject")?.entries());
    if (subject.get("library")?.scalar() !== library) return [];
    const path = validate_document_path(subject.get("path")?.materialize());
    const node = resolve_document_path(map.doc.must(library).root(), "document", path);
    assert.ok(is_Node(node) && node.$_tag === "button");
    assert.equal(Object.hasOwn(node.$_attrs ?? {}, "event:advance"), false);
    const plan = fields.get("eventArgs");
    const event = new Map(fields.get("listener")?.entries()).get("event")?.scalar();
    const staticData = plan === undefined ? undefined
      : action_event_arguments(fixed_event_application(read_event_argument_plan(event, hson_data_value(plan)))?.data);
    return [{ id: fields.get("id")?.scalar(), path: [...path], attrs: node.$_attrs,
      listener: fields.get("listener")?.materialize(), kind: fields.get("kind")?.scalar(),
      key: fields.get("key")?.scalar(), plan, data: fields.get("payload") ?? fields.get("args") ?? staticData }];
  });
}

function explicitObjectPlan(fields: readonly (readonly DataValueInput[])[], prefix: readonly DataValueInput[] = []) {
  const shape: Record<string, DataValueInput> = {};
  const bindings: DataValueInput[] = [];
  const slots: DataValueInput[] = [];
  for (const field of fields) {
    const [name, qualifier, value] = field;
    assert.equal(typeof name, "string");
    if (typeof name !== "string") throw new TypeError("Expected an argument member name.");
    if (field.length > 3) {
      const local = "argument_" + name;
      shape[name] = null;
      bindings.push(["@bind", [local, qualifier!, ...field.slice(2)]]);
      slots.push([[name], ["@local", local, [], false]]);
    } else if (field.length === 3) shape[name] = value!;
  }
  const argument: DataValueInput = slots.length ? ["arg_0", "data", "@project", shape, slots] : ["arg_0", "data", shape];
  const plan: DataValueInput[] = [...prefix, ...bindings, ["@bind", argument], ["@apply", ["arg_0"]]];
  return Hson.data.from(plan);
}

function authored_attachment_order_cases(): void {
  const raw = '<button hson:part str:z=%{title} str:a=^{z} event:z event:b event:a "Next"/>';
  const normalized = Hson.document`<button hson:part str:z=%{title} str:a=^{z} event:z event:b event:a "Next"/>`;
  assert.match(normalized, /str:z=.* str:a=.* event:z event:b event:a/);
  const connector = Hson.document`<hson-part lib:at=parts/example :z:str="Z" :a:str="A"/>`;
  assert.match(connector, /:z:str="Z" :a:str="A"/);
  assert.equal(Hson.document`<button z="Z" a="A" hidden disabled/>`, '<button a="A" z="Z" disabled hidden/>');
  const events = {
    a: "<hson:event on:click {local:A()}>",
    z: "<hson:event on:click str:argument_z=^{z} str:argument_a=^{a} {local:Z(<'z' ^{argument_z} 'a' ^{argument_a}>)}>",
    b: "<hson:event on:click {local:B()}>",
  };
  for (const document of [raw, normalized]) {
    const map = hsonLiveMap.create({
      parts: { parts: { example: { document, events } } },
      page: { document: '<hson-part lib:at=parts/example :title:str="capture"/>' },
    });
    const emitted = descriptors(map);
    assert.deepEqual(emitted.map(descriptor => descriptor.key), ["Z", "B", "A"]);
    assert.deepEqual(emitted[0]?.data?.entries()?.map(([key, value]) => [key, value.scalar()]),
      [["z", "capture"], ["a", "capture"]]);
  }
}

function structured_construction_cases(): void {
  const example = {
    document: Hson.document`<button hson:part obj:card=%{card} event:advance/>`,
    events: { advance: "<hson:event on:click obj:argument_packet={<forwarded ^{card} nullValue null>} {local:ADVANCE(<'packet' ^{argument_packet}>)}>" },
  };
  const document = Hson.document`<section hson:part str:title=%{heading}
    <hson-part lib:at=parts/example :card:obj={<'title' ^{title} 'list' «true, null»>}/>
  />`;
  assert.match(document, /:card:obj=\{<'title'/);
  const map = hsonLiveMap.create({
    parts: { parts: { example, wrapper: { document } } },
    page: { document: '<hson-part lib:at=parts/wrapper :heading:str="slide"/>' },
  });
  const expected = { packet: { forwarded: { title: "slide", list: [true, null] }, nullValue: null } };
  assert.deepEqual(descriptors(map).find(entry => entry.key === "ADVANCE")?.data?.materialize(), expected);
  const standalone = hsonLiveMap.create({ page: { document: "<main/>", events: {
    move: "<hson:event on:touch:move native:contact=^{touch.changedTouches.0?} obj:argument_packet={<x ^{contact.clientX?}>} {local:TRACK(<'packet' ^{argument_packet}>)}>",
  } } });
  const snapshot = standalone.capture();
  assert.deepEqual(install_libraries_snapshot(structuredClone(snapshot)).map.capture(), snapshot);
  assert.throws(() => read_event_argument_plan("touchmove", [
    ["packet", "obj", "@project", ordered_projected_object([["x", null]]), [[["bogus"], ["touch", "read", ["changedTouches", 0, "clientX"], false]]]],
  ]), /structured Data slot/);

  const aliases = [
    ["@native", "contact", "touch", ["changedTouches", 0], false],
    ["x", "num", "@alias", "contact", ["clientX"], false],
  ] as const;
  assert.doesNotThrow(() => read_event_argument_plan("touchmove", aliases, ["structured", "alias"]));
  assert.throws(() => read_event_argument_plan("touchmove", aliases, ["structured"]), { code: "HSON_EVENT_EXTRACTION_CAPABILITY_UNAVAILABLE" });
  assert.throws(() => read_event_argument_plan("touchmove", [aliases[1], aliases[0]]), /Invalid canonical event argument plan/);
  for (const source of [
    "<hson:event on:touch:move native:contact=^{touch.target} num:argument_x=^{contact.unqualified} {local:TRACK(<'x' ^{argument_x}>)}>",
    "<hson:event on:touch:move num:argument_x=^{contact.clientX} native:contact=^{touch.changedTouches.0} {local:TRACK(<'x' ^{argument_x}>)}>",
    "<hson:event on:touch:move native:contact=^{touch.changedTouches.0} data:argument_x=^{contact} {local:TRACK(<'x' ^{argument_x}>)}>",
    '<hson:event on:touch:move native:contact=^{touch.changedTouches.0} native:contact=^{touch.changedTouches.1} {local:TRACK()}>',
    "<hson:event on:reset native:control=^{reset.target.elements.0} str:argument_value=^{control.value} {local:TRACK(<'value' ^{argument_value}>)}>",
    '<hson:event on:touch:move :packet:arr={«^{touch.changedTouches.0.clientX?}»} {local:TRACK()}>',
    "<hson:event on:touch:move obj:argument_packet={<x ^{touch.changedTouches.0.target} >} {local:TRACK(<'packet' ^{argument_packet}>)}>",
    "<hson:event on:touch:move arr:argument_packet={<x ^{touch.changedTouches.0.clientX}>} {local:TRACK(<'packet' ^{argument_packet}>)}>",
    "<hson:event on:touch:move obj:argument_packet={<x ^{next} >} obj:next={<a 1>} {local:TRACK(<'packet' ^{argument_packet}>)}>",
    '<hson:event on:touch:move :packet:obj={<x ^{touch.changedTouches.0.clientX} x null>} {local:TRACK()}>',
  ]) assert.throws(() => parse_authored_event(source));
}

function contextual_action_reference_cases(): void {
  const source = "<hson:event on:pointer:down num:argument_x=^{pointer.clientX} num:argument_y=^{pointer.clientY} {host:DECK_BEGIN(<'x' ^{argument_x} 'y' ^{argument_y}>)}>";
  const parsed = parse_authored_event(source);
  assert.equal(parsed.key, "DECK_BEGIN");
  assert.equal(parsed.kind, "locus");
  assert.equal(parsed.actionStart.index, source.indexOf("host:"));
  assert.deepEqual(parsed.bindings.slice(0, 2).map(({ name }) => name), ["argument_x", "argument_y"]);
  assert.deepEqual(parsed.args, []);
  const legacy = '<hson:event on:pointer:down host:DECK_BEGIN :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>';
  assert.throws(() => parse_authored_event(legacy), /Use an explicit \{host:DECK_BEGIN\(\)\} Event application/);
  assert.throws(() => hsonTransform.fromHson('<action {host:DECK}>').toNode(), { code: 'HSON_OBJECT_FLAG_FORBIDDEN' });
  for (const invalid of [
    'local:OLD {local:NEW}', '{local:NEW} local:OLD', '{host:}',
    '{host:DECK:BEGIN}', '{local:deck.move}', '{local:1}', '{local:_hson_x}', '{other:NEW}', '{local:NEW extra}', '{local:NEW', '{local:NEW} :x:str="late"',
    '{local:NEW} {local:OTHER}', '{local:NEW} once',
  ]) assert.throws(() => parse_authored_event('<hson:event on:click ' + invalid + '>'), { code: "HSON_EVENT_DECLARATION_INVALID" }, invalid);
}

function terminal_outcome_source_cases(): void {
  const source = `<hson:event on:click {local:OPEN()} fail {local:FAILED()} 'ok' {local:SHOW(<'message' "Ready">)}>`;
  const parsed = parse_authored_event(source);
  assert.deepEqual(parsed.outcomes.map(outcome => [outcome.name, outcome.key]), [["fail", "FAILED"], ["ok", "SHOW"]]);
  for (const [invalid, message] of [
    ['ok {host:SHOW()}', /requires a local/],
    ['ok {local:SHOW()} ok {local:AGAIN()}', /Duplicate Event outcome/],
    ['fail {local:SHOW(^{result.message})}', /only in an ok outcome/],
    ['ok', /Expected a braced local/],
  ] as const) assert.throws(() => parse_authored_event('<hson:event on:click {local:OPEN()} ' + invalid + '>'), message);
  const hosted = parse_authored_event("<hson:event on:click {host:OPEN()} pend {local:WAIT()} ok {local:SHOW()} unk {local:UNKNOWN()}>");
  assert.equal(hosted.kind, "locus");
  assert.deepEqual(hosted.outcomes.map(outcome => outcome.name), ["pend", "ok", "unk"]);
}

function authored_source_tag_cases(): void {
  const tagged = Hson.event`<hson:event on:input once str:argument_title=^{args.title} data:argument_value=^{input.target.value} {local:OPEN_PANEL(<'title' ^{argument_title} 'value' ^{argument_value}>)}>`;
  const ordinary = "<hson:event on:input once str:argument_title=^{args.title} data:argument_value=^{input.target.value} {local:OPEN_PANEL(<'title' ^{argument_title} 'value' ^{argument_value}>)}>";
  const part = { document: Hson.document`<button hson:part data:args=%{args} event:advance/>`,
    events: { advance: tagged } } satisfies LiveMapDocumentPart;
  const admit = (member: LiveMapDocumentPart) => hsonLiveMap.create({
    parts: { parts: { example: member } },
    page: { document: `<hson-part lib:at=parts/example :args:data={<title "resolved">}/>` },
  });
  const normalized = (map: LiveMap) => {
    const engine = authority(map);
    const state = engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
    assert.ok(state);
    const [descriptor] = interaction_descriptors_from_root(projected_value_from_hson_node(engine.systemRoot(state)));
    assert.ok(is_ordered_projected_object(descriptor));
    const value = hson_data_from_value(ordered_projected_object(descriptor.entries.filter(([key]) => key !== "id")));
    const fields = new Map(value.entries());
    assert.equal(fields.get("key")?.scalar(), "OPEN_PANEL");
    assert.ok(fields.get("eventArgs")?.equals(explicitObjectPlan([
      ["title", "str", "resolved"], ["value", "data", "input", "target", "value"],
    ], [["@effect", "once"]])));
    return value;
  };
  assert.equal(tagged, "<hson:event on:input once str:argument_title=^{args.title} data:argument_value=^{input.target.value} {local:OPEN_PANEL(<'title' ^{argument_title} 'value' ^{argument_value}>)}>");
  const ordinaryPart = { ...part, events: { advance: ordinary } };
  assert.ok(normalized(admit(part)).equals(normalized(admit(ordinaryPart))));
  const invalid = ordinary.replace("input.target.value", "input.target.unknown");
  assert.throws(() => admit({ ...part, events: { advance: invalid } }), /Invalid Part event "advance"[\s\S]*Unsupported input Event lookup/);
}

function grammar_cases() {
  const admit = (source: string, document: string = literal.document) =>
    hsonLiveMap.create({ parts: { parts: { literal: { ...literal, document, events: { advance: source } } } },
      page: { document: invocation } });
  const literalDescriptor = descriptors(admit(advance))[0]!;
  assert.equal(literalDescriptor.kind, "locus");
  assert.equal(literalDescriptor.key, "ADVANCE_SLIDE");
  assert.equal(literalDescriptor.attrs?.id, "literal");
  assert.ok(typeof literalDescriptor.listener === "object" && literalDescriptor.listener !== null);
  assert.deepEqual({ ...literalDescriptor.listener }, {
    event: "click", target: "document", capture: true, once: false, passive: true, missingTarget: "ignore",
    preventDefault: false, stopPropagation: false, stopImmediatePropagation: false,
  });
  assert.ok(literalDescriptor.plan?.equals(Hson.data.from([
    ["@effect", "once"], ["@effect", "stopProp"], ["@effect", "preventDefault"], ["@effect", "stopImmediateProp"], ["@bind", ["arg_0", "data", {step: 3}]], ["@apply", ["arg_0"]],
  ])));
  const flagSource = (flags: string) => `<hson:event on:click ${flags} {local:run()}>`;
  const defaults = parse_authored_event(flagSource("")).listener;
  assert.deepEqual(defaults, { event: "click", target: "element", capture: false, once: false, passive: null,
    missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false });
  for (const [flag, field, value] of [
    ["capture", "capture", true], ["passive", "passive", true],
    ["document", "target", "document"], ["window", "target", "window"],
  ] as const) {
    assert.deepEqual(parse_authored_event(flagSource(flag)).listener, { ...defaults, [field]: value });
    assert.throws(() => parse_authored_event(flagSource(`${flag} ${flag}`)), /Duplicate authored event header/);
    assert.throws(() => parse_authored_event(flagSource(`${flag}="true"`)), /Invalid Event argument/);
  }
  for (const flag of ["once", "preventDefault", "stopProp", "stopImmediateProp"]) {
    assert.deepEqual(parse_authored_event(flagSource(flag)).listener, defaults);
    assert.deepEqual(parse_authored_event(flagSource(flag)).steps.map(({ step }) => step), [["@effect", flag], ["@apply", []]]);
    assert.throws(() => parse_authored_event(flagSource(`${flag} ${flag}`)), /Duplicate authored event header/);
    assert.throws(() => parse_authored_event(flagSource(`${flag}="true"`)), /Invalid Event argument/);
  }
  for (const [first, second] of [["document", "window"], ["window", "document"]]) {
    const conflict = flagSource(`${first} ${second}`);
    assert.throws(() => parse_authored_event(conflict), cause => {
      const details = read_transform_error_details(cause);
      return cause instanceof Error && /Ambiguous listener target/.test(cause.message)
        && details?.source?.index === conflict.indexOf(second!)
        && details.related?.[0]?.source.index === conflict.indexOf(first!);
    });
  }
  const literalArgs = "<'input' <step 3> 'x' -0 'title' \"Example\" 'extra' null>";
  const named = descriptors(admit(advance.replace("(<'step' ^{argument_step}>)", `(${literalArgs})`)))[0]?.data;
  assert.ok(named);
  assert.ok(named.equals(Hson.data.fromSource('{"input":{"step":3},"x":-0,"title":"Example","extra":null}')));
  assert.deepEqual(named.entries()?.map(([name]) => name), ["input", "x", "title", "extra"]);
  assert.ok(Object.is(named.entries()?.[1]?.[1].scalar(), -0));
  const escaped = String.raw`<'label' "Example \u005e{literal}">`;
  assert.ok(descriptors(admit(advance.replace("(<'step' ^{argument_step}>)", `(${escaped})`)))[0]?.data
    ?.equals(Hson.data.from({ label: "Example ^{literal}" })));
  for (const [destination, inputField] of [["host", "payload"], ["local", "args"]]) {
    const omission = advance.replace("host:", `${destination}:`).replace(' num:argument_step=3', "").replace("(<'step' ^{argument_step}>)", "()");
    const map = admit(omission);
    assert.equal(descriptors(map)[0]?.data, undefined);
    const aggregate = authority(map);
    const root = aggregate.systemRoot(aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!);
    assert.equal(new Map(descriptor_data(root)[0]?.entries()).has(inputField), false);
    assert.throws(() => admit(omission.replace(/>$/, " <>>")), /outcome bodies are unsupported/);
  }

  for (const [source, diagnostic] of [
    [advance.replace('num:argument_step=3', 'num:argument_step=3 str:argument_step="three"'), /Duplicate Event local binding "argument_step"/],
    [advance.replace('num:argument_step=3', ':step:doc={<i/>}'), /Invalid Event argument/],
    [advance.replace('num:argument_step=3', 'step=3'), /Invalid Event argument/],
    [advance.replace('num:argument_step=3', ':step:num="3"'), /literals and typed references bare/],
    [advance.replace('num:argument_step=3', ':step:num=03'), /bare finite number/],
    [advance.replace('num:argument_step=3', ':step:num=1e999'), /bare finite number/],
    [advance.replace('num:argument_step=3', ':step:num="%{n}0"'), /literals and typed references bare/],
    [advance.replace('num:argument_step=3', ':step:num'), /Expected a value/],
    [advance.replace("once", "unknownOption"), /Unsupported authored event header/],
    [advance.replace("once", 'once="once"'), /Invalid Event argument/],
    [advance.replace("once", "once once"), /Duplicate authored event header/],
    [advance.replace("on:click", "on:click on:click"), /Duplicate authored event header/],
    [advance.replace("on:click", "on:click on:keydown"), /exactly one on:/],
    [advance.replace(/>$/, " {local:OPEN_PANEL()}>"), /one primary executable application/],
    [advance.slice(0, -1), /Expected > to close/],
    [advance.replace(/>$/, "/>"), /closes with >/],
    [advance.replace(/>$/, " <>>"), /outcome bodies are unsupported/],
    [advance.replace(/>$/, " <> <>>"), /outcome bodies are unsupported/],
    [advance.replace(/>$/, " <success local:SHOW_SAVED>>"), /outcome bodies are unsupported/],
    [advance.replace('num:argument_step=3', ':step:data="<step 3>"'), /one bare whole Part reference/],
    [advance.replace('num:argument_step=3', ":step:data={1 2}"), /one Hson Data value/],
    [advance.replace('num:argument_step=3', ":step:data={<button/>}"), /element-mode value/],
    [advance.replace('num:argument_step=3', ":step:data={<@000008398 step 3>}"), /runtime QUID/],
    [advance.replace("hson:event", "'hson:event'"), /literal <hson:event/],
    [advance + advance, /exactly one authored event declaration/],
    [advance.replace('num:argument_step=3', ":step:num=^{undeclared}"), /Missing Part local declaration/],
    [advance.replace('num:argument_step=3', "data:argument_step=%{args.field}"), /Structured Part inputs/],
  ] as const) assert.throws(() => admit(source), diagnostic);

  const conflict = advance.replace(/>$/, " local:OPEN_PANEL>");
  assert.throws(() => admit(conflict), error => {
    const details = error instanceof Error ? read_transform_error_details(error.cause) : undefined;
    return details?.source?.index === conflict.indexOf("local:") && /Use an explicit.*Event application/.test(String(error));
  });
  const missing = advance.replace('num:argument_step=3', "num:argument_step=^{undeclared}");
  assert.throws(() => admit(missing), error => read_transform_error_details(error)?.source?.index === missing.indexOf("^{undeclared}"));
  assert.throws(() => admit(advance, "<button hson:part event:unknown/>"), /Missing Part event declaration/);
  assert.throws(() => hsonLiveMap.create({ parts: { parts: { missing: {
    document: literal.document,
  } } } }), /requires a governed Part's events collection/);
  const phase = Hson.document`<button event:phase="ready"/>`;
  assert.equal(phase, '<button event:phase="ready"/>');
  assert.match(hsonLiveMap.create({ page: { document: phase } }).doc.page.render(), /event:phase="ready"/);
  const valued = '<button event:advance="event:advance"/>';
  assert.equal(Hson.canonical`<button event:advance="event:advance"/>`, valued);
  assert.equal(hsonTransform.fromHson(valued).toHson().serialize(), valued);
  const normalized = Hson.document`<button event:advance="event:advance"/>`;
  assert.equal(normalized, valued);
  assert.equal(Hson.document`<button event:advance="${"event:advance"}"/>`, valued);
  const inert = admit(advance, Hson.document`<main hson:part ${normalized}/>`);
  assert.deepEqual(descriptors(inert), []);
  assert.match(inert.doc.page.render(), /event:advance="event:advance"/);
  const mixed = admit(advance, Hson.document`<button hson:part event:phase="ready" event:advance/>`);
  assert.equal(descriptors(mixed)[0]?.attrs?.["event:phase"], "ready");
  const bare = Hson.document`<button event:advance/>`;
  assert.equal(bare, "<button event:advance/>");
  assert.equal(Hson.canonical`${bare}`, bare);
  assert.equal(Hson.document.fromHson(Hson.canonical`${bare}`), bare);
  const source = hsonTransform.fromHson(bare), observed = source.toNode(), button = observed.$_content[0];
  assert.ok(is_Node(button) && button.$_attrs);
  assert.equal(hsonTransform.fromNode(observed).toHson().serialize(), valued);
  delete button.$_attrs["event:advance"];
  button.$_attrs["event:advance"] = "ready";
  assert.equal(hsonTransform.fromNode(observed).toHson().serialize(), '<button event:advance="ready"/>');
  button.$_attrs["event:advance"] = "event:advance";
  const serialized = hsonTransform.fromNode(observed).toHson().serialize();
  assert.equal(serialized, valued);
  assert.equal(Hson.document.fromNode(observed), valued);
  assert.equal(source.toHson().serialize(), bare);
  assert.equal(hsonTransform.fromNode(hsonTransform.fromHson("<button disabled/>").toNode()).toHson().serialize(), "<button disabled/>");
  const readmitted = admit(advance, Hson.document`<main hson:part ${serialized}/>`);
  assert.deepEqual(descriptors(readmitted), []);
  assert.match(readmitted.doc.page.render(), /event:advance="event:advance"/);
  assert.equal(descriptors(admit(advance, Hson.document`<main hson:part ${bare}/>`)).length, 1);

  const oracle = { launcher: "authored-event-cases", caseId: "public graph provenance" };
  const authored = "<button disabled event:advance/>";
  const closure = assertCanonicalClosure({ ...oracle, ingress: "hson-source", source: authored, cycles: 3 });
  const controls = Hson.document`<main hson:part ${Hson.document`<section ${closure.serialized}/>`}/>`;
  assert.equal(descriptors(admit(advance, controls)).length, 1);
  const serialize = (node: HsonNode) => assertCanonicalClosure({ ...oracle, ingress: "canonical-node", node }).serialized;
  const assertInert = (fragment: string, route: string) => {
    const candidate = admit(advance, Hson.document`<main hson:part ${Hson.document`<section ${fragment}/>`}/>`);
    assert.equal(descriptors(candidate).length, 0, route);
    assert.match(candidate.doc.page.render(), /event:advance="event:advance"/, route);
  };
  const reparsedButton = closure.reparsed.$_content[0];
  assert.ok(is_Node(reparsedButton) && reparsedButton.$_attrs);
  delete reparsedButton.$_attrs["event:advance"];
  reparsedButton.$_attrs["event:advance"] = "event:advance";
  assertInert(serialize(closure.reparsed), "oracle delete and reassign");
  assertInert(serialize(closure.semantic), "oracle semantic observation");
  assertInert(serialize({ ...closure.semantic }), "shallow oracle copy");
  assertInert(serialize(structuredClone(closure.semantic)), "deep oracle copy");

  const serializedClosure = assertCanonicalSerializedClosure({ ...oracle, node: closure.semantic, serialized: closure.serialized });
  const donor = serializedClosure.$_content[0], receiver = hsonTransform.fromHson("<button/>").toNode();
  assert.ok(is_Node(donor) && donor.$_attrs && is_Node(receiver.$_content[0]));
  receiver.$_content[0].$_attrs = donor.$_attrs;
  const transplanted = serialize(receiver);
  assertInert(transplanted, "oracle attribute record transplant");
  assert.match(transplanted, / disabled\/>$/);
  assert.throws(() => assertCanonicalClosure({ ...oracle, ingress: "hson-source", source: authored, compareFluent: false,
    expectedNode: { ...closure.semantic, $_content: ["unexpected text"] } }), error => {
    assert.ok(error instanceof TransformOracleAssertionError);
    const witness = error.witness.firstCanonicalDifference?.right;
    assert.ok(is_Node(witness));
    assertInert(serialize({ ...closure.semantic, $_content: [witness] }), "oracle failure witness");
    return true;
  });
  const document = Hson.document.fromHson(Hson.canonical`${bare}`);
  assertInert(Hson.document.fromNode(Hson.document.toNode(document)), "Document graph observation");
  assertInert(hsonTransform.fromBinary(source.toBinary().serialize()).toHson().serialize(), "Binary transport");
  assertInert(hsonTransform.fromTrustedHtml(source.toHtml().serialize()).toHson().serialize(), "HTML transport");

  assert.throws(() => admit(advance, "<button hson:part event:unknown/>"), error =>
    read_transform_error_details(error)?.source?.index === "<button hson:part ".length);
  const qualified = descriptors(admit(advance.replace("ADVANCE_SLIDE", "deck-advance")));
  assert.equal(qualified[0]?.key, "deck-advance");
  assert.throws(() => admit(advance.replace("host:ADVANCE_SLIDE", "host:")), /governed Action identifier/);
  assert.throws(() => admit(advance.replace("host:", "remote:")), /governed Action identifier/);
  assert.throws(() => hsonLiveHost.create({ name: "reserved-document-action", actions: {
    "document.attrs.set": { target: "host", authority: "locus", handler() {} },
  } }), /reserved Application Action name "document\.attrs\.set"/);
  assert.throws(() => admit(advance, '<div hson:part <hson-part event:advance lib:at=literal/>/>'), /ordinary Part element/);
  assert.throws(() => hsonLiveMap.create({ parts: collection, page: { document: "<button event:advance/>" } }), /governed Part/);
  assert.throws(() => hsonTransform.fromHson("<hson:event/>").toNode(), /reserved/);
  assert.throws(() => plan_browser_realization(parse_authored_document_library(bare).root), /must be composed/);
  assert.throws(() => hsonTransform.fromHson("<button :input:data={<step 3>}/>").toNode());
  assert.deepEqual(Hson.data.fromSource("<hson:event 1>").materialize(), { "hson:event": 1 });
  const ordinary = hsonLiveMap.create();
  ordinary.admit({ data: { json: { "hson:event": 1, "event:advance": null } } });
  const snapshot = ordinary.data.must("data").snap();
  assert.ok(typeof snapshot === "object" && snapshot !== null);
  assert.deepEqual({ ...snapshot }, { "hson:event": 1, "event:advance": null });
}

function event_reference_ranges() {
  const document = '<button hson:part data:args=%{args} event:advance/>';
  const expression = "^{args.missing}";
  const declaration = `<hson:event on:click
  data:item=${expression} {local:OPEN_PANEL(<'item' ^{item?}>)}>`;
  const use = (data: string) => `<hson-part lib=parts lib:at=path :args:data={${data}}/>`;
  const compose = (source: string, second: string) => hsonLiveMap.create({
    parts: { parts: { path: { document, events: { advance: source } } } },
    page: { document: `<main ${use("<missing 1>")} ${use(second)}/>` },
  });
  const start = declaration.indexOf(expression);
  const column = start - declaration.lastIndexOf("\n", start);
  for (const [data, problem] of [["<>", "Missing"], ["1", "Invalid"]] as const) {
    assert.throws(() => compose(declaration, data), error => {
      assert.ok(error instanceof Error);
      assert.ok(error.message.includes(`${problem} Part path ${expression} in "parts/path" at [0,0,1]`), error.message);
      const details = read_transform_error_details(error);
      assert.equal(details?.code, "HSON_EVENT_REFERENCE_INVALID");
      assert.deepEqual(details?.source, { index: start, line: 2, column });
      assert.deepEqual(details?.related?.find(item => item.role === "value-end")?.source,
        { index: start + expression.length, line: 2, column: column + expression.length });
      assert.equal(details?.related?.find(item => item.role === "event-attachment")?.source.index, document.indexOf("event:advance"));
      return true;
    });
  }
  assert.deepEqual(descriptors(compose(declaration, "<missing 2>")).map(descriptor => descriptor.data?.materialize()), [{ item: 1 }, { item: 2 }]);
  const optional = declaration.replace(expression, "^{args.missing?}");
  assert.equal(descriptors(compose(optional, "<missing 2>")).length, 2);
  assert.ok(descriptors(compose(optional, "<>"))[1]?.data?.equals(Hson.data.from({})));
  const malformed = "^{args.missing.}";
  assert.throws(() => compose(declaration.replace(expression, malformed), "<>"), error => {
    const details = error instanceof Error ? read_transform_error_details(error.cause) : undefined;
    return details?.source?.index === start
      && details.related?.find(item => item.role === "value-end")?.source.index === start + malformed.length;
  });
}

function event_reference_comments() {
  const compose = (local: string, incoming: string, newline: string, label = ' :label:str="Ready"') =>
    hsonLiveMap.create({
      parts: { parts: { card: {
        document: '<button hson:part data:record=%{record} str:text=%{label?} event:advance/>',
        events: { advance: `<hson:event on:click
          data:input=${local}// comment with < and >
          str:title=${incoming} {local:OPEN_PANEL(<'input' ^{input?} 'title' ^{title?}>)}// another comment${newline}>` },
      } } },
      page: { document: `<hson-part lib:at=parts/card :record:data={<'a//b' -0>}${label}/>` },
    });
  for (const newline of ["\n", "\r\n", "\r"]) {
    const present = descriptors(compose('^{record."a//b"}', "%{label?}", newline))[0]?.data;
    assert.ok(present?.equals(Hson.data.from({ input: -0, title: "Ready" })));
    const absent = descriptors(compose("^{record.missing?}", "%{label?}", newline, ""))[0]?.data;
    assert.ok(absent?.equals(Hson.data.from({})));
  }
  assert.throws(() => compose("^{record.}", "%{label?}", "\n"), /one whole Part reference/);
  assert.throws(() => compose("^{record}suffix", "%{label?}", "\n"), /one whole Part reference/);
  assert.throws(() => compose("^{record}", "%{label??}", "\n"), /one whole Part reference/);
}

function forwarded_event_cases() {
  const map = hsonLiveMap.create({ parts: { parts: {
    leaf: { document: '<button hson:part part:optional data:args=%{args} event:advance/>',
      events: { advance: "<hson:event on:click num:argument_value=^{args.value?} {local:OPEN_PANEL(<'value' ^{argument_value?}>)}>" } },
    wrap: { document: '<main hson:part data:model=%{model?} <hson-part lib:at=leaf :args:data=^{model?}/>/>' },
  } }, page: { document: '<hson-part lib=parts lib:at=wrap :model:data={<value -0>}/>' } });
  assert.ok(descriptors(map)[0]?.data?.equals(Hson.data.from({ value: -0 })));
  assert.doesNotThrow(() => map.parts.parts.leaf.write());
  assert.throws(() => map.parts.parts.leaf.write({ other: true }), /unexpected/);
  const without = hsonLiveMap.create({ parts: { parts: {
    leaf: map.parts.parts.leaf.snap()!,
  } }, page: { document: '<main <hson-part lib=parts lib:at=leaf/>/>' } });
  assert.deepEqual(descriptors(without), []);
  assert.doesNotMatch(without.doc.page.render(), /button/);
}

function iterator_event_arguments() {
  const events = { advance: "<hson:event on:click data:argument_slide=^{row} num:argument_index=^{i} str:argument_title=\"Slide ^{i}: ^{row.title}\" str:argument_caption=%{caption?} str:argument_note=^{row.note?} {local:SELECT(<'slide' ^{argument_slide} 'index' ^{argument_index} 'title' ^{argument_title} 'caption' ^{argument_caption?} 'note' ^{argument_note?}>)}>" };
  const slide = { document: '<section hson:part str:label=%{caption?} data:rows=%{slides} <button for:row:i=^{rows} event:advance/>/>', events } satisfies LiveMapDocumentPart;
  const make = (rows: string, caption = '') => hsonLiveMap.create({
    parts: { parts: { slide } },
    page: { document: `<hson-part lib:at=parts/slide ${caption} :slides:data={${rows}}/>` },
  });
  const first = '<title "First" note "Ready" x -0>';
  const second = '<title "Second">';
  const rows = `[${first},${second}]`;
  assert.deepEqual(descriptors(make(rows)).map(({ data }) => data?.materialize()), [
    { slide: { title: "First", note: "Ready", x: -0 }, index: 0, title: "Slide 0: First", note: "Ready" },
    { slide: { title: "Second" }, index: 1, title: "Slide 1: Second" },
  ]);
  assert.deepEqual(descriptors(make(rows, ':caption:str="Deck"')).map(({ data }) =>
    data?.entries()?.map(([name]) => name)), [
    ["slide", "index", "title", "caption", "note"], ["slide", "index", "title", "caption"],
  ]);
  assert.throws(() => make('[<title true note 5>]'), /Event argument "argument_note" requires a str value/);
  assert.throws(() => make('[<title <> >]'), /interpolation requires a primitive/);
  assert.throws(() => hsonLiveMap.create({ parts: { parts: {
    button: { document: '<button hson:part doc:fragment=%{fragment} event:advance/>',
      events: { advance: "<hson:event on:click data:argument_fragment=^{fragment} {local:SELECT(<'fragment' ^{argument_fragment}>)}>" } },
  } } }), /Document bindings cannot be sent/);
}

async function submission_event_cases() {
  const source = (operand: string, type = "str", selector = "formdata") => `<hson:event on:${selector} :value:${type}=${operand}>`;
  for (const name of ["", "email", 'a \"quote\" \\ newline\n', 'punctuation:().[]{}<>//? ^{literal}', "\u0000", "\u{1f600}"]) {
    for (const [method, qualifier, result] of [["get", "str", "entry-or-null"], ["getAll", "arr", "entries"], ["has", "bool", "boolean"]]) {
      const expression = `^{formdata:${method}(${JSON.stringify(name)})}`;
      const native = parse_named_document_event(source(expression, qualifier)).args[0]?.operand;
      assert.equal(native?.kind, "native");
      if (native?.kind === "native") assert.deepEqual(native.lookup, ["formdata", "formData", method, name, result]);
      assert.throws(() => parse_named_document_event(source(JSON.stringify(expression), qualifier)),
        /Write native Event operations as bare whole operands/);
    }
  }
  for (const [expression, lookup] of [
    ['^{formdata:get("upload").name?}', ["formdata", "entry", "get", "upload", ["name"], true]],
    ['^{formdata:getAll("upload").2.type}', ["formdata", "entry", "getAll", "upload", [2, "type"], false]],
  ] as const) {
    const operand = parse_named_document_event(source(expression)).args[0]?.operand;
    assert.equal(operand?.kind, "native");
    if (operand?.kind === "native") assert.deepEqual(operand.lookup, lookup);
  }
  const filePlan = [["file", "num", "formdata", "entry", "getAll", "upload", [0, "size"], true]] as const;
  assert.doesNotThrow(() => read_event_argument_plan("formdata", filePlan, ["structured"]));
  assert.throws(() => read_event_argument_plan("formdata", filePlan, []), { code: "HSON_EVENT_EXTRACTION_CAPABILITY_UNAVAILABLE" });
  for (const operand of ['^{formdata:get}', '^{formdata:get()}', '^{formdata:get(email)}', "^{formdata:get('email')}",
    '^{formdata:get("a","b")}', '^{formdata:get("a",)}', '^{formdata:get(("a"))}', '^{formdata:get("a"}',
    '^{formdata:get("a)}', '^{formdata:get("a\\q")}', '^{formdata:entries("a")}', '^{formdata:set("a")}',
    '^{formdata:get(^{field})}', '^{formdata:get("a").text}', '^{formdata:get("a"):has("b")}', '^{formdata:get("a")?}',
    '^{formdata.formData.get."a"."entry-or-null"}', '^{formdata.data}', '^{formdata:get("a")}tail']) {
    assert.throws(() => parse_named_document_event(source(operand)), /FormData|Unsupported formdata/, operand);
  }
  for (const operand of ['^{other:get("a")}', '^{submit:get("a")}', '^{formdata:getAll(^{x})}']) {
    assert.throws(() => parse_named_document_event(source(operand)));
  }
  assert.throws(() => parse_named_document_event(source('^{formdata:get("a")}', "str", "submit")), /requires on:formdata/);
  assert.throws(() => parse_named_document_event(source('^{formdata:get("a")}', "bool")), /:str or :data/);
  assert.throws(() => parse_named_document_event(source('^{formdata:getAll("a")}', "str")), /:arr or :data/);
  assert.throws(() => parse_named_document_event(source('^{formdata:has("a")}', "str")), /:bool or :data/);
  assert.throws(() => parse_named_document_event(source('^{submit.formData}', "data", "submit")), /Unsupported submit/);
  // The Event-only operand must not make arbitrary document attributes admissible.
  assert.throws(() => hsonTransform.fromHson('<input value=^{formdata:get("email")}/>').toNode());
  assert.throws(() => hsonTransform.fromHson('<input value=unquoted/>').toNode());
  assert.throws(() => parse_named_document_event(source('{null}', "bool")), /bare Boolean or a whole typed reference/);
  assert.throws(() => parse_named_document_event(source('{<x "y">}', "arr")), /Expected a arr/);
  const captured = (row: unknown) => hsonLiveMap.create({
    parts: { parts: { form: { document: '<form hson:part data:row=%{row} event:go/>',
      events: { go: "<hson:event on:formdata arr:argument_tags=^{row.tags} bool:argument_ready=^{row.ready} bool:argument_exists=^{formdata:has(\"tag\")} {local:SAVE(<'tags' ^{argument_tags} 'ready' ^{argument_ready} 'exists' ^{argument_exists}>)}>" } } } },
    page: { document: Hson.document`<hson-part lib:at=parts/form :row:data={${Reflect.apply(Hson.data.from, Hson.data, [row]).toHson()}}/>` },
  });
  assert.doesNotThrow(() => captured({ tags: ["one", false, null, { nested: [] }], ready: false }));
  assert.throws(() => captured({ tags: "one", ready: false }), /requires a arr value/);
  assert.throws(() => captured({ tags: [], ready: "false" }), /requires a bool value/);

  const submit = "<hson:event on:submit str:argument_id=^{submit.target.id} str:argument_button=^{submit.submitter.name?} {local:SAVE(<'id' ^{argument_id} 'button' ^{argument_button?}>)}>";
  const formdata = "<hson:event on:formdata str:argument_email=^{formdata:get(\"email\")} arr:argument_tags=^{formdata:getAll(\"tag\")} bool:argument_upload=^{formdata:has(\"upload\")} str:argument_id=^{formdata.target.id} bool:argument_flag=false arr:argument_list={[true,null,<n -0>]} {local:SAVE(<'email' ^{argument_email} 'tags' ^{argument_tags} 'upload' ^{argument_upload} 'id' ^{argument_id} 'flag' ^{argument_flag} 'list' ^{argument_list}>)}>";
  const authored = hsonLiveMap.create({
    parts: { parts: { form: { document: '<form hson:part event:submit event:formdata/>', events: { submit, formdata } } } },
    page: { document: '<hson-part lib:at=parts/form/>', events: { formdata } },
  });
  const writable = hsonLiveMap.create({ page: { document: "<form/>" } });
  writable.doc.must("page").listen.event(submit);
  const state = (value: LiveMap) => authority(value).systemRoot(authority(value).systemState(INTERACTION_RESERVED_LIBRARY_KEY)!);
  const fields = descriptor_data(state(authored)).map(entry => new Map(entry.entries()));
  const formPlan = fields.find(entry => new Map(entry.get("listener")?.entries()).get("event")?.scalar() === "formdata")?.get("eventArgs");
  assert.ok(formPlan);
  assert.ok(formPlan.equals(explicitObjectPlan([
    ["email", "str", "formdata", "formData", "get", "email", "entry-or-null"],
    ["tags", "arr", "formdata", "formData", "getAll", "tag", "entries"],
    ["upload", "bool", "formdata", "formData", "has", "upload", "boolean"],
    ["id", "str", "formdata", "target", "id"], ["flag", "bool", false], ["list", "arr", [true, null, { n: -0 }]],
  ])));
  const map = hsonLiveMap.create({ page: { document: "<form/>" } });
  add_interaction(map, { id: "formdata-plan", subject: { library: "page", path: [0] }, kind: "browser", key: "SAVE",
    listener: parse_authored_event(formdata).listener, eventArgs: formPlan });
  const submitPlan = new Map(descriptor_data(state(writable))[0]?.entries()).get("eventArgs");
  assert.ok(submitPlan);
  add_interaction(map, { id: "submit-plan", subject: { library: "page", path: [0] }, kind: "browser", key: "SAVE",
    listener: parse_authored_event(submit).listener, eventArgs: submitPlan });
  const snapshot = map.capture();
  assert.deepEqual(install_libraries_snapshot(structuredClone(snapshot)).map.capture(), snapshot);
  const invalidPlans = [
    [["x", "str", "formdata", "formData", "get", "email"]],
    [["x", "str", "formdata", "formData", "get", "email", "string"]],
    [["x", "str", "formdata", "formData", "get", 0, "entry-or-null"]],
    [["x", "str", "formdata", "target", "get", "email", "entry-or-null"]],
    [["x", "data", "formdata", "formData", "entries", "email", "entries"]],
    [["x", "str", "formdata", "formData", "getAll", "email", "entries"]],
    [["x", "bool", "formdata", "formData", "has", "email", "entry-or-null"]],
    [["x", "str", "formdata", "formData", "get", "email", "entry-or-null", "length"]],
    [["x", "str", "formdata", "formData", "get", "email", "entry-or-null"], ["captured", "str", null]],
    [["x", "bool", "formdata", "formData", "has", "email", "boolean"], ["captured", "arr", false]],
  ];
  const before = map.rev;
  for (const malformed of invalidPlans) {
    const plan = hson_data_value(Hson.data.from(malformed));
    assert.throws(() => read_event_argument_plan("formdata", plan), /canonical event argument plan/);
    assert.throws(() => add_interaction(map, { id: "malformed", subject: { library: "page", path: [0] }, kind: "browser", key: "SAVE",
      listener: parse_authored_event(formdata).listener, eventArgs: Hson.data.from(malformed) }), /canonical event argument plan/);
    const root = projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array(
      interaction_descriptors_from_root(projected_value_from_hson_node(state(map))).map(entry => {
        assert.ok(is_ordered_projected_object(entry));
        return ordered_projected_object(entry.entries.map(([key, value]) => [key, key === "eventArgs" ? plan : value]));
      }),
    )]]));
    assert.throws(() => map.restore({ ...snapshot, libraries: snapshot.libraries.map(entry => entry.name === INTERACTION_RESERVED_LIBRARY_KEY
      ? { ...entry, root: encode_hosted_root(root) } : entry) }), /canonical event argument plan/);
  }
  assert.throws(() => read_event_argument_plan("submit", hson_data_value(formPlan)), /canonical event argument plan/);
  assert.equal(map.rev, before);
  assert.deepEqual(map.capture(), snapshot);

  const startup = { page: { document: '<form/>', events: { submit, formdata }, access: "shared" } } as const;
  const saveSource = hsonLiveMap.locus.create(startup);
  const expected = encode_hosted_root(state(locus_map_internal(saveSource))).payload;
  const saved = saveSource.cut({ documents: ["page"] });
  saveSource.dispose();
  const restored = hsonLiveMap.locus.create(startup, { restore: saved });
  try { assert.equal(encode_hosted_root(state(locus_map_internal(restored))).payload, expected); }
  finally { restored.dispose(); }
}

async function native_event_cases() {
  const move = "<hson:event on:pointer:move num:argument_x=^{pointer.movementX} data:argument_row=^{row} str:argument_note=^{row.note?} data:argument_y=^{pointer.clientY} num:argument_offset=-0 {local:MOVE(<'x' ^{argument_x} 'row' ^{argument_row} 'note' ^{argument_note?} 'y' ^{argument_y} 'offset' ^{argument_offset}>)}>";
  const down = "<hson:event on:pointer:down num:argument_x=^{pointer.clientX} num:argument_y=^{pointer.movementY} {host:DOWN(<'x' ^{argument_x} 'y' ^{argument_y}>)}>";
  const release = "<hson:event on:pointer:up num:argument_id=^{pointer.pointerId} num:argument_changed=^{pointer.button} num:argument_held=^{pointer.buttons} {local:RELEASE(<'id' ^{argument_id} 'changed' ^{argument_changed} 'held' ^{argument_held}>)}>";
  const cancel = "<hson:event on:pointer:cancel str:argument_kind=^{pointer.pointerType} data:argument_primary=^{pointer.isPrimary} {host:CANCEL(<'kind' ^{argument_kind} 'primary' ^{argument_primary}>)}>";
  const shortcut = "<hson:event on:key:down str:argument_key=^{key.key} data:argument_row=^{row} str:argument_note=^{row.note?} data:argument_code=^{key.code} data:argument_repeat=^{key.repeat} num:argument_offset=-0 {local:SHORTCUT(<'key' ^{argument_key} 'row' ^{argument_row} 'note' ^{argument_note?} 'code' ^{argument_code} 'repeat' ^{argument_repeat} 'offset' ^{argument_offset}>)}>";
  const keyup = "<hson:event on:key:up num:argument_location=^{key.location} data:argument_composing=^{key.isComposing} {host:KEYUP(<'location' ^{argument_location} 'composing' ^{argument_composing}>)}>";
  const input = "<hson:event on:input str:argument_tag=^{input.target.tagName} str:argument_note=^{row.note?} data:argument_id=^{input.target.id} str:argument_name=^{input.target.name} str:argument_type=^{input.target.type} data:argument_value=^{input.target.value} data:argument_checked=^{input.target.checked} {local:INPUT(<'tag' ^{argument_tag} 'note' ^{argument_note?} 'id' ^{argument_id} 'name' ^{argument_name} 'type' ^{argument_type} 'value' ^{argument_value} 'checked' ^{argument_checked}>)}>";
  const change = "<hson:event on:change str:argument_value=^{change.target.value} {host:CHANGE(<'value' ^{argument_value}>)}>";
  const control = { document: '<main hson:part data:rows=%{rows} <button for:row=^{rows} event:move event:down event:release event:cancel event:shortcut event:keyup event:input event:change/>/>',
    events: { move, down, release, cancel, shortcut, keyup, input, change } } satisfies LiveMapDocumentPart;
  const startup = { parts: { parts: { control } } };
  const rows = '[<value -0 note "ready">,<value 2>]';
  const composition = `<hson-part lib:at=parts/control :rows:data={${rows}}/>`;
  const projectedState = (map: LiveMap) => {
    const engine = authority(map);
    return engine.systemRoot(engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!);
  };
  const read = (root: HsonNode) => descriptor_data(root).map(entry => new Map(entry.entries()));
  const map = hsonLiveMap.create({ ...startup, page: { document: composition } });
  const entries = read(projectedState(map));
  const names = ["pointermove", "pointerdown", "pointerup", "pointercancel", "keydown", "keyup", "input", "change"];
  assert.equal(entries.length, 2 * names.length);
  for (let index = 0; index < entries.length; index++) {
    const descriptor = entries[index]!;
    assert.equal(new Map(descriptor.get("listener")?.entries()).get("event")?.scalar(), names[index % names.length]);
    assert.equal(descriptor.has("args") || descriptor.has("payload"), false);
  }
  const pointerPlan = (row: DataValueInput, note: readonly string[]) => explicitObjectPlan([
    ["x", "num", "pointer", "movementX"], ["row", "data", row], note,
    ["y", "data", "pointer", "clientY"], ["offset", "num", -0],
  ]);
  const first = pointerPlan({value: -0, note: "ready"}, ["note", "str", "ready"]);
  const second = pointerPlan({value: 2}, ["note", "str"]);
  assert.ok(entries[0]?.get("eventArgs")?.equals(first));
  assert.ok(entries[names.length]?.get("eventArgs")?.equals(second));
  const keyboardPlan = (row: DataValueInput, note: readonly string[]) => explicitObjectPlan([
    ["key", "str", "key", "key"], ["row", "data", row], note, ["code", "data", "key", "code"],
    ["repeat", "data", "key", "repeat"], ["offset", "num", -0],
  ]);
  const keyboardFirst = keyboardPlan({value: -0, note: "ready"}, ["note", "str", "ready"]);
  const keyboardSecond = keyboardPlan({value: 2}, ["note", "str"]);
  assert.ok(entries[4]?.get("eventArgs")?.equals(keyboardFirst));
  assert.ok(entries[names.length + 4]?.get("eventArgs")?.equals(keyboardSecond));
  const inputPlan = (note: readonly string[]) => explicitObjectPlan([
    ["tag", "str", "input", "target", "tagName"], note, ["id", "data", "input", "target", "id"],
    ["name", "str", "input", "target", "name"], ["type", "str", "input", "target", "type"],
    ["value", "data", "input", "target", "value"], ["checked", "data", "input", "target", "checked"],
  ]);
  const changePlan = explicitObjectPlan([["value", "str", "change", "target", "value"]]);
  assert.ok(entries[6]?.get("eventArgs")?.equals(inputPlan(["note", "str", "ready"])));
  assert.ok(entries[names.length + 6]?.get("eventArgs")?.equals(inputPlan(["note", "str"])));
  assert.ok(entries[7]?.get("eventArgs")?.equals(changePlan));
  assert.doesNotMatch(map.doc.page.render(), /event:|hson:event/);

  const admit = (document: string, action: string) => hsonLiveMap.create({ parts: { parts: {
    control: { ...control, document, events: { move: action } },
  } } });
  const button = '<button hson:part event:move/>';
  for (const property of ['pointer', 'pointer.twisT', 'pointer.clientX.foo', 'pointer.0']) {
    assert.throws(() => admit(button, move.replace('pointer.movementX', property)), /Unsupported pointer Event lookup/);
  }
  assert.throws(() => admit(button, move.replace('num:argument_x=', 'str:argument_x=')), /requires a whole :num or :data argument/);
  assert.throws(() => admit(button, "<hson:event on:pointer:move str:argument_x=\"x ^{pointer.clientX}\" {local:MOVE(<'x' ^{argument_x}>)}>"), /requires a whole/);
  for (const selector of ['on:pointermove', 'on:mousewheel', 'on:keydown', 'on:key:press']) {
    assert.throws(() => admit(button, move.replace('on:pointer:move', selector)), /Unsupported Event selector/);
  }
  assert.throws(() => admit(button, move.replace('on:pointer:move', 'on:click')), /native pointer binding requires/);
  const conflict = '<button hson:part data:pointer=%{stored} event:move "^{pointer.label}"/>';
  assert.throws(() => admit(conflict, move), error => {
    assert.match(String(error), /Rename the Part local or its iterator alias/);
    assert.equal(read_transform_error_details(error)?.related?.find(item => item.role === "event-attachment")?.source.index, conflict.indexOf("event:move"));
    return true;
  });
  assert.throws(() => admit('<main hson:part data:rows=%{rows} <button for:pointer=^{rows} event:move/>/>',
    "<hson:event on:pointer:move {local:MOVE()}>"), /Part local "pointer" conflicts/);

  const lexical = admit('<main hson:part data:rows=%{rows} num:stored=%{pointer} <b for:pointer=^{rows} "^{pointer.label}"/> <button event:move/>/>',
    "<hson:event on:pointer:move num:argument_x=^{pointer.clientX} data:argument_copy=%{pointer?} {local:MOVE(<'x' ^{argument_x} 'copy' ^{argument_copy?}>)}>");
  lexical.admit({ page: { document: lexical.parts.parts.control.write({ rows: [{ label: "ordinary" }], pointer: -0 }) } });
  assert.match(lexical.doc.must("page").render(), /<b>ordinary<\/b>/);
  assert.ok(read(projectedState(lexical))[0]?.get("eventArgs")?.equals(explicitObjectPlan([["x","num","pointer","clientX"], ["copy","data",-0]])));
  const click = admit('<button hson:part data:pointer=%{stored} event:move/>',
    "<hson:event on:click num:argument_x=^{pointer.clientX} {local:MOVE(<'x' ^{argument_x}>)}>");
  click.admit({ page: { document: click.parts.parts.control.write({ stored: { clientX: -0 } }) } });
  assert.ok(descriptors(click)[0]?.data?.equals(Hson.data.from({ x: -0 })));

  const keyboard = "<hson:event on:key:down str:argument_code=^{key.code} data:argument_copy=%{key?} {local:SHORTCUT(<'code' ^{argument_code} 'copy' ^{argument_copy?}>)}>";
  for (const property of ['key', 'key.keyCode', 'key.pressed', 'key.code.extra', 'key.0', 'key.constructor']) {
    assert.throws(() => admit(button, keyboard.replace('key.code', property)), /Unsupported key Event lookup/);
  }
  assert.throws(() => admit(button, keyboard.replace('str:argument_code=', 'num:argument_code=')), /whole :str or :data/);
  assert.throws(() => admit(button, keyboard.replace('key.code', 'key.repeat')), /whole :bool or :data/);
  assert.throws(() => admit(button, keyboard.replace('^{key.code}', '"^{key.code} suffix"')), /requires a whole :str or :data/);
  assert.throws(() => admit(button, keyboard.replace('key.code', 'keyboard.key')), /Missing Part local declaration "keyboard"/);
  assert.throws(() => admit(button, keyboard.replace('on:key:down', 'on:pointer:up')), /native key binding requires on:key:down or on:key:up/);
  assert.throws(() => admit(button, move.replace('on:pointer:move', 'on:key:up')), /native pointer binding requires/);
  const local = '<button hson:part data:key=%{stored} event:move "^{key.code}"/>';
  assert.throws(() => admit(local, keyboard), /Part local "key" conflicts/);
  assert.throws(() => admit('<main hson:part data:rows=%{rows} <button for:row:key=^{rows} event:move/>/>',
    "<hson:event on:key:up {local:SHORTCUT()}>"), /Part local "key" conflicts/);
  const nonKeyboard = admit(local, "<hson:event on:pointer:cancel num:argument_id=^{pointer.pointerId} str:argument_code=^{key.code} {local:CANCEL(<'id' ^{argument_id} 'code' ^{argument_code}>)}>");
  nonKeyboard.admit({ page: { document: nonKeyboard.parts.parts.control.write({ stored: { code: "stored" } }) } });
  assert.match(nonKeyboard.doc.must("page").render(), /stored/);
  assert.ok(read(projectedState(nonKeyboard))[0]?.get("eventArgs")?.equals(explicitObjectPlan([['id', 'num', 'pointer', 'pointerId'], ['code', 'str', 'stored']])));
  const lexicalKeyboard = admit('<button hson:part num:stored=%{key} event:move/>', keyboard);
  lexicalKeyboard.admit({ page: { document: lexicalKeyboard.parts.parts.control.write({ key: -0 }) } });
  assert.ok(read(projectedState(lexicalKeyboard))[0]?.get("eventArgs")?.equals(explicitObjectPlan([['code', 'str', 'key', 'code'], ['copy', 'data', -0]])));
  const ordinaryKeyboard = admit('<button hson:part data:keyboard=%{stored} event:move/>',
    "<hson:event on:key:down str:argument_pressed=^{key.key} str:argument_saved=^{keyboard.key} str:argument_label=\"saved: ^{keyboard.key}\" {local:SHORTCUT(<'pressed' ^{argument_pressed} 'saved' ^{argument_saved} 'label' ^{argument_label}>)}>");
  ordinaryKeyboard.admit({ page: { document: ordinaryKeyboard.parts.parts.control.write({ stored: { key: "saved" } }) } });
  assert.ok(read(projectedState(ordinaryKeyboard))[0]?.get("eventArgs")?.equals(explicitObjectPlan([
    ['pressed', 'str', 'key', 'key'], ['saved', 'str', 'saved'], ['label', 'str', 'saved: saved'],
  ])));

  for (const lookup of ["change", "change.target", "change.value", "change.checked", "change.target.tagname",
    "change.target.files", "change.target.parentElement.id", "change.target.value.length", "change.target.0",
    'change."target.value"', "change.value.target"]) {
    assert.throws(() => admit(button, change.replace("change.target.value", lookup)), /Unsupported change Event lookup/);
  }
  assert.throws(() => admit(button, change.replace("str:argument_value", "num:argument_value")), /requires a whole :str or :data/);
  assert.throws(() => admit(button, change.replace("target.value", "target.checked")), /requires a whole :bool or :data/);
  assert.throws(() => admit(button, change.replace('^{change.target.value}', '"prefix ^{change.target.value}"')), /requires a whole/);
  assert.throws(() => admit(button, change.replace("str:argument_value", "str:argument_value=^{change.target.id} str:argument_value")), /Duplicate/);
  assert.throws(() => admit(button, change.replace("on:change", "on:input")), /native change binding requires on:change/);
  assert.throws(() => admit(button, change.replace("change.target", "input.target")), /native input binding requires on:input/);
  const changeLocal = '<button hson:part data:change=%{stored} event:move/>';
  assert.throws(() => admit(changeLocal, change), /Part local "change" conflicts/);
  assert.throws(() => admit('<main hson:part data:rows=%{rows} <button for:input=^{rows} event:move/>/>',
    "<hson:event on:input {local:INPUT()}>"), /Part local "input" conflicts/);
  const otherFamily = admit(changeLocal, "<hson:event on:input str:argument_value=^{input.target.value} str:argument_stored=^{change.target.value} {local:INPUT(<'value' ^{argument_value} 'stored' ^{argument_stored}>)}>");
  otherFamily.admit({ page: { document: otherFamily.parts.parts.control.write({ stored: { target: { value: "composed" } } }) } });
  assert.ok(read(projectedState(otherFamily))[0]?.get("eventArgs")?.equals(explicitObjectPlan([
    ["value", "str", "input", "target", "value"], ["stored", "str", "composed"],
  ])));

  // A portable capture of an ordinary document can also carry an admitted plan.
  const plain = hsonLiveMap.create({ page: { document: '<main/>' } });
  const listener = { event: "pointermove", target: "element", capture: false, once: false, passive: false,
    missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } as const;
  add_interaction(plain, { id: "plan", subject: { library: "page", path: [0] }, kind: "browser", key: "MOVE", listener, eventArgs: first });
  const keyboardListener = { ...listener, event: "keydown" };
  add_interaction(plain, { id: "keyboard-plan", subject: { library: "page", path: [0] }, kind: "locus", key: "SHORTCUT", listener: keyboardListener, eventArgs: keyboardFirst });
  add_interaction(plain, { id: "change-plan", subject: { library: "page", path: [0] }, kind: "locus", key: "CHANGE",
    listener: { ...listener, event: "change" }, eventArgs: changePlan });
  const snapshot = plain.capture();
  assert.deepEqual(install_libraries_snapshot(structuredClone(snapshot)).map.capture(), snapshot);
  const revision = plain.rev;
  for (const [event, source] of [["click", '[["x","num","pointer","clientX"]]'], ["pointermove", '[]'],
    ["pointermove", '[["x","str","pointer","clientX"]]'], ["pointermove", '[["x","num","pointer","twisT"]]'],
    ["pointermove", '[["x","num","pointer","clientX"],["x","num",0]]'],
    ["pointermove", '[["bad.name","num","pointer","clientX"]]'],
    ["pointermove", '[["x","num","pointer","clientX"],["y","num","2"]]'],
    ["pointercancel", '[["key","str","key","key"]]'], ["keydown", '[["key","num","pointer","pointerId"]]'],
    ["keydown", '[["pressed","str","keyboard","key"]]'], ["keydown", '[["pressed","str","key","pressed"]]'],
    ["keyup", '[["repeat","num","key","repeat"]]'], ["keydown", '[["key","data","key","__proto__"]]'],
    ["keydown", '[["key","str","key","code"],["x","num","pointer","clientX"]]'],
    ["keydown", '[["location","str","key","location"]]'],
    ["input", '[["x","str","input","value"]]'], ["input", '[["x","str","input","target.value"]]'],
    ["input", '[["x","str","input",["target","value"]]]'], ["input", '[["x","str","input","value","target"]]'],
    ["input", '[["x","str","input","target","value","length"]]'], ["input", '[["x","str","input","target","tagname"]]'],
    ["input", '[["x","num","input","target","value"]]'], ["change", '[["x","str","change","target","checked"]]'],
    ["change", '[["x","data","input","target","value"]]'], ["keyup", '[["x","data","key","target","value"]]'],
    ["change", '[["x","data","change","target","constructor"]]']] as const) {
    assert.throws(() => add_interaction(plain, { id: "bad", subject: { library: "page", path: [0] },
      kind: "locus", key: "DOWN", listener: { ...listener, event }, eventArgs: Hson.data.fromSource(source) }), /canonical event argument plan/i);
  }
  assert.throws(() => add_interaction(plain, { id: "hybrid", subject: { library: "page", path: [0] },
    kind: "browser", key: "MOVE", listener, args: {}, eventArgs: first }), /cannot accompany/);
  const badPlan = hson_data_value(Hson.data.fromSource('[["pressed","str","keyboard","key"]]'));
  const forge = (root: HsonNode, action = "SHORTCUT", plan = badPlan) => ordered_projected_array(interaction_descriptors_from_root(projected_value_from_hson_node(root)).map(entry => {
    assert.ok(is_ordered_projected_object(entry));
    if (!entry.entries.some(([key, value]) => key === "key" && value === action)) return entry;
    return ordered_projected_object(entry.entries.map(([key, value]) => [key, key === "eventArgs" ? plan : value]));
  }));
  const invalid = forge(projectedState(plain));
  const engine = authority(plain);
  assert.throws(() => engine.commit([{ target: engine.systemTarget(engine.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!, ["descriptors"]),
    kind: "replace", value: invalid }]), /Invalid canonical event argument plan operand/);
  const invalidRoot = projected_value_to_hson_root(ordered_projected_object([["descriptors", invalid]]));
  const forged = { ...snapshot, libraries: snapshot.libraries.map(entry => entry.name === INTERACTION_RESERVED_LIBRARY_KEY
    ? { ...entry, root: encode_hosted_root(invalidRoot) } : entry) };
  assert.throws(() => plain.restore(forged), /Invalid canonical event argument plan operand/);
  const flatPath = hson_data_value(Hson.data.from([["value", "str", "change", "target.value"]]));
  const forgedChange = projected_value_to_hson_root(ordered_projected_object([["descriptors", forge(projectedState(plain), "CHANGE", flatPath)]]));
  assert.throws(() => plain.restore({ ...snapshot, libraries: snapshot.libraries.map(entry => entry.name === INTERACTION_RESERVED_LIBRARY_KEY
    ? { ...entry, root: encode_hosted_root(forgedChange) } : entry) }), /Invalid canonical event argument plan operand/);
  assert.deepEqual(plain.capture(), snapshot);
  assert.equal(plain.rev, revision);

  // The current registry digest fences subjects and event argument plans together.
  const interactionSchema = interaction_schema_internal();
  const interactionDigest = '1758478751b058d1a8d342b1cc2dbc008a847ff6cd4eaf32744b981b558fad69';
  assert.equal(hson_schema_digest(interactionSchema), interactionDigest);
  assert.equal(hson_schema_digest(Hson.schema.fromHson(interactionSchema.toHson())), interactionDigest);
  const obsoleteDigest = 'ec621c2e3d254641b24a07cbb9309f427605d5446dfdaeaab5fd9327025e68be';
  const registry = snapshot.registry.libraries;
  const reserved = registry.find(entry => entry.scope === "hson-internal");
  assert.ok(reserved);
  assert.equal(reserved.schema, interactionSchema.toHson());
  assert.equal(reserved.schemaDigest, interactionDigest);
  assert.equal(registry_from_entries(registry).digest, snapshot.registry.digest);
  assert.throws(() => registry_from_entries(registry.map(entry => entry === reserved
    ? { ...entry, schemaDigest: obsoleteDigest } : entry)), /Schema identity disagrees/);
  const runtime = hsonLiveMap.locus.create({ ...startup, page: { document: composition, access: "shared" } }, {
    authorizeProjection: ({ requested }) => requested,
  });
  try {
    const expected = encode_hosted_root(projectedState(locus_map_internal(runtime))).payload;
    const session = await runtime.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const projection = session.now({ html: "page" }).libs;
    assert.equal(projection.system?.interactions.payload, expected);
    const projected = decode_hosted_root(projection.system!.interactions);
    for (const descriptors of [forge(projected), forge(projected, "CHANGE", flatPath)]) {
      const malformed = projected_value_to_hson_root(ordered_projected_object([["descriptors", descriptors]]));
      assert.throws(() => admit_authority_projection_snapshot({ ...projection, system: { interactions: encode_hosted_root(malformed) } }));
    }
  } finally { runtime.dispose(); }
}

async function composition_cases() {
  const locus = hsonLiveMap.locus.create({ parts: { ...collection, access: "private" },
    page: { document: `<main ${invocation}/>`, access: "shared" } }, {
    authorizeProjection: ({ requested }) => requested,
  });
  const map = locus_map_internal(locus);
  try {
    const writer = locus.parts.parts.typed;
    assert.throws(() => writer.write(), /missing/);
    assert.throws(() => locus.parts.parts.incoming.write(), /missing/);
    const first = Hson.data.fromSource('<label "first" count -0>');
    const second = Hson.data.fromSource('<count 2 label "second">');
    const insert = (data: typeof first) => {
      // Staged construction consumes the authored operand evidence on this node.
      const node = qualify_authored_document_source(writer.write({args: data}), new Map()).$_content[0];
      assert.ok(is_Node(node));
      return node;
    };
    const scalarText = connector(locus.parts.parts.incoming.write({ text: "<step 3>" }));
    const firstNode = insert(first), secondNode = insert(second);
    const session = await locus.session.create({ libraries: ["page"], systemFeatures: ["interactions"] });
    const initial = descriptors(map)[0]!;
    assert.equal(initial.attrs?.id, "literal");
    let published = 0;
    const off = map.commits.observe(() => { published++; });
    await locus.stage(stage => {
      const page = stage.doc.must("page");
      page.content.insert(parent, 1, firstNode);
      page.content.insert(parent, 2, secondNode);
      page.content.insert(parent, 3, scalarText);
    });
    assert.equal(published, 1);
    const all = descriptors(map);
    assert.equal(all.length, 6);
    assert.equal(new Set(all.map(entry => entry.id)).size, 6);
    for (const [index, expected] of [first, first, second, second].entries()) {
      const descriptor = all[index + 1]!;
      assert.equal(descriptor.kind, "browser");
      assert.equal(descriptor.key, "OPEN_PANEL");
      assert.equal(descriptor.attrs?.class, index % 2 === 0 ? "one" : "two");
      assert.ok(descriptor.data?.equals(panel_args(expected)));
    }
    assert.ok(all[5]?.data?.equals(Hson.data.from({ title: "<step 3>" })));
    const beforeFailure = capture_semantic_state(authority(map));
    const epoch = authority(map).identityEpoch().current();
    await assert.rejects(locus.stage(stage => {
      const page = stage.doc.must("page");
      page.content.insert(parent, 0, firstNode);
      page.content.insert(parent, 1, connector('<hson-part lib=parts lib:at=typed/>'));
    }), /missing/);
    assert.equal(published, 1);
    assert.equal(authority(map).identityEpoch().current(), epoch);
    assert.deepEqual(capture_semantic_state(authority(map)), beforeFailure);

    await locus.stage(stage => stage.doc.must("page").content.move(parent, 1, 0));
    const moved = descriptors(map);
    assert.deepEqual(moved.map(entry => entry.id), all.map(entry => entry.id));
    assert.deepEqual(moved[1]?.path, [...parent.path, 0, 0, 0]);
    assert.deepEqual(moved[0]?.path, [...parent.path, 1]);
    const recovered = restore_test_semantic_state(map);
    const restored = descriptors(recovered);
    assert.deepEqual(restored.map(({ id: _id, data, ...entry }) => [entry, data?.toHson()]),
      moved.map(({ id: _id, data, ...entry }) => [entry, data?.toHson()]));
    assert.ok(restored.every(({id}) => !moved.some(prior => prior.id === id)),
      "a detached restore without authored recipes cannot reuse an occurrence registration");
    const rendered = session.now({ html: "page" });
    assert.doesNotMatch(JSON.stringify(rendered), /event:advance|hson:event|hson-part|input:data/);
    assert.match(rendered.html, /id="literal"/);

    await locus.stage(stage => {
      const page = stage.doc.must("page");
      page.content.remove(parent, 0);
      page.content.replace(parent, 0, connector(invocation));
    });
    const after = descriptors(map);
    assert.equal(after.length, 4);
    assert.deepEqual(after.slice(0, 3).map(entry => entry.id), all.slice(3).map(entry => entry.id));
    assert.notEqual(after[3]?.id, initial.id);
    assert.equal(after[3]?.attrs?.id, "literal");
    off();
    await locus.admit({ next: { document: invocation, access: "shared" } });
    assert.deepEqual(descriptors(map, "next").map(entry => entry.attrs?.id), ["literal"]);
  } finally { locus.dispose(); }

  const mapWithEmptyPage = hsonLiveMap.create({ parts: collection, page: { document: "<main <i/>/>" } });
  mapWithEmptyPage.batch(stage => {
    const page = stage.doc.must("page");
    page.content.insert(parent, 1, connector(invocation));
    page.content.move(parent, 1, 0);
  });
  assert.deepEqual(descriptors(mapWithEmptyPage).map(entry => entry.path), [[...parent.path, 0]]);
  const revision = mapWithEmptyPage.rev;
  mapWithEmptyPage.admit({ next: { document: invocation } });
  assert.equal(mapWithEmptyPage.rev, revision + 1);
  assert.deepEqual(descriptors(mapWithEmptyPage, "next").map(entry => entry.attrs?.id), ["literal"]);
}

const panel_args = (panel: ReturnType<typeof Hson.data.fromSource>) => Hson.data.fromSource(`<panel ${panel.toHson()}>`);
const runtimeInput = Hson.data.fromSource('<label "dynamic" count -0>');
const runtimeDocument = Hson.document`<main <i/> <hson-part lib=runtimeParts lib:at=typed :args:data={${runtimeInput.toHson()}}/>/>`;
const runtimeLibraries = {
  page: { document: runtimeDocument, access: "shared" },
  privatePage: { document: '<hson-part lib=runtimeParts lib:at=hidden/>', access: "private" },
  runtimeParts: { access: "private", parts: { typed, literal, hidden: { ...literal,
    events: { advance: advance.replace("ADVANCE_SLIDE", "PRIVATE_INTERACTION_SENTINEL") } } } },
} as const;

function local_library_cases() {
  const map = hsonLiveMap.create(), aggregate = authority(map);
  assert.equal(aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY), undefined);
  const ordinary = map.admit({ anchor: { document: "<aside/>" }, state: { json: { value: 0 } } });
  const initialSystem = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
  assert.ok(initialSystem);
  assert.match(ordinary.libraries.anchor.render(), /<aside/);
  ordinary.libraries.state.at(["value"]).set(1);
  const parts = map.admit({ runtimeParts: { parts: runtimeLibraries.runtimeParts.parts } });
  assert.equal(map.rev, 3);
  assert.equal(aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY), initialSystem);
  const interactive = map.admit({ page: { document: runtimeDocument } });
  assert.equal(map.rev, 4);
  assert.deepEqual(descriptors(map).map(entry => entry.attrs?.class), ["one", "two"]);
  assert.ok(descriptors(map).every(entry => entry.data?.equals(panel_args(runtimeInput))));
  const replica = hsonLiveMap.create();
  replica.replay(ordinary.commit);
  replica.data.must("state").at(["value"]).set(1);
  replica.replay(parts.commit);
  assert.throws(() => replica.replay(interactive.commit), /Library transport has unknown or missing fields/);
  assert.equal(replica.rev, parts.commit.rev);
  assert.throws(() => replica.doc.must("page"));
  replica.admit({ page: { document: runtimeDocument } });
  assert.ok(descriptors(replica).every(entry => entry.data?.equals(panel_args(runtimeInput))));
}

async function live_library_projection_cases() {
  const map = hsonLiveMap.create({ anchor: { document: "<aside/>" }, parts: collection });
  const aggregate = authority(map);
  const select = (libraries: readonly string[], interactions: boolean) => {
    const registry = aggregate.hostedRegistry();
    const catalog = registry.libraries.filter(entry => entry.scope === undefined).map(({ name }) => ({ name,
      ownership: name === "anchor" || name === "page" ? "shared" as const : "private" as const }));
    return normalize_locus_effective_projection(make_locus_hosted_projection_policy(registry,
      aggregate.hostedPosition().authority, catalog, undefined, ({ requested }) => requested), {
      libraries, systemFeatures: interactions ? ["interactions"] : [],
    });
  };
  const client = async (interactions: boolean) => open_test_projected_replica(
    capture_selected_authority_projection_snapshot(map, await select(["anchor"], interactions), true),
    local_initializers({ localDoc: { document: "<aside/>" } }));
  const enabled = await client(true), featureless = await client(false);
  const ids = (receiver: LiveMap) => {
    const a = authority(receiver), system = a.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
    assert.ok(system);
    return descriptor_data(a.systemRoot(system)).map(entry => new Map(entry.entries()).get("id")?.scalar());
  };
  try {
    for (const receiver of [enabled.map, featureless.map]) {
      assert.ok(receiver);
      add_interaction(receiver, { id: "local-descriptor", kind: "browser", key: "LOCAL_BEHAVIOR", args: Hson.data.from(null),
        subject: { library: "localDoc", path: [99] }, listener: { event: "click", target: "element", capture: false,
          once: false, passive: false, missingTarget: "ignore", preventDefault: false, stopPropagation: false, stopImmediatePropagation: false } });
    }
    const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!;
    const beforeSystem = aggregate.systemRoot(system);
    const { hosted } = publish_test_topology(map, { page: { document: runtimeDocument }, privatePage: { document: runtimeLibraries.privatePage.document },
      runtimeParts: { parts: runtimeLibraries.runtimeParts.parts } });
    assert.ok(hosted);
    const names = ["anchor", "page", "privatePage", "runtimeParts"];
    const capable = project_test_transition(hosted, await select(names, true),
      beforeSystem, aggregate.systemRoot(system));
    const plain = project_test_transition(hosted, await select(names, false));
    assert.equal(capable.kind, "commit");
    assert.equal(plain.kind, "commit");
    assert.ok(capable.commit.topology?.operation.interactionAdds);
    assert.ok(plain.commit.topology);
    assert.deepEqual(capable.commit.topology.operation.libraries.map(entry => entry.name), ["page"]);
    assert.doesNotMatch(JSON.stringify(capable), /PRIVATE_INTERACTION_SENTINEL|privatePage|runtimeParts|local-descriptor/);
    assert.equal(plain.commit.topology.operation.interactionAdds, undefined);
    assert.doesNotMatch(JSON.stringify(plain), /OPEN_PANEL|canonical-interactions/);

    assert.ok(enabled.map && featureless.map);
    const rejected = authority(featureless.map), before = capture_semantic_state(rejected);
    const expectedIds = [...descriptors(map).map(entry => entry.id), "local-descriptor"];
    assert.throws(() => featureless.installProjectedTopology(capable.commit.topology!, plain.commit.registryDigest), /interactions feature/);
    assert.deepEqual(capture_semantic_state(rejected), before);
    assert.throws(() => featureless.map!.doc.must("page"));
    featureless.installProjectedTopology(plain.commit.topology, plain.commit.registryDigest);
    assert.deepEqual(ids(featureless.map), ["local-descriptor"]);

    const enabledMap = enabled.map;
    const { logicalMapId, incarnationId } = capable.commit.authority;
    const wire = JSON.parse(JSON.stringify({ format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, logicalMapId, incarnationId,
      registryDigest: capable.commit.registryDigest, commit: capable.commit }));
    const previous = enabled.clientProjection();
    assert.ok(previous);
    const decoded = decode_locus_live_projected_envelope_internal(wire, { logicalMapId, incarnationId, registryDigest: previous.registry.digest });
    assert.ok(decoded.topology);
    let observed: unknown;
    const stop = authority(enabledMap).observe(() => { observed = [enabledMap.doc.must("page").mode, ids(enabledMap)]; });
    try { enabled.installProjectedTopology(decoded.topology, decoded.registryDigest); }
    finally { stop(); }
    enabled.advanceHostedProgress({ logicalMapId, incarnationId, registryDigest: decoded.registryDigest, prevRev: decoded.prevRev, rev: decoded.rev });
    assert.deepEqual(observed, ["document", expectedIds]);
    assert.ok(descriptors(enabledMap).every(entry => entry.data?.equals(panel_args(runtimeInput))));
    assert.equal(enabled.clientProjection()?.registry.digest, decoded.registryDigest);
    assert.equal(enabled.clientProjection()?.revision, decoded.rev);
  } finally { enabled.dispose(); featureless.dispose(); }
}

async function hosted_library_cases() {
  const startup = { anchor: { document: "<aside/>", access: "shared" }, state: { json: { value: 0 } } } as const;
  const config = { logicalMapId: "dynamic-interactions",
    authorizeProjection: ({ requested }: { requested: import("../../src/types/locus.projection.types.ts").LocusRequestedProjection }) => requested };
  const locus = hsonLiveMap.locus.create(startup, config);
  const map = locus_map_internal(locus), aggregate = authority(map);
  const initial = capture_semantic_state(aggregate), epoch = aggregate.identityEpoch().current();
  const issued = aggregate.identityEpoch().issued(), registry = aggregate.hostedRegistry();
  const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY);
  assert.ok(system);
  const anchor = locus.doc.must("anchor");
  const session = await locus.session.create({ libraries: ["anchor"], systemFeatures: ["interactions"] });
  const before = session.now();
  assert.ok(before.libs.system);
  const published: Array<{ topology: HostedAggregateCommit["topology"]; descriptors: number }> = [];
  const off = aggregate.observe(commit => published.push({ topology: commit.topology,
    descriptors: descriptors(map).length }));
  const unchanged = () => {
    assert.deepEqual(capture_semantic_state(aggregate), initial);
    assert.equal(aggregate.hostedRegistry(), registry);
    assert.equal(aggregate.identityEpoch().issued(), issued);
    assert.equal(aggregate.identityEpoch().current(), epoch);
    assert.equal(aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY), system);
    assert.equal(locus.doc.must("anchor"), anchor);
    assert.throws(() => locus.doc.must("page"));
    assert.throws(() => locus.parts.must("runtimeParts"));
    assert.deepEqual(session.now(), before);
    assert.equal(published.length, 0);
  };
  let expected: ReturnType<typeof descriptors>;
  try {
    await assert.rejects(locus.admit({ anchorCopy: { document: "<aside/>" }, bad: { parts: { invalid: { ...literal,
      events: { advance: advance.replace("once", "unknownOption") } } } } }), /Unsupported authored event header/);
    unchanged();
    await assert.rejects(locus.admit({ ...runtimeLibraries,
      page: { document: '<hson-part lib=runtimeParts lib:at=typed/>', access: "shared" } }), /missing/);
    unchanged();

    // Force a Descriptor collision only after the new Documents have staged their QUIDs.
    const ownRandom = Object.getOwnPropertyDescriptor(crypto, "getRandomValues"), random = crypto.getRandomValues.bind(crypto);
    let identities = 0, descriptorIds = 0;
    Object.defineProperty(crypto, "getRandomValues", { configurable: true, value(bytes: Uint8Array) {
      if (bytes.length === 16) { descriptorIds++; return bytes.fill(0); }
      if (bytes.length === 6) identities++;
      return random(bytes);
    } });
    try { await assert.rejects(locus.admit(runtimeLibraries), /descriptor ID.*duplicated/); }
    finally {
      if (ownRandom === undefined) Reflect.deleteProperty(crypto, "getRandomValues");
      else Object.defineProperty(crypto, "getRandomValues", ownRandom);
    }
    assert.ok(identities > 0);
    assert.equal(descriptorIds, 3);
    unchanged();

    await locus.admit(runtimeLibraries);
    assert.equal(locus.rev, initial.revision + 1);
    assert.equal(published.length, 1);
    assert.equal(published[0]?.descriptors, 2);
    assert.equal(aggregate.identityEpoch().current(), epoch);
    expected = descriptors(map);
    assert.deepEqual(expected.map(entry => entry.path), [[...parent.path, 1, 0, 0], [...parent.path, 1, 0, 1]]);
    assert.deepEqual(expected.map(entry => entry.attrs?.class), ["one", "two"]);
    assert.equal(new Set([...expected, ...descriptors(map, "privatePage")].map(entry => entry.id)).size, 3);
    assert.ok(expected.every(entry => entry.data?.equals(panel_args(runtimeInput))));
    const accepted = published[0];
    assert.deepEqual(accepted?.topology?.operation.libraries.map(entry => entry.name), ["page", "privatePage", "runtimeParts"]);
    assert.ok(accepted?.topology?.operation.interactionAdds);

    await session.update({ libraries: ["anchor", "page", "privatePage"], systemFeatures: ["interactions"] });
    const selected = session.now().libs;
    assert.deepEqual(selected.libraries.map(entry => entry.name), ["anchor", "page"]);
    assert.ok(selected.system);
    assert.equal(descriptor_data(decode_hosted_root(selected.system.interactions)).length, 2);
    assert.doesNotMatch(JSON.stringify(selected), /PRIVATE_INTERACTION_SENTINEL|runtimeParts|privatePage/);
    const featureless = await locus.session.create({ libraries: ["page"] });
    assert.equal(featureless.now().libs.system, null);
    await locus.stage(stage => stage.doc.must("page").content.move(parent, 1, 0));
    const moved = descriptors(map);
    assert.deepEqual(moved.map(entry => entry.id), expected.map(entry => entry.id));
    assert.deepEqual(moved.map(entry => entry.path), [[...parent.path, 0, 0, 0], [...parent.path, 0, 0, 1]]);
    await locus.stage(stage => stage.doc.must("page").content.replace(parent, 0,
      connector('<hson-part lib=runtimeParts lib:at=literal/>')));
    const replaced = descriptors(map);
    assert.equal(replaced.length, 1);
    assert.ok(!moved.some(entry => entry.id === replaced[0]?.id));
    assert.equal(replaced[0]?.attrs?.id, "literal");
    await locus.stage(stage => stage.doc.must("page").content.remove(parent, 0));
    assert.deepEqual(descriptors(map), []);
    assert.equal(descriptors(map, "privatePage").length, 1);
  } finally { off(); locus.dispose(); }
}

async function accumulated_root_cases() {
  const text = "x".repeat(756_000);
  const document = `<hson-part lib=parts lib:at=incoming :text:str="${text}"/>`;
  const startup = { parts: collection, state: { json: { value: 0 } } };
  const overLimit = { code: "VIEW_STATE_SNAPSHOT_PAYLOAD_TOO_LARGE" };
  const rootBound = 4 * 1_024 * 1_024;
  const bytes = (root: { payload: string }) => new TextEncoder().encode(root.payload).byteLength;
  const local = hsonLiveMap.create(startup);
  const localAuthority = authority(local);
  const localSystem = localAuthority.interactionSystem();
  let lastDeltaBytes = 0;
  const stop = localAuthority.observe(commit => {
    const delta = commit.topology?.operation.interactionAdds;
    if (delta !== undefined) lastDeltaBytes = bytes(delta);
  });
  try {
    for (let index = 0; index < 5; index++) local.admit({ [`page${index}`]: { document } });
    const installed = localAuthority.systemRoot(localSystem);
    const acceptedRoot = encode_hosted_root(installed);
    const acceptedBytes = bytes(acceptedRoot);
    assert.ok(acceptedBytes < rootBound && lastDeltaBytes < rootBound && acceptedBytes + lastDeltaBytes > rootBound);
    local.admit({ overflow: { document } });
    assert.equal(local.rev, 6);
    assert.ok(local.doc.must("overflow"));
    const expanded = localAuthority.systemRoot(localSystem);
    assert.notEqual(expanded, installed);
    assert.throws(() => encode_hosted_root(expanded), overLimit);
    local.data.state.at(["value"]).set(1);
    local.admit({ ordinary: { document: "<main/>" } });
    assert.equal(local.rev, 8);
  } finally { stop(); }

  const config = { logicalMapId: "authored-root-bound" };
  const locus = hsonLiveMap.locus.create(startup, config);
  const map = locus_map_internal(locus), aggregate = authority(map);
  const system = aggregate.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!;
  let expected: string;
  try {
    for (let index = 0; index < 5; index++) await locus.admit({ [`page${index}`]: { document } });
    const installed = aggregate.systemRoot(system);
    expected = encode_hosted_root(installed).payload;
    const issued = aggregate.identityEpoch().issued(), epoch = aggregate.identityEpoch().current();
    const position = aggregate.hostedPosition(), registry = aggregate.hostedRegistry();
    const publication = aggregate.telemetry().aggregatePublications;
    await assert.rejects(locus.admit({ overflow: { document } }), overLimit);
    assert.deepEqual(aggregate.hostedPosition(), position);
    assert.equal(aggregate.hostedRegistry(), registry);
    assert.equal(aggregate.systemRoot(system), installed);
    assert.equal(encode_hosted_root(aggregate.systemRoot(system)).payload, expected);
    assert.equal(aggregate.identityEpoch().issued(), issued);
    assert.equal(aggregate.identityEpoch().current(), epoch);
    assert.equal(aggregate.telemetry().aggregatePublications, publication);
    await locus.stage(stage => stage.data.state.at(["value"]).set(1));
    await locus.admit({ ordinary: { document: "<main/>" } });
    assert.equal(locus.rev, 7);
  } finally { locus.dispose(); }

}

async function document_event_cases() {
  const events = {
    shortcut: "<hson:event on:key:down str:argument_pressed=^{key.key} {local:SHORTCUT(<'pressed' ^{argument_pressed}>)}>",
    exit: "<hson:event on:click window num:argument_count=2 {host:EXIT(<'count' ^{argument_count}>)}>",
  };
  const input = { page: { document: "<main/>", events } };
  const state = (map: LiveMap) => {
    const a = authority(map);
    return descriptor_data(a.systemRoot(a.systemState(INTERACTION_RESERVED_LIBRARY_KEY)!)).map(value => value.materialize());
  };
  const map = hsonLiveMap.create(input);
  const expected = state(map);
  assert.equal(expected.length, 2);
  assert.deepEqual(expected.map(value => value && typeof value === "object" && "subject" in value ? value.subject : undefined),
    [{ library: "page", kind: "document" }, { library: "page", kind: "document" }]);
  assert.match(JSON.stringify(expected), /document-event\/page\/shortcut/);
  assert.match(JSON.stringify(expected), /"target":"document"/);
  assert.match(JSON.stringify(expected), /"target":"window"/);
  assert.match(JSON.stringify(expected), /eventArgs/);
  assert.deepEqual(state(hsonLiveMap.create(input)), expected);
  const snapshot = map.capture();
  map.doc.must("page").at([1, 0]).asElement()!.replace({ $_tag: "article", $_content: [] });
  assert.deepEqual(state(map), expected);
  map.restore(snapshot);
  assert.deepEqual(state(map), expected);
  assert.deepEqual(state(restore_test_semantic_state(map)), expected);
  const added = hsonLiveMap.create(), replayed = hsonLiveMap.create();
  const commit = added.admit(input).commit;
  assert.ok("interactionAdds" in commit.operations[0]!.operation);
  replayed.replay(commit);
  assert.deepEqual(state(replayed), expected);
  add_interaction(added, { id: "document-event/collision/shortcut", subject: { library: "page", kind: "document" },
    kind: "browser", key: "SHORTCUT", listener: { ...parse_authored_event(events.shortcut).listener, target: "document" },
    eventArgs: Hson.data.from([["@apply", []]]) });
  const beforeCollision = added.capture();
  assert.throws(() => added.admit({ collision: { document: "<aside/>", events } }), /duplicated|already exists|collision/);
  assert.deepEqual(added.capture(), beforeCollision);
  for (const source of ["<hson:event on:click str:argument_arg=^{partValue} {local:run(<'arg' ^{argument_arg}>)}>",
    "<hson:event on:click str:argument_arg=%{incoming} {local:run(<'arg' ^{argument_arg}>)}>"]) {
    const before = added.capture();
    assert.throws(() => added.admit({ invalid: { document: "<aside/>", events: { invalid: source } } }), /Part references/);
    assert.deepEqual(added.capture(), before);
  }
  const seeds = local_initializers(input);
  assert.ok(seeds[0]!.interactionAdds);
  const { admit_locus_local_initializers } = await import("../../src/api/locus/locus.local-initializer.ts");
  assert.throws(() => admit_locus_local_initializers(seeds.map(seed => ({ ...seed, interactionAdds: undefined }))), /Undefined/);
  assert.throws(() => admit_locus_local_initializers(seeds.map(seed => ({ ...seed,
    interactionAdds: encode_hosted_root(projected_value_to_hson_root(ordered_projected_object([["descriptors", ordered_projected_array([])]]))),
  }))), /nonempty/);
  const anchor = hsonLiveMap.create({ anchor: { document: "<aside/>" } });
  const a = authority(anchor);
  const projection = await normalize_locus_effective_projection(make_locus_hosted_projection_policy(a.hostedRegistry(),
    a.hostedPosition().authority, [{ name: "anchor", ownership: "shared" }], undefined, ({ requested }) => requested),
    { libraries: ["anchor"], systemFeatures: [] });
  const client = open_test_projected_replica(capture_selected_authority_projection_snapshot(anchor, projection, true), seeds);
  assert.ok(client.map);
  try {
    assert.deepEqual(state(client.map), expected);
    client.map.doc.must("page").at([1, 0]).asElement()!.replace({ $_tag: "article", $_content: [] });
    remove_interaction(client.map, "document-event/page/shortcut");
    const before = client.map.capture();
    install_test_client_local_initializers(client.map, seeds);
    assert.deepEqual(client.map.capture(), before);
    const late = local_initializers({ late: { document: "<aside/>", events } });
    install_test_client_local_initializers(client.map, late);
    assert.equal(state(client.map).length, 3);
  } finally { client.dispose(); }
  const hosted = hsonLiveMap.locus.create(input);
  try {
    assert.deepEqual(state(locus_map_internal(hosted)), expected);
    await hosted.admit({ added: { document: "<section/>", events } });
    assert.equal(state(locus_map_internal(hosted)).length, 4);
    const saved = hosted.cut();
    const restored = hsonLiveMap.locus.create({ ...input, added: { document: "<section/>" } }, { restore: saved });
    try { assert.equal(state(locus_map_internal(restored)).length, 4); }
    finally { restored.dispose(); }
  } finally { hosted.dispose(); }
}

async function obsolete_action_ingress_cases(): Promise<void> {
  const obsolete = /Use an explicit.*Event application/;
  const source = "<hson:event on:click host:GO>";
  const document = { document: "<main @:subject/>" };
  assert.throws(() => Hson.event`<hson:event on:click host:GO>`, obsolete);
  assert.throws(() => hsonLiveMap.create({ page: { ...document, events: { go: source } } }), obsolete);
  assert.throws(() => hsonLiveMap.locus.create({ page: { ...document, events: { go: source } } }), obsolete);
  assert.throws(() => hsonLiveMap.create({
    parts: { parts: { button: { document: "<button hson:part event:go/>",
      events: { go: "<hson:event on:click local:GO>" } } } },
    page: { document: "<hson-part lib:at=parts/button/>" },
  }), obsolete);
  const map = hsonLiveMap.create({ page: document });
  assert.throws(() => map.doc.must("page").listen.event(source), obsolete);
  assert.throws(() => map.doc.must("page").q("subject")!.listen.event(source), obsolete);
  const locus = hsonLiveMap.locus.create({ page: document });
  try {
    await assert.rejects(async () => locus.doc.must("page").listen.event(source), obsolete);
    await assert.rejects(async () => locus.doc.must("page").q("subject")!.listen.event(source), obsolete);
  } finally { await locus.dispose(); }
}

function native_selector_cases(): void {
  const selectors = new Set<string>();
  for (const { selector, event, family } of authored_event_selectors()) {
    assert.equal(selectors.has(selector), false, selector);
    selectors.add(selector);
    const placement = family === "service-worker-message" ? "serviceWorker"
      : family === "navigation-start" || family === "navigation-error" ? "navigation"
        : NATIVE_LISTENER_TARGETS.find(target => native_placement_family(target) === family);
    const header = placement === undefined ? selector : `${selector} ${placement}`;
    assert.equal(parse_authored_event(`<hson:event ${header} {local:RUN()}>`).listener.event, event);
    for (const [path, kind] of native_event_paths(family)) {
      const qualifier = native_event_scalar_qualifier(kind) ?? "data";
      const root = native_event_root(family);
      const argument = parse_named_document_event(
        `<hson:event ${header} :value:${qualifier}=^{${root}.${path}}>`,
      ).args[0];
      assert.ok(argument?.operand.kind === "native", `${selector} / ${path}`);
      const plan = native_origin_rule(family) ? [[family], ["value", qualifier, ...argument.operand.lookup]]
        : [["value", qualifier, ...argument.operand.lookup]];
      assert.deepEqual(read_event_argument_plan(event, plan), plan);
    }
  }
  for (const source of [
    "<hson:event on:focus {local:RUN()}>",
    "<hson:event on:selection:change {local:RUN()}>",
    "<hson:event on:resize {local:RUN()}>",
    "<hson:event on:error {local:RUN()}>",
    '<hson:event on:touch:start :x:num=^{touch.touches[0].clientX} {local:RUN()}>',
    "<hson:event on:focus:in data:argument_data=^{focus.relatedTarget} {local:RUN(<'data' ^{argument_data}>)}>",
    "<hson:event on:selection:control:change num:argument_value=^{selection.target.selectionStart} {local:RUN(<'value' ^{argument_value}>)}>",
  ]) assert.throws(() => parse_authored_event(source), /Event (selector|lookup)|Invalid Event argument|Part reference|bare finite number or a whole typed reference/);
  assert.throws(() => read_event_argument_plan("selectionchange", [["value", "data", "selection-control", "target", "selectionStart"]]), /canonical event argument plan/);
  assert.throws(() => read_event_argument_plan("selectionchange", [["selection-document"], ["value", "data", "selection-control", "target", "selectionStart"]]), /canonical event argument plan/);
  assert.throws(() => read_event_argument_plan("focus", [["value", "str", "focus", "target.id"]]), /canonical event argument plan/);
  assert.throws(() => read_event_argument_plan("error", [["selection-control"]]), /canonical event argument plan/);
  const css = [
    ["animation", "start", "animationstart"], ["animation", "iteration", "animationiteration"],
    ["animation", "end", "animationend"], ["animation", "cancel", "animationcancel"],
    ["transition", "run", "transitionrun"], ["transition", "start", "transitionstart"],
    ["transition", "end", "transitionend"], ["transition", "cancel", "transitioncancel"],
  ] as const;
  for (const [family, phase, event] of css) {
    const field = family === "animation" ? "name" : "propertyName";
    const source = `<hson:event on:${family}:${phase} :name:str=^{${family}.${field}} :time:num=^{${family}.elapsedTime}>`;
    assert.equal(parse_named_document_event(source).listener.event, event);
    const map = hsonLiveMap.create({ page: { document: "<main/>", events: { sample: source } } });
    const system = authority(map).systemState(INTERACTION_RESERVED_LIBRARY_KEY)!;
    const descriptor = new Map(descriptor_data(authority(map).systemRoot(system))[0]!.entries());
    assert.equal(new Map(descriptor.get("listener")?.entries()).get("event")?.scalar(), event);
    assert.deepEqual(descriptor.get("eventArgs")?.materialize(),
      [["name", "str", family, field], ["time", "num", family, "elapsedTime"]]);
    assert.throws(() => parse_named_document_event(source.replace(`on:${family}:${phase}`, `on:${event}`)), /Unsupported Event selector/);
    assert.throws(() => parse_named_document_event(source.replace(family + "." + field, family + ".animationName")), /Unsupported .* Event lookup/);
  }

  const custom = (name: string) => `<hson:event on=${JSON.stringify(name)} {host:RUN()}>`;
  for (const name of [" deck:Ready ", "e\u0301:é", 'deck:"ready"', "^{static.literal}", "on:click", "🎛️"]) {
    assert.equal(parse_authored_event(custom(name)).listener.event, name);
  }
  for (const name of ["animationend", "DOMContentLoaded", "webkitAnimationEnd", "icecandidate"]) {
    assert.throws(() => parse_authored_event(custom(name)), /reserved for the platform/);
  }
  assert.throws(() => parse_authored_event(String.raw`<hson:event on="animatio\u006eend" {host:RUN()}>`), /reserved for the platform/);
  assert.throws(() => parse_authored_event(custom("")), /cannot be empty/);
  assert.throws(() => parse_authored_event('<hson:event on=deck:ready {host:RUN()}>'), /double-quoted/);
  for (const selector of ['on="deck:ready" on:click', 'on:click on="deck:ready"', 'on="a" on="b"']) {
    assert.throws(() => parse_authored_event(`<hson:event ${selector} {host:RUN()}>`), /exactly one Event selector/);
  }
  assert.equal(parse_authored_event("<hson:event on=\"deck:ready\" str:argument_on=\"ordinary\" {host:RUN(<'on' ^{argument_on}>)}>").bindings.length, 2);

  assert.equal(parse_authored_event("<hson:event on:click num:argument_x=^{click.clientX} {host:RUN(<'x' ^{argument_x}>)}>").bindings[0]?.operand.kind, "native");
  for (const [event, family, property] of [
    ["animationend", "transition", "elapsedTime"], ["animationend", "animation", "animationName"],
    ["click", "pointer", "clientX"], ["deck:ready", "click", "clientX"], ["click", "constructor", "name"],
  ]) {
    assert.throws(() => read_event_argument_plan(event, [["x", "data", family, property]]), /Invalid canonical event argument plan operand/);
  }
  assert.throws(() => hsonLiveMap.create({ parts: { parts: { row: {
    document: '<button hson:part data:click=%{position} event:check/>',
    events: { check: "<hson:event on:click num:argument_x=^{click.clientX} {local:RUN(<'x' ^{argument_x}>)}>" },
  } } } }), /Part local "click" conflicts with the native click binding/);
}

export async function authored_event_cases(): Promise<void> {
  native_selector_cases();
  await document_event_cases();
  authored_attachment_order_cases();
  structured_construction_cases();
  contextual_action_reference_cases();
  await obsolete_action_ingress_cases();
  terminal_outcome_source_cases();
  authored_source_tag_cases();
  grammar_cases();
  event_reference_ranges();
  event_reference_comments();
  forwarded_event_cases();
  iterator_event_arguments();
  await submission_event_cases();
  await native_event_cases();
  await composition_cases();
  local_library_cases();
  await live_library_projection_cases();
  await hosted_library_cases();
  await accumulated_root_cases();
}
