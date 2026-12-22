// Promise continuations must retain only a cell whose owner can sever it.
export function invocationDiagnostic(slot) { return cause => slot.report?.(cause); }

export function settleInvocation(result, slot) {
  void result.then(outcome => slot.finish?.(outcome));
}
