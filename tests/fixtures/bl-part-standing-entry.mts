type Job = {input: string; finish(value: string): void; fail(): void};
const browser = globalThis as typeof globalThis & {partJobs?: Job[]; partFinishes?: string[]};

export function FORMAT(label: string, prefix: string): Promise<string> {
  return new Promise((resolve, reject) => (browser.partJobs ??= []).push({input: prefix + label, finish: resolve,
    fail: () => reject(new Error("Authored test rejection"))}));
}

export function FINISH(input: string): string {
  (browser.partFinishes ??= []).push(input);
  return "[" + input + "]";
}
