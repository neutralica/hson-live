import {
  HSON_META_MARKUP_PREFIX,
  HSON_META_TRANSIT_PREFIX,
  OBJ_TAG,
  _TRANSIT_PREFIX,
} from "../../../../core/constants.js";
import { is_valid_hson_attribute_name } from "../../../../core/hson-name.js";
import { _throw_transform_err } from "../sys-utils/throw-transform-err.utils.js";
import { HTML_NS, SVG_NS, is_xml_qname } from "../../parsers/html-markup.js";
import { is_html_void_element } from "../../../../core/html-void-elements.js";
import { decode_html_raw_text, decode_html_text_boundary, encode_html_raw_text, encode_html_text_leaf } from "../html-utils/html-text-transport.js";
import { hson_metadata_transit_name } from "./hson-metadata-transit.js";
import { expand_entities } from "./expand-entities.js";

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder("utf-8", { fatal: true });

function encode_hex(value: string): string {
  return Array.from(textEncoder.encode(value), (byte) =>
    byte.toString(16).padStart(2, "0")
  ).join("");
}

function decode_hex(value: string): string | undefined {
  if (value.length === 0 || value.length % 2 !== 0 || !/^[0-9a-f]+$/.test(value)) {
    return undefined;
  }
  const bytes = new Uint8Array(value.length / 2);
  for (let index = 0; index < value.length; index += 2) {
    bytes[index / 2] = Number.parseInt(value.slice(index, index + 2), 16);
  }
  try {
    return textDecoder.decode(bytes);
  } catch {
    return undefined;
  }
}

export function ordinary_attr_transit_name(name: string): string {
  const lower = name.toLowerCase();
  if (
    !is_valid_hson_attribute_name(name)
    || lower.startsWith(HSON_META_MARKUP_PREFIX)
    || lower.startsWith(HSON_META_TRANSIT_PREFIX)
    || lower.startsWith(_TRANSIT_PREFIX)
  ) {
    _throw_transform_err(
      `invalid ordinary Hson attribute name "${name}"`,
      "ordinary-attribute-transit",
    );
  }
  return `${_TRANSIT_PREFIX}${encode_hex(name)}`;
}

export function decode_ordinary_attr_transit_name(name: string): string | undefined {
  if (!name.startsWith(_TRANSIT_PREFIX)) return undefined;
  return decode_hex(name.slice(_TRANSIT_PREFIX.length));
}

export function is_ordinary_attr_transit_name(name: string): boolean {
  return name.toLowerCase().startsWith(_TRANSIT_PREFIX);
}


const SPACE = /[\t\n\r ]/;
const TAG_START = /[A-Za-z_:/!?\u0080-\uffff]/;
const XML_CHARACTER = /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u;
const MAX_SOURCE = 2 ** 22;
const MAX_DEPTH = 127;
const MAX_ELEMENTS = 100_000;
const XML_NS = "http://www.w3.org/XML/1998/namespace";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";
const INITIAL_BINDINGS = new Map([["xml", XML_NS]]);
const XML_ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

type Attribute = { name: string; value: string; bare?: boolean };
type Context = { name: string; svg: boolean; html: boolean; bindings: ReadonlyMap<string, string> };

function invalid(message: string): never {
  return _throw_transform_err(message, "parse-html", undefined, undefined, { stage: "source-decoding" });
}

function require_xml_name(name: string, bindings: ReadonlyMap<string, string>): void {
  if (!is_xml_qname(name)) invalid(`invalid XML qualified name "${name}"`);
  const colon = name.indexOf(":");
  if (colon >= 0 && !bindings.has(name.slice(0, colon))) {
    invalid(`undeclared XML namespace prefix in "${name}"`);
  }
}

function escape_text(value: string): string {
  return expand_entities(value)
    .replace(/&(?!(?:#[^&;<>\s]*|[A-Za-z_:\p{L}][\w.:\p{L}-]*);)/gu, "&amp;")
    .replace(/</g, "&lt;");
}

function escape_attribute(value: string, literalUnknown: boolean): string {
  const escaped = escape_text(value.replace(/\r\n?/g, "\n")).replace(/"/g, "&quot;")
    .replace(/\t/g, "&#9;").replace(/\n/g, "&#10;").replace(/\r/g, "&#13;");
  return literalUnknown
    ? escaped.replace(/&(?!(?:#(?:\d+|x[0-9a-fA-F]+)|amp|lt|gt|quot|apos);)/g, "&amp;")
    : escaped;
}

// Decode only declaration values here. XML readers may omit an invalid
// declaration and still report the rest of the fragment as complete.
function namespace_uri(value: string): string {
  return escape_attribute(value, false).replace(/&([^&;]*);/g, (_reference, token: string) => {
    if (Object.hasOwn(XML_ENTITIES, token)) return XML_ENTITIES[token];
    const hex = /^#x[0-9a-fA-F]+$/.test(token);
    if (!hex && !/^#[0-9]+$/.test(token)) invalid("invalid XML namespace character reference");
    const character = Number.parseInt(token.slice(hex ? 2 : 1), hex ? 16 : 10);
    if (character > 0x10ffff) invalid("invalid XML namespace character reference");
    const decoded = String.fromCodePoint(character);
    if (XML_CHARACTER.test(decoded)) invalid("invalid XML namespace character reference");
    return decoded;
  });
}

function namespace_bindings(attributes: readonly Attribute[], inherited: ReadonlyMap<string, string>): ReadonlyMap<string, string> {
  let own: Map<string, string> | undefined;
  for (const { name, value } of attributes) {
    if (name !== "xmlns" && !name.startsWith("xmlns:")) continue;
    if (!is_xml_qname(name)) invalid("invalid XML namespace declaration name");
    const prefix = name === "xmlns" ? "" : name.slice(6);
    const uri = namespace_uri(value);
    if (/\s/u.test(uri) || prefix === "xmlns" || uri === XMLNS_NS || (prefix !== "" && uri === "")
      || (prefix === "xml" ? uri !== XML_NS : uri === XML_NS)) {
      invalid("invalid XML namespace binding");
    }
    if (prefix !== "") (own ??= new Map(inherited)).set(prefix, uri);
  }
  if (own !== undefined && own.size > 64) invalid("too many in-scope XML namespace prefixes");
  return own ?? inherited;
}

function read_opening(source: string, start: number) {
  let index = start + 1;
  while (index < source.length && !/[\t\n\r />]/.test(source[index])) index++;
  const name = source.slice(start + 1, index);
  const attributes: Attribute[] = [];

  while (index < source.length) {
    const beforeSpace = index;
    while (SPACE.test(source[index] ?? "")) index++;
    if (source[index] === ">") return { name, attributes, end: index + 1, empty: false };
    if (source.startsWith("/>", index)) return { name, attributes, end: index + 2, empty: true };
    if (index === beforeSpace) invalid("missing opening-tag attribute separator");
    if (attributes.length >= 256) invalid("too many attributes on an element");

    const keyStart = index;
    while (index < source.length && !/[\t\n\r =/>]/.test(source[index])) index++;
    const key = source.slice(keyStart, index);
    if (!is_valid_hson_attribute_name(key)) invalid(`invalid Hson attribute name "${key}"`);

    const afterKey = index;
    while (SPACE.test(source[index] ?? "")) index++;
    if (source[index] !== "=") {
      attributes.push({ name: key, value: key, bare: true });
      index = afterKey;
      continue;
    }
    index++;
    while (SPACE.test(source[index] ?? "")) index++;
    const quote = source[index];
    if (quote === '"' || quote === "'") {
      const end = source.indexOf(quote, index + 1);
      if (end < 0) invalid(`attribute "${key}" has an unterminated quoted value`);
      attributes.push({ name: key, value: source.slice(index + 1, end) });
      index = end + 1;
    } else {
      const valueStart = index;
      // A slash adjacent to an unquoted value belongs to that value.
      while (index < source.length && !/[\t\n\r >]/.test(source[index])) index++;
      const value = source.slice(valueStart, index);
      if (value === "" || (value === "/" && source[index] === ">") || /["'<`]/.test(value)) {
        invalid(`attribute "${key}" has an invalid unquoted value`);
      }
      attributes.push({ name: key, value });
    }
  }
  return invalid("unterminated opening tag");
}

function normalize_attributes(attributes: Attribute[], svg: boolean, exactRuntimeIdentity: boolean) {
  const kept = new Map<string, Attribute>();
  let classCount = 0;
  const classes = new Set<string>();
  for (const attribute of attributes) {
    const lower = attribute.name.toLowerCase();
    if (lower.startsWith(HSON_META_TRANSIT_PREFIX) || lower.startsWith(_TRANSIT_PREFIX)) {
      const family = lower.startsWith(HSON_META_TRANSIT_PREFIX) ? "Hson metadata" : "ordinary-attribute";
      invalid(`externally authored private ${family} transit name "${attribute.name}" is forbidden`);
    }
    const metadata = lower.startsWith(HSON_META_MARKUP_PREFIX);
    const namespace = lower === "xmlns" || lower.startsWith("xmlns:");
    const key = metadata || namespace || !svg ? lower : attribute.name;
    const existing = kept.get(key);
    if (metadata && existing) invalid(`duplicate Hson metadata attribute "${attribute.name}"`);
    if ((namespace || svg) && existing) invalid(`duplicate XML attribute "${attribute.name}"`);
    if (!svg && key === "class") {
      classCount++;
      for (const token of attribute.value.split(/\s+/)) {
        if (token) classes.add(token);
      }
    }
    kept.set(key, { name: metadata ? lower : (existing?.name ?? attribute.name), value: attribute.value, ...(attribute.bare ? { bare: true } : {}) });
  }
  if (!exactRuntimeIdentity && kept.has("hson:quid")) {
    _throw_transform_err(
      "generated runtime QUID metadata is invalid in portable Transform input",
      "parse-html", undefined, undefined, { code: "PORTABLE_RUNTIME_QUID_FORBIDDEN", stage: "source-admission" },
    );
  }
  const classAttr = kept.get("class");
  if (classCount > 1 && classAttr) {
    classAttr.value = [...classes].join(" ");
    delete classAttr.bare;
  }
  return kept.values();
}

/**
 * Normalize the supported HTML spellings before handing XML syntax to the
 * platform reader. The stack supplies lexical namespace/HTML context only.
 */
export function normalize_html_source_attributes(source: string, exactRuntimeIdentity = false): string {
  if (source.length > MAX_SOURCE) invalid("HTML/XML source exceeds the code unit limit");
  // A bare HTML doctype is an HTML serialization convention and never reaches
  // the XML parser. DTD subsets, external IDs and declarations are forbidden.
  source = source.replace(/^\ufeff?(?:<\?xml[\t\r\n ]+version=(?:"1\.0"|'1\.0')(?:[\t\r\n ]+encoding=(?:"UTF-8"|'UTF-8'|"utf-8"|'utf-8'))?[\t\r\n ]*\?>)?/, "");
  source = source.replace(/^[\t\n\r ]*<!doctype[\t\n\r ]+html[\t\n\r ]*>/i, "");
  if (XML_CHARACTER.test(source)) invalid("invalid XML character");

  const contexts: Context[] = [];
  const output: string[] = [];
  let elements = 0;
  let cursor = 0;
  let textStart = 0;
  while (cursor < source.length) {
    const lt = source.indexOf("<", cursor);
    if (lt < 0) break;
    cursor = lt + 1;
    if (!TAG_START.test(source[cursor] ?? "")) continue;
    output.push(escape_text(source.slice(textStart, lt)));

    const comment = source.startsWith("<!--", lt);
    const cdata = source.startsWith("<![CDATA[", lt);
    const instruction = source.startsWith("<?", lt);
    if (comment || cdata || instruction) {
      const first = lt + (comment ? 4 : cdata ? 9 : 2);
      const closer = comment ? "-->" : cdata ? "]]>" : "?>";
      const end = source.indexOf(closer, first);
      if (end < 0) invalid("unterminated XML comment, CDATA or processing instruction");
      if (instruction && /^xml(?:[\t\r\n ]|$)/i.test(source.slice(first, end))) invalid("unsupported XML declaration");
      if (comment) decode_html_text_boundary(source.slice(first, end), "parse-html");
      cursor = end + closer.length;
      output.push(source.slice(lt, cursor));
    } else if (source[cursor] === "!") {
      invalid("unsupported HTML/XML declaration");
    } else if (source[cursor] === "/") {
      const match = /^<\/([^\t\n\r />]+)[\t\n\r ]*>/.exec(source.slice(lt, source.indexOf(">", cursor) + 1));
      if (!match || contexts.at(-1)?.name !== match[1]) invalid("unmatched or malformed closing tag");
      contexts.pop();
      cursor = lt + match[0].length;
      output.push(match[0]);
    } else {
      const current = read_opening(source, lt);
      if (++elements > MAX_ELEMENTS || contexts.length >= MAX_DEPTH) invalid("HTML/XML source exceeds element limits");
      const lower = current.name.toLowerCase();
      const parent = contexts.at(-1);
      const member = parent?.name.toLowerCase() === OBJ_TAG;
      const authoredDefault = current.attributes.find(({ name }) => name === "xmlns")?.value;
      const htmlParent = parent === undefined || parent.html || parent.name.toLowerCase() === "foreignobject";
      const svg = !member && (lower === "svg" || authoredDefault === SVG_NS
        || (parent?.svg === true && parent.name.toLowerCase() !== "foreignobject"));
      const html = !svg && !current.name.includes(":")
        && (authoredDefault === undefined ? htmlParent : authoredDefault === HTML_NS);
      const attributes = [...normalize_attributes(current.attributes, !html, exactRuntimeIdentity)];
      const bindings = namespace_bindings(attributes, parent?.bindings ?? INITIAL_BINDINGS);
      require_xml_name(current.name, bindings);
      const expandedAttributes = new Set<string>();
      const header = [`<${current.name}`];
      for (const { name, value, bare } of attributes) {
        const colon = name.indexOf(":");
        const uri = colon < 0 ? undefined : bindings.get(name.slice(0, colon));
        const metadata = name.startsWith(HSON_META_MARKUP_PREFIX);
        const namespace = name === "xmlns" || name.startsWith("xmlns:");
        // XML already binds this prefix. Preserve the explicit declaration
        // through native readers that omit it from the decoded attributes.
        const transit = name === "xmlns:xml"
          || (colon >= 0 && uri === undefined && !namespace && (html || (svg && name === "xlink:href")));
        const parserName = metadata ? hson_metadata_transit_name(name)
          : transit ? ordinary_attr_transit_name(name) : name;
        if (!metadata && !transit && !namespace) {
          require_xml_name(name, bindings);
          if (uri !== undefined) {
            const expandedName = uri + "\0" + name.slice(colon + 1);
            if (expandedAttributes.has(expandedName)) invalid("duplicate expanded XML attribute name");
            expandedAttributes.add(expandedName);
          }
        }
        const decodedValue = bare && html && !namespace && !metadata && uri === undefined ? name.toLowerCase() : value;
        header.push(` ${parserName}="${escape_attribute(decodedValue, !metadata && !namespace && (html || transit))}"`);
      }
      const empty = current.empty || (!member && html && is_html_void_element(lower));
      header.push(empty ? "/>" : ">");
      output.push(header.join(""));
      cursor = current.end;
      if (!current.empty && empty && source.startsWith(`</${current.name}>`, cursor)) {
        cursor += current.name.length + 3;
      }
      if (!empty) {
        contexts.push({ name: current.name, svg, html, bindings });
        if (!member && html && /^(?:script|style|title|textarea)$/.test(lower)) {
          const close = new RegExp(`</${lower}(?=[\\t\\n\\r />])`, "gi");
          close.lastIndex = cursor;
          const match = close.exec(source);
          if (!match) invalid(`unclosed ${lower} element`);
          const body = source.slice(cursor, match.index);
          output.push(lower === "script" || lower === "style"
            ? encode_html_raw_text(decode_html_raw_text(body, "parse-html"))
            : body.startsWith("/*hson-raw:")
              ? decode_html_raw_text(body, "parse-html").map(encode_html_text_leaf).join("")
              : escape_text(body));
          cursor = match.index;
        }
      }
    }
    textStart = cursor;
  }
  if (contexts.length) invalid("unclosed HTML/XML element");
  output.push(escape_text(source.slice(textStart)));
  const normalized = output.join("");
  if (normalized.length > MAX_SOURCE * 4) invalid("normalized HTML/XML exceeds the code unit limit");
  return normalized;
}
