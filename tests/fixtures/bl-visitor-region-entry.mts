type Item = {id: string; title: string; variant: string};

export function ROWS(text: string): Item[] {
  return JSON.parse(text);
}

export function PICK(x: number, _origin?: string): void {
  const visitor = globalThis as typeof globalThis & {picks?: number[]};
  (visitor.picks ??= []).push(x);
}

export function FORMAT(title: string): Promise<string> {
  const visitor = globalThis as typeof globalThis & {visitorJobs?: {title: string; finish(value: string): void}[]};
  return new Promise(resolve => (visitor.visitorJobs ??= []).push({title, finish: resolve}));
}

export function OUTCOME(status: string, x: number, message?: string): void {
  const visitor = globalThis as typeof globalThis & {hostedOutcomes?: [string, number, string?][]};
  (visitor.hostedOutcomes ??= []).push([status, x, message]);
}

export function PREVIEW(): Promise<string> {
  const visitor = globalThis as typeof globalThis & {visitorPreview?: (value: string) => void};
  return new Promise(resolve => { visitor.visitorPreview = resolve; });
}

export function NESTED(x: number, origin: string): void {
  const visitor = globalThis as typeof globalThis & {nestedOutcomes?: [number, string][]};
  (visitor.nestedOutcomes ??= []).push([x, origin]);
}
