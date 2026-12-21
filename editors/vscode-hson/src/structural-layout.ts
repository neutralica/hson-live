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

  constructor(readonly text: string, readonly hostMargin: string, source: EditingLayout) {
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
