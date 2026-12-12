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
  if (!closed) {
    if (!source.includes("hson:part")) return "common";
    let marker = false;
    try {
      tokenize_hson(source, 0, {
        recordToken() {}, recordAttribute() {},
        elementHeader(_tag, range, attributes) {
          if (range.start === 0 && attributes.some(attribute => attribute.name === "hson:part" && !attribute.value)) marker = true;
        },
      }, [], undefined, [], "document");
    } catch (error) {
      if (!is_transform_error(error)) throw error;
    }
    return marker ? "part" : "common";
  }
  if (source[0] === '"') return "common";
  // Bracket framing only bounds the candidate. The existing admission rules
  // decide its family. A fragment accepted by both remains common.
  const data = admitsData(source);
  const document = source[0] === "<" ? documentRoot(source) : undefined;
  if (data && !document) return "data";
  if (!data && document) {
    return document.$_content.some(node => is_ordinary_element_node(node) && Object.hasOwn(node.$_attrs ?? {}, "hson:part")) ? "part" : "document";
  }
  return "common";
}

/** Editorial framing over the lexical cursor. Quotes and trivia establish
 * boundaries, while family admission always uses the existing readers. */
export function rawRegions(text: string): readonly RawRegion[] {
  const cursor = hson_lexical_cursor(text);
  const result: RawRegion[] = [];
  let start = 0;
  try {
    while (cursor.offset() < text.length) {
      cursor.skipTrivia();
      start = cursor.offset();
      if (start === text.length) break;
      const first = cursor.peek();
      const ends: string[] = [];
      let closed = true;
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
          const expected = ch === "<" ? ">" : ch === "[" ? "]" : ch === "«" ? "»" : ch === "{" ? "}" : undefined;
          if (expected !== undefined) ends.push(expected);
          else if (ch === ends.at(-1)) ends.pop();
          else if (ends.length && " >]»}".trim().includes(ch)) closed = false;
          cursor.consume(ch);
        }
        if (!closed) break;
        if (!ends.length && !'<>[«"\''.includes(first)) {
          while (cursor.peek() && !cursor.triviaAhead() && !'<[«"\''.includes(cursor.peek())) cursor.consume(cursor.peek());
        }
      } while (ends.length && cursor.offset() < text.length);
      const end = cursor.offset();
      closed &&= ends.length === 0;
      result.push({ start, end: closed ? end : text.length, closed, kind: classify(text.slice(start, closed ? end : text.length), closed) });
      if (!closed) break;
    }
  } catch (error) {
    if (!(is_transform_error(error) || error instanceof SyntaxError)) throw error;
    if (start < text.length) result.push({ start, end: text.length, closed: false, kind: classify(text.slice(start), false) });
  }
  return result;
}

const cache = new Map<string, readonly RawRegion[]>();
export function cachedRawRegions(text: string): readonly RawRegion[] {
  const found = cache.get(text);
  if (found !== undefined) return found;
  const regions = rawRegions(text);
  cache.set(text, regions);
  if (cache.size > 8) cache.delete(cache.keys().next().value!);
  return regions;
}
