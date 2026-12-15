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
    subscriptions.push(subject.listen.event(`<hson:event ${selector} ${args} {local:${key}}>`));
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
    try { owner.listen.event('<hson:event on:network:online {local:requiresArgs}>').off(); }
    catch (error) { missingArgumentRejected = /requires arguments/.test(String(error)); }
    check(missingArgumentRejected, "An origin-only selector deferred standalone literal argument admission.");

    listen(from, "gain", "on:focus:gain",
      "origin:str=^{focus.target.id} attached:str=^{focus.currentTarget.id} detail:num=^{focus.detail} trusted:bool=^{focus.isTrusted}");
    listen(owner, "capture", "on:focus:gain capture",
      "origin:str=^{focus.target.id} attached:str=^{focus.currentTarget.id} phase:num=^{focus.eventPhase}");
    listen(owner, "nonbubble", "on:focus:gain", "");
    listen(owner, "bubble", "on:focus:in",
      "origin:str=^{focus.target.id} attached:str=^{focus.currentTarget.id} related:str=^{focus.relatedTarget.id} bubbles:bool=^{focus.bubbles}");
    listen(next, "loss", "on:focus:loss", "related:str=^{focus.relatedTarget.id}");
    listen(owner, "out", "on:focus:out", "origin:str=^{focus.target.id}");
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
      "source:str=^{media.target.id} ready:num=^{media.target.readyState}");
    listen(owner, "resource", "on:resource:error capture", "source:str=^{resource.target.id}");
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

    listen(owner, "input", "on:input", "kind:str=^{input.inputType} data:data=^{input.data} value:str=^{input.target.value}");
    nextNative.value = "x";
    const editing = new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward", data: null });
    Object.defineProperty(editing, "data", { value: "shadowed" });
    nextNative.dispatchEvent(editing);
    same(values("input"), { kind: "deleteContentBackward", data: null, value: "x" }, "native nullable scalar");
    nextNative.dispatchEvent(new Event("input", { bubbles: true }));
    same(rows("input").length, 1, "plain input Event supplied InputEvent fields");

    listen(owner, "selection", "on:selection:control:change",
      "offset:data=^{selection.target.selectionEnd}");
    listen(owner, "documentSelection", "on:selection:document:change",
      "type:str=^{selection.type}");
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
      "offset:data=^{selection.target.selectionStart} trusted:bool=^{selection.isTrusted}");
    const nativeSelect = new Promise(resolve => email.addEventListener("select", event => resolve(event.isTrusted), { once: true }));
    email.select();
    const trustedSelection = await Promise.race([nativeSelect, new Promise(resolve => setTimeout(() => resolve(false), 750))]);
    if (trustedSelection) same(values("selectNull"), { offset: null, trusted: true }, "Trusted select with native null offset");
    else {
      email.dispatchEvent(new Event("select", { bubbles: true }));
      same(values("selectNull"), { offset: null, trusted: false }, "Qualified control with native null offset");
    }

    listen(owner, "wheel", "on:wheel",
      "horizontal:num=^{wheel.deltaX} mode:num=^{wheel.deltaMode} shift:bool=^{wheel.shiftKey} detail:num=^{wheel.detail}");
    nextNative.dispatchEvent(new WheelEvent("wheel", { bubbles: true, deltaX: -3.5, deltaMode: 1, shiftKey: true, detail: 2 }));
    same(values("wheel"), { horizontal: -3.5, mode: 1, shift: true, detail: 2 }, "wheel units and inherited reads");

    const supportsContentVisibility = typeof ContentVisibilityAutoStateChangeEvent === "function";
    if (supportsContentVisibility) {
      listen(owner, "content", "on:visibility:content:auto:change", "skipped:bool=^{visibility.skipped}");
      section.dispatchEvent(new ContentVisibilityAutoStateChangeEvent("contentvisibilityautostatechange", { skipped: true }));
      same(values("content"), { skipped: true }, "CSS content visibility state");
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
      const resize = inFrame.listen.event('<hson:event on:viewport:resize width:num=^{viewport.currentTarget.innerWidth} {local:resize}>');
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
        frameSubs.push(frameTree.listen.event(`<hson:event on:page:${phase} trusted:bool=^{page.isTrusted}
          persisted:bool=^{page.persisted} state:str=^{page.target.readyState} {local:${phase}}>`));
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
    return { observations: observed.length, nativeFailures: failures, trustedFocus: true, trustedResourceAndMediaErrors: true, supportsContentVisibility, nativeTransitions, pageTransitions, trustedSelection };
  } finally {
    for (const sub of subscriptions) sub.off();
    window.removeEventListener("error", catchFailure);
    root.remove();
  }
}
