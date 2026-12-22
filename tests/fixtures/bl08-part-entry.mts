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

type Frame = {title: string; empty: null; count: number | null};

export function PACKET(packet: Frame, x: number): Frame | null {
  if (packet.empty !== null || !Object.is(packet.count, -0)) throw new Error("Exact positional Data was lost.");
  if (x === 1) return Object.assign({}, packet, {"$_reserved": "invalid"});
  if (x === 2) return {...packet, title: "x".repeat(4_000_001)};
  if (x === 3) return {...packet, title: "Replacement"};
  if (x === 4) return {...packet, title: "Explicit null", count: null};
  if (x === 5) return null;
  return packet;
}

export function PACKET_SUMMARY(frame: Frame): string {
  if (frame.empty !== null) throw new Error("Exact accepted frame was lost.");
  return frame.title + " " + Object.keys(frame).join(",") + " " + (Object.is(frame.count, -0) ? "-0" : frame.count);
}

export function STANDALONE(key: string): string { return "document " + key; }

export function WINDOW_KEY(key: string): string { return "window " + key; }

export function VIEWPORT(width: number): number { return width; }

export function OBSERVE(label: string, phase: string, result?: string): void {
  const browser = globalThis as typeof globalThis & {partOutcomes?: string[]};
  (browser.partOutcomes ??= []).push([label, phase, result].filter(field => field !== undefined).join(" "));
}
