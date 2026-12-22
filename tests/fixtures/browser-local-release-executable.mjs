export function PICK(_context, args) {
  (globalThis.localCalls ??= []).push(["pick", args.materialize().index]);
}

export function RESULT(_context, args) {
  (globalThis.localCalls ??= []).push(["result", args.materialize().index]);
}

export function LATER({signal}, args) {
  if (args.materialize().index !== "hold") return;
  globalThis.lastLocalSignal = signal;
  return new Promise(resolve => { globalThis.releaseLocalAction = resolve; });
}

export function FOCUS(_context, args) {
  (globalThis.localCalls ??= []).push(["pointer", args.materialize().kind]);
}
