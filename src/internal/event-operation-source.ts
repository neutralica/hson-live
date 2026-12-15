import { formdata_file_operation, native_event_operation } from "./event-argument-plan.js";
import { scan_part_reference_tail, type PartReference } from "./part-placeholder.js";

const native_operation_head = /^\^\{(formdata|key|mouse|pointer|click|context|wheel|drag|clipboard|input):/;
export const starts_native_event_operation = (source: string, start: number): boolean =>
  native_operation_head.test(source.slice(start, start + 20));

/** Event-only connector grammar. This never extends ordinary Part references or calls. */
export function scan_native_event_operation(source: string, start: number,
  observe?: (segment: "sigil" | "root" | "punctuation" | "method" | "field" | "result", start: number, end: number, closed?: boolean) => void) {
  const head = native_operation_head.exec(source.slice(start, start + 20));
  if (head === null) return undefined;
  const root = head[1]!;
  const family = root === "input" ? "before-input" : root;
  const label = root === "formdata" ? "FormData" : root;
  const fail = (detail: string): never => { throw new TypeError(`Invalid ${label} Event operation. ${detail}`); };
  let at = start + head[0].length;
  observe?.("sigil", start, start + 1);
  observe?.("punctuation", start + 1, start + 2);
  observe?.("root", start + 2, at - 1);
  observe?.("punctuation", at - 1, at);
  const methodAt = at;
  while (/[A-Za-z]/.test(source[at] ?? "")) at++;
  const method = source.slice(methodAt, at);
  observe?.("method", methodAt, at);
  if (native_event_operation(family, method, "text/plain") === undefined) {
    if (root === "formdata") fail("Use only formdata:get, formdata:getAll, or formdata:has.");
    fail("Use an admitted operation for this native Event family.");
  }
  if (source[at++] !== "(") fail("Expected ( followed by one double-quoted literal field name.");
  observe?.("punctuation", at - 1, at);
  if (source[at] !== '"') fail("Expected one double-quoted literal field name; dynamic or nested arguments are unsupported.");
  const literalAt = at++;
  while (at < source.length && source[at] !== '"') {
    if (source[at] === "\\") at++;
    at++;
  }
  observe?.("field", literalAt, Math.min(at + 1, source.length), at < source.length);
  if (at >= source.length) fail("Unterminated double-quoted field name.");
  let name: unknown;
  try { name = JSON.parse(source.slice(literalAt, ++at)); }
  catch { fail("Field names must use HSON double-quoted string escaping (JSON escapes)."); }
  if (source[at++] !== ")") fail("Expected ) immediately after the single quoted field name; additional arguments are unsupported.");
  observe?.("punctuation", at - 1, at);
  const suffixStart = at;
  const suffix = source[at] === "." && (method === "get" || method === "getAll") && family === "formdata"
    ? scan_part_reference_tail(source, at, false, (segment, from, to) => observe?.(
      segment === "member" || segment === "key" || segment === "index" ? "result" : "punctuation", from, to)) : undefined;
  if (suffix === undefined) {
    if (source[at++] !== "}") fail("Expected } after the operation or an allowlisted FormData File result path.");
    observe?.("punctuation", at - 1, at);
  } else at = suffix.end;
  const native = suffix === undefined ? native_event_operation(family, method, name)
    : source.slice(suffixStart, at).includes('."') ? undefined
    : formdata_file_operation(method, name, suffix.path, suffix.optional);
  if (native === undefined) return fail("Expected a supported operation or one qualified FormData File metadata field.");
  const reference: PartReference = { namespace: "local", name: root, path: suffix?.path ?? [], optional: suffix?.optional ?? false,
    reference: source.slice(start + 2, at - 1), start, end: at };
  return { ...native, reference };
}
