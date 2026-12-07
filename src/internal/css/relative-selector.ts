import { css_property_identity } from "../../core/css-property-name.js";
import { trim_css_value_boundary } from "../../core/css-value-boundary.js";
import { is_persisted_quid } from "../../core/hson-node-quid.js";
import { is_document_quad_name, PORTABLE_DOCUMENT_QUAD_ATTRIBUTE } from "../document-quad-name.js";
import type { DocumentCssSelector, DocumentCssSelectorStep, DocumentCssSubject } from "../../types/document-css.types.js";
import { assert_css_declaration_syntax } from "./declaration-syntax.js";
import { read_css_record, css_array_items } from "./structured-css-data.js";

const PSEUDO = /^(?:::[A-Za-z][A-Za-z0-9-]*|:[A-Za-z][A-Za-z0-9-]*)$/;
const IDENT_PSEUDO_ELEMENT = /^::[A-Za-z][A-Za-z0-9-]*\([ \t\r\n\f]*[A-Za-z_-][\w-]*(?:[ \t\r\n\f]+[A-Za-z_-][\w-]*)*[ \t\r\n\f]*\)$/;
const RESERVED_ATTRIBUTE = /(?:hson:(?:quid|quad|style)|data-hson-style-anchor)/i;

/** Bound one generated selector or condition slot. The browser interprets the prelude. */
export function assert_css_prelude(text: string, local = false): void {
  const attributeName = /(?:\\(?:[0-9a-f]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f])|\/\*[^]*?\*\/|[^\\\[\]=])*/iy;
  assert_css_declaration_syntax("", text, local ? undefined : start => {
    attributeName.lastIndex = start;
    const name = attributeName.exec(text)?.[0] ?? "";
    if (RESERVED_ATTRIBUTE.test(css_property_identity(name))) {
      throw new TypeError("Use structural CSS subject references for reserved native attributes.");
    }
  });
}

export function canonical_css_selector(source: string, local = false): string {
  if (typeof source !== "string") throw new TypeError("CSS selector must be a string.");
  assert_css_prelude(source, local);
  const text = trim_css_value_boundary(source);
  const start = text.replace(/^(?:[ \t\r\n\f]+|\/\*[\s\S]*?\*\/)*/, "");
  if (!start || /^(?:@|<!--|-->)/.test(start)) throw new TypeError("Expected a bounded CSS selector prelude.");
  return text;
}

export function canonical_runtime_css_selector(source: string): string {
  return canonical_css_selector(source, true);
}

export function css_subject(space: DocumentCssSubject["space"], name: unknown): DocumentCssSubject {
  if (typeof name !== "string" || !(space === "runtime" ? is_persisted_quid(name) : is_document_quad_name(name))) {
    throw new TypeError("Invalid CSS subject reference.");
  }
  return Object.freeze({ space, name });
}

export function decode_css_subject(input: unknown): DocumentCssSubject {
  const { space, name } = read_css_record(input, ["space", "name"]);
  if (space !== "runtime" && space !== "portable") throw new TypeError("Invalid CSS subject space.");
  return css_subject(space, name);
}

export function decode_css_selector(input: unknown): DocumentCssSelector {
  if (typeof input === "string") return canonical_css_selector(input);
  const { subject, steps } = read_css_record(input, ["subject", "steps"]);
  const decoded = css_array_items(steps);
  if (decoded.length > 64) throw new TypeError("CSS subject selector step limit exceeded.");
  return Object.freeze({ subject: subject === "part-root" ? subject : decode_css_subject(subject),
    steps: Object.freeze(decoded.map(decode_css_step)) });
}

function is_direct_pseudo(value: string): boolean {
  return PSEUDO.test(value) || IDENT_PSEUDO_ELEMENT.test(value);
}

function decode_css_step(input: unknown): DocumentCssSelectorStep {
  const { kind, value } = read_css_record(input, ["kind", "value"]);
  if (typeof value !== "string") throw new TypeError("Invalid CSS selector step.");
  if (kind === "pseudo" && is_direct_pseudo(value)) return Object.freeze({ kind, value });
  if (kind === "child" || kind === "descendant" || kind === "self") {
    return Object.freeze({ kind, value: canonical_css_selector(value) });
  }
  throw new TypeError("Invalid CSS selector step.");
}

function apply_step(selector: string, step: DocumentCssSelectorStep): string {
  if (step.kind === "pseudo") return selector + step.value;
  const joiner = step.kind === "child" ? " > " : step.kind === "descendant" ? " " : "";
  return selector + joiner + ":is(" + step.value + ")";
}

export function append_css_selector_step(selector: DocumentCssSelector, step: DocumentCssSelectorStep): DocumentCssSelector {
  return typeof selector === "string" ? apply_step(":is(" + selector + ")", step)
    : { ...selector, steps: [...selector.steps, step] };
}

export function relative_css_step(source: string): DocumentCssSelectorStep | undefined {
  if (source === "&") return;
  if (!source.startsWith("&")) throw new TypeError("Expected an explicit CSS root relationship.");
  const suffix = source.slice(1);
  if (is_direct_pseudo(suffix)) return { kind: "pseudo", value: suffix };
  const text = trim_css_value_boundary(suffix);
  const kind = text.startsWith(">") ? "child" : /^[ \t\r\n\f]/.test(suffix) ? "descendant" : "self";
  if (kind === "self" && !/^[.#[:]/.test(text)) throw new TypeError("Expected a CSS subject qualifier.");
  return { kind, value: canonical_css_selector(kind === "child" ? text.slice(1) : text) };
}

export function relative_css_selector(relative: string, base: string): string {
  const step = relative_css_step(relative);
  return step === undefined ? base : apply_step(base, step);
}

export function append_css_pseudo(source: string, pseudo: string): string {
  return apply_step(source, decode_css_step({ kind: "pseudo", value: pseudo }));
}

export function scope_css_selector(source: string, base: string): string {
  return source.startsWith("&") ? relative_css_selector(source, base)
    : apply_step(base, { kind: "descendant", value: canonical_css_selector(source) });
}

export function render_css_selector(selector: DocumentCssSelector, nativeAnchor = render_subject_anchor): string {
  if (typeof selector === "string") return selector;
  const base = selector.subject === "part-root" ? ":scope" : nativeAnchor(selector.subject);
  return selector.steps.reduce(apply_step, base);
}

function render_subject_anchor(subject: DocumentCssSubject): string {
  const attribute = subject.space === "runtime" ? "hson:quid" : PORTABLE_DOCUMENT_QUAD_ATTRIBUTE;
  return "[" + attribute.replace(":", "\\:") + '="' + subject.name + '"]';
}
