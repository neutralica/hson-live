import createDOMPurify, { type Config, type DOMPurify, type WindowLike } from "dompurify";
import { HSON_META_TRANSIT_PREFIX } from "../core/constants.js";
import {
  SAFE_HTML_ATTRIBUTES,
  SAFE_HTML_TAGS,
  SAFE_HTML_URI,
} from "../api/transform/parsers/filter-untrusted-html.js";
import { HTML_NS, SOURCE_ENVELOPE } from "../api/transform/parsers/html-markup.js";
import { _throw_transform_err } from "../api/transform/utils/sys-utils/throw-transform-err.utils.js";

const SANITIZERS = new WeakMap<Window, DOMPurify>();
const tags = new Set([...SAFE_HTML_TAGS, SOURCE_ENVELOPE, "#comment"]);
const attributes = new Set(SAFE_HTML_ATTRIBUTES);
const CONFIG: Config & { IN_PLACE: true } = {
  ALLOWED_TAGS: [SOURCE_ENVELOPE, "#text", "#comment", "#cdata-section"],
  ADD_TAGS: tag => tags.has(tag.toLowerCase()),
  ALLOWED_ATTR: [],
  ADD_ATTR: attribute => attributes.has(attribute.toLowerCase()) || attribute.startsWith(HSON_META_TRANSIT_PREFIX),
  ALLOWED_URI_REGEXP: SAFE_HTML_URI,
  ADD_URI_SAFE_ATTR: ["target", "rel", "loading", "decoding", "sizes"],
  ALLOWED_NAMESPACES: [HTML_NS],
  IN_PLACE: true,
  KEEP_CONTENT: false,
  PARSER_MEDIA_TYPE: "application/xhtml+xml",
};

function sanitizer_for_window(target: Window): DOMPurify {
  const existing = SANITIZERS.get(target);
  if (existing) return existing;
  const sanitizer = createDOMPurify(target as unknown as WindowLike);
  sanitizer.addHook("uponSanitizeAttribute", (element, event) => {
    // Source admission has already validated these internal attributes.
    if (event.attrName.startsWith(HSON_META_TRANSIT_PREFIX)) event.forceKeepAttr = true;
    // Validate the actual string. DOMPurify otherwise trims before this hook.
    // The normal unsafe-value, attribute-name and URI checks still run.
    const original = element.getAttribute(event.attrName);
    if (original !== null) event.attrValue = original;
  });
  SANITIZERS.set(target, sanitizer);
  return sanitizer;
}

/** DOMPurify runs on the private native XML tree in its inert parsed document. */
export function sanitize_external(root: Element): void {
  if (typeof window === "undefined" || root.ownerDocument.defaultView !== null || root.tagName !== SOURCE_ENVELOPE) {
    _throw_transform_err("native HTML sanitation requires a private XML document and a Window", "parse-html");
  }
  const sanitizer = sanitizer_for_window(window);
  if (!sanitizer.isSupported || sanitizer.sanitize(root, CONFIG) !== root) {
    _throw_transform_err("native HTML sanitation failed", "parse-html");
  }
}
