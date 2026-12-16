type Count = {name: string; text: string; finish(value?: number): void};
type Stream = {text: string; emit(value: number): void; cancelled: boolean};
const state = globalThis as typeof globalThis & {
  countWork: Count[];
  streamWork: Stream[];
  graphCalls: Record<string, number>;
};
function called(name: string) {
  state.graphCalls ??= {};
  state.graphCalls[name] = (state.graphCalls[name] ?? 0) + 1;
}
function defer(name: string, text: string, value: number) {
  return new Promise<number>(resolve => {
    (state.countWork ??= []).push({name, text, finish: (result = value) => resolve(result)});
  });
}
export function COUNT_WORDS(text: string) {
  return defer("count", text, text.match(/\S+/gu)?.length ?? 0);
}
export function LINES(text: string) {
  return defer("lines", text, text ? text.split("\n").length : 0);
}
export function LABEL({words, lines, prefix}: {words: number; lines: number; prefix: string}): string {
  called("label");
  return `${prefix}: ${words} words / ${lines} lines`;
}
export function CAPTION(label: string): string {
  called("caption");
  return "[" + label + "]";
}
export function ORDER(stats: {count: number; note: string; lines: number; progress: number}): string {
  called("order");
  return Object.keys(stats).join(",");
}
export function STEP_LABEL(progress: number): string {
  called("step");
  return "step " + progress;
}
export function STEPS(text: string): AsyncIterableIterator<number> {
  let next: ((result: IteratorResult<number>) => void) | undefined;
  const job: Stream = {text, cancelled: false, emit(value) { next?.({value, done: false}); }};
  (state.streamWork ??= []).push(job);
  return {
    [Symbol.asyncIterator]() { return this; },
    next: () => new Promise<IteratorResult<number>>(resolve => { next = resolve; }),
    return() {
      job.cancelled = true;
      next?.({value: undefined, done: true});
      return Promise.resolve({value: undefined, done: true});
    },
  };
}

type OriginJob = {value: number; finish(text: string): void};
export function ORIGIN(value: number): Promise<string> {
  const browser = globalThis as typeof globalThis & { originWork?: OriginJob[] };
  return new Promise(resolve => (browser.originWork ??= []).push({value, finish: resolve}));
}

export function COUNT_LABEL(count: number): string {
  called("countOnly");
  return "count " + count;
}
