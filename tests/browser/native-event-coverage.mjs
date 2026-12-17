function check(condition, message) {
  if (!condition) throw new Error(message);
}

/** Called by the ordinary browser witness and the independent engine matrix. */
export async function checkStandardEventCoverage({ graft }) {
  const root = document.createElement("main");
  document.body.append(root);
  root.innerHTML = '<section id="owner"><input id="from"><input id="next"><input id="email" type="email" value="example@example.test"><video id="video"></video><img id="image"><p id="shadow"></p></section>';
  const tree = graft(root, { unsafe: false });
  const from = tree.find.must.byId("from"), next = tree.find.must.byId("next");
  const owner = tree.find.must.byId("owner");
  const fromNative = from.dom.must.el(), nextNative = next.dom.must.el();
  const section = owner.dom.must.el();
  const observed = [], subscriptions = [], failures = [];
  const listen = (subject, key, selector, args) => {
    tree.actions.define(key, (context, data) => {
      observed.push({ key, data: data?.materialize(), subject: context.subject.dom.el() });
    });
    const members = [...args.matchAll(/\b(?:str|num|data|bool|arr|obj):argument_([A-Za-z][A-Za-z0-9]*)=/gu)]
      .map(([, name]) => `'${name}' ^{argument_${name}?}`);
    const application = members.length ? `<${members.join(" ")}>` : "";
    subscriptions.push(subject.listen.event(`<hson:event ${selector} ${args} {local:${key}(${application})}>`));
  };
  const catchFailure = event => {
    if (event.error?.message.startsWith("LiveTree action ")) {
      failures.push(event.error.cause?.message);
      event.preventDefault();
    }
  };
  const rows = key => observed.filter(row => row.key === key);
  const values = key => rows(key).at(-1)?.data;
  const same = (actual, expected, label) => {
    check(JSON.stringify(actual) === JSON.stringify(expected), `${label}: ${JSON.stringify(actual)}`);
  };
  window.addEventListener("error", catchFailure);

  try {
    tree.actions.define("requiresArgs", () => {}, { args: { required: true } });
    let missingArgumentRejected = false;
    try { owner.listen.event("<hson:event on:network:online {local:requiresArgs()}>").off(); }
    catch (error) { missingArgumentRejected = /requires arguments/.test(String(error)); }
    check(missingArgumentRejected, "An origin-only selector deferred standalone literal argument admission.");

    listen(from, "gain", "on:focus:gain",
      "str:argument_origin=^{focus.target.id} str:argument_attached=^{focus.currentTarget.id} num:argument_detail=^{focus.detail} bool:argument_trusted=^{focus.isTrusted}");
    listen(owner, "capture", "on:focus:gain capture",
      "str:argument_origin=^{focus.target.id} str:argument_attached=^{focus.currentTarget.id} num:argument_phase=^{focus.eventPhase}");
    listen(owner, "nonbubble", "on:focus:gain", "");
    listen(owner, "bubble", "on:focus:in",
      "str:argument_origin=^{focus.target.id} str:argument_attached=^{focus.currentTarget.id} str:argument_related=^{focus.relatedTarget.id} bool:argument_bubbles=^{focus.bubbles}");
    listen(next, "loss", "on:focus:loss", "str:argument_related=^{focus.relatedTarget.id}");
    listen(owner, "out", "on:focus:out", "str:argument_origin=^{focus.target.id}");
    fromNative.focus();
    same(values("gain"), { origin: "from", attached: "from", detail: 0, trusted: true }, "trusted direct focus");
    same(values("capture"), { origin: "from", attached: "owner", phase: 1 }, "capturing focus");
    same(rows("nonbubble").length, 0, "focus did not bubble");
    nextNative.focus();
    same(values("bubble"), { origin: "next", attached: "owner", related: "from", bubbles: true }, "bubbling focusin");
    same(values("out"), { origin: "from" }, "bubbling focusout");
    check(rows("bubble").at(-1).subject === section, "Action subject differed from the registered Element.");

    nextNative.blur();
    check(failures.some(message => message?.includes("native relationship is null")), "Nullable relationship did not fail traversal.");
    const before = rows("gain").length;
    const wrong = new Event("focus");
    Object.defineProperties(wrong, { detail: { value: 17 }, relatedTarget: { value: nextNative } });
    fromNative.dispatchEvent(wrong);
    same(rows("gain").length, before, "lookalike captured a native operand");
    check(failures.some(message => message?.includes("native FocusEvent")), "Wrong FocusEvent interface was not rejected.");

    const shadow = section.querySelector("#shadow").attachShadow({ mode: "open" });
    const internal = document.createElement("input");
    internal.id = "internal";
    shadow.append(internal);
    fromNative.focus();
    internal.focus();
    same(values("bubble"), { origin: "shadow", attached: "owner", related: "from", bubbles: true }, "shadow focus retargeting");
    check(shadow.activeElement === internal, "The fixture did not focus the shadow child.");

    listen(owner, "media", "on:media:error capture once",
      "str:argument_source=^{media.target.id} num:argument_ready=^{media.target.readyState}");
    listen(owner, "resource", "on:resource:error capture", "str:argument_source=^{resource.target.id}");
    const image = section.querySelector("img"), video = section.querySelector("video");
    const failedImage = new Promise(resolve => image.addEventListener("error", resolve, { once: true }));
    image.src = "/radio";
    check((await failedImage).isTrusted, "Image error was not a native occurrence.");
    same(values("resource"), { source: "image" }, "resource error profile");
    const failedVideo = new Promise(resolve => video.addEventListener("error", resolve, { once: true }));
    video.src = "/radio";
    check((await failedVideo).isTrusted, "Media error was not a native occurrence.");
    same(values("media"), { source: "video", ready: 0 }, "media error profile survived unrelated occurrence");
    same(rows("resource").length, 1, "media error crossed resource profile");
    video.dispatchEvent(new Event("error"));
    same(rows("media").length, 1, "qualified once delivered again");

    listen(owner, "input", "on:input", "str:argument_kind=^{input.inputType} data:argument_data=^{input.data} str:argument_value=^{input.target.value}");
    nextNative.value = "x";
    const editing = new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null });
    Object.defineProperty(editing, "data", { value: "shadowed" });
    nextNative.dispatchEvent(editing);
    same(values("input"), { kind: "deleteContentBackward", data: null, value: "x" }, "native nullable scalar");
    nextNative.dispatchEvent(new Event("input", { bubbles: true }));
    same(rows("input").length, 1, "plain input Event supplied InputEvent fields");

    listen(owner, "selection", "on:selection:control:change",
      "data:argument_offset=^{selection.target.selectionEnd}");
    listen(owner, "documentSelection", "on:selection:document:change",
      "str:argument_type=^{selection.type}");
    // Synchronous controlled dispatch makes the negative same-name case deterministic
    // on engines which deliver the native control notification asynchronously.
    nextNative.setSelectionRange(0, 1);
    nextNative.dispatchEvent(new Event("selectionchange", { bubbles: true }));
    same(values("selection"), { offset: 1 }, "control selection profile");
    same(rows("documentSelection").length, 0, "control selection crossed Document profile");
    document.dispatchEvent(new Event("selectionchange"));
    same(values("documentSelection"), { type: "selectionchange" }, "Document selection profile");

    const email = section.querySelector("#email");
    listen(tree.find.must.byId("email"), "selectNull", "on:selection:control:select",
      "data:argument_offset=^{selection.target.selectionStart} bool:argument_trusted=^{selection.isTrusted}");
    const nativeSelect = new Promise(resolve => email.addEventListener("select", event => resolve(event.isTrusted), { once: true }));
    email.select();
    const trustedSelection = await Promise.race([nativeSelect, new Promise(resolve => setTimeout(() => resolve(false), 750))]);
    if (trustedSelection) same(values("selectNull"), { offset: null, trusted: true }, "Trusted select with native null offset");
    else {
      email.dispatchEvent(new Event("select", { bubbles: true }));
      same(values("selectNull"), { offset: null, trusted: false }, "Qualified control with native null offset");
    }

    listen(owner, "wheel", "on:wheel",
      "num:argument_horizontal=^{wheel.deltaX} num:argument_mode=^{wheel.deltaMode} bool:argument_shift=^{wheel.shiftKey} num:argument_detail=^{wheel.detail}");
    nextNative.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaX: -3.5, deltaMode: 1, shiftKey: true, detail: 2 }));
    same(values("wheel"), { horizontal: -3.5, mode: 1, shift: true, detail: 2 }, "wheel units and inherited reads");

    const supportsContentVisibility = typeof ContentVisibilityAutoStateChangeEvent === "function";
    if (supportsContentVisibility) {
      listen(owner, "content", "on:visibility:content:auto:change", "bool:argument_skipped=^{visibility.skipped}");
      section.dispatchEvent(new ContentVisibilityAutoStateChangeEvent("contentvisibilityautostatechange", { skipped: true }));
      same(values("content"), { skipped: true }, "CSS content visibility state");
    }

    listen(owner, "custom", 'on="deck:selection"',
      'obj:selection=^{event.detail} arr:slides=^{selection.slides} str:argument_label=^{slides.0.title} str:argument_empty=^{selection.empty} data:argument_missing=^{slides.1?}');
    listen(owner, "differentName", 'on="deck-selection"', 'str:argument_label=^{event.detail.title}');
    section.dispatchEvent(new CustomEvent("deck:selection", { detail: { slides: [{ title: "first slide" }], empty: "" } }));
    section.dispatchEvent(new CustomEvent("deck-selection", { detail: { title: "distinct" } }));
    same(values("custom"), { label: "first slide", empty: "" }, "custom detail and local Data traversal");
    same(values("differentName"), { label: "distinct" }, "custom names remain exact");
    section.dispatchEvent(new Event("deck:selection"));
    check(failures.some(message => message?.includes("native CustomEvent")), "CustomEvent interface was not qualified.");
    same(rows("custom").length, 1, "plain Event supplied custom Data");

    listen(owner, "projection", 'on="deck:projection"',
      `obj:card={< 'a.b' ^{event.detail."a.b"} values «true, <kept null omitted ^{event.detail.absent?}>, ^{event.detail.id}»>}
       obj:argument_result={<card ^{card} title "Slide">} debounce="1"`);
    section.dispatchEvent(new CustomEvent("deck:projection", { detail: { "a.b": "exact", id: 17 } }));
    for (let attempt = 0; attempt < 80 && values("projection") === undefined; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    same(values("projection"), { result: { card: { "a.b": "exact", values: [true, { kept: null }, 17] }, title: "Slide" } },
      "atomic structured capture before deferred dispatch");
    section.dispatchEvent(new CustomEvent("deck:projection", { detail: { "a.b": "missing id" } }));
    same(rows("projection").length, 1, "failed projection did not dispatch");

    listen(owner, "optionalFocus", "on:focus:in", "str:argument_related=^{focus.relatedTarget.id?}");
    nextNative.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: null }));
    same(values("optionalFocus"), {}, "legitimately absent Focus relationship");
    nextNative.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: fromNative }));
    same(values("optionalFocus"), { related: "from" }, "optional Focus relationship present");

    const select = document.createElement("select");
    select.innerHTML = '<option value="select-me" selected>Selected</option>';
    section.append(select);
    listen(owner, "option", "on:change",
      "str:argument_first=^{change.target.selectedOptions.0.value} str:argument_missing=^{change.target.selectedOptions.4294967296.value?}");
    select.dispatchEvent(new Event("change", { bubbles: true }));
    same(values("option"), { first: "select-me" }, "native indexed option and safe integer beyond Web IDL range");

    const form = document.createElement("form");
    const control = document.createElement("input");
    control.id = "form-control";
    control.value = "form value";
    form.append(control);
    section.append(form);
    listen(owner, "controls", "on:reset", "native:control=^{reset.target.elements.0} num:argument_size=^{reset.target.elements.length} obj:argument_control={<id ^{control.id} value ^{reset.target.elements.0.value}>}");
    form.dispatchEvent(new Event("reset", { bubbles: true }));
    same(values("controls"), { size: 1, control: { id: "form-control", value: "form value" } }, "native indexed form control");

    const selection = document.getSelection();
    const text = document.createTextNode("selection text");
    section.append(text);
    const range = document.createRange();
    range.setStart(text, 2);
    range.setEnd(text, 4);
    selection.removeAllRanges();
    selection.addRange(range);
    listen(owner, "ranges", "on:selection:document:change",
      "native:range=^{selection.target.selection.ranges.0?} num:argument_start=^{range.startOffset} str:argument_node=^{selection.target.selection.anchorNode.nodeName} str:argument_text=^{range.text}");
    document.dispatchEvent(new Event("selectionchange"));
    same(values("ranges"), { start: 2, node: "#text", text: "le" }, "native Selection and Range endpoints");
    selection.removeAllRanges();

    const track = video.addTextTrack("captions", "Demo captions", "en");
    listen(owner, "track", "on:media:time:update capture",
      "str:argument_label=^{media.target.textTracks.0.label} num:argument_empty=^{media.target.buffered.0.start?} num:argument_count=^{media.target.buffered.length}");
    video.dispatchEvent(new Event("timeupdate"));
    same(values("track"), { label: track.label, count: 0 }, "native text track and empty TimeRanges");

    listen(owner, "directComposedPath", "on:click",
      "str:argument_target=^{click.target.id} str:argument_origin=^{click.composedPath.0.id} str:argument_missing=^{click.composedPath.4294967296.id?}");
    listen(owner, "composedPath", "on:click",
      "native:retargeted=^{click.target} native:origin=^{click.composedPath.0} native:outside=^{click.composedPath.4294967296?} str:argument_target=^{retargeted.id} str:argument_origin=^{origin.id} num:argument_node=^{origin.nodeType} str:argument_missing=^{outside.id?}");
    internal.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    same(values("composedPath"), { target: "shadow", origin: "internal", node: 1 }, "aliased native composed path follows browser retargeting");
    same(values("directComposedPath"), { target: "shadow", origin: "internal" }, "direct native composed path follows browser retargeting");
    const closed = section.appendChild(document.createElement("div"));
    closed.id = "closed-shadow";
    const hidden = closed.attachShadow({ mode: "closed" }).appendChild(document.createElement("button"));
    hidden.id = "hidden-origin";
    hidden.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true }));
    same(values("composedPath"), { target: "closed-shadow", origin: "closed-shadow", node: 1 }, "alias cannot see into a closed shadow path");
    listen(owner, "nullableAlias", "on:focus:in",
      "native:previous=^{focus.relatedTarget?} str:argument_id=^{previous.id?}");
    fromNative.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: null }));
    same(values("nullableAlias"), {}, "missing alias remains absent");
    fromNative.dispatchEvent(new FocusEvent("focusin", { bubbles: true, relatedTarget: nextNative }));
    same(values("nullableAlias"), { id: "next" }, "qualified interface field through relatedTarget");

    listen(owner, "storageLength", "on:storage", "num:argument_length=^{storage.storageArea.length?}");
    window.dispatchEvent(new StorageEvent("storage", { storageArea: sessionStorage }));
    same(values("storageLength"), { length: sessionStorage.length }, "qualified native Storage relationship");
    window.dispatchEvent(new StorageEvent("storage"));
    same(values("storageLength"), {}, "optional native Storage relationship");

    if (typeof FormDataEvent === "function") {
      listen(owner, "fileResult", "on:formdata",
        'obj:argument_file={<name ^{formdata:get("upload").name} size ^{formdata:getAll("upload").1.size} missing ^{formdata:get("other").type?} negative ^{formdata:getAll("upload").4294967296.name?}>}');
      const data = new FormData();
      data.append("upload", new File(["x"], "first.txt", { type: "text/plain" }));
      data.append("upload", new File(["yyyy"], "second.txt"));
      fromNative.dispatchEvent(new FormDataEvent("formdata", { bubbles: true, formData: data }));
      same(values("fileResult"), { file: { name: "first.txt", size: 4 } }, "named File metadata and numeric occurrence");
      data.set("upload", "not a File");
      fromNative.dispatchEvent(new FormDataEvent("formdata", { bubbles: true, formData: data }));
      same(rows("fileResult").length, 1, "a string FormData entry cannot supply File metadata");
    }

    const structuredSupport = { touch: false, clipboard: false, pointer: false, files: false, inputTransfer: false, pageSwap: false };
    if (typeof PageSwapEvent === "function") {
      listen(owner, "pageSwap", "on:page:swap", "obj:argument_navigation={<type ^{page.activation.navigationType?}>}");
      window.dispatchEvent(new PageSwapEvent("pageswap"));
      same(values("pageSwap"), { navigation: {} }, "nullable page activation");
      structuredSupport.pageSwap = true;
    }
    if (typeof Touch === "function" && typeof TouchEvent === "function") {
      const touch = new Touch({ identifier: 1, target: nextNative, clientX: 12.5 });
      listen(owner, "touch", "on:touch:start", "native:contact=^{touch.changedTouches.0} native:other=^{touch.changedTouches.1?} obj:argument_sample={<x ^{contact.clientX} count ^{touch.changedTouches.length} missing ^{other.clientX?}>}");
      nextNative.dispatchEvent(new TouchEvent("touchstart", { bubbles: true, changedTouches: [touch] }));
      same(values("touch"), { sample: { x: 12.5, count: 1 } }, "native indexed TouchList");
      listen(owner, "touchDeferred", 'on:touch:move',
        "native:contact=^{touch.changedTouches.0} obj:argument_sample={<x ^{contact.clientX} id ^{contact.identifier}>} debounce=\"1\"");
      const forged = new Event("touchmove", { bubbles: true });
      Object.defineProperty(forged, "changedTouches", { value: [touch] });
      nextNative.dispatchEvent(forged);
      check(failures.some(message => message?.includes("native TouchEvent")), "Native alias accepted a lookalike event.");
      nextNative.dispatchEvent(new TouchEvent("touchmove", { bubbles: true, changedTouches: [touch] }));
      for (let attempt = 0; attempt < 80 && values("touchDeferred") === undefined; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 5));
      }
      same(values("touchDeferred"), { sample: { x: 12.5, id: 1 } }, "native alias captured before deferred dispatch");

      structuredSupport.touch = true;
    }

    if (typeof DataTransfer === "function" && typeof ClipboardEvent === "function") {
      const data = new DataTransfer();
      data.setData("text/plain", "");
      data.setData("text/html", "<em>sample</em>");
      listen(owner, "clipboard", "on:clipboard:paste", 'obj:argument_packet={<type ^{clipboard.clipboardData.types.0} text ^{clipboard:getData("text/plain")} html ^{clipboard:getData("text/html")}>}');
      const editing = document.createElement("div");
      editing.contentEditable = "true";
      section.append(editing);
      const beforePaste = new InputEvent("beforeinput", { bubbles: true, inputType: "insertFromPaste", dataTransfer: data });
      if (beforePaste.dataTransfer === data) {
        listen(owner, "inputTransfer", "on:input:before", 'str:argument_html=^{input:getData("text/html")}');
        editing.dispatchEvent(beforePaste);
        same(values("inputTransfer"), { html: "<em>sample</em>" }, "qualified editing transfer text");
        structuredSupport.inputTransfer = true;
      }
      const paste = new ClipboardEvent("paste", { bubbles: true, clipboardData: data });
      if (paste.clipboardData === data) {
        nextNative.dispatchEvent(paste);
        same(values("clipboard"), { packet: { type: "text/plain", text: "", html: "<em>sample</em>" } }, "readable Clipboard with empty text and exact HTML");
        structuredSupport.clipboard = true;
      }
      if (typeof DragEvent === "function" && typeof File === "function") {
        const transfer = new DataTransfer();
        transfer.items.add(new File(["content"], "demo.txt", { type: "text/plain" }));
        transfer.setData("text/plain", "drag payload");
        const drop = new DragEvent("drop", { bubbles: true, dataTransfer: transfer });
        if (drop.dataTransfer === transfer && transfer.files.length === 1) {
          listen(owner, "files", "on:drag:drop", "str:argument_kind=^{drag.dataTransfer.items.0.kind} str:argument_name=^{drag.dataTransfer.files.0.name}");
          listen(owner, "dragPayload", "on:drag:drop", 'str:argument_text=^{drag:getData("text/plain")}');
          nextNative.dispatchEvent(drop);
          same(values("dragPayload"), { text: "drag payload" }, "readable drag data store payload");
          control.type = "file";
          control.files = transfer.files;
          listen(owner, "controlFiles", "on:change", "obj:argument_file={<name ^{change.target.files.0.name} size ^{change.target.files.0.size}>}");
          control.dispatchEvent(new Event("change", { bubbles: true }));
          same(values("controlFiles"), { file: { name: "demo.txt", size: 7 } }, "indexed file-input metadata");
          same(values("files"), { kind: "file", name: "demo.txt" }, `native transfer Item and File metadata ${JSON.stringify(failures)}`);
          structuredSupport.files = true;
        }
      }
    }

    if (typeof PointerEvent.prototype.getCoalescedEvents === "function") {
      listen(owner, "pointerSamples", "on:pointer:move", "num:argument_sample=^{pointer.coalescedEvents.0.clientX?}");
      nextNative.dispatchEvent(new PointerEvent("pointermove", { bubbles: true }));
      same(values("pointerSamples"), {}, "native empty coalesced PointerEvent collection");
      structuredSupport.pointer = true;
    }

    const focused = rows("gain").length;
    from.id.set("from-edited");
    check(from.dom.must.el() === fromNative, "Native subject changed across ordinary DOM property update.");
    fromNative.focus();
    same(rows("gain").length, focused + 1, "Continuing subject lost focus listener.");
    same(values("gain").origin, "from-edited", "Continuing native subject read stale attributes.");

    const frame = document.createElement("iframe");
    document.body.append(frame);
    try {
      const doc = frame.contentDocument, win = frame.contentWindow;
      doc.body.innerHTML = '<main id="frame"><input></main>';
      const inFrame = graft(doc.querySelector("main"), { unsafe: false });
      const measurements = [];
      inFrame.actions.define("resize", (_, data) => measurements.push(data.materialize().width));
      const resize = inFrame.listen.event("<hson:event on:viewport:resize num:argument_width=^{viewport.currentTarget.innerWidth} {local:resize(<'width' ^{argument_width}>)}>");
      try {
        win.dispatchEvent(new win.UIEvent("resize"));
        window.dispatchEvent(new UIEvent("resize"));
        same(measurements, [win.innerWidth], "Viewport ignored its owning Window realm.");
      } finally { resize.off(); }
    } finally { frame.remove(); }

    const pageTransitions = [], nativeTransitions = [];
    const lifecycleFrame = document.createElement("iframe");
    const frameSubs = [];
    // Install during the parser turn, before the initial Window load and pageshow.
    window.checkHsonPageLifecycle = element => {
      const frameTree = graft(element, { unsafe: false });
      for (const phase of ["show", "hide"]) {
        frameTree.actions.define(phase, (_, data) => pageTransitions.push([phase, data.materialize()]));
        const view = element.ownerDocument.defaultView;
        view.addEventListener("page" + phase, event => {
          nativeTransitions.push([phase, event.isTrusted, event.target === view.document, event.target === view]);
        }, { once: true });
        frameSubs.push(frameTree.listen.event(`<hson:event on:page:${phase} bool:argument_trusted=^{page.isTrusted}
          bool:argument_persisted=^{page.persisted} str:argument_state=^{page.target.readyState} {local:${phase}(<'trusted' ^{argument_trusted} 'persisted' ^{argument_persisted} 'state' ^{argument_state}>)}>`));
      }
    };
    const navigate = source => new Promise(resolve => {
      lifecycleFrame.addEventListener("load", resolve, { once: true });
      lifecycleFrame.srcdoc = source;
      if (!lifecycleFrame.isConnected) document.body.append(lifecycleFrame);
    });
    const waitForPageTransition = async phase => {
      for (let attempt = 0; attempt < 80; attempt++) {
        if (nativeTransitions.some(row => row[0] === phase)) return;
        await new Promise(resolve => setTimeout(resolve, 15));
      }
      throw new Error(`Browser did not report page${phase}; installed listeners: ${frameSubs.length}.`);
    };
    try {
      await navigate('<main></main><script>parent.checkHsonPageLifecycle(document.querySelector("main"))</script>');
      await waitForPageTransition("show");
      same(pageTransitions, [["show", { trusted: true, persisted: false, state: "complete" }]], `Trusted pageshow through Window with Document override ${JSON.stringify({ nativeTransitions, failures })}`);
      await navigate('<main>next page</main>');
      await waitForPageTransition("hide");
      check(pageTransitions[1]?.[0] === "hide" && pageTransitions[1][1].trusted
        && pageTransitions[1][1].state === "complete", "Trusted pagehide through Window with Document override.");
    } finally {
      for (const sub of frameSubs) sub.off();
      lifecycleFrame.remove();
      delete window.checkHsonPageLifecycle;
    }

    const seen = observed.length;
    for (const sub of subscriptions) sub.off();
    nextNative.focus();
    fromNative.focus();
    same(observed.length, seen, "Disposed listener delivered another occurrence.");
    return { observations: observed.length, nativeFailures: failures, trustedFocus: true, trustedResourceAndMediaErrors: true, supportsContentVisibility, nativeTransitions, pageTransitions, trustedSelection, structuredSupport };
  } finally {
    for (const sub of subscriptions) sub.off();
    window.removeEventListener("error", catchFailure);
    root.remove();
  }
}
