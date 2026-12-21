import type { DelimiterEvidence, EditingFrame, EditingLayout, StructuralRange } from "./source-structure.js";

export type StructuralIndentation = Readonly<{ insertSpaces: boolean; tabSize: number }>;

export function lineStart(text: string, offset: number): number {
  return offset === 0 ? 0 : text.lastIndexOf("\n", offset - 1) + 1;
}

type LayoutRole = "header" | "content" | "attachment" | "action" | "arguments" | "maintained" | "operand";

type LayoutFrame = Readonly<{
  source: Readonly<EditingFrame>;
  role: LayoutRole;
  openerLine: number;
  base: number;
  continuation: number;
  returnTo: number;
  confidence: DelimiterEvidence;
  authoredCloser: boolean;
}>;

export type CloserGroup = Readonly<{
  members: readonly LayoutFrame[];
  range: StructuralRange;
  returnTo: number;
  authoredCloser: boolean;
}>;

export function indentationUnit(options: StructuralIndentation): string {
  return options.insertSpaces ? " ".repeat(Math.max(1, options.tabSize)) : "\t";
}

/** Columns relative to the host margin. The frames come from the revision's
 * source description, including its provisional and expected positions. */
export class StructuralLayout {
  private readonly frames: LayoutFrame[] = [];
  private readonly openings = new Map<number, LayoutFrame>();
  private readonly closes = new Map<number, LayoutFrame>();
  private readonly closeEnds = new Map<number, number>();
  private readonly unownedCloses = new Set<number>();
  private readonly whitespace = new Map<number, number>();
  private formattingRuns?: readonly Readonly<CloserGroup & {followingLines?: CloserGroup}>[];

  constructor(readonly text: string, readonly hostMargin: string, source: EditingLayout) {
    for (const span of source.trivia) {
      if (span.kind === "whitespace") this.whitespace.set(span.start, span.end);
    }
    for (const pair of source.pairs) {
      if (pair.open === undefined && pair.close !== undefined) this.unownedCloses.add(pair.close.start);
    }
    let openerLine = lineStart(text, source.frames[0]?.start ?? 0);
    let newline = text.indexOf("\n", openerLine);
    for (const frame of source.frames) {
      while (newline !== -1 && newline < frame.start) {
        openerLine = newline + 1;
        newline = text.indexOf("\n", openerLine);
      }
      const parent = frame.parent === undefined ? undefined : this.openings.get(frame.parent);
      const sameLine = parent?.openerLine === openerLine;
      const role: LayoutRole = frame.role === "application" ? "maintained"
        : frame.role === "attachment" || frame.role === "action" || frame.role === "arguments" ? frame.role
        : frame.opener === "<" ? "header" : "operand";
      let base = parent === undefined ? 0 : this.continuationAt(parent, frame.start);
      if (parent !== undefined && (role === "maintained" && sameLine || role === "arguments" && parent.role === "action")) {
        base = parent.base;
      }
      const placed: LayoutFrame = {
        source: frame,
        role,
        openerLine,
        base,
        continuation: base + 1,
        returnTo: role === "attachment" ? parent?.base ?? base : base,
        confidence: frame.closeEvidence ?? (frame.interrupted || frame.recoveredOpen
          || source.elementHeaders.get(frame.start)?.interrupted ? "unknown" : "expected"),
        authoredCloser: frame.authoredCloser === true,
      };
      this.frames.push(placed);
      this.openings.set(frame.start, placed);
      if (frame.end !== undefined && frame.closer !== undefined) {
        this.closes.set(frame.end, placed);
        this.closeEnds.set(frame.end + frame.closer.length, frame.end);
      }
    }
  }

  indentation(level: number, options: StructuralIndentation): string {
    return this.hostMargin + indentationUnit(options).repeat(level);
  }

  frame(open: number): LayoutFrame | undefined {
    return this.openings.get(open);
  }

  enclosing(offset: number): LayoutFrame | undefined {
    let low = 0, high = this.frames.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (this.frames[mid]!.source.start < offset) low = mid + 1;
      else high = mid;
    }
    let frame: LayoutFrame | undefined = this.frames[low - 1];
    while (frame !== undefined && frame.source.end !== undefined && frame.source.end < offset) {
      const parent: number | undefined = frame.source.parent;
      frame = parent === undefined ? undefined : this.openings.get(parent);
    }
    return frame;
  }

  position(offset: number): Readonly<{ level: number; role?: LayoutRole }> {
    const frame = this.enclosing(offset);
    if (frame === undefined) return { level: 0 };
    const contentStart = frame.source.contentStart;
    return { level: this.continuationAt(frame, offset), role: frame.role === "header" && contentStart !== undefined && offset >= contentStart
      ? "content" : frame.role };
  }

  private continuationAt(frame: LayoutFrame, offset: number): number {
    const alternative = frame.source.alternativeStart;
    return frame.continuation + Number(frame.role === "maintained" && alternative !== undefined && offset >= alternative + 2);
  }

  /** A horizontal run is eligible only on a single structural owner chain. */
  closerGroup(at: number): CloserGroup | undefined {
    const first = this.closes.get(at);
    if (first === undefined) return undefined;
    let start = at;
    let inner = first;
    for (;;) {
      let before = start;
      while (this.text[before - 1] === " " || this.text[before - 1] === "\t") before--;
      const previous = this.closeEnds.get(before);
      if (previous === undefined) break;
      const child = this.closes.get(previous)!;
      if (child.source.parent !== inner.source.start) break;
      start = previous;
      inner = child;
    }
    const members = [inner];
    let last = inner;
    let end = start + inner.source.closer!.length;
    for (;;) {
      let next = end;
      while (this.text[next] === " " || this.text[next] === "\t") next++;
      const parent = this.closes.get(next);
      if (parent === undefined || last.source.parent !== parent.source.start) break;
      members.push(parent);
      last = parent;
      end = next + parent.source.closer!.length;
    }
    return { members, range: { start, end }, returnTo: last.returnTo,
      authoredCloser: members.every(member => member.authoredCloser) };
  }

  /** A new close can extend the immediately preceding proven owner chain. */
  extendingCloserGroup(at: number, parent: LayoutFrame): CloserGroup | undefined {
    let before = at;
    while (this.text[before - 1] === " " || this.text[before - 1] === "\t") before--;
    if (this.text[before - 1] === "\n") {
      before -= this.text[before - 2] === "\r" ? 2 : 1;
      while (this.text[before - 1] === " " || this.text[before - 1] === "\t") before--;
    }
    const last = this.closeEnds.get(before);
    if (last === undefined) return undefined;
    const group = this.closerGroup(last);
    if (!group?.authoredCloser || group.range.end !== before
      || group.members.at(-1)?.source.parent !== parent.source.start) return undefined;
    if (!/^[ \t]*$/.test(this.text.slice(lineStart(this.text, group.range.start), group.range.start))) return undefined;
    return group;
  }

  /** Formatting may cross one reader-visible line break at a time. A blank
   * line, comment or opaque host slot ends the run. Editing commands keep
   * using closerGroup, which only sees the current horizontal run. */
  formattingCloserRuns(): NonNullable<StructuralLayout["formattingRuns"]> {
    if (this.formattingRuns !== undefined) return this.formattingRuns;
    const runs: Array<Readonly<CloserGroup & {followingLines?: CloserGroup}>> = [];
    let consumed = -1;
    for (const [start, first] of [...this.closes].sort(([left], [right]) => left - right)) {
      if (start < consumed || !first.authoredCloser) continue;
      const members = [first];
      let last = first;
      let end = start + first.source.closer!.length;
      let following = -1;
      for (;;) {
        const next = this.whitespace.get(end) ?? end;
        const parent = this.closes.get(next);
        const gap = this.text.slice(end, next);
        if (parent === undefined || !parent.authoredCloser || last.source.parent !== parent.source.start
          || !/^[ \t]*(?:(?:\r\n|\n)[ \t]*)?$/.test(gap)) break;
        if (following === -1 && gap.includes("\n")) following = members.length;
        members.push(parent);
        last = parent;
        end = next + parent.source.closer!.length;
      }
      if (members.length < 2) continue;
      consumed = end;
      const followingLines = following < 0 || following === members.length - 1 ? undefined
        : {members: members.slice(following), range: {start: members[following]!.source.end!, end},
          returnTo: last.returnTo, authoredCloser: true};
      runs.push({members, range: {start, end}, returnTo: last.returnTo, authoredCloser: true, followingLines});
    }
    return this.formattingRuns = Object.freeze(runs);
  }

  /** A scanner-proven multiline object places its first member below the
   * opener and gives a single closing delimiter its own return line. */
  multilineObject(open: number, firstMember: number) {
    const frame = this.openings.get(open);
    const close = frame?.source.end;
    if (frame === undefined || !frame.authoredCloser || close === undefined || frame.openerLine === lineStart(this.text, close)) return;
    return {close, firstMemberInline: lineStart(this.text, firstMember) === frame.openerLine,
      continuation: frame.continuation, returnTo: frame.returnTo};
  }

  lineLevel(content: number): number | undefined {
    const group = this.closerGroup(content);
    if (group !== undefined) return group.authoredCloser ? group.returnTo : undefined;
    const frame = this.enclosing(content);
    if (this.unownedCloses.has(content) || frame?.source.end === content
      || this.text[content] === "}" || this.text[content] === ")") return undefined;
    return this.position(content).level;
  }
}

const layouts = new WeakMap<EditingLayout, Map<string, StructuralLayout>>();

export function structuralLayout(text: string, margin: string, source: EditingLayout): StructuralLayout {
  let margins = layouts.get(source);
  if (margins === undefined) {
    margins = new Map();
    layouts.set(source, margins);
  }
  let layout = margins.get(margin);
  if (layout === undefined) {
    layout = new StructuralLayout(text, margin, source);
    margins.set(margin, layout);
  }
  return layout;
}
