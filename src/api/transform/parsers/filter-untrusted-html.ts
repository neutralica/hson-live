import { EVERY_VSN, HSON_META_TRANSIT_PREFIX } from "../../../core/constants.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { HTML_NS, is_markup_element, type MarkupAttribute, type MarkupNode } from "./html-markup.js";

export const SAFE_HTML_TAGS = [
  "a", "abbr", "address", "article", "aside", "b", "bdi", "bdo", "blockquote", "br", "button",
  "caption", "cite", "code", "col", "colgroup", "data", "dd", "del", "details", "dfn", "div", "dl",
  "dt", "em", "figcaption", "figure", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr",
  "i", "img", "input", "ins", "kbd", "label", "li", "main", "mark", "nav", "ol", "option", "p",
  "picture", "pre", "q", "rp", "rt", "ruby", "s", "samp", "section", "select", "small", "span",
  "strong", "sub", "summary", "sup", "table", "tbody", "td", "textarea", "tfoot", "th", "thead",
  "time", "tr", "u", "ul", "var", ...EVERY_VSN,
];

export const SAFE_HTML_ATTRIBUTES = [
  "href", "src", "srcset", "sizes", "alt", "title", "id", "class", "role", "aria-label", "aria-hidden",
  "aria-expanded", "aria-controls", "target", "rel", "loading", "decoding",
];

const TAGS = new Set(SAFE_HTML_TAGS);
const ATTRIBUTES = new Set(SAFE_HTML_ATTRIBUTES);
export const SAFE_HTML_URI = /^(?:https?:|mailto:|tel:|data:image\/)/i;
const HTML_SPACE = /[\t\n\f\r ]+/;
// URL parsing ignores leading C0 controls and space, not Unicode whitespace.
const URL_LEADING_SPACE = /^[\u0000-\u0020]+/;

function safe_attribute(attribute: MarkupAttribute): boolean {
  const name = attribute.name.toLowerCase();
  if (attribute.namespaceURI) return false;
  if (name.startsWith(HSON_META_TRANSIT_PREFIX)) return true;
  if (!ATTRIBUTES.has(name) && !name.startsWith("data-")) return false;
  if (name === "href" || name === "src") {
    return SAFE_HTML_URI.test(attribute.value.replace(URL_LEADING_SPACE, ""));
  }
  if (name === "srcset") {
    return attribute.value.split(",").every(candidate => SAFE_HTML_URI.test(candidate.split(HTML_SPACE).find(Boolean) ?? ""));
  }
  return true;
}

/** Apply the common portable subset to decoded nodes. Foreign and active
 * subtrees are dropped together with their content. */
export function filter_untrusted_html(children: ArrayLike<MarkupNode>): MarkupNode[] {
  const safe: MarkupNode[] = [];
  for (const child of Array.from(children)) {
    if (!is_markup_element(child)) {
      if (child.nodeType === 3 || child.nodeType === 4 || child.nodeType === 8) safe.push(child);
      continue;
    }
    const tagName = child.tagName.toLowerCase();
    if (child.namespaceURI !== HTML_NS || !TAGS.has(tagName)) continue;
    const attributes = Array.from(child.attributes).filter(safe_attribute);
    if (tagName === "a") {
      const target = attributes.find(attr => attr.name.toLowerCase() === "target")?.value.toLowerCase();
      const externalContext = target && target !== "_self" && target !== "_parent" && target !== "_top";
      const index = attributes.findIndex(attr => attr.name.toLowerCase() === "rel");
      const original = attributes[index]?.value.split(HTML_SPACE).filter(Boolean) ?? [];
      const rel = original.filter(token => token.toLowerCase() !== "opener");
      if (externalContext) {
        const keywords = new Set(rel.map(token => token.toLowerCase()));
        if (!keywords.has("noopener")) rel.push("noopener");
        if (!keywords.has("noreferrer")) rel.push("noreferrer");
      }
      if (rel.length !== original.length || rel.some((token, position) => token !== original[position])) {
        const attribute = { name: "rel", value: [...new Set(rel)].join(" ") };
        if (index >= 0 && rel.length) attributes[index] = attribute;
        else if (index >= 0) attributes.splice(index, 1);
        else attributes.push(attribute);
      }
    }
    const element = {
      nodeType: 1,
      textContent: null,
      tagName,
      namespaceURI: child.namespaceURI,
      attributes,
      childNodes: filter_untrusted_html(child.childNodes),
    };
    safe.push(element);
  }
  return safe;
}

export function require_sanitized_content(root: { $_content: readonly unknown[] }): void {
  if (!root.$_content.length) {
    _throw_transform_err("all content removed by sanitizer", "parse-html");
  }
}
