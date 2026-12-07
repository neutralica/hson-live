import type { HsonNode } from "../../../core/types.js";
import { sanitize_external } from "../../../safety/sanitize-html.utils.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { decode_html_window, type DomParserConstructor } from "./decode-html-window.js";
import { filter_untrusted_html, require_sanitized_content } from "./filter-untrusted-html.js";
import { HTML_NS, SOURCE_ENVELOPE, is_markup_element, markup_children, markup_element_is_svg, type HtmlReader } from "./html-markup.js";
import { convert_html_branch, convert_html_element, convert_html_source, decode_html_source } from "./parse-html.js";

function decode(input: string, exactRuntimeIdentity = false, Parser?: DomParserConstructor): Element {
  return decode_html_source(input, source => decode_html_window(source, Parser), exactRuntimeIdentity);
}

export function parse_html_input(input: string | Element, exactRuntimeIdentity = false, Parser?: DomParserConstructor): HsonNode {
  return typeof input === "string"
    ? convert_html_source(decode(input, exactRuntimeIdentity, Parser).childNodes, exactRuntimeIdentity)
    : convert_html_element(input, exactRuntimeIdentity);
}

export const html_reader: HtmlReader = { decode: decode_html_window, sanitize: sanitize_external };

function sanitize_owned_nodes(owner: Document, children: readonly Node[]): HsonNode {
  const document = owner.implementation.createDocument(HTML_NS, SOURCE_ENVELOPE);
  const root = document.documentElement;
  for (const child of children) root.appendChild(document.importNode(child, true));
  sanitize_external(root);
  const result = convert_html_source(filter_untrusted_html(root.childNodes), false, false);
  require_sanitized_content(result);
  return result;
}

export function from_untrusted_element(input: Element): HsonNode {
  convert_html_element(input);
  return sanitize_owned_nodes(input.ownerDocument, [input]);
}

export function from_element_children(input: Element, sanitize: boolean): HsonNode {
  const children = markup_children(input);
  const original = convert_html_source(children, false, false);
  return sanitize ? sanitize_owned_nodes(input.ownerDocument, Array.from(children) as ChildNode[]) : original;
}

export function from_svg_source(input: string, Parser: DomParserConstructor): HsonNode {
  const root = decode(input, false, Parser);
  const children = Array.from(root.childNodes).filter(child =>
    is_markup_element(child) || ((child.nodeType === 3 || child.nodeType === 4) && child.textContent?.trim())
    || (child.nodeType === 8 && child.textContent?.startsWith("hson-text")));
  const element = children[0];
  if (children.length !== 1 || !element || !is_markup_element(element) || !markup_element_is_svg(element, false)) {
    _throw_transform_err("expected a single SVG branch", "parse-html", undefined, undefined, { stage: "source-decoding" });
  }
  return convert_html_branch(element, true);
}
