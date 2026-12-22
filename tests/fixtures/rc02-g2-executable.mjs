export function FOCUSED() {
  (globalThis.focusEvents ??= []).push("focus");
}

export function BLURRED() {
  (globalThis.focusEvents ??= []).push("blur");
}
