export function READ(context) {
  globalThis.compositionRead = Object.fromEntries(["record", "selected", "stable"].map(
    name => [name, context.query(name)?.materialize()]));
  globalThis.compositionReads = (globalThis.compositionReads ?? 0) + 1;
}

export function WRITE(context, args) {
  const value = args.materialize().value;
  context.publish(value.clear ? undefined : value);
}

export async function HOLD(context) {
  globalThis.oldCompositionRead = () => context.query("record");
  await new Promise(resolve => { globalThis.finishComposition = resolve; });
  try { context.publish({index: 0, panel: {caption: "obsolete"}}); }
  catch { globalThis.oldCompositionRejected = true; }
}

export function ONCE() {
  globalThis.compositionOnce = (globalThis.compositionOnce ?? 0) + 1;
}

export function OPTIONAL() {
  globalThis.optionalOnce = (globalThis.optionalOnce ?? 0) + 1;
}
