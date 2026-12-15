// These operations own only disposable presentation resources. They return no
// Element, Animation or DOM-writing callback to the application.
export function presentationOperations() {
  const surfaces = new WeakMap();
  const activeFrames = new WeakMap();
  const animations = new WeakMap();

  const attachShadow = Element.prototype.attachShadow;
  const writeStyle = Object.getOwnPropertyDescriptor(CSSStyleDeclaration.prototype, "cssText").set;
  const append = Node.prototype.appendChild;
  const removeChild = Node.prototype.removeChild;
  const addListener = EventTarget.prototype.addEventListener;
  const removeListener = EventTarget.prototype.removeEventListener;

  function frame(peer, value, check, resource) {
    if (typeof value !== "string" || value.length > 65536) throw new TypeError("Invalid presentation frame.");
    const motion = peer.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)");
    check();
    if (motion.matches) { resource.release?.(); return; }
    let surface = surfaces.get(peer);
    if (!surface) {
      if (peer.shadowRoot) throw new Error("Occupied presentation surface.");
      // Assemble the fallback first. A shadow root is permanent, so keep its
      // default slot in place, including when an invocation is cancelled.
      const slot = peer.ownerDocument.createElement("slot");
      const wrapper = peer.ownerDocument.createElement("span");
      writeStyle.call(wrapper.style, "display:contents");
      append.call(wrapper, slot);
      check();
      const root = attachShadow.call(peer, {mode: "open"});
      append.call(root, wrapper);
      surface = {root, wrapper, slot};
      surfaces.set(peer, surface);
      check();
    }
    const {root, wrapper, slot} = surface;
    let layer = activeFrames.get(peer);
    if (layer && layer.remove !== resource.release) {
      layer.remove();
      check();
      layer = undefined;
    }
    if (root.childNodes.length !== 1 || root.firstChild !== wrapper || wrapper.firstChild !== slot
      || wrapper.childNodes.length !== (layer ? 2 : 1) || layer && layer.visual.parentNode !== wrapper) {
      throw new Error("Displaced presentation surface.");
    }
    if (!layer) {
      const visual = peer.ownerDocument.createElement("span");
      writeStyle.call(visual.style, "position:absolute;inset:0;overflow:hidden;pointer-events:none;user-select:none");
      visual.setAttribute("aria-hidden", "true");
      const remove = () => {
        if (activeFrames.get(peer) !== layer) return;
        activeFrames.delete(peer);
        try { writeStyle.call(slot.style, ""); }
        finally {
          try { if (visual.parentNode === wrapper) removeChild.call(wrapper, visual); }
          finally {
            try { writeStyle.call(wrapper.style, "display:contents"); }
            finally { removeListener.call(motion, "change", changed); }
          }
        }
      };
      const changed = event => { if (event.matches) remove(); };
      layer = {visual, remove};
      resource.release = remove;
      activeFrames.set(peer, layer);
      check();
      append.call(wrapper, visual);
      addListener.call(motion, "change", changed);
    }
    check();
    layer.visual.textContent = value;
    check();
    if (activeFrames.get(peer) !== layer) return;
    writeStyle.call(wrapper.style, "display:block;position:relative");
    writeStyle.call(slot.style, "display:block;opacity:0");
  }

  function animate(kind, peer, [from, to, milliseconds], check, resource) {
    if (![from, to, milliseconds].every(Number.isFinite) || from < 0 || to < 0 || from > 1 || to > 1
      || milliseconds <= 0 || milliseconds > 10000) throw new TypeError("Invalid presentation animation.");
    const motion = peer.ownerDocument.defaultView.matchMedia("(prefers-reduced-motion: reduce)");
    check();
    if (motion.matches) { resource.release?.(); return; }
    const prior = animations.get(peer);
    prior?.();
    check();
    const keyframes = kind === "opacity" ? [{opacity: from}, {opacity: to}]
      : [from, to].map(value => ({transform: "scaleX(" + value + ")", transformOrigin: "0 0"}));
    const animation = peer.animate(keyframes, milliseconds);
    const remove = () => {
      if (animations.get(peer) !== remove) return;
      animations.delete(peer);
      try { removeListener.call(motion, "change", changed); }
      finally { animation.cancel(); }
    };
    const changed = event => { if (event.matches) remove(); };
    try {
      check();
      animations.set(peer, remove);
      resource.release = remove;
      addListener.call(motion, "change", changed);
      check();
    } catch (cause) {
      animation.cancel();
      throw cause;
    }
  }

  const selectable = peer => peer.localName === "textarea" || ["text", "search", "tel", "url"].includes(peer.type);
  function qualify(kind, peer) {
    if (kind === "frame" && (peer.shadowRoot && peer.shadowRoot !== surfaces.get(peer)?.root || !attachShadow)
      || kind === "selection" && !selectable(peer)
      || (kind === "opacity" || kind === "scaleX") && typeof peer.animate !== "function") {
      throw new Error("Unavailable native presentation resource.");
    }
  }

  function run(kind, name, peer, values, check, resource) {
    if (kind === "frame" && name === "frame") { frame(peer, values[0], check, resource); return; }
    if ((kind === "opacity" || kind === "scaleX") && name === "animate") {
      animate(kind, peer, values, check, resource);
      return;
    }
    if (kind === "selection" && selectable(peer)) {
      check();
      if (name === "focus") { peer.focus({preventScroll: true}); return; }
      const [start, end] = values;
      if (name === "select" && Number.isSafeInteger(start) && Number.isSafeInteger(end) && start >= 0
        && start <= end && end <= peer.value.length && peer.ownerDocument.activeElement === peer) {
        check();
        peer.setSelectionRange(start, end);
        return;
      }
    }
    throw new TypeError("Unqualified presentation operation.");
  }
  return {qualify, run};
}
