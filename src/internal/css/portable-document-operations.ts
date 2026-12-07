import { trim_managed_css } from "./managed-css-lexical.js";
import { document_css_subject_identities } from "./css-identity-translation.js";
import type { LiveMapCssOp, LiveMapCssUnitOp } from "../../types/livemap.types.js";
import type { DocumentCssOrderEntry } from "../../types/document-css.types.js";
import { css_array_items, read_css_record } from "./structured-css-data.js";
import {
  decode_portable_document_stylesheet, decode_document_css_entry, document_css_rule_address,
  document_stylesheet, empty_portable_document_stylesheet, replace_document_css_entry,
  type PortableDocumentStylesheet,
} from "./portable-document-stylesheet.js";

/** Incremental writes without a correspondence table carry only subject-free entries. */
export function assert_subject_free_portable_css_operation(operation: LiveMapCssOp): void {
  const units = operation.kind === "batch" ? operation.operations : [operation];
  for (const unit of units) {
    const css = unit.kind === "append" || unit.kind === "replace" ? unit.stylesheet
      : unit.kind === "rule" && unit.rule !== undefined ? document_stylesheet([{ kind: "rule", ...unit.rule }]) : undefined;
    if (css !== undefined && document_css_subject_identities(css, "outbound").length) {
      throw new TypeError("Portable incremental subject-owned CSS requires ordered correspondence.");
    }
  }
}

function canonical_unit(input: unknown): LiveMapCssUnitOp {
  const header = read_css_record(input, ["domain", "kind"], ["ruleKey", "scopes", "rule", "name", "definition"]);
  if (header.domain !== "css") throw new TypeError("Invalid document CSS operation domain.");
  if (header.kind === "clear-all") {
    read_css_record(input, ["domain", "kind"]);
    return Object.freeze({ domain: "css", kind: "clear-all" });
  }
  if (header.kind === "rule") {
    const value = read_css_record(input, ["domain", "kind", "ruleKey", "scopes"], ["rule"]);
    const address = document_css_rule_address(value.ruleKey, value.scopes);
    if (!Object.hasOwn(value, "rule")) return Object.freeze({ domain: "css", kind: "rule", ...address });
    const supplied = read_css_record(value.rule, ["ruleKey", "selector", "scopes", "declarations"]);
    const rule = decode_document_css_entry({ kind: "rule", ...supplied });
    if (rule.kind !== "rule" || rule.owner !== undefined || rule.ruleKey !== address.ruleKey
      || JSON.stringify(rule.scopes) !== JSON.stringify(address.scopes)) throw new TypeError("CSS rule address disagrees with its definition.");
    const { kind: _entry, owner: _owner, ...definition } = rule;
    return Object.freeze({ domain: "css", kind: "rule", ...address, rule: Object.freeze(definition) });
  }
  if (header.kind === "property" || header.kind === "keyframes") {
    const value = read_css_record(input, ["domain", "kind", "name"], ["definition"]);
    const name = value.name;
    if (typeof name !== "string" || !name || trim_managed_css(name) !== name) throw new TypeError("Invalid named CSS contribution.");
    if (header.kind === "property") {
      if (!name.startsWith("--") || name.length < 3) throw new TypeError("Invalid @property name.");
      const custom: `--${string}` = `--${name.slice(2)}`;
      if (!Object.hasOwn(value, "definition")) return Object.freeze({ domain: "css", kind: "property", name: custom });
      const entry = decode_document_css_entry({ kind: "property", definition: value.definition });
      if (entry.kind !== "property" || entry.definition.name !== name) throw new TypeError("CSS property name disagrees with its definition.");
      return Object.freeze({ domain: "css", kind: "property", name: custom, definition: entry.definition });
    }
    if (!Object.hasOwn(value, "definition")) return Object.freeze({ domain: "css", kind: "keyframes", name });
    const entry = decode_document_css_entry({ kind: "keyframes", definition: value.definition });
    if (entry.kind !== "keyframes" || entry.definition.name !== name) throw new TypeError("CSS keyframes name disagrees with its definition.");
    return Object.freeze({ domain: "css", kind: "keyframes", name, definition: entry.definition });
  }
  throw new TypeError("Invalid document CSS operation kind.");
}

export function canonical_portable_document_css_op(input: unknown): LiveMapCssOp {
  const header = read_css_record(input, ["domain", "kind"], ["operations", "ruleKey", "scopes", "rule", "name", "definition", "stylesheet"]);
  if (header.domain !== "css") throw new TypeError("Invalid document CSS operation domain.");
  if (header.domain !== "css") throw new TypeError("Invalid document CSS operation domain.");
  if (header.kind === "append" || header.kind === "replace") {
    const value = read_css_record(input, ["domain", "kind", "stylesheet"]);
    const stylesheet = decode_portable_document_stylesheet(value.stylesheet);
    if (header.kind === "append" && !stylesheet.entries.length) throw new TypeError("Empty CSS append operation.");
    return Object.freeze({ domain: "css", kind: header.kind, stylesheet });
  }
  if (header.kind !== "batch") return canonical_unit(input);
  const value = read_css_record(input, ["domain", "kind", "operations"]);
  const operations = css_array_items(value.operations);
  if (!operations.length) throw new TypeError("CSS batch must contain operations.");
  return Object.freeze({ domain: "css", kind: "batch", operations: Object.freeze(operations.map(canonical_unit)) });
}

export function apply_portable_document_css_op(current: PortableDocumentStylesheet, operation: LiveMapCssOp): PortableDocumentStylesheet {
  if (operation.kind === "replace") return decode_portable_document_stylesheet(operation.stylesheet);
  if (operation.kind === "append") return document_stylesheet([...current.entries, ...operation.stylesheet.entries]);
  if (operation.kind === "batch") return operation.operations.reduce(apply_css_unit, current);
  return apply_css_unit(current, operation);
}

function apply_css_unit(current: PortableDocumentStylesheet, operation: LiveMapCssUnitOp): PortableDocumentStylesheet {
  if (operation.kind === "clear-all") return empty_portable_document_stylesheet();
  let match: (entry: DocumentCssOrderEntry) => boolean;
  let replacement: DocumentCssOrderEntry | undefined;
  if (operation.kind === "rule") {
    const scopeKey = JSON.stringify(operation.scopes);
    match = entry => entry.kind === "rule" && entry.ruleKey === operation.ruleKey && JSON.stringify(entry.scopes) === scopeKey;
    if (operation.rule !== undefined) replacement = { kind: "rule", ...operation.rule };
  } else if (operation.kind === "property") {
    match = entry => entry.kind === "property" && entry.definition.name === operation.name;
    if (operation.definition !== undefined) replacement = { kind: "property", definition: operation.definition };
  } else {
    match = entry => entry.kind === "keyframes" && entry.definition.name === operation.name;
    if (operation.definition !== undefined) replacement = { kind: "keyframes", definition: operation.definition };
  }
  return replace_document_css_entry(current, current.entries.find(entry => entry.owner === undefined && match(entry)), replacement);
}
