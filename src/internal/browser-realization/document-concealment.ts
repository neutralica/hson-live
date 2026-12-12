/** Keep unverified native output hidden until a qualified realization replaces it. */
export function document_concealment(root: Element) {
  const rootDocument = root.ownerDocument;
  let releaseConcealment: (() => void) | undefined;
  const conceal = (): void => {
    const html = rootDocument.defaultView?.HTMLElement;
    if (html === undefined || !(root instanceof html)) return;
    const style = root.style;
    if (releaseConcealment === undefined) {
      const prior = style.getPropertyValue("display"), priority = style.getPropertyPriority("display");
      const hadStyle = root.hasAttribute("style");
      releaseConcealment = () => {
        if (style.getPropertyValue("display") !== "none" || style.getPropertyPriority("display") !== "important") return;
        if (prior) style.setProperty("display", prior, priority);
        else style.removeProperty("display");
        if (!hadStyle && root.getAttribute("style") === "") root.removeAttribute("style");
      };
    }
    style.setProperty("display", "none", "important");
    if (style.getPropertyValue("display") !== "none" || style.getPropertyPriority("display") !== "important") {
      throw new Error("Could not conceal Document output.");
    }
  };
  const reveal = (restore = true): void => {
    if (restore) releaseConcealment?.();
    releaseConcealment = undefined;
  };
  return { conceal, reveal };
}
