type Job = {label: string; finish(value: string): void; fail(): void};
export function SELECT(label: string, x: number): Promise<string> {
  const browser = globalThis as typeof globalThis & {jobs?: Job[]; delivery?: string[]};
  (browser.delivery ??= []).push("select " + label + " " + x);
  return new Promise((resolve, reject) => (browser.jobs ??= []).push({label, finish: resolve,
    fail: () => reject(new Error("Reviewed one-shot failure"))}));
}

export function CAPTURE(x: number): number {
  const browser = globalThis as typeof globalThis & {delivery?: string[]};
  (browser.delivery ??= []).push("capture " + x);
  return x;
}

let count = 0;
export function PING(): number { return ++count; }

export function PREVIEW(snapshot: string): Promise<string> {
  const browser = globalThis as typeof globalThis & {documents?: {snapshot: string; finish(value: string): void}[]};
  return new Promise(resolve => (browser.documents ??= []).push({snapshot, finish: resolve}));
}

export function CONDITION(x: number): number { return x; }

export function PACKET(packet: { title: string; empty: null; count: number }): string {
  if (packet.empty !== null || !Object.is(packet.count, -0)) throw new Error("Exact named Data was lost.");
  return packet.title + " " + Object.keys(packet).join(",");
}

export function STANDALONE(key: string): string { return "document " + key; }

export function WINDOW_KEY(key: string): string { return "window " + key; }

export function VIEWPORT(width: number): number { return width; }

export function OBSERVE(label: string, phase: string, result?: string): void {
  const browser = globalThis as typeof globalThis & {partOutcomes?: string[]};
  (browser.partOutcomes ??= []).push([label, phase, result].filter(field => field !== undefined).join(" "));
}
