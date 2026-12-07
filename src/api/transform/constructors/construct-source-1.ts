// construct-source-1.ts

import { HsonNode } from "../../../core/types.js";
import { HsonSourceConstructor_2 } from "../../../types/constructor.types.js";
import { JsonValue } from "../../../core/types.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { html_reader } from "#hson-html-source";
import { parse_html_string } from "../parsers/parse-html.js";
import { from_element_children, from_untrusted_element, parse_html_input } from "../parsers/html-source.window.js";
import { parse_hson } from "../parsers/parse-hson.js";
import { parse_json } from "../parsers/parse-json.js";
import { construct_output_2 } from "./construct-output-2.js";
import { SourceConstructor_1 } from "../../../types/constructor.types.js";
import type { TransformFrame, TransformOutput } from "../transform.types.js";

import { admit_exact_portable_node } from "../node-exact.js";
import { detach_hson_root_value } from "../utils/node-utils/detach-hson-root-value.js";

/**
 * Per-call HTML parsing options for `construct_source_1.fromHtml()`.
 */
export interface HtmlSourceOptions {
  /** Per-call override for HTML sanitization.
   *
   * SAFE pipeline (`pipelineOptions.unsafe === false`):
   *  - `sanitize !== false` → the platform sanitizer.
   *  - `sanitize === false` → raw HTML via the common HTML/XML decoder (no DOMPurify).
   *
   * UNSAFE pipeline (`pipelineOptions.unsafe === true`):
   *  - This flag is ignored; HTML is always parsed via the common HTML/XML decoder.
   */
  sanitize?: boolean;
}

/**
 * Unified Hson source constructor (NEW).
 *
 * This is stage 1 of the NEW pipeline:
 *   - It accepts *source formats* (HTML / JSON / Hson / DOM / IR),
 *   - Parses external formats or exactly admits complete portable node input,
 *   - Then hands that frame to `construct_output_2` (stage 2).
 *
 * It does **not** attach anything to the DOM.
 *
 * Trust model:
 * - `pipelineOptions.unsafe === false` (SAFE pipeline):
 *   - HTML sources are sanitized by default (the platform sanitizer).
 *   - You may override per-call with `{ sanitize: false }` if the HTML is
 *     truly internal / trusted. Doing that on untrusted content is a security risk.
 *
 * - `pipelineOptions.unsafe === true` (UNSAFE pipeline):
 *   - HTML sources bypass sanitization and go through the common HTML/XML decoder.
 *   - Intended only for trusted, developer-authored content (fixtures, demos).
 *
 * Non-HTML sources (JSON / Hson / Node):
 * - Are treated as *structural* inputs.
 * - Are **not** passed through DOMPurify here.
 * - If they encode HTML AST and you want HTML-style sanitization, you must do
 *   that explicitly later (e.g. Node → HTML → DOMPurify → Node).
 *
 * @param pipelineOptions - Pipeline configuration (safe vs unsafe parsing).
 * @returns Stage-1 constructor API for privately owned source graph state.
 */
export function construct_source_1(
  pipelineOptions: { unsafe: boolean } = { unsafe: false }
): SourceConstructor_1 {
  function html_output(node: HsonNode, input: string, sanitized: boolean): TransformOutput {
    // The complete child is portable. Retain the source root in the frame.
    if (node.$_content.length === 1) admit_exact_portable_node(node.$_content[0], "fromHtml");
    const frame: TransformFrame = {
      input, node,
      meta: { origin: "html", unsafePipeline: pipelineOptions.unsafe, sanitized, rawInput: input },
    };
    return construct_output_2(frame);
  }

  return {
    fromHtml(
      input: string | Element,
      options: HtmlSourceOptions = { sanitize: true }
    ): TransformOutput {
      const raw = typeof input === "string" ? input : "[Element]";
      const sanitized = !pipelineOptions.unsafe && options.sanitize !== false;
      const node = typeof input === "string" ? parse_html_string(input, sanitized, html_reader)
        : sanitized ? from_untrusted_element(input) : parse_html_input(input);

      return html_output(node, raw, sanitized);
    },

    /**
     * JSON → Hson Node.
     *
     * Accepts a JSON string or parsed JSON value and normalizes it to HsonNode.
     *
     * Security notes:
     * - JSON here is treated as *structured data*, not markup.
     * - No HTML sanitization is applied at this stage.
     * - If your JSON encodes an HTML-like AST and you want HTML-style
     *   sanitization, you must opt into that later (Node → HTML → DOMPurify → Node).
     */
    fromJson(input: string | JsonValue): TransformOutput {
      const node: HsonNode = parse_json(input);
      const raw: string =
        typeof input === "string" ? input : "[JSON value]";

      const frame: TransformFrame = {
        input: raw,
        node,
        meta: {
          origin: "json",
          unsafePipeline: pipelineOptions.unsafe,
          sanitized: false,
        },
      };

      return construct_output_2(frame);
    },

    /**
     * Hson text → direct Hson Node constructor.
     *
     * Retains the source until `.toNode()` (or a cross-format conversion)
     * invokes the existing Hson parser. A successful parse is cached within
     * this source frame.
     *
     * Security notes:
     * - Hson is treated as an internal/intermediate format.
     * - No HTML sanitization is applied here.
     * - If your Hson ultimately encodes risky HTML, that must be handled
     *   at the HTML stage, not here.
     */
    fromHson(input: string): HsonSourceConstructor_2 {
      let frame: TransformFrame | undefined;

      const getFrame = (): TransformFrame => {
        if (frame) return frame;

        const parserRoot = parse_hson(input);
        frame = {
          input,
          node: detach_hson_root_value(parserRoot),
          meta: {
            origin: "hson-text",
            unsafePipeline: pipelineOptions.unsafe,
            sanitized: false,
          },
        };
        return frame;
      };

      const getOutput = (): TransformOutput => construct_output_2(getFrame());

      return {
        toNode(): HsonNode {
          return getOutput().toNode();
        },
        toBinary() {
          return getOutput().toBinary();
        },
        toHson() {
          return getOutput().toHson();
        },
        toJson() {
          return getOutput().toJson();
        },
        toHtml() {
          return getOutput().toHtml();
        },
      };
    },

    /**
     * Node → Node (identity entrypoint).
     *
     * Initializes the pipeline from an existing HsonNode.
     * Useful for:
     * - advanced workflows,
     * - tests,
     * - internal transforms/adapters.
     *
     * No sanitization is applied; the node is assumed to already be in
     * canonical Node form. If it originated from untrusted HTML, that choice
     * should already be reflected in how it was constructed.
     */
    fromNode(input: HsonNode): TransformOutput {
      const node = admit_exact_portable_node(input, "fromNode");
      const frame: TransformFrame = {
        input: "[HsonNode]",
        node,
        meta: {
          origin: "node",
          unsafePipeline: pipelineOptions.unsafe,
          sanitized: false,
        },
      };

      return construct_output_2(frame);
    },

    /**
     * `document.querySelector(selector).innerHTML` → Hson Node.
     *
     * Snapshot helper for existing DOM. Semantics:
     * - Traverses the matched element's children using the current trust mode:
     *     - if `pipelineOptions.unsafe === true` → no sanitization,
     *     - if `pipelineOptions.unsafe === false` → sanitize by default.
     *
     * This Transform-only helper intentionally snapshots children. It is
     * distinct from `hson.liveTree.queryDom(...).graft()`, which treats the
     * selected Element itself as the managed root.
     *
     * A missing selector throws a structured transform error.
     */
    queryDOM(selector: string): TransformOutput {
      const element = document.querySelector<HTMLElement>(selector);

      if (!element) {
        _throw_transform_err(
          `queryDOM(): no element for selector "${selector}"`,
          "queryDOM",
          selector
        );
      }

      return html_output(from_element_children(element, !pipelineOptions.unsafe), "[Element children]", !pipelineOptions.unsafe);
    },

    /**
     * `document.body.innerHTML` → Hson Node.
     *
     * Snapshot helper for the entire page.
     *
     * Behavior:
     * - Throws a structured transform error if `document.body` is unavailable.
     * - Delegates to `.fromHtml(body.innerHTML)` using the *current* pipeline’s
     *   safe/unsafe mode (same as `queryDOM`).
     *
     * This Transform-only helper intentionally snapshots body children. It is
     * distinct from `hson.liveTree.queryBody().graft()`, which treats the body
     * Element itself as the managed root.
     */
    queryBody(): TransformOutput {
      const body = document.body as HTMLElement | null;

      if (!body) {
        _throw_transform_err(
          "queryBody(): document.body is not available",
          "queryBody"
        );
      }

      return html_output(from_element_children(body, !pipelineOptions.unsafe), "[Body children]", !pipelineOptions.unsafe);
    },
  };
}
