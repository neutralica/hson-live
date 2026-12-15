function snapshot(title, extra = {}) {
  return {title, caption: title || "Empty title", number: -0, flag: false, empty: "", nullValue: null, downstream: 5, ...extra};
}

export function ASSIGN(context, args) {
  const {code} = args.materialize();
  if (code === 1) return {title: "Incomplete"};
  if (code === 2) return;
  if (code === 3) throw new Error("Witness execution failed");
  if (code === 4) return snapshot("Invalid\u0000native");
  if (code === 5) return snapshot("Invalid Query", {downstream: "unusable"});
  return snapshot(code === 0 ? "Returned" : "");
}

export function COMPUTE(context, args) {
  const {selected} = args.materialize();
  const attempts = globalThis.bl04Attempts ??= [];
  const visitor = globalThis.bl04Visitor;
  return new Promise((resolve, reject) => {
    attempts.push({
      selected,
      signal: context.signal,
      complete: title => resolve(snapshot(title ?? visitor + ":" + selected)),
      finish: () => resolve(undefined),
      fail: () => reject(new Error("Witness producer failed")),
      publish(ordinal, value) {
        return context.publish(ordinal, typeof value === "string" ? snapshot(value) : value);
      },
    });
  });
}

export function VIEW(context, args) {
  globalThis.bl04Viewport = {
    width: args.materialize().width,
    title: context.query("title")?.scalar(),
  };
}

export function READ(context) {
  const whole = context.query("whole");
  const copy = context.query("copy");
  globalThis.bl04Read = {
    title: context.query("title")?.scalar(),
    containsWhole: whole !== undefined,
    containsCopy: copy !== undefined,
    whole: whole?.materialize(),
    copy: copy?.materialize(),
    signedZero: Object.is(whole?.entries().find(([name]) => name === "number")?.[1].scalar(), -0),
  };
}
