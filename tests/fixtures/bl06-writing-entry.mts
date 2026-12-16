// The BL06-III functions use their original positional contracts. Test controls
// delay the count results so Chrome can exercise independent completion order.
function defer(name: string, text: string, value: number): Promise<number> {
  const state = globalThis as typeof globalThis & {
    writingWork?: Array<{name: string; text: string; finish(value?: number): void}>;
  };
  return new Promise(resolve => {
    (state.writingWork ??= []).push({name, text, finish: (result = value) => resolve(result)});
  });
}
export function COUNT_WORDS(text: string): Promise<number> {
  return defer("words", text, text.match(/\S+/gu)?.length ?? 0);
}
export function LINES(text: string): Promise<number> {
  return defer("lines", text, text ? text.split("\n").length : 0);
}
export function LABEL(words: number, rows: number): string {
  return words + (words === 1 ? " word" : " words") + " / " + rows + (rows === 1 ? " line" : " lines");
}
