import type { IGrammar } from "vscode-textmate";
import { editingLayout, type StructuralDocumentEvidence, type StructuralRange } from "./structural-editing.js";

export type HsonDelimiterDepth = Readonly<{
  range: StructuralRange;
  depth: number;
  unexpected: boolean;
}>;

/** Source delimiters only; implicit parser member nodes never advance depth. */
export function hson_delimiter_depths(_grammar: IGrammar, evidence: StructuralDocumentEvidence): readonly HsonDelimiterDepth[] {
  if (evidence.languageId === "markdown") return Object.freeze([]);
  const result: HsonDelimiterDepth[] = [];
  for (const region of evidence.regions) {
    if (region.parentRegion !== undefined) continue; // The parent owns the physical pairs.
    const local: HsonDelimiterDepth[] = [];
    for (const pair of editingLayout(evidence.text, region).pairs) {
      if (pair.role !== "angle" && pair.role !== "array") continue;
      const add = (range: StructuralRange, unexpected: boolean) => {
        local.push(Object.freeze({range, depth: pair.depth, unexpected}));
      };
      if (pair.open) add(pair.open, pair.close === undefined);
      if (pair.close) add(pair.close.end - pair.close.start === 1 ? pair.close
        : Object.freeze({start: pair.close.end - 1, end: pair.close.end}), pair.open === undefined);
    }
    for (const item of local.sort((a, b) => a.range.start - b.range.start)) result.push(item);
  }
  return Object.freeze(result);
}

/** Evidence is retained by the existing bounded document/version cache. */
export class HsonDelimiterDepthCache {
  private readonly entries = new WeakMap<StructuralDocumentEvidence, readonly HsonDelimiterDepth[]>();
  get(grammar: IGrammar, evidence: StructuralDocumentEvidence): readonly HsonDelimiterDepth[] {
    const cached = this.entries.get(evidence);
    if (cached !== undefined) return cached;
    const delimiters = hson_delimiter_depths(grammar, evidence);
    this.entries.set(evidence, delimiters);
    return delimiters;
  }
}

// Native defaults leave slots 4–6 transparent. Use the three visible standard
// slots rather than making delimiters disappear or resolving theme files ourselves.
export const HSON_DEPTH_COLOR_IDS = Object.freeze([
  "editorBracketHighlight.foreground1",
  "editorBracketHighlight.foreground2",
  "editorBracketHighlight.foreground3",
  "editorBracketHighlight.unexpectedBracket.foreground",
]);

/** Small theme-referenced decoration set, shared by the adapter and lifecycle tests. */
export class HsonDepthDecorationSet<Decoration extends { dispose(): void }> {
  private decorations: Decoration[] = [];
  constructor(private readonly create: (colorId: string) => Decoration) { this.refresh(); }

  refresh(): void {
    this.dispose();
    this.decorations = HSON_DEPTH_COLOR_IDS.map(this.create);
  }

  apply(set: (decoration: Decoration, ranges: readonly StructuralRange[]) => void,
    delimiters: readonly HsonDelimiterDepth[], enabled: boolean): void {
    const ranges: StructuralRange[][] = HSON_DEPTH_COLOR_IDS.map(() => []);
    if (enabled) for (const delimiter of delimiters) {
      ranges[delimiter.unexpected ? 3 : (delimiter.depth - 1) % 3].push(delimiter.range);
    }
    this.decorations.forEach((decoration, index) => set(decoration, ranges[index]));
  }

  dispose(): void {
    for (const decoration of this.decorations) decoration.dispose();
    this.decorations = [];
  }
}
