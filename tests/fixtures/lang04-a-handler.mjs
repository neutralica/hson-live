export function KIND(value) {
  globalThis.lang04KindCalls = (globalThis.lang04KindCalls ?? 0) + 1;
  return typeof value;
}
