import { recognize_hson_declaration } from "../../../src/internal/hson-declarative.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { hson_next_non_trivia, observe_authored_event, starts_executable_application } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { hson_identifier_end } from "../../../src/core/hson-name.js";
import { raw_hson_template_literal } from "../../../src/internal/trusted-schema-diagnostics/interpolation-source.js";
import { is_hson_bare_name_char, is_hson_identifier } from "../../../src/core/hson-name.js";
import { maintained_path_start, maintained_reference_address, scan_maintained_reference } from "../../../src/internal/maintained-reference.js";
import { tokenize_authored_document_library, tokenize_maintained_choice } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { PART_DECLARATION, is_part_maintained_operand, is_part_maintained_attribute, is_part_receiving_attribute, part_argument_name, part_placeholder_placement_issue, scan_part_reference } from "../../../src/internal/part-placeholder.js";
import type { HsonEditorMode } from "../../../src/api/transform/parsers/tokenize-hson.js";

export type StructuralRange = Readonly<{start: number; end: number}>;
export type SourceRegionInput = Readonly<{
  bodyRange: StructuralRange;
  protectedRanges: readonly StructuralRange[];
  authoringKind?: HsonEditorMode | "query";
  authoredDocument?: boolean;
  mixedOrdinary?: boolean;
  event?: object;
}>;

export type EditingCloser = ">" | "/>" | "]" | "»" | "}" | ")";
export type EditingFrame = { start: number; opener: "<" | "[" | "«" | "{" | "("; end?: number; closer?: EditingCloser;
  attributeSyntax?: true; tag?: string; partDefinition?: true;
  role?: "attachment" | "application" | "arguments" | "action" | "eventData";
  owner?: number; parent?: number; depth?: number; content?: true;
  nameRange?: StructuralRange; alternativeStart?: number };
export type EditingReference = Readonly<{
  start: number; end: number; addressStart: number; addressEnd: number; pathStart: number;
  openEnd?: number; pathOpenEnd?: number; pathClose?: number; pathCloseEnd?: number; closingStart?: number; alternativeStart?: number;
}>;
export type SourcePair = Readonly<{
  open?: StructuralRange; close?: StructuralRange;
  role: "angle" | "array" | "brace" | "attachment" | "application" | "arguments" | "action" | "eventData" | "path" | "reference";
  owner: number; depth: number;
}>;
export type SourceEvent = Readonly<{
  range: StructuralRange; attachment?: number; scope: number;
  complete: boolean;
  confidence: "framed" | "prefix";
  literal: ReturnType<typeof raw_hson_template_literal>;
  observation: ReturnType<typeof observe_authored_event>;
}>;
type LocalReference = Readonly<StructuralRange & {
  quoted?: true;
  segments: readonly Readonly<StructuralRange & {role: string}>[];
}>;
type LexicalToken = Readonly<StructuralRange & {kind: "word" | "quoted" | "reference" | "punctuation"}>;
export type EditingLayout = Readonly<{ frames: readonly Readonly<EditingFrame>[];
  protectedRanges: readonly Readonly<StructuralRange & {openEnd?: true}>[];
  references: readonly EditingReference[]; maintainedSigils: ReadonlySet<number>;
  localReferences: readonly LocalReference[]; events: readonly SourceEvent[]; pairs: readonly SourcePair[];
  eventDataOperands: ReadonlyMap<number, string>;
  eventDataInsertionRanges: readonly StructuralRange[];
  tokens: readonly LexicalToken[];
  trivia: readonly Readonly<StructuralRange & {kind: "whitespace" | "comment"}>[];
  checkpoints: readonly Readonly<{offset: number; expected: "operand" | "argument" | "closer"; owner: number}>[];
}>;

/** The editor can recognize a path opener or closer before its keys are valid. */
function editingReference(text: string, start: number, limit: number): EditingReference {
  limit = Math.min(limit, start + 8192);
  const address = maintained_reference_address(text, start, limit);
  const addressEnd = address?.end ?? start + 2;
  const pathStart = maintained_path_start(text, addressEnd, limit);
  const reference = scan_maintained_reference(text, start, limit);
  if (reference !== undefined) {
    const addressStart = maintained_path_start(text, start + 2, addressEnd);
    let pathCloseEnd = reference.end - 1;
    while (pathCloseEnd > pathStart && /[ \t\r\n]/.test(text[pathCloseEnd - 1]!)) pathCloseEnd--;
    return { start, end: reference.end, addressStart, addressEnd, pathStart,
      ...(text[pathStart] === "«" ? { pathOpenEnd: pathStart + 1, pathClose: pathCloseEnd - 1, pathCloseEnd } : {}),
      closingStart: reference.end - 1 };
  }
  const opener = text[pathStart];
  let end = addressEnd, pathClose: number | undefined;
  if (opener === "«" || opener === "[") {
    const closer = opener === "«" ? "»" : "]";
    let quoted = false;
    end = pathStart + 1;
    while (end < limit) {
      const char = text[end]!;
      if (quoted && char === "\\") { end = Math.min(end + 2, limit); continue; }
      if (char === '"') quoted = !quoted;
      if (!quoted && char === closer) { pathClose = end++; break; }
      if (!quoted && /[<>{}\r\n]/.test(char)) break;
      end++;
    }
  }
  const closingStart = text[end] === "}" && end < limit ? end++ : undefined;
  return { start, end, addressStart: start + 2, addressEnd, pathStart,
    ...(closingStart === undefined ? {} : { closingStart }),
    ...(opener !== "«" ? {} : { pathOpenEnd: pathStart + 1 }),
    ...(pathClose === undefined ? {} : { pathClose }),
    ...(opener !== "«" || pathClose === undefined ? {} : { pathCloseEnd: pathClose + 1 }) };
}

/** Project each branch as it is recognized, even if a later operand fails. */
function editingReferences(text: string, start: number, limit: number): readonly EditingReference[] {
  const direct = editingReference(text, start, limit);
  if (direct.closingStart !== undefined) return [direct];
  const branches = new Map<number, EditingReference>();
  try {
    tokenize_maintained_choice(text.slice(start, limit), 0, (role, branch, offset) => {
      const at = start + offset;
      if (role === "open") {
        branches.set(branch, branch === 0 ? direct : editingReference(text, at, limit));
        return;
      }
      const reference = branches.get(branch)!;
      branches.set(branch, role === "operator"
        ? {...reference, end: Math.max(reference.end, at + 2), alternativeStart: at}
        : {...reference, end: at + 1, closingStart: at});
    });
  } catch { /* Branches observed before failure still belong to this operand. */ }
  return [...branches.values()];
}

export { hson_next_non_trivia as afterEditingTrivia };

function precedingAttribute(text: string, lower: number, offset: number, comments: ReadonlyMap<number, number>): string | undefined {
  const beforeTrivia = (end: number) => {
    while (end > lower) {
      const comment = comments.get(end);
      if (comment !== undefined) end = comment;
      else if (/[ \t\r\n]/.test(text[end - 1]!)) end--;
      else break;
    }
    return end;
  };
  let cursor = beforeTrivia(offset);
  if (text[--cursor] !== "=") return undefined;
  cursor = beforeTrivia(cursor);
  const end = cursor;
  while (cursor > lower && is_hson_bare_name_char(text[cursor - 1]!)) cursor--;
  return cursor < end ? text.slice(cursor, end) : undefined;
}

function documentReferencePosition(text: string, offset: number, frames: readonly EditingFrame[],
  comments: ReadonlyMap<number, number>, quoted: boolean): boolean {
  const parent = frames.at(-1);
  if (parent?.opener !== "<") return false;
  const tag = parent.tag;
  if (tag === undefined) return false;
  const name = precedingAttribute(text, parent.start + 1, offset, comments);
  if (!quoted) return name !== undefined && (is_part_maintained_operand(tag, name)
    || frames[0]?.partDefinition === true && is_part_maintained_attribute(tag, name));
  const contentTags = frames.slice(0, name === undefined ? frames.length : -1).flatMap(frame => frame.tag === undefined ? [] : [frame.tag]);
  const part = frames[0]?.partDefinition === true;
  if (name === undefined) return part && part_placeholder_placement_issue(contentTags) === undefined;
  const argument = tag.toLowerCase() === "hson-part" ? part_argument_name(name) : undefined;
  return (part || argument?.kind === "str") && argument?.kind !== "data" && argument?.kind !== "doc" && argument?.kind !== "num"
    && !is_part_receiving_attribute(tag, name) && part_placeholder_placement_issue(contentTags, { name, value: "" }, tag) === undefined;
}

/** Decode a single literal fragment and keep its authored UTF-16 positions.
 * In particular, an escaped sigil never opens an authored interpolation. */
function quotedEditingReferences(text: string, from: number, to: number, references: EditingReference[],
  locals: LocalReference[], sigils: Set<number>): void {
  const raw = text.slice(from, to);
  if (!/[?^%]/.test(raw)) return;
  const boundaries = [from];
  let decoded = "";
  for (let at = 0; at < raw.length;) {
    const start = at;
    if (raw[at] === "\\") {
      at += raw[at + 1] === "u" ? 6 : 2;
      try { decoded += JSON.parse('"' + raw.slice(start, at) + '"'); }
      catch { decoded += "\u0000"; }
    } else decoded += raw[at++];
    boundaries.push(from + Math.min(at, raw.length));
  }
  for (let at = 0; at < decoded.length; at++) {
    if (decoded[at] === "%" || decoded[at] === "^") {
      if (text[boundaries[at]!] !== decoded[at] || decoded[at + 1] !== "{") continue;
      const segments: Array<LocalReference["segments"][number]> = [];
      const match = scan_part_reference(decoded, at, true, (role, start, end) =>
        segments.push({role, start: boundaries[start]!, end: boundaries[end]!}));
      if (match !== undefined) {
        locals.push({start: boundaries[at]!, end: boundaries[match.end]!, segments, quoted: true});
        at = match.end - 1;
      }
      continue;
    }
    if (decoded[at] !== "?") continue;
    const start = boundaries[at]!;
    if (text[start] !== "?") continue;
    sigils.add(start);
    if (decoded[at + 1] !== "{") continue;
    const decodedReferences = editingReferences(decoded, at, decoded.length);
    for (const reference of decodedReferences) {
      const start = boundaries[reference.start]!;
      if (text[start] !== "?") continue;
      sigils.add(start);
      references.push({ start, end: boundaries[reference.end]!, openEnd: boundaries[reference.start + 2]!, addressStart: boundaries[reference.addressStart]!,
        addressEnd: boundaries[reference.addressEnd]!, pathStart: boundaries[reference.pathStart]!,
        ...(reference.pathClose === undefined ? {} : { pathClose: boundaries[reference.pathClose]! }),
        ...(reference.pathOpenEnd === undefined ? {} : { pathOpenEnd: boundaries[reference.pathOpenEnd]! }),
        ...(reference.pathCloseEnd === undefined ? {} : { pathCloseEnd: boundaries[reference.pathCloseEnd]! }),
        ...(reference.closingStart === undefined ? {} : { closingStart: boundaries[reference.closingStart]! }),
        ...(reference.alternativeStart === undefined ? {} : { alternativeStart: boundaries[reference.alternativeStart]! }) });
    }
    at = Math.max(...decodedReferences.map(reference => reference.end)) - 1;
  }
}

/** Only delimiters and opaque lexical spans matter to a typing gesture. */
export function scan_source_structure(text: string, region: SourceRegionInput,
  literalFor = (range: StructuralRange) => raw_hson_template_literal(text, range)): EditingLayout {
  const frames: EditingFrame[] = [];
  const stack: EditingFrame[] = [];
  const protectedRanges: Array<EditingLayout["protectedRanges"][number]> = [];
  const references: EditingReference[] = [];
  const maintainedSigils = new Set<number>();
  const comments = new Map<number, number>();
  const trivia: Array<EditingLayout["trivia"][number]> = [];
  const tokens: LexicalToken[] = [];
  const token = (start: number, end: number, kind: LexicalToken["kind"]) => {
    if (start === end) return;
    const previous = tokens.at(-1);
    if (kind === "word" && previous?.kind === kind && previous.end === start) {
      tokens[tokens.length - 1] = {start: previous.start, end, kind};
    } else tokens.push({start, end, kind});
  };
  const checkpoints: Array<EditingLayout["checkpoints"][number]> = [];
  const localReferences: LocalReference[] = [];
  const unmatched: SourcePair[] = [];
  const eventFrames: Array<{frame: EditingFrame; attachment?: EditingFrame; observation: ReturnType<typeof observe_authored_event>}> = [];
  const eventDataOperands = new Map<number, string>();
  const eventDataInsertionRanges: StructuralRange[] = [];
  let attachmentEnd: number | undefined;
  const partRoots = new Set<number>();
  let structuralDepth = 0;
  const document = region.authoredDocument || region.mixedOrdinary;
  const scope = () => {
    for (let index = stack.length - 1; index >= 0; index--) {
      const frame = stack[index]!;
      if (frame.tag === AUTHORED_EVENT_TAG) return frame.start;
    }
    return stack[0]?.start ?? region.bodyRange.start;
  };
  const quotedFragments: { quote: number; start: number; end: number; frames: readonly EditingFrame[] }[] = [];
  const end = region.bodyRange.end;
  let holeIndex = 0;
  for (let offset = region.bodyRange.start; offset < end;) {
    const hole = region.protectedRanges[holeIndex];
    if (hole?.start === offset) {
      protectedRanges.push(hole);
      holeIndex++;
      offset = hole.end;
      continue;
    }
    const char = text[offset];
    const next = text[offset + 1];
    const limit = Math.min(end, hole?.start ?? end);
    if (char !== undefined && /[ \t\r\n]/.test(char)) {
      const start = offset++;
      while (offset < limit && /[ \t\r\n]/.test(text[offset]!)) offset++;
      trivia.push({start, end: offset, kind: "whitespace"});
      continue;
    }
    if (char === "\\") {
      token(offset, Math.min(offset + 2, limit), "word");
      offset = Math.min(offset + 2, limit);
      continue;
    }
    if (char === '"' || char === "'" || char === "/" && next === "/") {
      const start = offset;
      const comment = char === "/";
      let closed = false;
      offset += comment ? 2 : 1;
      const quoteFrames = char === '"' && (region.authoredDocument || region.mixedOrdinary) ? [...stack] : undefined;
      let fragment = offset;
      let fragmentToken = start;
      const recordQuoteOrComment = (finish: number) => {
        if (comment) {
          if (fragmentToken < finish) trivia.push({start: fragmentToken, end: finish, kind: "comment"});
        } else token(fragmentToken, finish, "quoted");
      };
      const recordFragment = (finish: number) => {
        if (quoteFrames !== undefined && /[?^%]/.test(text.slice(fragment, finish))) {
          quotedFragments.push({ quote: start, start: fragment, end: finish, frames: quoteFrames });
        }
      };
      // A host interpolation is opaque even when it occurs inside a Hson string.
      while (offset < end) {
        const substitution = region.protectedRanges[holeIndex];
        if (substitution?.start === offset) {
          recordFragment(offset);
          recordQuoteOrComment(offset);
          holeIndex++;
          offset = fragment = fragmentToken = substitution.end;
          continue;
        }
        const current = text[offset];
        if (comment && (current === "\r" || current === "\n")) break;
        if (!comment && current === char) { offset++; closed = true; break; }
        if (!comment && current === "\\" && offset + 1 < Math.min(end, substitution?.start ?? end)) offset++;
        offset++;
      }
      recordFragment(offset - (closed ? 1 : 0));
      recordQuoteOrComment(offset);
      if (comment) comments.set(offset, start);
      protectedRanges.push({ start, end: offset, ...(!closed ? {openEnd: true} : {}) });
      continue;
    }
    const parent = stack.at(-1);
    const inApplication = stack.some(frame => frame.role === "application" || frame.role === "action");
    const maintained = char === "?" && (region.authoringKind === "query" || inApplication
      || document && documentReferencePosition(text, offset, stack, comments, false));
    let application = false;
    if (maintained) {
      maintainedSigils.add(offset);
      if (next === "{" && offset + 1 < limit) {
        application = starts_executable_application(text, offset);
        if (!application) {
          const qualified = editingReferences(text, offset, limit);
          for (const reference of qualified) {
            references.push(reference);
            maintainedSigils.add(reference.start);
            if (reference.alternativeStart !== undefined) checkpoints.push({
              offset: reference.alternativeStart + 2, expected: "operand", owner: reference.start,
            });
          }
          offset = Math.max(...qualified.map(reference => reference.end));
          token(qualified[0]!.start, offset, "reference");
          protectedRanges.push({ start: qualified[0]!.start, end: offset });
          continue;
        }
      }
    }
    if ((char === "%" || char === "^") && next === "{") {
      const segments: Array<LocalReference["segments"][number]> = [];
      const reference = scan_part_reference(limit === text.length ? text : text.slice(0, limit), offset, true,
        (role, start, end) => segments.push({ role, start, end }));
      if (reference !== undefined) {
        if (segments.length > 0) localReferences.push({ start: offset, end: reference.end, segments });
        const start = offset;
        offset = reference.end;
        token(start, offset, "reference");
        protectedRanges.push({ start, end: offset, ...(text[offset - 1] === "}" ? {} : {openEnd: true}) });
        continue;
      }
    }
    if (char === "O" && parent?.role === "application" && text.startsWith("OR", offset)
      && /[ \t\r\n}]/.test(text[offset + 2] ?? "}")) {
      parent.alternativeStart = offset;
      checkpoints.push({offset: offset + 2, expected: "operand", owner: parent.start});
      token(offset, offset + 2, "word");
      offset += 2;
      continue;
    }
    if (char === "=" && parent?.opener === "<") {
      parent.attributeSyntax = true;
      checkpoints.push({ offset: offset + 1, expected: "operand", owner: parent.start });
    }
    const attachmentName = char === "{" && document && parent?.opener === "<" && !parent.content
      ? precedingAttribute(text, parent.start + 1, offset, comments) : undefined;
    const attachment = attachmentName !== undefined && attachmentName.startsWith("event:")
      && is_hson_identifier(attachmentName.slice("event:".length))
      && text[hson_next_non_trivia(text, offset + 1, limit)] === "<";
    const eventContext = eventFrames.at(-1)?.frame;
    const actionStart = char === "{" && (region.event !== undefined || eventContext !== undefined && eventContext.end === undefined)
      && /^(?:local|host):/.test(text.slice(hson_next_non_trivia(text, offset + 1, limit), offset + 30));
    if (application) {
      const keyStart = hson_next_non_trivia(text, offset + 2, limit) + "local:".length;
      const keyEnd = hson_identifier_end(text, keyStart, limit);
      const frame: EditingFrame = { start: offset + 1, opener: "{", role: "application", owner: scope(), parent: parent?.start,
        nameRange: keyEnd > keyStart ? {start: keyStart, end: keyEnd} : undefined };
      stack.push(frame);
      frames.push(frame);
      token(offset, Math.max(offset + 2, keyEnd), "reference");
      offset = Math.max(offset + 2, keyEnd);
      continue;
    }
    if (document && stack.length === 1 && parent?.tag !== undefined && !parent.content
      && char === "h" && text.startsWith(PART_DECLARATION, offset)) {
      const previous = tokens.at(-1);
      const after = offset + PART_DECLARATION.length;
      // Quoted names and completed header values supply their own token boundary.
      const headerBoundary = previous?.kind === "quoted" && previous.end === offset
        || attachmentEnd === offset || /[ \t\r\n]/.test(text[offset - 1] ?? "");
      if (headerBoundary && !is_hson_bare_name_char(text[after] ?? "")
        && precedingAttribute(text, parent.start + 1, offset, comments) === undefined
        && text[hson_next_non_trivia(text, after, limit)] !== "=") {
        parent.partDefinition = true;
        partRoots.add(parent.start);
      }
    }
    const eventData = char === "{" && eventContext === parent && eventDataOperands.has(offset);
    if (char === "<" || char === "[" || char === "«" || char === "(" && inApplication
      || char === "{" && (attachment || actionStart || region.authoringKind === "query" || eventData)) {
      const role = eventData ? "eventData" : attachment ? "attachment" : actionStart ? "action" : char === "(" ? "arguments" : undefined;
      const structural = char === "<" || char === "[" || char === "«";
      const frame: EditingFrame = { start: offset, opener: char, role, owner: eventData ? offset : scope(), parent: parent?.start,
        depth: structural ? ++structuralDepth : structuralDepth };
      if (char === "<") {
        const source = text.slice(offset, limit);
        const head = recognize_hson_declaration(source);
        if (head.name && head.nameRange) {
          frame.tag = head.name;
          frame.nameRange = {start: offset + head.nameRange.start, end: offset + head.nameRange.end};
        }
        if (head.kind === "recognized" && head.domain === AUTHORED_EVENT_TAG
          && (parent?.role === "attachment" || region.event && !parent)) {
          // Observe the actual Event before matching braces. The reader stops at
          // its own close, a local failure, or the next protected host interval.
          const observation = observe_authored_event(source, undefined, undefined, true);
          for (const site of observation.dataOperandSites) {
            eventDataOperands.set(offset + site.offset, site.qualifier);
            if (site.qualifier === "data") {
              eventDataInsertionRanges.push(Object.freeze({start: offset + site.gapStart, end: offset + site.offset}));
            }
          }
          eventFrames.push({frame, attachment: parent?.role === "attachment" ? parent : undefined, observation});
          frame.owner = frame.start;
        }
        if (parent?.opener === "<") parent.content = true;
      }
      stack.push(frame);
      frames.push(frame);
      if (role === "arguments") checkpoints.push({offset: offset + 1, expected: "argument", owner: frame.owner!});
    }
    const closer: EditingCloser | undefined = char === "/" && next === ">" ? "/>"
      : char === ">" || char === "]" || char === "»" || char === "}" || char === ")" ? char : undefined;
    if (closer !== undefined) {
      const matches = (frame: EditingFrame) => closer === ">" || closer === "/>" ? frame.opener === "<"
        : closer === "}" ? frame.opener === "{" : closer === ")" ? frame.opener === "("
        : closer === "]" ? frame.opener === "[" : frame.opener === "«";
      let owner = stack.length - 1;
      while (owner >= 0 && !matches(stack[owner]!)) owner--;
      const crossedArray = owner >= 0 && closer.endsWith(">") && stack.slice(owner + 1)
        .some(frame => frame.opener === "[" || frame.opener === "«");
      if (owner >= 0 && !crossedArray) {
        const ended = stack.splice(owner);
        ended[0]!.closer = closer;
        if (ended[0]!.role === "attachment") attachmentEnd = offset + closer.length;
        for (const frame of ended) {
          frame.end = offset;
          if (frame.opener === "<" || frame.opener === "[" || frame.opener === "«") structuralDepth--;
        }
      } else if (closer !== "}" && closer !== ")") unmatched.push({
        close: {start: offset, end: offset + closer.length}, role: closer.endsWith(">") ? "angle" : "array",
        depth: structuralDepth, owner: scope(),
      });
      token(offset, offset + closer.length, "punctuation");
      offset += closer.length;
    } else {
      token(offset, offset + 1, char !== undefined && "<[«{(=".includes(char) ? "punctuation" : "word");
      offset++;
    }
  }
  // A Part flag can appear after the attribute that contains the reference.
  for (const fragment of quotedFragments) {
    if (documentReferencePosition(text, fragment.quote, fragment.frames, comments, true)) {
      quotedEditingReferences(text, fragment.start, fragment.end, references, localReferences, maintainedSigils);
    }
  }
  references.sort((a, b) => a.start - b.start);
  const events: SourceEvent[] = [];
  for (const {frame, attachment, observation} of eventFrames) {
    if (attachment !== undefined && !partRoots.has(attachment.parent!)) continue;
    const start = frame.start;
    const endOfFrame = frame.end === undefined ? end : frame.end + (frame.closer?.length ?? 0);
    const hole = region.protectedRanges.find(range => start < range.start && range.start < endOfFrame);
    const range = {start, end: hole?.start ?? endOfFrame};
    const literal = literalFor(range);
    events.push(Object.freeze({range: Object.freeze(range), attachment: attachment?.start,
      scope: attachment?.parent ?? start, complete: hole === undefined && frame.closer === ">",
      confidence: hole === undefined && frame.closer === ">" ? "framed" : "prefix", literal, observation}));
  }
  const pairRange = (start: number, length = 1) => ({start, end: start + length});
  const pairs: SourcePair[] = [...unmatched];
  for (const frame of frames) {
    pairs.push({ open: pairRange(frame.start), close: frame.closer === undefined ? undefined : pairRange(frame.end!, frame.closer.length),
      owner: frame.owner!, depth: frame.depth ?? 0,
      role: frame.role ?? (frame.opener === "<" ? "angle" : frame.opener === "{" ? "brace" : "array") });
    if (frame.closer === undefined) checkpoints.push({offset: frame.end ?? end, expected: "closer", owner: frame.start});
  }
  for (const reference of references) {
    pairs.push({open: {start: reference.start + 1, end: reference.openEnd ?? reference.start + 2},
      close: reference.closingStart === undefined ? undefined : {start: reference.closingStart, end: reference.end},
      role: "reference", owner: reference.start, depth: 0});
    if (reference.pathOpenEnd !== undefined) pairs.push({
      open: {start: reference.pathStart, end: reference.pathOpenEnd},
      close: reference.pathCloseEnd === undefined ? undefined : {start: reference.pathClose!, end: reference.pathCloseEnd},
      role: "path", owner: reference.start, depth: 0,
    });
  }
  localReferences.sort((a, b) => a.start - b.start);
  for (const reference of localReferences) {
    const open = reference.segments[1], close = reference.segments.at(-1);
    if (open === undefined || open.role !== "punctuation") continue;
    pairs.push({open: {start: open.start, end: open.end}, close: close?.role === "close" ? {start: close.start, end: close.end} : undefined,
      role: "reference", owner: reference.start, depth: 0});
  }
  return Object.freeze({ frames: Object.freeze(frames.map(frame => Object.freeze({...frame, nameRange: frame.nameRange && Object.freeze(frame.nameRange)}))),
    protectedRanges: Object.freeze(protectedRanges.map(range => Object.freeze(range))),
    references: Object.freeze(references.map(reference => Object.freeze(reference))), maintainedSigils,
    localReferences: Object.freeze(localReferences.map(reference => Object.freeze({...reference,
      segments: Object.freeze(reference.segments.map(segment => Object.freeze(segment)))}))),
    events: Object.freeze(events), pairs: Object.freeze(pairs.map(pair => Object.freeze({...pair,
      open: pair.open && Object.freeze(pair.open), close: pair.close && Object.freeze(pair.close)}))),
    eventDataOperands, eventDataInsertionRanges: Object.freeze(eventDataInsertionRanges),
    tokens: Object.freeze(tokens.map(span => Object.freeze(span))),
    trivia: Object.freeze(trivia.map(span => Object.freeze(span))),
    checkpoints: Object.freeze(checkpoints.map(checkpoint => Object.freeze(checkpoint))) });
}

export type DocumentHeaderName = Readonly<{
  name: string;
  start: number;
  value?: string;
  definition: boolean;
  connector: boolean;
  governed: boolean;
}>;

export function observe_document_header_names(body: string, origin: number, structure: EditingLayout): readonly DocumentHeaderName[] {
  const frames = new Map(structure.frames.filter(frame => frame.opener === "<").map(frame => [frame.start, frame]));
  const names = new Map<number, DocumentHeaderName>();
  let owner: Pick<DocumentHeaderName, "definition" | "connector" | "governed"> | undefined;
  let previousHeader = -1, observed = 0;
  const record = (name: string, start: number, value?: string) => {
    if (owner !== undefined) names.set(start, Object.freeze({name, start, value, ...owner}));
  };
  try {
    tokenize_authored_document_library(body, {
      recordToken() {},
      recordAttribute() {},
      pendingAttributeValue: record,
      elementHeader(tag, range, attributes) {
        if (previousHeader !== range.start) {
          observed = 0;
          previousHeader = range.start;
          const frame = frames.get(origin + range.start);
          const definition = frame?.partDefinition === true;
          const governed = definition || frame?.owner !== undefined && frames.get(frame.owner)?.partDefinition === true;
          owner = {definition, governed, connector: tag.toLowerCase() === "hson-part"};
        }
        for (const attribute of attributes.slice(observed)) record(attribute.name, attribute.start.index, attribute.value?.text);
        observed = attributes.length;
      },
    }, {slots: [], substitutions: []}, () => {});
  } catch { /* Preserve evidence emitted before the first reader failure. */ }
  return Object.freeze([...names.values()].sort((left, right) => left.start - right.start));
}
