import { hson } from "../../src/index.ts";
import { project_livetree } from "../../src/api/livetree/creation/project-live-tree.ts";
import { runtime_for_tree, subject_for_tree } from "../../src/api/livetree/runtime/livetree-runtime.ts";

const assert = (condition, message) => { if (!condition) throw new Error(message); };

export function nativePlacementProbe() {
  const mount = globalThis.nativePlacementMount;
  const page = document.querySelector("#page"), nav = document.querySelector("#navigation");
  const button = document.querySelector("#next"), text = button.firstChild, input = document.querySelector("#draft");
  const tracked = [nav, button, text, input];
  const anchor = mount.map.q("navigation");
  const styles = [...document.querySelectorAll("style[data-hson-managed-document-css]")];
  const snapshotCss = () => styles.every((style, i) => style === document.querySelectorAll("style[data-hson-managed-document-css]")[i])
    && getComputedStyle(nav).marginLeft === "7px";
  let records = [], events = [], callbacks = [], selectedRange;
  const id = node => node === text ? "next-text" : node?.id || node?.className || node?.nodeName || null;
  const observer = new MutationObserver(batch => records.push(...batch));
  observer.observe(document.documentElement, { subtree: true, childList: true, characterData: true, attributes: true });
  for (const type of ["blur", "focusout", "compositionstart", "compositionupdate", "compositionend", "input"]) {
    document.addEventListener(type, event => {
      if (event.target === button || event.target === input) events.push([type, event.isTrusted, event.data ?? null]);
    }, true);
  }
  anchor.listen.on("placement-witness", () => callbacks.push("bound"));
  mount.tree.find.must.byId("navigation").listen.on("placement-witness", () => callbacks.push("tree"));
  nav.addEventListener("placement-witness", () => callbacks.push("independent"));

  return {
    arm(mode) {
      if (mode === "range") {
        button.focus();
        getSelection().setBaseAndExtent(text, 3, text, 1);
        selectedRange = getSelection().getRangeAt(0);
      } else selectedRange = undefined;
      observer.takeRecords();
      records = [];
      events = [];
      callbacks = [];
    },
    fire() {
      const prior = callbacks.length;
      nav.dispatchEvent(new Event("placement-witness"));
      return callbacks.slice(prior);
    },
    snapshot() {
      records.push(...observer.takeRecords());
      return {
        cursors: [mount.echo.sync.appliedRev, mount.mirror.status, mount.mirror.sourceRevision],
        same: [nav === document.querySelector("#navigation"), button === document.querySelector("#next"),
          text === button.firstChild, input === document.querySelector("#draft")],
        attached: tracked.every(node => node.isConnected),
        removedTracked: records.some(r => [...r.removedNodes].some(node => tracked.some(subject => node === subject || node.contains(subject)))),
        children: records.filter(r => r.type === "childList" && (r.target === page || r.target === nav))
          .map(r => [[...r.removedNodes].map(id), [...r.addedNodes].map(id)]),
        char: records.filter(r => r.type === "characterData" && r.target.parentNode === nav).length,
        attrs: records.filter(r => r.type === "attributes" && r.target === nav).map(r => r.attributeName),
        events: events.slice(),
        focus: id(document.activeElement),
        range: selectedRange && [selectedRange.startContainer === text, selectedRange.startOffset,
          selectedRange.endContainer === text, selectedRange.endOffset,
          getSelection().anchorNode === text, getSelection().anchorOffset,
          getSelection().focusNode === text, getSelection().focusOffset, getSelection().direction],
        form: [input.value, input.defaultValue, input.selectionStart, input.selectionEnd, input.selectionDirection],
        css: snapshotCss(), order: [...page.children].map(id),
        hidden: getComputedStyle(document.documentElement).display === "none",
        title: page.querySelector(".slide h1")?.textContent,
      };
    },
    fault(kind) {
      const replace = Node.prototype.replaceChild;
      if (kind === "displaced") {
        const parking = document.createElement("div");
        parking.id = "parking";
        document.body.append(parking);
        parking.append(nav);
      }
      let calls = 0, inverse = 0, hostileCallbackCalls;
      page.replaceChild = function (fresh, retired) {
        calls++;
        if (kind !== "before") replace.call(page, fresh, retired);
        if (kind === "disposal") { mount.dispose(); return retired; }
        if (kind === "reentrant") {
          const saved = callbacks.length;
          nav.dispatchEvent(new Event("placement-witness"));
          button.click();
          hostileCallbackCalls = callbacks.slice(saved);
        }
        throw new Error("native primary " + kind);
      };
      if (kind === "inverse") Node.prototype.replaceChild = function (fresh, retired) {
        if (this === page) { inverse++; throw new Error("native inverse refused"); }
        return replace.call(this, fresh, retired);
      };
      const messages = (error, result = new Set()) => {
        if (error instanceof Error && !result.has(error)) {
          result.add(error);
          messages(error.cause, result);
          for (const nested of error.errors ?? []) messages(nested, result);
        }
        return [...result].map(entry => entry.message);
      };
      return {
        result: () => ({ calls, inverse, hostileCallbackCalls, errors: messages(mount.mirror.failure),
          displaced: nav.parentNode?.id === "parking" }),
        restore() { delete page.replaceChild; Node.prototype.replaceChild = replace; },
      };
    },
    close() { observer.disconnect(); anchor.dispose(); },
  };
}

export function standalonePlacement() {
  const frame = document.createElement("iframe");
  document.body.append(frame);
  const owner = frame.contentDocument;
  const tree = hson.liveTree.fromHson('<section <input value="default"/> "old"/>');
  const parent = project_livetree(subject_for_tree(tree), "html", runtime_for_tree(tree), owner);
  owner.body.append(parent);
  const input = parent.querySelector("input");
  input.value = "user draft";
  input.focus(); input.setSelectionRange(1, 4, "backward");
  let blurs = 0;
  input.addEventListener("blur", () => blurs++);
  const observer = new MutationObserver(() => {});
  observer.observe(parent, { childList: true });
  try {
    tree.create.b();
    const inserted = parent.lastChild;
    assert(parent.firstChild === input && inserted.localName === "b", "standalone exact children");
    assert(owner.activeElement === input && input.selectionStart === 1 && input.selectionEnd === 4
      && input.selectionDirection === "backward" && input.value === "user draft" && input.defaultValue === "default"
      && blurs === 0, "standalone active draft interrupted");
    const records = observer.takeRecords();
    assert(records.length === 1 && records[0].addedNodes[0] === inserted && records[0].removedNodes.length === 0,
      "standalone insertion wrote unrelated placement");
    tree.text.set("new");
    assert(owner.activeElement === input && parent.firstChild === input && parent.textContent === "new" && blurs === 0,
      "standalone text replacement disturbed its input");
    const text = observer.takeRecords();
    assert(text.length === 1 && text[0].removedNodes[0].data === "old" && text[0].addedNodes[0].data === "new",
      "standalone text replacement wrote unrelated placement");
    parent.removeChild = () => { throw new Error("before native removal"); };
    try { tree.find.must.byTag("b").remove(); assert(false, "expected standalone removal fault"); }
    catch (error) { assert(error.message === "before native removal", "unexpected standalone fault"); }
    finally { delete parent.removeChild; }
    assert(observer.takeRecords().length === 0 && parent.lastChild === inserted,
      "a before-write standalone removal fault rewrote siblings");
    tree.find.must.byTag("b").remove();
    assert(owner.activeElement === input && !inserted.isConnected && blurs === 0, "standalone retirement disturbed its input");
    return true;
  } finally { observer.disconnect(); tree.remove(); frame.remove(); }
}
