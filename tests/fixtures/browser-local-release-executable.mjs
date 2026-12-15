export function PICK(context, args) {
  const {index} = args.materialize();
  if (index === 97) return context.propose(1);
  if (index === 95) {
    queueMicrotask(() => {
      try { context.select(2); globalThis.escapedBrowserLocalWitness = "accepted"; }
      catch { globalThis.escapedBrowserLocalWitness = "retired"; }
    });
    return;
  }
  context.select(index);
}

export function RESULT(context, args) {
  const {index} = args.materialize();
  const current = context.read();
  const target = index === 94 ? current.index : index === 96 ? (current.index === 2 ? 0 : 2) : index;
  context.propose(target);
  if (index === 96) context.propose(1);
  return {previous: current.label ?? null};
}

export async function LATER(context, args) {
  const {index} = args.materialize();
  if (index === "hold") {
    await new Promise(resolve => { globalThis.releaseBrowserLocalWitness = resolve; });
    context.propose(1);
    return;
  }
  await new Promise(resolve => setTimeout(resolve, 240));
  context.propose(Number(index));
}

export function FOCUS(context, args) {
  if (args.materialize().kind === "pen") context.focus();
}
