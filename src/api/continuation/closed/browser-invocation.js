// Promise continuations must retain only a cell whose owner can sever it.
export function invocationDiagnostic(slot) { return cause => slot.report?.(cause); }

export function settleInvocation(result, slot) {
  void result.then(outcome => slot.finish?.(outcome));
}

// Callers sever their rights before scheduling application abort and cleanup.
export function cancelInvocation(abort, reason, cleanup = [], release) {
  queueMicrotask(() => {
    release?.();
    abort.abort(reason);
    for (let index = cleanup.length - 1; index >= 0; index--) cleanup[index]();
  });
}
