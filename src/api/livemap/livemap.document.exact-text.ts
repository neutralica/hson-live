import { HSON_MAX_NESTING } from "../../core/constants.js";
import type { JsonObj, JsonValue } from "../../core/types.js";

/** Read the machine grammar of the exact-value codec under its outer byte cap. */
export function parse_exact_value_text(source: string): { value: JsonValue; canonical: boolean } {
  const field = /[A-Za-z]+ /y;
  const atom = /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?)/y;
  const stringBoundary = /["\\\u0000-\u001f]/g;
  const loneSurrogate = /[\ud800-\udfff]/u;
  let cursor = 0;
  let canonical = true;

  function invalid(): never {
    throw new SyntaxError("Invalid exact Hson value text.");
  }

  function read(depth: number): JsonValue {
    if (depth >= HSON_MAX_NESTING) invalid();
    const token = source[cursor++];
    switch (token) {
      case "<": {
        const result: JsonObj = Object.create(null);
        if (source[cursor] !== ">") {
          for (;;) {
            field.lastIndex = cursor;
            const name = field.exec(source)?.[0].slice(0, -1);
            if (name === undefined || Object.hasOwn(result, name)) invalid();
            cursor = field.lastIndex;
            result[name] = read(depth + 1);
            if (source[cursor] !== " ") break;
            cursor++;
          }
        }
        if (source[cursor++] !== ">") invalid();
        return result;
      }
      case "«": {
        const result: JsonValue[] = [];
        if (source[cursor] !== "»") {
          for (;;) {
            result.push(read(depth + 1));
            if (source[cursor] !== ",") break;
            cursor++;
          }
        }
        if (source[cursor++] !== "»") invalid();
        return result;
      }
      case '"': {
        const start = cursor;
        stringBoundary.lastIndex = cursor;
        let escaped = false;
        for (;;) {
          const boundary = stringBoundary.exec(source);
          if (boundary === null) return invalid();
          if (boundary[0] === "\\") {
            escaped = true;
            stringBoundary.lastIndex++;
            continue;
          }
          if (boundary[0] !== '"') return invalid();
          cursor = stringBoundary.lastIndex;
          if (!escaped) {
            const value = source.slice(start, boundary.index);
            canonical &&= !loneSurrogate.test(value);
            return value;
          }
          const spelling = source.slice(start - 1, cursor);
          // JSON.parse validates escapes, including the skipped code units.
          const value: string = JSON.parse(spelling);
          canonical &&= JSON.stringify(value) === spelling;
          return value;
        }
      }
      default: {
        atom.lastIndex = cursor - 1;
        const match = atom.exec(source);
        if (match === null) invalid();
        cursor = atom.lastIndex;
        const spelling = match[0];
        if (spelling === "true") return true;
        if (spelling === "false") return false;
        if (spelling === "null") return null;
        const value = Number(spelling);
        if (!Number.isFinite(value)) invalid();
        canonical &&= exact_number_text(value) === spelling;
        return value;
      }
    }
  }

  const value = read(0);
  if (cursor !== source.length) invalid();
  return { value, canonical };
}

type ExactRepresentation = string | number | boolean | null
  | readonly ExactRepresentation[]
  | { readonly [name: string]: ExactRepresentation };

/** Write codec-owned data. Its field names are fixed bare names; graph keys
 * and tags occur only in string slots. Depth charges the expanded text form. */
export function write_exact_value_text(value: ExactRepresentation, depth = 0): string {
  if (depth >= HSON_MAX_NESTING) throw new TypeError("Exact Hson value representation exceeds the nesting limit.");
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number") return exact_number_text(value);
  if (value === null || typeof value !== "object") return String(value);
  if (Array.isArray(value)) {
    return "«" + value.map(item => write_exact_value_text(item, depth + 1)).join(",") + "»";
  }
  return "<" + Object.entries(value).map(([name, item]) =>
    name + " " + write_exact_value_text(item, depth + 1)).join(" ") + ">";
}

function exact_number_text(value: number): string {
  return Object.is(value, -0) ? "-0" : String(value);
}

const scalarEncoder = new TextEncoder();

/** Byte contribution of an atom in the machine writer, including its escapes. */
export function exact_scalar_atom_bytes(value: string | number | boolean): number {
  return scalarEncoder.encode(write_exact_value_text(value)).byteLength;
}
