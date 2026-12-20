import { foreign_attribute } from "./foreign-attribute.js";
import type { HsonNode } from "../../core/types.js";

/** A write may throw after the browser has performed it. Only an inspected,
 * operation-owned post-state authorizes an inverse. @internal */
export class NativeEffects {
  readonly attributeWrites = new Map<Element, Map<string, string | null>>();
  private readonly inverses: (() => void)[] = [];

  write(before: () => boolean, after: () => boolean, apply: () => void, undo: () => void, onPrior?: () => void): void {
    if (!before()) throw new Error("Native write lost its qualified predecessor.");
    // Reserve the inspection before calling a potentially reentrant native method.
    this.inverses.push(() => {
      if (before()) { onPrior?.(); return; }
      if (!after()) throw new Error("Native write has an uncertain outcome. Its inverse is unqualified.");
      try { undo(); }
      catch (cause) {
        if (onPrior !== undefined) {
          try { if (before()) onPrior(); }
          catch (inspection) {
            throw new AggregateError([cause, inspection], "Native inverse and predecessor inspection failed.", { cause });
          }
        }
        throw cause;
      }
      if (!before()) throw new Error("Native inverse did not restore the qualified predecessor.");
      onPrior?.();
    });
    apply();
    if (!after()) throw new Error("Native write did not establish its qualified successor.");
  }

  compensate(primary: unknown): unknown {
    const failures = new Set<unknown>();
    for (const undo of this.inverses.reverse()) {
      try { undo(); } catch (cause) { failures.add(cause); }
    }
    this.inverses.length = 0;
    return failures.size === 0 ? primary : new AggregateError([primary, ...failures],
      "Native realization failed and native restoration failed.", { cause: primary });
  }
}

export function write_native_attribute(effects: NativeEffects, element: Element, name: string, value: string | null,
  owns: () => boolean): void {
  const foreign = foreign_attribute(element, name);
  const read = () => foreign === undefined ? element.getAttribute(name) : element.getAttributeNS(foreign.namespace, foreign.local);
  const previous = read();
  if (!owns()) throw new Error("Native attribute correspondence changed during qualification.");
  if (previous === value) return;
  const native = element.ownerDocument.defaultView?.Element?.prototype;
  effects.write(
    () => owns() && read() === previous,
    () => owns() && read() === value,
    () => {
      const attributes = effects.attributeWrites.get(element) ?? new Map<string, string | null>();
      effects.attributeWrites.set(element, attributes);
      attributes.set(name, value);
      if (foreign !== undefined) {
        if (value === null) element.removeAttributeNS(foreign.namespace, foreign.local);
        else element.setAttributeNS(foreign.namespace, name, value);
      } else if (value === null) element.removeAttribute(name);
      else element.setAttribute(name, value);
    },
    () => {
      if (foreign !== undefined) {
        if (previous === null) (native?.removeAttributeNS ?? element.removeAttributeNS).call(element, foreign.namespace, foreign.local);
        else (native?.setAttributeNS ?? element.setAttributeNS).call(element, foreign.namespace, name, previous);
      } else if (previous === null) (native?.removeAttribute ?? element.removeAttribute).call(element, name);
      else (native?.setAttribute ?? element.setAttribute).call(element, name, previous);
    },
  );
}

/** Report whether the operation verified a coherent stale native predecessor. @internal */
export class IncrementalNativeFailure extends Error {
  constructor(readonly verifiedPrior: boolean, cause: unknown, readonly projectedRestored = true,
    readonly unresolvedNative?: Readonly<{
      nodes?: ReadonlyMap<Node, HsonNode>;
      nativeOnly?: readonly Node[];
      attrs?: ReadonlyMap<Element, ReadonlyMap<string, string | null>>;
    }>) {
    super("Incremental native realization failed.", { cause });
  }
}
