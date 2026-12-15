export async function WRITE(context, args) {
  const {frame} = args.materialize();
  if (frame.hold) {
    globalThis.deckEscapedQuery = () => context.query("display");
    await new Promise(resolve => { globalThis.deckReleaseWriter = resolve; });
  }
  if (frame.clear) context.publish(undefined);
  else if (frame.bad) context.publish({title: {}, index: 1});
  else if (frame.reserved) context.publish({$_reserved: true, title: "invalid", index: 0});
  else if (frame.large) context.publish({title: "x".repeat(1_000_000), index: 1});
  else context.publish(frame);
}
export function READ(context) {
  const chosen = context.query("selection")?.entries();
  globalThis.deckRead = {
    display: context.query("display")?.scalar(),
    whole: context.query("frame")?.materialize(),
    selected: chosen?.find(([name]) => name === "label")?.[1].scalar(),
    negativeZero: Object.is(chosen?.find(([name]) => name === "value")?.[1].scalar(), -0),
  };
  try { context.query("denied"); } catch { globalThis.deckDenied = true; }
}

export function POINT(context, args) {
  const {x} = args.materialize();
  context.publish({index: 0, title: "pointer " + x});
}
