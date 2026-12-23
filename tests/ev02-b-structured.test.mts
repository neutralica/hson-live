import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { authored_event_args, parse_named_document_event as parse_authored_event } from "../src/internal/authored-events.ts";
import { authored_interaction_descriptor } from "../src/internal/document-events.ts";
import { admit_data_input, hson_data_value } from "../src/api/data/hson-data.ts";
import { native_event_operation, extract_event_arguments, read_event_argument_plan } from "../src/internal/event-argument-plan.ts";
import { scan_part_reference } from "../src/internal/part-placeholder.ts";
import { complete_authored_event } from "../src/internal/editor-introspection/event-completion.ts";
import { scan_maintained_reference } from "../src/internal/maintained-reference.ts";

const subject = { library: "page", kind: "document" } as const;
function capture(source: string, event: Event) {
  const descriptor = authored_interaction_descriptor(source, subject, "test");
  return descriptor.eventArgs === undefined
    ? descriptor.kind === "browser" ? descriptor.args?.materialize() : descriptor.payload?.materialize()
    : extract_event_arguments(read_event_argument_plan(descriptor.listener.event, hson_data_value(descriptor.eventArgs)), event)?.materialize();
}

test("numeric-dot source selects typed indices and exact quoted object keys", () => {
  assert.deepEqual(scan_part_reference('^{slide.items.0."exact.key".title?}', 0)?.path, ["items", 0, "exact.key", "title"]);
  assert.deepEqual(scan_part_reference('^{slide."0"}', 0)?.path, ["0"]);
  for (const source of ['^{slide.00}', '^{slide.-0}', '^{slide.9007199254740992}', '^{slide.-1}']) {
    assert.equal(scan_part_reference(source, 0), undefined);
  }
  assert.deepEqual(scan_maintained_reference('?{deckData «slides.0."a.b"»}', 0)?.path, ["slides", 0, "a.b"]);
  const map = hsonLiveMap.create({
    components: { parts: { card: { document: '<hson:part:p arr:slides=%{items} "^{slides.0.title}"/>' } } },
    view: { document: String.raw`<hson-part lib:at=components/card :items:arr={«<title "from-array">»}/>` },
  });
  assert.match(map.doc.must("view").render(), /from-array/);
  assert.throws(() => hsonLiveMap.create({
    components: { parts: { card: { document: '<hson:part:p obj:card=%{card} "^{card.0?}"/>' } } },
    view: { document: String.raw`<hson-part lib:at=components/card :card:obj={<title "wrong-container">}/>` },
  }), /Invalid Part path/);
});

test("obj and arr select admitted value shapes without reparsing custom text", () => {
  const spellings = [
    ['obj', '{<title "HSON">}', { title: "HSON" }],
    ['arr', '{«1, 2»}', [1, 2]],
    ['data', '{null}', null],
  ] as const;
  for (const [kind, text, value] of spellings) {
    assert.deepEqual(capture(`<hson:event on:click :value:${kind}=${text}>`, new Event("click")), { value });
  }
  assert.throws(() => parse_authored_event('<hson:event on:click :x:obj={«1»}>'), /Expected a obj value/);
  assert.throws(() => parse_authored_event('<hson:event on:click :x:arr={<name "a">}>'), /Expected a arr value/);
});

test("custom data honors exact event names, payload shape, bounds and native branding", () => {
  const payload = { id: "slide", items: [{ label: "first" }], zero: -0, empty: "", nil: null, "0": true };
  const event = new CustomEvent("deck:selection", { detail: payload });
  assert.deepEqual(capture('<hson:event on="deck:selection" :id:str=^{event.detail.id} :label:str=^{event.detail.items.0.label} :numeric:bool=^{event.detail."0"} :extra:data=^{event.detail.absent?}>',
    event), { id: "slide", label: "first", numeric: true });
  const whole = '<hson:event on="deck:selection" :object:obj=^{event.detail}>';
  assert.deepEqual(capture(whole, event), { object: payload });
  const admitted = new CustomEvent("deck:selection", { detail: admit_data_input(payload) });
  assert.deepEqual(capture(whole, admitted), { object: payload });
  assert.deepEqual(capture('<hson:event on="deck:selection" :label:str=^{event.detail.items.0.label}>',
    admitted), { label: "first" });
  assert.deepEqual(capture('<hson:event on="deck-selection" :text:data=^{event.detail}>',
    new CustomEvent("deck-selection", { detail: '{"still":"a string"}' })), { text: '{"still":"a string"}' });
  assert.throws(() => capture(whole, new Event("deck:selection")), /native CustomEvent/);
  const moreThanAnIndex: unknown[] = [];
  Object.defineProperty(moreThanAnIndex, "4294967296", { value: "not an index", enumerable: true });
  assert.deepEqual(capture('<hson:event on="deck:selection" :x:str=^{event.detail.4294967296?}>',
    new CustomEvent("deck:selection", { detail: moreThanAnIndex })), {});
  assert.throws(() => parse_authored_event('<hson:event on:click :x:num=^{click."clientX"}>'), /bare names/);
  assert.throws(() => parse_authored_event('<hson:event on="click" :x:data=^{event.detail}>'), /reserved for the platform/);
  assert.throws(() => capture(whole, new CustomEvent("deck:selection", { detail: runInNewContext("({a: 1})") })), /prototype/);
  assert.throws(() => capture(whole, new CustomEvent("deck:selection", { detail: { big: "x".repeat(70_000) } })), /work limit/);
  assert.throws(() => capture('<hson:event on="deck:selection" :x:str=^{event.detail} :y:str=^{event.detail}>',
    new CustomEvent("deck:selection", { detail: "x".repeat(6_000) })), /work limit/);
  let getterCalls = 0;
  const accessor = { get id() { getterCalls++; return 1; } };
  assert.throws(() => capture(whole, new CustomEvent("deck:selection", { detail: accessor })), /data property/);
  assert.equal(getterCalls, 0);
  const cycle: { self?: unknown } = {};
  cycle.self = cycle;
  assert.throws(() => capture(whole, new CustomEvent("deck:selection", { detail: cycle })), /cycle/);
  assert.throws(() => capture('<hson:event on="deck:selection" :x:num=^{event.detail.0?}>', event), /incompatible container/);
  assert.throws(() => capture('<hson:event on="deck:selection" :x:str=^{event.detail.nil?}>', event), /requires str/);
  assert.deepEqual(capture('<hson:event on="deck:selection" :x:data=^{event.detail.nil?}>', event), { x: null });
});

test("qualified optional Focus relationships preserve strict legacy rows and native interface errors", t => {
  class FocusWitness extends Event {
    #target: object | null;
    constructor(target: object | null) { super("focusin"); this.#target = target; }
    get relatedTarget() { return this.#target; }
  }
  class ElementWitness {
    #id = "actual";
    get id() { return this.#id; }
  }
  for (const [name, Constructor] of [["FocusEvent", FocusWitness], ["Element", ElementWitness]] as const) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value: Constructor });
    t.after(() => {
      if (previous === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, previous);
    });
  }
  const optional = '<hson:event on:focus:in :id:str=^{focus.relatedTarget.id?}>';
  assert.deepEqual(capture(optional, new FocusWitness(null)), {});
  assert.deepEqual(capture(optional, new FocusWitness(new ElementWitness())), { id: "actual" });
  assert.throws(() => capture(optional, new FocusWitness({ id: "fake" })), /native Element/);
  assert.throws(() => capture(optional, new Event("focusin")), /native FocusEvent/);
  assert.throws(() => capture(optional.replace("id?}", "id}"), new FocusWitness(null)), /relationship is null/);
  assert.deepEqual(read_event_argument_plan("focusin", [["id", "str", "focus", "relatedTarget", "id"]]),
    [["id", "str", "focus", "relatedTarget", "id"]]);
  assert.throws(() => read_event_argument_plan("focusin", [["id", "str", "focus", "read", ["relatedTarget", "id"], false]]), /Invalid canonical/);
  assert.throws(() => read_event_argument_plan("click", [["x", "data", "custom", "read", ["detail"], false]]), /Invalid canonical/);
});

test("bounded operations lower without granting arbitrary methods", () => {
  assert.equal(parse_authored_event('<hson:event on:key:down :caps:bool=^{key:getModifierState("CapsLock")}>').args[0]?.operand.kind, "native");
  assert.equal(parse_authored_event('<hson:event on:clipboard:paste :text:str=^{clipboard:getData("text/plain")}>').args[0]?.operand.kind, "native");
  assert.equal(native_event_operation("key", "initKeyboardEvent", ""), undefined);
  assert.equal(native_event_operation("clipboard", "getData", "TEXT/PLAIN"), undefined);
  assert.throws(() => parse_authored_event('<hson:event on:clipboard:copy :text:str=^{clipboard:getData("text/plain")}>'), /readable Event phase/);
  assert.throws(() => read_event_argument_plan("dragover", [["text", "str", "drag", "call", "getData", "text/plain"]]), /Invalid canonical/);
  assert.throws(() => parse_authored_event('<hson:event on:key:down :value:str=^{key:toString("")}>'), /admitted operation/);
});

test("immutable Event locals evaluate in authored order and only outgoing arguments leave the occurrence", () => {
  const source = `<hson:event on="deck:selection"
    obj:selection=^{event.detail}
    arr:slides=^{selection.slides}
    str:title=^{slides.0.title}
    :title:str=^{title}
    :missing:data=^{slides.1?}
    :empty:str=^{selection.empty}

  >`;
  const event = new CustomEvent("deck:selection", { detail: { slides: [{ title: "first" }], empty: "" } });
  assert.deepEqual(capture(source, event), { title: "first", empty: "" });
  assert.throws(() => parse_authored_event(source.replace("arr:slides=^{selection.slides}", "arr:slides=^{title}")), /earlier declaration/);
  assert.throws(() => parse_authored_event(source.replace("obj:selection", "obj:event")), /cannot shadow the native/);
  assert.throws(() => parse_authored_event(source.replace(":missing:data=", "str:title=")), /Duplicate Event local binding/);
  assert.throws(() => capture(source.replace("slides.1?", "slides.1"), event), /cannot supply data/);
  assert.throws(() => capture(source.replace("slides.1?", 'slides."1"?'), event), /cannot supply this data path/);
  assert.throws(() => read_event_argument_plan("deck:selection", [
    ["@bind", ["selection", "obj", "custom", "read", ["detail"], false]],
    ["value", "data", "@local", "selection", [0], true],
  ]), /Invalid canonical event argument plan operand/);
  assert.throws(() => read_event_argument_plan("deck:selection", [["title", "str", "@local", "title", [], false],
    ["@bind", ["title", "str", "literal"]]]), /Invalid canonical event argument plan operand/);
  const canonical = authored_interaction_descriptor(source, subject, "test").eventArgs!;
  const persisted = admit_data_input(canonical.materialize());
  const roundTrip = read_event_argument_plan("deck:selection", hson_data_value(persisted));
  assert.deepEqual(extract_event_arguments(roundTrip, event)?.materialize(), { title: "first", empty: "" });
});

test("composition-only lexical locals lower only the values explicitly forwarded", () => {
  const source = `<hson:event on:click data:packet=^{privateRow}
    :visible:str=^{packet.public} :coordinate:num=^{click.clientX}>`;
  const declaration = parse_authored_event(source);
  const admitted = hson_data_value(admit_data_input({ public: "included", secret: "private-row-sentinel" }));
  const lowered = authored_event_args(declaration.args, () => admitted, message => { throw new Error(message); },
    () => {}, declaration.family, declaration.bindings);
  assert.equal(JSON.stringify(lowered.eventArgs).includes("private-row-sentinel"), false);
  assert.deepEqual(lowered.eventArgs, [["visible", "str", "included"], ["coordinate", "num", "click", "clientX"]]);
});


test("a typed argument can supply an existing implicit scalar Part receiver", () => {
  const parts = { parts: { card: { document: '<hson:part:p "%{caption}"/>' } } };
  assert.match(hsonLiveMap.create({ ui: parts, page: { document: '<hson-part lib:at=ui/card :caption:str="Hello"/>' } })
    .doc.must("page").render(), /Hello/);
  assert.match(hsonLiveMap.create({ ui: parts, page: { document: '<hson-part lib:at=ui/card :caption:data="<title 1>"/>' } }).doc.must("page").render(), /&lt;title 1>/);
  assert.throws(() => hsonLiveMap.create({ ui: parts, page: { document: '<hson-part lib:at=ui/card :caption:data={<title 1>}/>' } }), /Expected: caption: scalar/);
  assert.throws(() => hsonLiveMap.create({ ui: parts, page: { document: '<hson-part lib:at=ui/card caption="Hello"/>' } }), /:name:type/);
  assert.throws(() => parse_authored_event('<hson:event on:click caption:str="Hello">'), /:name:type/);
  assert.equal(scan_part_reference('^{slide.items[0]}', 0), undefined);
});

test("informational restore verifies optional and folded local fields", () => {
  const create = (source: string, projection = "") => hsonLiveMap.create({
    result: { hson: `<packet ?{page/sample${projection}}>` },
    page: { document: "<main/>", events: { sample: source } },
  });
  const accept = (map: ReturnType<typeof hsonLiveMap.create>, value: unknown) => {
    const authority = internal_livemap_aggregate_authority(map);
    const library = authority.libraryBindings().find(({ name }) => name === "page")!;
    authority.resolveDocumentOccurrence(library.identity, "document-event/page/sample")!(admit_data_input(value));
  };
  const optional = create('<hson:event on="deck:selection" obj:selection=^{event.detail} :value:str=^{selection.missing?}>');
  accept(optional, {});
  optional.restore(structuredClone(optional.capture()));
  assert.deepEqual(optional.data.must("result").snap(), { packet: {} });

  const literal = create('<hson:event on="deck:selection" str:label="expected" :value:str=^{label}>');
  accept(literal, { value: "expected" });
  const captured = structuredClone(literal.capture());
  const wrong = create('<hson:event on="deck:selection" :value:str="wrong">');
  accept(wrong, { value: "wrong" });
  const wrongRoot = wrong.capture().libraries.find(({ name }) => name === "result")!.root;
  const forged = { ...captured, libraries: captured.libraries.map(library =>
    library.name === "result" ? { ...library, root: wrongRoot } : library) };
  assert.throws(() => literal.restore(forged), /disagrees with the capture declaration/);

  const projection = create('<hson:event on="deck:selection" :selection:obj=^{event.detail}>', ' «selection.slides.0.title»');
  accept(projection, { selection: { slides: [{ title: "first" }] } });
  projection.restore(structuredClone(projection.capture()));
  assert.deepEqual(projection.data.must("result").snap(), { packet: "first" });
  assert.throws(() => hsonLiveMap.create({
    result: { hson: '<title ?{page/sample «selection.branch.title»} item ?{page/sample «selection.branch.0»}>' },
    page: { document: "<main/>", events: { sample: '<hson:event on="deck:selection" :selection:obj=^{event.detail}>' } },
  }), /require different containers/);
});

test("Event completion follows contextual paths, earlier locals and bounded native phases", () => {
  const labels = (draft: string) => complete_authored_event(draft.replace("|", ""), draft.indexOf("|"))
    .map(({ candidate }) => candidate.label);
  assert.ok(labels('<hson:event on:touch:start :x:num=^{touch.changedTouches.1.cli|}>')
    .some(label => label.endsWith(".clientX")));
  assert.ok(labels('<hson:event on="deck:selection" obj:sample=^{event.detail} :value:obj=^{sam|}>').includes("sample"));
  assert.ok(labels('<hson:event on:clipboard:paste :value:str=^{clipboard:getD|}>').includes("clipboard:getData"));
  assert.ok(!labels('<hson:event on:clipboard:copy :value:str=|>').includes("clipboard:getData"));
});

test("ordered Event conditions validate their source and canonical boundaries", () => {
  const source = '<hson:event on:click data:row={<present "value">} :value:str=^{row.required} preventDefault>';
  const descriptor = authored_interaction_descriptor(source, subject, "test");
  const plan = read_event_argument_plan("click", hson_data_value(descriptor.eventArgs!));
  const event = new Event("click", { cancelable: true });
  assert.throws(() => extract_event_arguments(plan, event), /required qualified value/);
  assert.equal(event.defaultPrevented, false);

  assert.throws(() => parse_authored_event('<hson:event on:click when={^{x} IS 0} num:x=0>'), /earlier declaration/);
  assert.throws(() => parse_authored_event('<hson:event on:click when={%{x} IS 0}>'), /explicit/);
  assert.throws(() => parse_authored_event('<hson:event on:click when={^{click.clientX} IS 1+1}>'), /scalar|finite number/);
  assert.throws(() => parse_authored_event('<hson:event on:click debounce=5 :value:num=^{click.clientX}>'), /must precede debounce/);
  const conditional = read_event_argument_plan("keydown", [["@when", true, "key", "shiftKey"], ["@time", "debounce", 10], ["@effect", "once"]]);
  assert.equal(conditional.length, 3);
  assert.throws(() => read_event_argument_plan("keydown", [["@when", true, "key", "shiftKey"]], []), /predicate/);
  assert.throws(() => read_event_argument_plan("keydown", [["@time", "debounce", 10], ["@when", true, "key", "shiftKey"]]), /must precede debounce/);

  const completion = '<hson:event on:key:down when={^{key.sh} IS true} {local:GO()}>';
  assert.ok(complete_authored_event(completion, completion.indexOf("sh}") + 2).some(edit => edit.candidate.label === "key.shiftKey"));
  const afterTiming = '<hson:event on:key:down debounce=10  {local:GO()}>';
  const edits = complete_authored_event(afterTiming, afterTiming.indexOf("  ") + 1);
  assert.ok(edits.some(edit => edit.candidate.label === "once"));
  assert.ok(edits.every(edit => !["preventDefault"].includes(edit.candidate.label)));
});

test("the editor and runtime admit outgoing information after an explicit application", () => {
  const source = "<hson:event on:pointer:move num:x=^{pointer.clientX} {local:TRACK(^{x})} :x:num=^{x}>";
  assert.equal(parse_authored_event(source).args[0]?.name, "x");
  const draft = source.replace(":x:num=^{x}", "");
  const edits = complete_authored_event(draft, draft.lastIndexOf(">"));
  assert.ok(edits.some(({ candidate }) => candidate.label === ":name:type=value"));
  const cursor = source.indexOf("^{x}") + 3;
  assert.ok(complete_authored_event(source, cursor).some(({ candidate }) => candidate.label === "x"));
});
