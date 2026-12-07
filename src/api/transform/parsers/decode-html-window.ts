import { SOURCE_ENVELOPE, HTML_NS } from "./html-markup.js";

export type DomParserConstructor = new () => DOMParser;

/** A terminal PI proves completion without recognizing any diagnostic element. */
export function decode_html_window(envelope: string, Parser: DomParserConstructor = DOMParser): Element {
  const candidate = "hson-source-complete";
  // Choose a marker absent from the complete bounded input.
  let target = candidate;
  if (envelope.includes(target)) {
    const authored = new Set(envelope.match(/hson-source-complete-[0-9]+/g));
    let suffix = 0;
    do { target = `${candidate}-${suffix++}`; } while (authored.has(target));
  }
  const document = new Parser().parseFromString(`${envelope}<?${target}?>`, "application/xml");
  const root = document.documentElement;
  const terminal = document.lastChild;
  if (root?.tagName !== SOURCE_ENVELOPE || root.namespaceURI !== HTML_NS
    || document.firstChild !== root || root.nextSibling !== terminal
    || terminal?.nodeType !== 7 || terminal.nodeName !== target) {
    throw new Error("HTML/XML parsing did not reach the end of the source");
  }
  return root;
}
