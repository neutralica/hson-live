import { Hson, hsonLiveMap, hsonLiveTree } from "../../dist/index.js";
import { graft } from "../../dist/api/livetree/creation/graft.js";

function check(condition, message) {
  if (!condition) throw new Error(message);
}

const move = (subject, clientX, clientY = 0) =>
  subject.dispatchEvent(new PointerEvent("pointermove", { clientX, clientY, cancelable: true }));

export async function checkProgrammeBEvents() {
  const calls = [], failures = [];
  const definition = Hson.event`<hson:event on:pointer:move
    num:x=^{pointer.clientX}
    num:y=^{pointer.clientY}
    {local:TRACK(^{x} ^{y})}
    :x:num=^{x}
    :y:num=^{y}
  >`;
  const nestedInline = Hson.document`<button id="inline" event:cancel={<hson:event on:click preventDefault>} "Inline"/>`;
  const map = hsonLiveMap.create({
    positions: { hson: "<x ?{page/track «x»} y ?{page/track «y»}>" },
    view: { queries: { position: Hson.query`<hson:query ?{page/track «x» OR 100}>` } },
    ui: { parts: {
      meter: Hson.part`<hson:part:div
        event:position={<hson:event on:pointer:move :x:num=^{pointer.clientX}>}
        "X: ?{position «x» OR 0}"
      />`,
      separateMeter: {
        document: '<hson:part:section event:position "X: ?{position «x» OR 0}"/>',
        events: { position: "<hson:event on:pointer:move :x:num=^{pointer.clientX}>" },
      },
    } },
    page: {
      document: Hson.document`<main
        ${nestedInline}
        <button id="separate" event:cancelNamed "Separate"/>
        <hson-part lib:at=ui/meter/>
        <hson-part lib:at=ui/meter/>
        <hson-part lib:at=ui/separateMeter/>
      />`,
      events: { track: definition, cancelNamed: "<hson:event on:click preventDefault>" },
    },
  });
  const signature = { parameters: [{ name: "first", type: "num" }, { name: "second", type: "num" }], result: "data", successive: false };
  map.actions.define("TRACK", (_, data) => {
    calls.push([data.materialize(), map.data.must("positions").snap()]);
    return new Promise(() => {});
  }, { signature });

  const mirror = hsonLiveTree.attach(map.doc.must("page"), { mount: document.body, interactions: {
    onFailure(failure) { failures.push(failure.cause.message); },
  } });
  try {
    const root = mirror.dom.must.el();
    check(map.queries.read("view/position").scalar() === 100, "Dependent Query did not see the pending Event fallback.");
    const inline = root.querySelector("#inline"), separate = root.querySelector("#separate");
    check(inline.dispatchEvent(new MouseEvent("click", { cancelable: true })) === false, "Inline Document Event did not use its containing element.");
    check(separate.dispatchEvent(new MouseEvent("click", { cancelable: true })) === false, "Separate Document Event did not use its containing element.");
    check(inline.dispatchEvent(new Event("unused", { cancelable: true })), "Inline Document Event observed an unrelated selector.");

    const [left, right] = root.querySelectorAll("main > div");
    move(left, 0, 9);
    check(calls.length === 0, "Event bubbled out of the specified synthetic dispatch unexpectedly.");
    check(left.textContent === "X: 0" && right.textContent === "X: 0", "Initial Part occurrence values differ.");
    move(left, 8);
    check(left.textContent === "X: 8" && right.textContent === "X: 0", "The left Part occurrence wrote outside its own receiver.");
    move(right, 12);
    check(left.textContent === "X: 8" && right.textContent === "X: 12", "The right Part occurrence lost or merged earlier information.");

    const separateMeter = root.querySelector("main > section");
    move(separateMeter, 15);
    check(separateMeter.textContent === "X: 15" && left.textContent === "X: 8" && right.textContent === "X: 12",
      "A separate Part Event did not maintain information in its own occurrence.");
    move(document, 0, 9);
    check(calls.length === 1 && calls[0][0].first === 0 && calls[0][0].second === 9, "Positional arguments lost zero or their registered order.");
    check(calls[0][1].x === undefined && map.data.must("positions").snap().x === 0 && map.data.must("positions").snap().y === 9,
      "Publication after the application waited for settlement or ran before the application.");
    check(map.queries.read("view/position").scalar() === 0, "Dependent Query did not observe the outgoing zero.");
    check(failures.length === 0, failures.join(", "));
  } finally { mirror.disposeAttachment(); }

  const ordered = hsonLiveMap.create({
    out: { hson: "<x ?{page/move «x»}>" },
    independentOut: {hson: "<x ?{page/independent «x»}>"},
    page: { document: "<main/>", events: {
      move: '<hson:event on:pointer:move num:x=^{pointer.clientX} :x:num=^{x} {host:SEND(false ^{x})} preventDefault>',
      independent: '<hson:event on="sample" :x:num=^{event.detail.x} {host:SEND(1)}>',
    } },
  });
  const dispatched = [];
  const hostedMirror = hsonLiveTree.attach(ordered.doc.must("page"), { mount: document.body, interactions: {
    dispatch(name, payload) {
      dispatched.push({ name, args: payload.materialize(), x: ordered.data.must("out").snap().x });
    },
  } });
  try {
    check(move(document, 13) === false, "An application suppressed a later native control.");
    check(dispatched.length === 1 && dispatched[0].x === 13 && dispatched[0].args[0][0] === false && dispatched[0].args[1][0] === 13,
      "The hosted dispatcher did not receive explicit arguments after the outgoing field.");
  } finally { hostedMirror.disposeAttachment(); }
  const informationOnly = hsonLiveTree.attach(ordered.doc.must("page"), { mount: document.body, interactions: {} });
  try {
    move(document, 21);
    check(ordered.data.must("out").snap().x === 21 && dispatched.length === 1,
      "Withholding the hosted executor also disabled the Event's separately admitted information.");
  } finally { informationOnly.disposeAttachment(); }
  const executionOnly = hsonLiveTree.attach(ordered.doc.must("page"), { mount: document.body, interactions: {
    eventInformation: false,
    dispatch(name, payload) { dispatched.push({name, args: payload.materialize()}); },
  } });
  try {
    const revision = ordered.rev;
    move(document, 29);
    // This capture requires detail.x only for information. Execution owns a constant operand.
    document.dispatchEvent(new CustomEvent("sample", {detail: {}}));
    check(dispatched.length === 3 && dispatched[1].args[1][0] === 29 && dispatched[2].args[0][0] === 1
      && ordered.data.must("out").snap().x === 21 && ordered.rev === revision,
      "Withholding information changed the Action grant or published a packet.");
  } finally { executionOnly.disposeAttachment(); }

  const guarded = hsonLiveMap.create({
    before: { hson: "<value ?{page/before «value»}>" },
    after: { hson: "<value ?{page/after «value»}>" },
    page: { document: "<main/>", events: {
      before: '<hson:event on="predicate" data:actual=^{event.detail.actual} data:expected=^{event.detail.expected}'
        + ' :value:data=^{actual} when={^{actual} IS ^{expected}} preventDefault {host:PASS(^{actual})}'
        + ' when={"pass" IS ^{event.detail.mode}} stopImmediateProp>',
      after: '<hson:event on="predicate" when={^{event.detail.actual} IS ^{event.detail.expected}} :value:data=^{event.detail.actual}>',
    } },
  });
  const qualified = [], errors = [];
  const guards = hsonLiveTree.attach(guarded.doc.must("page"), { mount: document.body, interactions: {
    dispatch(name, packet) { qualified.push([name, packet.materialize()]); },
    onFailure(failure) { errors.push(failure.cause.message); },
  } });
  try {
    const fire = (actual, expected, mode) =>
      document.dispatchEvent(new CustomEvent("predicate", {detail: {actual, expected, mode}, cancelable: true}));
    check(fire(-0, 0, "pass"), "Signed-zero mismatch ran a later native control.");
    check(Object.is(guarded.data.must("before").snap().value, -0) && guarded.data.must("after").snap().value === undefined,
      "A failed condition undid an earlier packet or published a later packet.");
    check(!fire(false, false, "skip"), "Matching references failed to cancel the occurrence.");
    check(qualified.length === 1 && qualified[0][1][0][0] === false && guarded.data.must("after").snap().value === false,
      "A later failed condition undid application or blocked another registration.");
    check(!fire("", "", "pass") && qualified.length === 2 && guarded.data.must("after").snap().value === false,
      "A successful second condition failed to stop immediate propagation.");
    check(errors.length === 0, errors.join(", "));
  } finally { guards.disposeAttachment(); }

  const button = document.body.appendChild(document.createElement("button"));
  const tree = graft(button, { unsafe: false });
  const getter = Object.getOwnPropertyDescriptor(MouseEvent.prototype, "clientX").get;
  const reflect = Reflect.apply;
  const received = [];
  let reads = 0;
  tree.actions.define("TRACK", (_, packet) => { received.push(packet.materialize().x); }, {
    signature: { ...signature, parameters: [{ name: "x", type: "num" }] },
  });
  try {
    for (const [header, expectedReads] of [
      ['num:x=^{pointer.clientX} throttle=1000 {local:TRACK(^{x})}', 2],
      ['throttle=1000 num:x=^{pointer.clientX} {local:TRACK(^{x})}', 1],
      ['num:x=^{pointer.clientX} {local:TRACK(^{x})} throttle=1000', 2],
    ]) {
      const subscription = tree.listen.event(`<hson:event on:pointer:move ${header}>`);
      reads = 0;
      const before = received.length;
      Reflect.apply = (target, receiver, args) => {
        if (target === getter) reads++;
        return reflect(target, receiver, args);
      };
      try { move(button, 1); move(button, 2); } finally { Reflect.apply = reflect; subscription.off(); }
      check(reads === expectedReads, `Wrong native extraction count (${reads}) for ${header}.`);
      check(received.length - before === (header.endsWith('throttle=1000') ? 2 : 1), "Throttle crossed the application boundary.");
    }
    const sub = tree.listen.event('<hson:event on:pointer:move num:x=^{pointer.clientX} num:y=^{pointer.clientY} debounce=10 when={^{x} IS ^{y}} once {local:TRACK(^{x})}>');
    move(button, 3);
    move(button, 4, 4);
    await new Promise(resolve => setTimeout(resolve, 30));
    check(received.at(-1) === 4, "Debounced application did not receive the selected capture.");
    sub.off();
  } finally {
    tree.remove();
    button.remove();
  }

  await checkDynamicEventRows();
  await checkDynamicEventRows(true);

  const fixedRows = hsonLiveMap.create({parts: {parts: {rows: {
    document: '<hson:part:section data:rows=%{rows} <div for:row=^{rows} event:track "X: ?{track «x» OR 0}"/>/>',
    events: {track: "<hson:event on:pointer:move :x:num=^{pointer.clientX}>"},
  }}}});
  fixedRows.admit({page: {document: fixedRows.parts.parts.rows.write({rows: [1, 2]})}});
  const rowView = hsonLiveTree.attach(fixedRows.doc.must("page"), {mount: document.body, interactions: {}});
  try {
    const [left, right] = rowView.dom.must.el().querySelectorAll("section > div");
    move(left, 7);
    move(right, 9);
    check(left.textContent === "X: 7" && right.textContent === "X: 9", "Fixed iterator row packets shared a receiver.");
  } finally { rowView.disposeAttachment(); }

  const repeated = (text = "") => ({
    parts: {parts: {meter: {
      document: `<hson:part:section <div event:track/> <div event:track/> ${text}/>`,
      events: {track: "<hson:event on:pointer:move :x:num=^{pointer.clientX}>"},
    }}},
    page: {document: "<main <hson-part lib:at=parts/meter/>/>"},
  });
  hsonLiveMap.create(repeated());
  let ambiguity;
  try { hsonLiveMap.create(repeated('"X: ?{track «x» OR 0}"')); } catch (cause) { ambiguity = cause; }
  check(ambiguity instanceof Error && ambiguity.message.includes("no unambiguous attachment"),
    "A shared Event declaration silently selected an unrelated attachment.");

  for (const invalid of [
    () => Hson.event`<hson:event on:pointer:move debounce=10 {local:TRACK(^{pointer.clientX})}>`,
    () => Hson.event`<hson:event on:pointer:move num:x=^{pointer.clientX} debounce=10 when={^{x} IS ^{pointer.clientY}} {local:TRACK()}>`,
    () => Hson.event`<hson:event on:pointer:move debounce=10 preventDefault {local:TRACK()}>`,
    () => Hson.event`<hson:event on:pointer:move {local:TRACK(^{x})} num:x=^{pointer.clientX}>`,
    () => Hson.event`<hson:event on:pointer:move {local:TRACK(1, 2)}>`,
    () => Hson.event`<hson:event on:pointer:move :x:num=^{pointer.clientX} {local:TRACK}>`,
    () => Hson.event`<hson:event on:pointer:move {local:TRACK()} ok {local:SETTLE}>`,
    () => Hson.event`<hson:event on:pointer:move {local:TRACK()} ok :x:num=1 {local:SETTLE()}>`,
  ]) {
    let rejected = false;
    try { invalid(); } catch (cause) { rejected = cause instanceof Error; }
    check(rejected, "An invalid Event declaration was admitted.");
  }
}

export async function checkDynamicEventRows(nested = false) {
  const row = label => ({label});
  const events = {
    track: '<hson:event on:pointer:move num:x=^{pointer.clientX} {local:TRACK(^{x})} :x:num=^{x} ok {local:SETTLE(^{args.0})}>',
    later: '<hson:event on:click num:n=^{click.detail} debounce=60 :n:num=^{n}>',
    once: '<hson:event on:click once {local:ONCE()}>',
    capture: '<hson:event on:click str:label=^{row.label} {local:CAPTURE(^{label})} :label:str=^{label}>',
  };
  const body = 'event:track <span "^{row.label}: ?{track «x» OR 0}"/>'
    + ' <button class="later" event:later "Later: ?{later «n» OR 0}"/>'
    + ' <button class="once" event:once "Once"/>'
    + ' <button class="capture" event:capture "Captured: ?{capture «label» OR 0}"/>';
  const parts = nested ? {
    rows: {document: '<hson:part:section data:rows=?{data «rows»} <hson-part for:row=^{rows} lib:at=ui/row :row:data=^{row}/> />'},
    row: {document: `<hson:part:article data:row=%{row} ${body}/>`, events},
  } : {
    rows: {document: `<hson:part:section data:rows=?{data «rows»} <article for:row=^{rows} ${body}/> />`, events},
  };
  const map = hsonLiveMap.create({
    data: {json: {rows: [row("A"), row("B"), row("C")]}},
    ui: {parts},
    page: {document: '<main <hson-part lib:at=ui/rows/>/>'},
  });
  const complete = new Map(), settled = [], failures = [], captured = [];
  let once = 0;
  const signature = {parameters: [{name: "x", type: "num"}], result: "data", successive: false};
  map.actions.define("TRACK", (_, data) => new Promise(resolve => { complete.set(data.materialize().x, resolve); }), {signature});
  map.actions.define("SETTLE", (_, data) => { settled.push(data.materialize().x); }, {signature});
  map.actions.define("ONCE", () => { once++; });
  map.actions.define("CAPTURE", (_, packet) => { captured.push(packet.materialize().label); }, {
    signature: {...signature, parameters: [{name: "label", type: "str"}]},
  });
  const tree = hsonLiveTree.attach(map.doc.must("page"), {
    mount: document.body, interactions: {onFailure(failure) { failures.push(failure.cause.message); }},
  });
  const root = tree.dom.must.el();
  const rows = () => [...root.querySelectorAll("article")];
  const text = node => node.querySelector("span").textContent;
  const later = node => node.querySelector(".later").textContent;
  const click = (node, selector, detail = 0) => node.querySelector(selector).dispatchEvent(new MouseEvent("click", {detail}));
  const rowsData = writer => writer.data.must("data").at(["rows"]).asArray().array;
  const [a, b, c] = rows();
  const wait = () => new Promise(resolve => setTimeout(resolve, 100));
  try {
    check([a, b, c].map(text).join(",") === "A: 0,B: 0,C: 0", "Iterator Event fallback layout");
    move(a, 7);
    move(b, 9);
    check([a, b, c].map(text).join(",") === "A: 7,B: 9,C: 0", "Iterator Event packets cross rows");
    click(a, ".once");
    click(a, ".capture");
    click(a, ".later", 31);
    map.batch(w => rowsData(w).move(0, 2));
    check(rows()[0] === b && rows()[1] === c && rows()[2] === a, "Row movement changed native identity");
    check(rows().map(text).join(",") === "B: 9,C: 0,A: 7", "Row movement lost maintained information");
    click(a, ".once");
    check(once === 1, "Continuing row reset its once state");
    complete.get(7)();
    await wait();
    check(later(a) === "Later: 31" && later(b) === "Later: 0" && settled.join(",") === "7",
      `Continuing row lost its debounce or Action settlement (${later(a)}, ${later(b)}, ${settled}, ${failures})`);

    map.batch(w => w.data.must("data").at(["rows", 2, "label"]).set("A2"));
    check(rows()[2] === a && text(a) === "A2: 7", "Changed row input lost the unrelated continuing Event sample");
    check(a.querySelector(".capture").textContent === "Captured: 0", "A changed captured argument inherited a superseded packet");
    click(a, ".capture");
    check(captured.join(",") === "A,A2" && a.querySelector(".capture").textContent === "Captured: A2",
      "A continuing row captured the old input after its argument changed");
    move(a, 12);
    click(a, ".later", 42);
    map.batch(w => w.data.must("data").at(["rows", 2]).replace(row("A2")));
    const equal = rows()[2];
    check(equal !== a && !a.isConnected && text(equal) === "A2: 0" && text(b) === "B: 9",
      "Equal-valued replacement inherited the retired occurrence");
    complete.get(12)();
    move(a, 13);
    await wait();
    check(later(equal) === "Later: 0" && settled.join(",") === "7" && !complete.has(13),
      "Retired work crossed equal replacement");
    click(equal, ".once");
    check(once === 2, "New occurrence inherited once state");

    move(equal, 15);
    click(equal, ".later", 50);
    map.batch(w => w.data.must("data").at(["rows", 2]).replace(row("Different")));
    const different = rows()[2];
    check(different !== equal && text(different) === "Different: 0" && text(b) === "B: 9",
      "Changed replacement inherited a sample");
    complete.get(15)();
    move(different, 17);
    map.batch(w => rowsData(w).splice(2, 1));
    map.batch(w => rowsData(w).splice(2, 0, row("Different")));
    const returned = rows()[2];
    check(returned !== different && text(returned) === "Different: 0" && text(b) === "B: 9", "Reinsertion revived information");
    complete.get(17)();
    move(returned, 19);
    click(returned, ".later", 60);
    tree.disposeAttachment();
    const disposedRevision = map.rev;
    complete.get(19)();
    complete.get(9)();
    await wait();
    check(later(returned) === "Later: 0" && settled.join(",") === "7" && failures.length === 0 && map.rev === disposedRevision,
      "Disposal or retirement published stale work: " + failures.join(", "));
  } finally { tree.disposeAttachment(); }
}
