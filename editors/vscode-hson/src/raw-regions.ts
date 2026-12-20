import { part_placeholder_placement_issue, scan_part_reference } from "../../../src/internal/part-placeholder.js";
import { hson_lexical_cursor, observe_authored_event, observe_element_header, part_attribute_presentation, tokenize_hson } from "../../../src/api/transform/parsers/tokenize-hson.js";
import { admit_canonical_hson_data_value } from "../../../src/api/data/hson-data-hson.js";
import { qualify_authored_document_source } from "../../../src/api/document/hson-authored.js";
import { recognize_hson_declaration, QUERY_DECLARATION } from "../../../src/internal/hson-declarative.js";
import { AUTHORED_EVENT_TAG } from "../../../src/core/authored-event-names.js";
import { is_ordinary_element_node } from "../../../src/core/node-guards.js";
import { is_transform_error } from "../../../src/core/errors.js";
import type { HostSourceRange } from "../../../src/internal/embedded-hson/embedded-hson-source.js";

export type RegionalKind = "common" | "data" | "document" | "part" | "event" | "query" | "schema";
export type RawRegion = Readonly<HostSourceRange & { kind: RegionalKind; closed: boolean }>;

function documentRoot(source: string) {
  try { return qualify_authored_document_source(source, new Map()); }
  catch (error) {
    if (!is_transform_error(error) && !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
  }
}

function admitsData(source: string): boolean {
  try { admit_canonical_hson_data_value(source); return true; }
  catch (error) {
    if (is_transform_error(error) || error instanceof TypeError || error instanceof SyntaxError) return false;
    throw error;
  }
}

function classify(source: string, closed: boolean): RegionalKind {
  const head = recognize_hson_declaration(source);
  if (head.kind === "recognized") {
    if (head.domain === AUTHORED_EVENT_TAG) return "event";
    if (head.domain === QUERY_DECLARATION) return "query";
    return "schema";
  }
  if (closed) {
    if (source[0] === '"') return "common";
    // Bracket framing only bounds the candidate. Existing admission rules
    // decide the family of a valid fragment.
    const data = admitsData(source);
    const document = source[0] === "<" ? documentRoot(source) : undefined;
    if (data) return document ? "common" : "data";
    if (document) return document.$_content.some(node => is_ordinary_element_node(node) && Object.hasOwn(node.$_attrs ?? {}, "hson:part")) ? "part" : "document";
  }
  if (source.includes("hson:part") || source.toLowerCase().includes("hson-part")) {
    let marker = false, connector = false;
    try {
      tokenize_hson(source, 0, {
        recordToken() {}, recordAttribute() {},
        elementHeader(tag, range, attributes) {
          if (range.start === 0 && attributes.some(attribute => attribute.name === "hson:part" && !attribute.value)) marker = true;
          if (tag.toLowerCase() === "hson-part") connector = true;
        },
      }, [], undefined, [], "document");
    } catch (error) {
      if (!is_transform_error(error) && !(error instanceof TypeError || error instanceof SyntaxError)) throw error;
    }
    if (marker) return "part";
    if (connector) return "document";
  }
  return "common";
}

/** Frame mixed Scratchpad roots, retaining an independently recognized later root. */
export function rawRegions(text: string): readonly RawRegion[] {
  let base = 0;
  let cursor = hson_lexical_cursor(text);
  const offset = () => base + cursor.offset();
  const result: RawRegion[] = [];
  let start = 0;
  try {
    while (offset() < text.length) {
      cursor.skipTrivia();
      start = offset();
      if (start === text.length) break;
      const first = cursor.peek();
      const declaration = first === "<" && recognize_hson_declaration(text.slice(start)).kind === "recognized";
      const ends: string[] = [];
      const angles: number[] = [];
      const headers = new Map<number, ReturnType<typeof observe_element_header>>();
      const events = new Map<number, ReturnType<typeof observe_authored_event>>();
      const headerAt = (at: number, part: boolean) => {
        let header = headers.get(at);
        if (header === undefined) {
          header = observe_element_header(text.slice(at), [], at === start, part);
          headers.set(at, header);
        }
        return header;
      };
      let recovery: number | undefined;
      let closed = true;
      let matched = true;
      do {
        const ch = cursor.peek();
        const reference = ends.length && (ch === "^" || ch === "%")
          ? scan_part_reference(text, offset(), true) : undefined;
        if (reference !== undefined) {
          while (offset() < reference.end) cursor.consume(cursor.peek());
        } else if (ch === '"' || ch === "'") {
          const owner = angles.at(-1);
          const head = owner === undefined ? undefined : recognize_hson_declaration(text.slice(owner));
          const event = head?.kind === "recognized" && head.domain === AUTHORED_EVENT_TAG;
          const mode = event ? "event" : declaration || owner === undefined || ch === "'" ? undefined : "part";
          let quote = cursor.quotedSource(mode);
          if (quote.embedded.length !== 0 && owner !== undefined) {
            const at = offset();
            let governed = false;
            if (event) {
              let observation = events.get(owner);
              if (observation === undefined) {
                observation = observe_authored_event(text.slice(owner), undefined, undefined, owner !== start);
                events.set(owner, observation);
              }
              governed = observation.quotedOperands.some(range => range.start + owner === at && range.embedded.length !== 0);
            } else {
              const part = headerAt(start, false).partDefinition === true;
              const header = headerAt(owner, part);
              const item = header.items.find(item => item.value !== undefined && owner + item.value.start === at);
              governed = header.name !== undefined && (item === undefined
                ? part && header.contentStart !== undefined && owner + header.contentStart <= at
                : part_attribute_presentation(header.name, item.name, part));
              if (governed) {
                const contentOwners = item === undefined ? angles : angles.slice(0, -1);
                governed = part_placeholder_placement_issue(contentOwners.map(at => headerAt(at, part).name ?? "")) === undefined;
              }
            }
            if (!governed) quote = cursor.quotedSource();
          }
          while (cursor.offset() < quote.end) cursor.consume(cursor.peek());
          closed = quote.closed;
        }
        else if (cursor.triviaAhead()) {
          const at = offset();
          const owner = angles.at(-1);
          const badSelector = owner === undefined || !text.startsWith("//", at) ? undefined
            : headerAt(owner, false).items.find(({value}) => value?.selectorErrorEnd !== undefined
              && value.start + owner < at && at < value.selectorErrorEnd + owner)?.value;
          if (owner !== undefined && badSelector?.selectorErrorEnd !== undefined) {
            while (offset() < owner + badSelector.selectorErrorEnd) cursor.consume(cursor.peek());
          } else cursor.skipTrivia();
        }
        else {
          const at = offset();
          if (ch === "<" && ends.length && recovery === undefined) {
            const line = text.lastIndexOf("\n", at - 1) + 1;
            const firstLine = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
            const prefix = text.slice(line, at);
            if (line > firstLine && /^[ \t]*$/.test(prefix) && prefix.length <= start - firstLine
              && (recognize_hson_declaration(text.slice(at)).kind === "recognized"
                || !declaration && line > 1 && /^[ \t\r]*$/.test(text.slice(text.lastIndexOf("\n", line - 2) + 1, line - 1)))) recovery = at;
          }
          const expected = ch === "<" ? ">" : ch === "[" ? "]" : ch === "«" ? "»" : ch === "{" ? "}" : undefined;
          if (expected !== undefined) {
            ends.push(expected);
            if (ch === "<") angles.push(at);
          } else if (ch === ends.at(-1)) {
            ends.pop();
            if (ch === ">") angles.pop();
          } else if (ends.includes(ch)) {
            const matchedAt = ends.lastIndexOf(ch);
            for (let index = matchedAt; index < ends.length; index++) if (ends[index] === ">") angles.pop();
            ends.length = matchedAt;
            matched = false;
          }
          cursor.consume(ch);
        }
        if (!closed) break;
        if (!ends.length && !'<>[«"\''.includes(first)) {
          while (cursor.peek() && !cursor.triviaAhead() && !'<[«"\''.includes(cursor.peek())) cursor.consume(cursor.peek());
        }
      } while (ends.length && offset() < text.length);
      const end = offset();
      closed &&= ends.length === 0;
      const finish = closed ? end : recovery ?? text.length;
      result.push({ start, end: finish, closed: closed && matched, kind: classify(text.slice(start, finish), closed && matched) });
      if (!closed && recovery !== undefined) {
        // Resume at a root seen outside quotes and comments during framing.
        base = recovery;
        cursor = hson_lexical_cursor(text.slice(base));
        continue;
      }
      if (!closed) break;
    }
  } catch (error) {
    if (!(is_transform_error(error) || error instanceof SyntaxError)) throw error;
    if (start < text.length) result.push({ start, end: text.length, closed: false, kind: classify(text.slice(start), false) });
  }
  return result;
}
