import { HSON_MAX_NESTING } from "../../core/constants.js";
import type { JsonObj, JsonValue } from "../../core/types.js";

/** Read the machine grammar of the exact-value codec under its outer byte cap. */
export function parse_exact_value_text(source: string): JsonValue {
  const field = /[A-Za-z]+ /y;
  const atom = /(?:true|false|null|-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:e[+-]?[0-9]+)?)/y;
  let cursor = 0;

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
        const start = cursor - 1;
        while (cursor < source.length) {
          const next = source[cursor++];
          // JSON.parse still validates every escape and control character.
          if (next === '"') return JSON.parse(source.slice(start, cursor));
          if (next === "\\") cursor++;
        }
        return invalid();
      }
      default: {
        atom.lastIndex = cursor - 1;
        const match = atom.exec(source);
        if (match === null) invalid();
        cursor = atom.lastIndex;
        const value: JsonValue = JSON.parse(match[0]);
        if (typeof value === "number" && !Number.isFinite(value)) invalid();
        return value;
      }
    }
  }

  const result = read(0);
  if (cursor !== source.length) invalid();
  return result;
}

type ExactRepresentation = string | number | boolean | null
  | readonly ExactRepresentation[]
  | { readonly [name: string]: ExactRepresentation };

/** Write codec-owned data. Its field names are fixed bare names; graph keys
 * and tags occur only in string slots. Depth charges the expanded text form. */
export function write_exact_value_text(value: ExactRepresentation, depth = 0): string {
  if (depth >= HSON_MAX_NESTING) throw new TypeError("Exact Hson value representation exceeds the nesting limit.");
  if (typeof value === "string") return JSON.stringify(value);
  if (value === null || typeof value !== "object") return Object.is(value, -0) ? "-0" : String(value);
  if (Array.isArray(value)) {
    return "«" + value.map(item => write_exact_value_text(item, depth + 1)).join(",") + "»";
  }
  return "<" + Object.entries(value).map(([name, item]) =>
    name + " " + write_exact_value_text(item, depth + 1)).join(" ") + ">";
}
