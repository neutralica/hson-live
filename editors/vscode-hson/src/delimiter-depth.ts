import type { Construct } from "./appearance-constructs.js";
import type { DelimiterEvidence, EditingLayout, SourcePair, StructuralRange } from "./source-structure.js";

export type DelimiterDepth = Readonly<{
  role: SourcePair["role"];
  depth: number;
  evidence: DelimiterEvidence;
  unmatched: boolean;
}>;

export const HSON_DEPTH_COLOR_IDS = [
  "editorBracketHighlight.foreground1",
  "editorBracketHighlight.foreground2",
  "editorBracketHighlight.foreground3",
  "editorBracketHighlight.unexpectedBracket.foreground",
] as const;

type DelimiterEndpoint = DelimiterDepth & Readonly<{ range: StructuralRange }>;

export function depthColor(pair: DelimiterDepth): string {
  return HSON_DEPTH_COLOR_IDS[pair.unmatched ? 3 : (pair.depth - 1) % 3]!;
}

const depths = new WeakMap<EditingLayout, ReadonlyMap<number, DelimiterEndpoint>>();

/** Project shared physical pairs once per layout. Only a pair with both
 * endpoints can provide a containment interval for a different family. */
export function delimiterDepths(layout: EditingLayout): ReadonlyMap<number, DelimiterEndpoint> {
  const cached = depths.get(layout);
  if (cached) return cached;
  const result = new Map<number, DelimiterEndpoint>();
  const strength: Record<DelimiterEvidence, number> = {reader: 4, physical: 3, provisional: 2, expected: 1, unknown: 0};
  const pairs = [...layout.pairs].sort((a, b) =>
    (a.open ?? a.close)!.start - (b.open ?? b.close)!.start || strength[b.evidence] - strength[a.evidence]);
  const parents = new Map(layout.frames.map(frame => [frame.start, frame.parent]));
  const stack: {end: number; depth: number}[] = [];
  for (const {open, close, role, evidence, depth: scanDepth} of pairs) {
    const first = (open ?? close)!;
    while (stack.length && stack.at(-1)!.end <= first.start) stack.pop();
    const last = close && (role === "angle" && close.end - close.start === 2
      ? {start: close.end - 1, end: close.end} : close);
    if (open && result.has(open.start) || last && result.has(last.start)) continue;
    const parent = stack.at(-1);
    const nested = parent !== undefined && (last === undefined || last.end < parent.end);
    const frameParent = open === undefined ? undefined : parents.get(open.start);
    const frameDepth = frameParent === undefined ? 1 : (result.get(frameParent)?.depth ?? 0) + 1;
    const depth = Math.max(nested ? parent.depth + 1 : 1, scanDepth, frameDepth);
    const unmatched = open === undefined || close === undefined;
    if (open) result.set(open.start, {range: open, role, evidence, depth, unmatched});
    if (last) result.set(last.start, {range: last, role, evidence, depth, unmatched});
    if (open && last && (parent === undefined || nested)) stack.push({end: last.end, depth});
  }
  depths.set(layout, result);
  return result;
}

export function delimiterConstruct(role: SourcePair["role"], glyph: string): Construct | undefined {
  switch (role) {
    case "angle": return "structure.angle";
    case "array": return "structure.array";
    case "attachment": return "structure.attachment";
    case "arguments": return "structure.application";
    case "application": return glyph === "(" || glyph === ")" ? "structure.application" : "reference.braces";
    case "action": return "event.actionDelimiter";
    case "eventData": return "event.dataPunctuation";
    case "predicate": return "query.predicate";
    case "path": return "reference.pathDelimiters";
    case "reference": return "reference.braces";
  }
}
