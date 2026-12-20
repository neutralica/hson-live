import { is_css_custom_property } from "../../core/css-custom-property.js";
import { css_property_identity } from "../../core/css-property-name.js";
import { is_typed_css_value, render_css_declaration_value } from "../../core/inline-style.js";
import type { HsonAttrs, HsonNode } from "../../core/types.js";
import { xml_attribute_value_issue } from "../../core/xml-attribute-value.js";
import { assert_css_declaration_syntax } from "./declaration-syntax.js";
import type { LiveMapDocumentPath, LiveMapGraphOp } from "../../types/livemap.types.js";

type InlineStyle = HsonAttrs["style"];
const empty_declaration_comment = "/**/";
const css_blank = /^[ \t\r\n\f]*$/;

/** Locate top-level inline declarations without interpreting their values. CSS
 * escapes are decoded for property identity. Opaque text stays byte-for-byte
 * intact outside the owned declaration. */
function inline_property(style: string, name: string) {
  const escape = String.raw`\\(?:[\da-fA-F]{1,6}(?:\r\n|[ \t\r\n\f])?|[^\r\n\f])`;
  const identifier = String.raw`[#@]?(?:[\w\u0000\u0080-\uffff-]|${escape})+`;
  const tokens = new RegExp(String.raw`\/\*[\s\S]*?\*\/|"(?:\\(?:\r\n|[\s\S])|[^"\\\r\n\f])*"|'(?:\\(?:\r\n|[\s\S])|[^'\\\r\n\f])*'|<!--|-->|(${identifier})|[()[\]{}:;"']|\/\*|\\`, "g");
  const urlStart = /\([ \t\r\n\f]*(?![ \t\r\n\f"'])/y;
  const urlEscape = new RegExp(escape, "y");
  const urlDelimiter = /[)\\]/g;
  const closes: string[] = [];
  let start = 0, colon = -1, before: number | undefined;
  let result: { start: number; colon: number; end: number } | undefined;
  const endDeclaration = (end: number) => {
    if (colon !== -1) {
      const prefix = style.slice(start, colon).replace(/^(?:[ \t\r\n\f]|\/\*[\s\S]*?\*\/)+|(?:[ \t\r\n\f]|\/\*[\s\S]*?\*\/)+$/g, "");
      const property = css_property_identity(prefix.replace(/[\u0000\uD800-\uDFFF]/gu, "\ufffd"));
      if (property === name) {
        if (result !== undefined) throw new TypeError("Competing inline custom property " + name + ".");
        result = { start, colon, end };
      } else if (before === undefined && is_css_custom_property(property) && property > name) before = start;
    }
    start = end + 1;
    colon = -1;
  };
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(style)) !== null) {
    const [token, nameToken] = match;
    const {index} = match;
    if (nameToken !== undefined && style[tokens.lastIndex] === "("
      && css_property_identity(nameToken).toLowerCase() === "url") {
      // An unquoted URL (including bad-URL recovery) consumes everything
      // through the first unescaped right parenthesis. Quoted url() is an
      // ordinary function, with its string handled by the main scanner.
      urlStart.lastIndex = tokens.lastIndex;
      if (urlStart.test(style)) {
        urlDelimiter.lastIndex = urlStart.lastIndex;
        let delimiter = urlDelimiter.exec(style);
        while (delimiter?.[0] === "\\") {
          urlEscape.lastIndex = delimiter.index;
          if (urlEscape.test(style)) urlDelimiter.lastIndex = urlEscape.lastIndex;
          delimiter = urlDelimiter.exec(style);
        }
        if (delimiter === null) throw new TypeError("Inline CSS must end at a declaration boundary.");
        tokens.lastIndex = urlDelimiter.lastIndex;
      }
    } else if (token === "(" || token === "[" || token === "{") closes.push(token === "(" ? ")" : token === "[" ? "]" : "}");
    else if (token === ")" || token === "]" || token === "}") {
      if (closes.pop() !== token) throw new TypeError("Inline CSS must end at a declaration boundary.");
    } else if (token === '"' || token === "'" || token === "/*" || token === "\\") {
      throw new TypeError("Inline CSS must end at a declaration boundary.");
    } else if (closes.length === 0) {
      if (token === ";") endDeclaration(index);
      else if (token === ":" && colon === -1) colon = index;
    }
  }
  if (closes.length) throw new TypeError("Inline CSS must end at a declaration boundary.");
  endDeclaration(style.length);
  return {slot: result, before};
}

function structured_key(style: Exclude<InlineStyle, string | undefined>, name: string): string | undefined {
  const matches = Object.keys(style).filter(key => key.startsWith("--") && css_property_identity(key) === name);
  if (matches.length > 1) throw new TypeError("Competing inline custom property " + name + ".");
  return matches[0];
}

export function assert_unclaimed_custom_property(style: InlineStyle, name: string): void {
  if (typeof style === "string" ? inline_property(style, name).slot !== undefined
    : style !== undefined && structured_key(style, name) !== undefined) {
    throw new TypeError("Competing inline custom property " + name + ".");
  }
}

export function inline_custom_property(style: InlineStyle, name: string): string | undefined {
  if (style === undefined) return undefined;
  if (typeof style === "string") {
    const {slot} = inline_property(style, name);
    return slot === undefined ? undefined : style.slice(slot.colon + 1, slot.end);
  }
  const key = structured_key(style, name);
  const value = key === undefined ? undefined : style[key];
  if (typeof value === "string") return css_blank.test(value) ? undefined : value;
  if (is_typed_css_value(value) && value.unit === empty_declaration_comment
    && typeof value.value === "string" && css_blank.test(value.value)) return value.value;
  return render_css_declaration_value(value) || undefined;
}

export function assert_inline_custom_property_value(name: string, value: string): void {
  assert_css_declaration_syntax(name, value);
  const issue = xml_attribute_value_issue(value);
  if (issue !== undefined) throw new TypeError(issue);
}

export function with_inline_custom_property(style: InlineStyle, name: string, value: string | undefined, authoredStyle?: true): InlineStyle {
  if (value !== undefined) assert_inline_custom_property_value(name, value);
  if (typeof style === "string") {
    const {slot, before} = inline_property(style, name);
    if (slot === undefined) {
      if (value === undefined) return style;
      // Insertion order must agree after an absent property returns.
      const declaration = name + ":" + value;
      return before === undefined ? style + (style ? ";" : "") + declaration
        : style.slice(0, before) + declaration + ";" + style.slice(before);
    }
    if (value !== undefined) return style.slice(0, slot.colon + 1) + value + style.slice(slot.end);
    const remaining = slot.end < style.length ? style.slice(0, slot.start) + style.slice(slot.end + 1)
      : style.slice(0, Math.max(0, slot.start - 1));
    // Separators and whitespace alone do not leave an independent sibling.
    return authoredStyle || !/^[; \t\r\n\f]*$/.test(remaining) ? remaining : undefined;
  }
  if (value === undefined && style === undefined) return undefined;
  const next = { ...style };
  const key = structured_key(next, name);
  if (key !== undefined) delete next[key];
  // A closed CSS comment keeps a present, empty declaration through the
  // ordinary structured serializer, which omits rendered empty leaves.
  if (value !== undefined) next[name] = css_blank.test(value) ? {value, unit: empty_declaration_comment} : value;
  return authoredStyle || Object.keys(next).length ? next : undefined;
}

/** Reuse the ordinary style graph operation with a single owned declaration
 * changed in the candidate's current style. */
export function custom_property_operation(path: LiveMapDocumentPath, style: InlineStyle,
  name: string, value: string | undefined, authoredStyle?: true): LiveMapGraphOp | undefined {
  if (inline_custom_property(style, name) === value) return undefined;
  const next = with_inline_custom_property(style, name, value, authoredStyle);
  const target = {kind: "path" as const, path};
  return next === undefined ? {domain: "graph", op: "remove-attr", target, name: "style"}
    : {domain: "graph", op: "set-attr", target, name: "style", value: next};
}

export function custom_property_at(node: HsonNode, name: string): string | undefined {
  return inline_custom_property(node.$_attrs?.style, name);
}
