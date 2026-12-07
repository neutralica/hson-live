/*!
 * @license XML decoding uses @federicocarboni/saxe, Apache-2.0.
 * See licenses/federicocarboni-saxe.txt in the hson-live package.
 */
import { SaxNamespaceParser } from "@federicocarboni/saxe";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { HTML_NS, SOURCE_ENVELOPE, type MarkupElement, type MarkupNode } from "./html-markup.js";

type DecodedElement = MarkupElement & { childNodes: MarkupNode[] };

export function decode_html_headless(envelope: string): MarkupElement {
  const elements: DecodedElement[] = [];
  let documentElement: DecodedElement | undefined;
  let text: string[] = [];
  let inCdata = false;

  function append(node: MarkupNode) {
    elements.at(-1)?.childNodes.push(node);
  }

  function flush_text() {
    if (text.length > 0 || inCdata) {
      append({ nodeType: inCdata ? 4 : 3, textContent: text.join("") });
      text = [];
    }
  }

  const parser = new SaxNamespaceParser({
    startTag(name, attributes) {
      flush_text();
      const childNodes: MarkupNode[] = [];
      const element: DecodedElement = {
        nodeType: 1,
        tagName: name.name,
        namespaceURI: name.namespace || null,
        attributes: Array.from(attributes, ([key, value]) => ({
          name: key.name,
          localName: key.localName,
          namespaceURI: key.namespace || null,
          value,
        })),
        childNodes,
        get textContent() {
          return childNodes
            .filter((child) => child.nodeType === 1 || child.nodeType === 3 || child.nodeType === 4)
            .map((child) => child.textContent)
            .join("");
        },
      };
      append(element);
      documentElement ??= element;
      elements.push(element);
    },
    endTag() {
      flush_text();
      elements.pop();
    },
    text(content) {
      // The reader can split text at entity references within one DOM Text node.
      text.push(content);
    },
    comment(content) {
      flush_text();
      append({ nodeType: 8, textContent: content });
    },
    processingInstruction(_target, content) {
      flush_text();
      append({ nodeType: 7, textContent: content });
    },
    startCDataSection() {
      flush_text();
      inCdata = true;
    },
    endCDataSection() {
      flush_text();
      inCdata = false;
    },
  }, {
    dtd: "prohibit",
    maxElementDepth: 128,
    // The common source bound already limits names, attributes, text and
    // namespace declarations. Keep the reader's own bounds within that input.
    maxNameLength: envelope.length,
    maxAttributesLength: envelope.length,
    maxTextLength: envelope.length,
    maxNamespacePrefixes: envelope.length,
  });

  try {
    parser.parse(envelope);
  } catch (cause) {
    _throw_transform_err("HTML/XML parsing failed", "parse-html", undefined, cause, {
      stage: "source-decoding",
    });
  }
  if (documentElement?.tagName !== SOURCE_ENVELOPE || documentElement.namespaceURI !== HTML_NS) {
    _throw_transform_err("HTML/XML document element is missing", "parse-html", undefined, undefined, {
      stage: "source-decoding",
    });
  }
  return documentElement;
}
