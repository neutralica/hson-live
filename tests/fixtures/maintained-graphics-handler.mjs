export function ROUND(value) {
  return Math.round(value);
}

export function DETAIL(value) {
  return value >= 50 ? {active: true, label: "inside"} : {active: false};
}

export function SIZED(sample) {
  if (sample <= 3) return "x".repeat(65534 + sample);
  if (sample === 4) return '😀é"\\\n<&>'.repeat(11000);
  if (sample === 5) return '😀"\\'.repeat(180000);
  return "x".repeat(1000000);
}

export function DEFERRED(n) {
  return new Promise(resolve => {
    globalThis.graphicsPending ??= new Map();
    globalThis.graphicsStarts ??= [];
    globalThis.graphicsStarts.push(n);
    globalThis.graphicsPending.set(n, () => resolve(`answer-${n}`));
  });
}

export async function* UNSIGNED(text) {
  yield text;
  yield "[" + text.toUpperCase() + "]";
}
