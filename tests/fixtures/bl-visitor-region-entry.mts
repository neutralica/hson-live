type Item = {id: string; title: string; variant: string};

export function ROWS(text: string): Item[] {
  return JSON.parse(text);
}

export function PICK(x: number): void {
  const visitor = globalThis as typeof globalThis & {picks?: number[]};
  (visitor.picks ??= []).push(x);
}
