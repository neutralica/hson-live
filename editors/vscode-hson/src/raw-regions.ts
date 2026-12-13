import { hson_lexical_cursor, tokenize_hson } from "../../../src/api/transform/parsers/tokenize-hson.js";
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

/** Editorial framing over the lexical cursor. Only keyboard editing recovers
 * at a later root when a preceding candidate runs out of delimiters. */
export function rawRegions(text: string, editing = false): readonly RawRegion[] {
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
      const declaration = editing && first === "<" && recognize_hson_declaration(text.slice(start)).kind === "recognized";
      const ends: string[] = [];
      let recovery: number | undefined;
      let closed = true;
      let matched = true;
      do {
        const ch = cursor.peek();
        if (ch === '"' || ch === "'") {
          // Framing treats escaped units as opaque. Readers diagnose bad escapes
          // inside the bounded candidate without obscuring the next sibling.
          cursor.consume(ch);
          while (cursor.peek() !== "" && cursor.peek() !== ch) {
            const escaped = cursor.peek() === "\\";
            cursor.consume(cursor.peek());
            if (escaped && cursor.peek() !== "") cursor.consume(cursor.peek());
          }
          if (cursor.peek() === ch) cursor.consume(ch);
          else closed = false;
        }
        else if (cursor.triviaAhead()) cursor.skipTrivia();
        else {
          const at = offset();
          if (editing && ch === "<" && ends.length && recovery === undefined) {
            const line = text.lastIndexOf("\n", at - 1) + 1;
            const firstLine = start === 0 ? 0 : text.lastIndexOf("\n", start - 1) + 1;
            const prefix = text.slice(line, at);
            if (line > firstLine && /^[ \t]*$/.test(prefix) && prefix.length <= start - firstLine
              && (recognize_hson_declaration(text.slice(at)).kind === "recognized"
                || !declaration && line > 1 && /^[ \t\r]*$/.test(text.slice(text.lastIndexOf("\n", line - 2) + 1, line - 1)))) recovery = at;
          }
          const expected = ch === "<" ? ">" : ch === "[" ? "]" : ch === "«" ? "»" : ch === "{" ? "}" : undefined;
          if (expected !== undefined) ends.push(expected);
          else if (ch === ends.at(-1)) ends.pop();
          else if (ends.includes(ch)) {
            if (editing) {
              ends.length = ends.lastIndexOf(ch);
              matched = false;
            }
            else closed = false;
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

const cache = new Map<string, readonly RawRegion[]>();
const editingCache = new Map<string, readonly RawRegion[]>();
export function cachedRawRegions(text: string, editing = false): readonly RawRegion[] {
  const entries = editing ? editingCache : cache;
  const found = entries.get(text);
  if (found !== undefined) return found;
  const regions = rawRegions(text, editing);
  entries.set(text, regions);
  if (entries.size > 8) entries.delete(entries.keys().next().value!);
  return regions;
}
