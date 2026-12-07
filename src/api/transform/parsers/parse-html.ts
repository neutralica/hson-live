// parse-html.ts
import { parseDocument } from "htmlparser2";
import { isComment, isTag, isText } from "./html-source-node.js";

import { HsonNode } from "../../../core/types.js";
import { ROOT_TAG, ELEM_TAG, STR_TAG, EVERY_VSN, VAL_TAG, OBJ_TAG, ARR_TAG, II_TAG, HSON_SYS_PREFIX, HTML_KEY_PREFIX } from "../../../core/constants.js";
import { CREATE_NODE } from "../../../core/factories.js";
import { is_Primitive, is_string } from "../../../core/value-guards.js";
import { _snip } from "../utils/sys-utils/snip.utils.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { parse_html_attrs } from "../utils/html-utils/parse_html_attrs.js";
import { coerce } from "../utils/primitive-utils/coerce-string.utils.js";
import { assert_invariants } from "../../../core/assert-invariants.js";
import { expand_entities } from "../utils/html-preflights/expand-entities.js";
import { expand_flags } from "../utils/html-preflights/expand-flags.js";
import { expand_void_tags } from "../utils/html-preflights/expand-self-closing.js";
import { escape_text } from "../utils/html-preflights/escape-text.js";
import { strip_html_comments } from "../utils/html-preflights/strip-html-comments.js";
import { wrap_cdata } from "../../../safety/wrap-cdata.js";
import { optional_endtag_preflight } from "../utils/html-preflights/optional-endtag.js";
import { escape_attr_angles } from "../../../safety/escape_angles.js";
import { quote_unquoted_attrs } from "../utils/html-preflights/quoted-unquoted.js";
import { normalize_html_source_attributes } from "../utils/html-preflights/ordinary-attribute-transit.js";
import { encode_hson_metadata_transit } from "../utils/html-preflights/hson-metadata-transit.js";
import { namespace_svg } from "../utils/html-preflights/namespace-svg.js";
import { is_Node, is_indexed } from "../../../core/node-guards.js";
import { Primitive } from "../../../core/types.js";
import { should_try_optional_endtags, should_try_void_expand } from "../utils/html-preflights/preflight-helpers.js";
import { decode_html_key_tag } from "../utils/html-utils/encode-html-tag.js";
import { esc_attrs_quoted_angles } from "../utils/html-preflights/preflight-attrs-escaping.js";
import {
    assign_ingested_hson_node_quid,
    scan_ingested_hson_node_quids,
} from "../utils/hson-utils/quid-ingress.js";
import { normalize_hson_array_index_order } from "../../../core/hson-array-indexes.js";
import { classify_ordinary_hson_structure } from "../../../core/hson-structural-mode.js";
import { decode_html_raw_text, decode_html_text_boundary } from "../utils/html-utils/html-text-transport.js";



/**
 *DEBUG - remove when clear 
 **/
function find_invalid_xml_char(s: string): { index: number; code: number } | null {
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        // XML 1.0 valid chars:
        // #x9 | #xA | #xD | [#x20-#xD7FF] | [#xE000-#xFFFD]
        if (
            c === 0x9 || c === 0xA || c === 0xD ||
            (c >= 0x20 && c <= 0xD7FF) ||
            (c >= 0xE000 && c <= 0xFFFD)
        ) {
            continue;
        }
        return { index: i, code: c };
    }
    return null;
}

function snip_context(s: string, at: number, radius = 80): string {
    const start = Math.max(0, at - radius);
    const end = Math.min(s.length, at + radius);
    return s.slice(start, end)
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n');
}

/**
 * Parse HTML/XML (trusted or pre-sanitized) into a rooted `HsonNode` tree.
 *
 * Input forms:
 * - `string`:
 *     - Runs a preflight pipeline to coerce HTML into XML-safe markup
 *       before parsing.
 * - `Element`:
 *     - Skips string preprocessing and converts the element subtree
 *       directly via `convert`.
 *
 * String pipeline (high level):
 * 1. Strip HTML comments (`strip_html_comments`).
 * 2. Expand boolean/flag attributes (`expand_flags`).
 * 3. Escape text + expand entities (`escape_text`, `expand_entities`).
 * 4. Add required SVG namespace handling (`namespace_svg`).
 * 5. Normalize unquoted HTML attribute values.
 * 6. Apply duplicate policy and encode XML-hostile ordinary names.
 * 7. Encode syntactic `hson:*` names with the dedicated private transit codec.
 * 8. Attempt XML parse via `DOMParser("application/xml")`.
 * 9. On parse errors, apply gated repairs in order:
 *    - Patch bare ampersands (`amp_fix`) for entity errors.
 *    - Quote unquoted attrs (`quote_unquoted_attrs`) and re-amp-fix.
 *    - Escape literal `<` inside attrs (`escape_attr_angles`).
 *    - Expand void tags (`expand_void_tags`) and re-amp-fix.
 *    - Balance optional end tags (`optional_endtag_preflight`).
 *    - If the error is “extra content”, wrap in `<_hson_root>…</_hson_root>` and retry,
 *      optionally re-running void expansion on the wrapped source.
 * 10. If parsing still fails, throw a transform error with context.
 * 11. Enumerate attributes, decode Hson transit names, and construct the graph.
 * 12. Wrap as `_hson_root` and validate with `assert_invariants`.
 *
 * @param input - Raw HTML/XML string or an existing `Element` subtree.
 * @returns A `_hson_root`-wrapped `HsonNode` tree ready for downstream use.
 * @see convert
 * @see wrap_as_root
 * @see assert_invariants
 */
type ElementProvenanceRecorder = (node: HsonNode, element: Element) => void;

type ParsedHtmlElementProvenance = Readonly<{
    root: HsonNode;
    elements: ReadonlyMap<HsonNode, Element>;
}>;

export function parse_html(input: string | Element): HsonNode {
    return parse_html_internal(input, false);
}

/** @internal Local LiveTree realization ingress; never ordinary Transform. */
export function parse_html_exact_runtime(input: string | Element): HsonNode {
    return parse_html_internal(input, true);
}

/** Parse one realized Element while retaining exact ordinary-node provenance. @internal */
export function parse_html_with_element_provenance(
    input: Element,
): ParsedHtmlElementProvenance {
    const elements = new Map<HsonNode, Element>();
    const root = convert_html_element(input, false, true, (node, element) => {
        elements.set(node, element);
    });
    return Object.freeze({ root, elements });
}

function parse_html_internal(
    input: string | Element,
    exactRuntimeIdentity: boolean,
): HsonNode {
    let inputElement: Element;
    const allowHsonTransit = typeof input === "string";
    if (typeof input === "string") {
        const stripped = strip_html_comments(input, true);
        const bools = expand_flags(stripped);
        const safe = escape_text(bools);
        const ents = expand_entities(safe);

        // Normalize the XML-hostile parts of HTML before the first XML parse.
        // These are safe structural preflights, not speculative repairs:
        // - quote unquoted attribute values: <div data-x=a:b> → <div data-x="a:b">
        // - mangle illegal XML attribute names after values are quoted
        // - expand void HTML tags: <input ...> → <input ... />
        const svgSafe = namespace_svg(ents);
        const ordinaryTransitSafe = normalize_html_source_attributes(
            svgSafe,
            { encodeTransit: true },
        );
        const hsonTransitSafe = encode_hson_metadata_transit(ordinaryTransitSafe);
        const voidSafe = expand_void_tags(hsonTransitSafe);
        // Make quoted attribute values XML-safe before the first parse.
        // Firefox rejects bare `&` in quoted attrs such as url('a&b.png'), even
        // when Chrome's XML parser appears to tolerate it.
        let xmlSrc = esc_attrs_quoted_angles(voidSafe);
        // Establish the existing source ROOT before XML parsing for fragments.
        // This includes leading text, which XML diagnostic wording does not
        // reliably classify as "extra content" across browser engines.
        const sourceChildren = parseDocument(xmlSrc, { xmlMode: true, recognizeSelfClosing: true })
            .children.filter(child => isTag(child) || (isText(child) && child.data.trim() !== '')
                || (isComment(child) && child.data.startsWith('hson-text')));
        if (sourceChildren.length > 1 || (sourceChildren.length === 1 && isText(sourceChildren[0]))) {
            xmlSrc = `<${ROOT_TAG}>${xmlSrc}</${ROOT_TAG}>`;
        }
        const parser = new DOMParser();
        let parsed = parser.parseFromString(xmlSrc, "application/xml");
        let err = parsed.querySelector("parsererror");

        const errText = () => (err?.textContent ?? "");
        const hasErr = () => Boolean(err);

        // single helper to reduce drift + ensure we re-read parsererror each time

        const tryParse = (candidate: string, label: string) => {
            // commit the candidate to xmlSrc *before* parsing, so later steps repair the current text
            xmlSrc = candidate;

            parsed = parser.parseFromString(xmlSrc, "application/xml");
            err = parsed.querySelector("parsererror");

            //  trace label 
            // console.log(`tryParse:${label} err=${!!err}`);
        };

        // amp-fix is dangerous; only apply when parser error looks entity-related
        const amp_fix = (src: string) =>
            src.replace(
                /&(?!(?:#\d+|#x[0-9a-fA-F]+|[A-Za-z][A-Za-z0-9]{1,31});)/g,
                "&amp;"
            );

        // ---- Repair pass (gated, ordered, no duplicates) ----

        if (hasErr()) {
            const msg = errText();

            // 0) Invalid XML control chars: bail early with a good message (your existing logic)
            const bad = find_invalid_xml_char(xmlSrc);
            if (bad) {
                const hex = `0x${bad.code.toString(16).toUpperCase()}`;
                const ctx = snip_context(xmlSrc, bad.index);
                _throw_transform_err(
                    `XML parse failed: invalid control character ${hex} at index ${bad.index}\n` +
                    `Context: “…${ctx}…”`,
                    "parse-html"
                );
            }

            // 1) Entity / ampersand problems: only then amp-fix
            // (Patterns vary by engine; keep loose but still clearly entity-related.)
            if (/Entity|reference to entity|The entity name must immediately follow the '&' in the entity reference/i.test(msg)) {
                tryParse(amp_fix(xmlSrc), "amp_fix(entity)");
            }
        }

        if (hasErr()) {
            const msg = errText();

            // 2) Unquoted attribute values: only then quote them (and re-run amp fix once)
            // IMPORTANT: do NOT run this for tag mismatch errors; it's a regex and can worsen things.
            if (
                /AttValue|attribute value|expected ['"]|quotation mark|not well-formed/i.test(msg) &&
                /=([^\s"'=<>`]+)/.test(xmlSrc)
            ) {
                const quoted = quote_unquoted_attrs(xmlSrc);
                // quoting can introduce bare &, so do amp_fix once immediately after
                tryParse(amp_fix(quoted), "quote_unquoted_attrs(+amp_fix)");
            }
        }
        if (hasErr()) {

            // 3) Literal '<' inside attribute values
            // DOMParser messages vary; keep it narrow-ish but not brittle.
            const msg = errText();
            // raw < inside a quoted attribute value
            if (/[A-Za-z_:][\w:.-]*\s*=\s*"(?:[^"]*<[^"]*)"/.test(xmlSrc) ||
                /[A-Za-z_:][\w:.-]*\s*=\s*'(?:[^']*<[^']*)'/.test(xmlSrc)) {
                tryParse(escape_attr_angles(xmlSrc), "escape_attr_angles(< in attr)");
            }

        }
        if (hasErr()) {
            const msg = errText();
            // 4) Void tags left unclosed: only then expand void tags (and re-run amp_fix once)
            if (should_try_void_expand(msg)) {
                const voidFixed = expand_void_tags(xmlSrc);
                tryParse(amp_fix(voidFixed), "expand_void_tags(+amp_fix)");
            }
        }

        if (hasErr()) {
            const msg = errText();

            // 5) Optional end tags (<li>, <p>) only: THEN run optional_endtag_preflight
            if (should_try_optional_endtags(msg)) {
                const balanced = optional_endtag_preflight(xmlSrc);
                tryParse(balanced, "optional_endtag_preflight(li/p only)");
            }
        }

        if (hasErr()) {
            const msg = errText();

            // 6) Multiple top-level nodes ("extra content"): wrap a root and retry.
            if (/extra content|junk after document element|no root element found|Unexpected token:\s*</i.test(msg)) {
                // keep a local candidate so we can apply *post-wrap* repairs to the wrapped source.
                let wrapped = `<${ROOT_TAG}>\n${xmlSrc}\n</${ROOT_TAG}>`;

                // optional endtag pass (safe-ish) on the wrapped source.
                wrapped = optional_endtag_preflight(wrapped);

                // Attempt parse of the wrapped source.
                tryParse(wrapped, "wrap_root(+optional_endtag_preflight)");

                // If wrapping exposed a void-tag mismatch (embed/input/meta/etc),
                // apply expand_void_tags to the *wrapped* string (NOT the old xmlSrc) and retry.
                if (hasErr()) {
                    const msg2 = errText();
                    if (should_try_void_expand(msg2)) {
                        const voidFixedWrapped = expand_void_tags(wrapped);
                        // quoting/void expansion can surface bare '&' in some broken inputs → amp_fix once.
                        tryParse(amp_fix(voidFixedWrapped), "wrap_root(+optional_endtag_preflight+void_expand)");
                    }
                }

                // OPTIONAL: give optional_endtag_preflight a second shot after void-fix:
                /*
                if (hasErr()) {
                  const msg3 = errText();
                  if (should_try_optional_endtags(msg3)) {
                    const balanced2 = optional_endtag_preflight(wrapped);
                    tryParse(balanced2, "wrap_root(+optional_endtag_preflight#2)");
                  }
                }
                */
            }
        }

        if (hasErr()) {
            const msg = errText();
            _throw_transform_err(
                `XML parse failed:\n${msg}\n` +
                `Snippet:\n${snip_context(xmlSrc, 0)}`,
                "parse-html"
            );
        }

        inputElement = parsed.documentElement!;
    } else {
        inputElement = input;
    }
    return convert_html_element(inputElement, allowHsonTransit, exactRuntimeIdentity);
}

function convert_html_element(
    input: Element,
    allowHsonTransit: boolean,
    exactRuntimeIdentity: boolean,
    recordElement?: ElementProvenanceRecorder,
): HsonNode {
    const actualContentRootNode = convert(input, undefined, allowHsonTransit, recordElement, exactRuntimeIdentity);
    const final = normalize_hson_array_index_order(
        wrap_as_root(actualContentRootNode),
        "parse-html",
    );

    scan_ingested_hson_node_quids(final, "parse-html");
    assert_invariants(final, "parse-html");
    return final;
}

// --- recursive conversion function ---
/**
 * Recursively convert a DOM `Element` subtree into a `HsonNode` subtree.
 *
 * Responsibilities:
 * - Validate tag semantics and lower reserved transport VSNs before ordinary
 *   HTML element construction.
 *   - Reject unknown tags starting with `_` that are not recognized VSNs.
 * - Parse attributes and meta via `parse_html_attrs`.
 * - Handle special raw-text elements (`<style>`, `<script>`):
 *   - Decode trusted lexical RAWTEXT transport without trimming or CDATA
 *     interpretation. Direct Element ingress keeps its literal text.
 * - Convert children:
 *   - Calls `elementToNode` to transform child DOM nodes into a mix of
 *     primitives and `HsonNode`s.
 *   - Wrap primitives into `_hson_str` or `_hson_val` nodes as appropriate.
 * - Handle VSN tags explicitly:
 *   - `<_hson_val>`:
 *       - Enforce exactly one payload value.
 *       - Coerce strings to non-string primitives via `coerce`.
 *       - Reject any payload that still resolves to a string.
 *   - `<_hson_obj>`:
 *       - Children treated as property nodes, returned as `_hson_obj`.
 *   - `<_hson_arr>`:
 *       - Children must be valid index tags, returned as `_hson_arr`.
 *   - `<_hson_ii>`:
 *       - Must have exactly one child, returned as `_hson_ii` with optional meta.
 *   - `_hson_elem` and `_hson_str` HTML carrier elements are obsolete and reject.
 * - Default HTML element path:
 *   - Scalar children of object members construct an OBJ relationship directly.
 *   - For zero children:
 *       - Produce an element with empty content.
 *   - For a single cluster child (`_hson_obj`, `_hson_arr`, `_hson_elem`):
 *       - Pass through the cluster unchanged.
 *   - For mixed/multiple non-cluster children:
 *       - Wrap once in `_hson_elem` to form a pure element-mode cluster.
 *
 * @param el - DOM element to convert.
 * @returns A `HsonNode` representing the converted subtree.
 * @see elementToNode
 * @see parse_html_attrs
 */
function convert(
    el: Element,
    parentTag?: string,
    allowHsonTransit = false,
    recordElement?: ElementProvenanceRecorder,
    exactRuntimeIdentity = false,
): HsonNode {
    const baseTag = el.tagName;
    const tagLower = baseTag.toLowerCase();
    const encoded = tagLower.startsWith(HTML_KEY_PREFIX);
    const dec = decode_html_key_tag(tagLower);
    if (encoded && parentTag !== OBJ_TAG) {
        _throw_transform_err(
            `encoded HTML tag prefix "${HTML_KEY_PREFIX}" is only allowed under ${OBJ_TAG}`,
            "parse-html"
        );
    }
    const { attrs: sortedAcc, meta: metaAcc, quid } = parse_html_attrs(
        el,
        dec,
        {
            allowHsonTransit,
            allowOrdinaryTransit: allowHsonTransit,
            exactRuntimeIdentity,
        },
    );
    const finish = (node: HsonNode): HsonNode => {
        if (quid !== undefined) {
            assign_ingested_hson_node_quid(node, quid, "parse-html");
        }
        return node;
    };
    const finishOrdinary = (node: HsonNode): HsonNode => {
        const finished = finish(node);
        recordElement?.(finished, el);
        return finished;
    };
    if (dec.startsWith(HSON_SYS_PREFIX) && !EVERY_VSN.includes(dec)) {
        if (quid !== undefined) {
            assign_ingested_hson_node_quid(CREATE_NODE({ $_tag: dec }), quid, "parse-html");
        }
        _throw_transform_err(`unknown VSN-like tag: <${dec}>`, 'parse-html');
    }
    if (quid !== undefined && dec.startsWith(HSON_SYS_PREFIX)) {
        assign_ingested_hson_node_quid(CREATE_NODE({ $_tag: dec }), quid, "parse-html");
    }

    if (dec === STR_TAG || dec === ELEM_TAG) {
        _throw_transform_err("obsolete Hson HTML carrier <" + dec + "> is forbidden", "parse-html");
    }

    // RAWTEXT body tokens are Transform-only; native browser realization has
    // its own parser-compatible serializer and never emits these tokens.
    const specialExceptions = ['style', 'script'];
    if (allowHsonTransit && specialExceptions.includes(dec)) {
        const raw = el.textContent ?? Array.from(el.childNodes)
            .filter((child) => child.nodeType === 3 || child.nodeType === 4)
            .map((child) => child.textContent ?? (child as unknown as { data?: string }).data ?? "")
            .join("");
        const leaves = decode_html_raw_text(raw, "parse-html");
        if (leaves.length > 0) {
            return finishOrdinary(CREATE_NODE({
                $_tag: dec,
                $_attrs: sortedAcc,
                $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
                // no inner _hson_elem — children go directly
                $_content: [
                    CREATE_NODE({
                        $_tag: ELEM_TAG,
                        $_content: leaves.map((value) => CREATE_NODE({ $_tag: STR_TAG, $_content: [value] }))
                    })
                ]
            }));
        }
    }

    // Build children (DOM → Hson)
    const childNodes: HsonNode[] = [];
    const children = elementToNode(el.childNodes, dec, allowHsonTransit, recordElement, exactRuntimeIdentity);

    for (const child of children) {
        if (is_Primitive(child)) {
            const tag = is_string(child) ? STR_TAG : VAL_TAG;
            childNodes.push(CREATE_NODE({ $_tag: tag, $_content: [child] }));
        } else {
            childNodes.push(child as HsonNode);
        }
    }


    // ---------- VSN tags in HTML ----------

    if (dec === VAL_TAG) {
        // minimal, canonical <_hson_val> handling (coerce strings → non-string primitive)
        if (childNodes.length !== 1) {
            _throw_transform_err('<_hson_val> must contain exactly one value', 'parse-html');
        }

        const only = children[0] as unknown; // pre-wrapped atom from elementToNode

        const coerceNonString = (s: string): Primitive => {
            const v = coerce(s);
            return v as Primitive;
        };

        let prim: Primitive | undefined;

        if (is_Primitive(only)) {
            prim = (typeof only === 'string') ? coerceNonString(only) : (only as Primitive);
        } else if (only && typeof only === 'object' && "$_tag" in (only as any)) {
            const n = only as HsonNode;
            if (n.$_tag !== VAL_TAG && n.$_tag !== STR_TAG) {
                _throw_transform_err('<_hson_val> must contain a primitive or _hson_str/_hson_val', 'parse-html');
            }
            const c = n.$_content?.[0];
            if (c === undefined) _throw_transform_err('<_hson_val> payload is empty', 'parse-html');
            prim = (typeof c === 'string') ? coerceNonString(c) : (c as Primitive);
        } else {
            _throw_transform_err('<_hson_val> payload is not an atom', 'parse-html');
        }

        if (typeof prim === 'string') {
            _throw_transform_err('<_hson_val> cannot contain a string after coercion', 'parse-html', prim);
        }

        return finish(CREATE_NODE({ $_tag: VAL_TAG, $_content: [prim as Primitive] }));
    }

    if (dec === OBJ_TAG) {
        const scalar = childNodes.length === 1
            && (childNodes[0].$_tag === STR_TAG || childNodes[0].$_tag === VAL_TAG);
        if (!scalar && childNodes.some((child) => EVERY_VSN.includes(child.$_tag))) {
            _throw_transform_err('<_hson_obj> must contain named members or one source scalar', 'parse-html');
        }
        return finish(CREATE_NODE({ $_tag: OBJ_TAG, $_content: childNodes }));
    }

    if (dec === ARR_TAG) {
        if (!childNodes.every(node => is_indexed(node))) {
            _throw_transform_err('_hson_array children are not valid index tags', 'parse-html');
        }
        return finish(CREATE_NODE({ $_tag: ARR_TAG, $_content: childNodes }));
    }

    if (dec === II_TAG) {
        if (childNodes.length !== 1) {
            _throw_transform_err('<_hson_ii> must have exactly one child', 'parse-html');
        }
        const value = childNodes[0];
        const scalarObject = value.$_tag === OBJ_TAG && value.$_content.length === 1
            && is_Node(value.$_content[0])
            && (value.$_content[0].$_tag === STR_TAG || value.$_content[0].$_tag === VAL_TAG);
        if ((value.$_tag !== STR_TAG && value.$_tag !== VAL_TAG && value.$_tag !== OBJ_TAG && value.$_tag !== ARR_TAG) || scalarObject) {
            _throw_transform_err('array item requires a complete data value, not a scalar OBJ carrier or element content',
                'parse-html', undefined, undefined,
                { code: 'HSON_CANONICAL_INVARIANT_VIOLATION', stage: 'source-admission' });
        }
        return finish(CREATE_NODE({
            $_tag: II_TAG,
            $_content: [childNodes[0]],
            $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
        }));
    }
    if (dec === ROOT_TAG) {
        if (childNodes.some((child) => child.$_tag === ROOT_TAG)) {
            _throw_transform_err('nested HTML source ROOT is invalid', 'parse-html');
        }
        const content = childNodes.length === 1
            ? wrap_as_root(childNodes[0]).$_content
            : childNodes.length === 0 ? []
            : [CREATE_NODE({ $_tag: ELEM_TAG, $_content: childNodes })];
        return finish(CREATE_NODE({
            $_tag: ROOT_TAG,
            $_attrs: sortedAcc,
            $_meta: metaAcc,
            $_content: content,
        }));
    }

    // ---------- Default: normal HTML element ----------

    if (childNodes.length === 0) {
        // Empty and void ordinary elements use canonical empty content.
        return finishOrdinary(CREATE_NODE({
            $_tag: dec,
            $_attrs: sortedAcc,
            $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
            $_content: [],
        }));
    }

    if (childNodes.length === 1) {
        const only = childNodes[0];

        if ((parentTag === OBJ_TAG || only.$_tag === VAL_TAG)
            && (only.$_tag === STR_TAG || only.$_tag === VAL_TAG)) {
            return finishOrdinary(CREATE_NODE({
                $_tag: dec,
                $_attrs: sortedAcc,
                $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
                $_content: [CREATE_NODE({ $_tag: OBJ_TAG, $_content: [only] })],
            }));
        }

        // Pass through explicit clusters untouched (no mixing, no extra box)
        if (only.$_tag === OBJ_TAG || only.$_tag === ARR_TAG || only.$_tag === ELEM_TAG) {
            return finishOrdinary(CREATE_NODE({
                $_tag: dec,
                $_attrs: sortedAcc,
                $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
                $_content: [only]
            }));
        }
    }

    if (childNodes.some((child) => child.$_tag === VAL_TAG)) {
        _throw_transform_err(
            '<_hson_val> transport cannot be mixed into element content',
            'parse-html',
        );
    }

    // Otherwise, we have multiple non-cluster children (text/elements):
    // wrap once in _hson_elem (pure element mode).
    return finishOrdinary(CREATE_NODE({
        $_tag: dec,
        $_attrs: sortedAcc,
        $_meta: metaAcc && Object.keys(metaAcc).length ? metaAcc : undefined,
        $_content: [
            CREATE_NODE({
                $_tag: ELEM_TAG,
                $_content: childNodes
            })
        ]
    }));
}

/**
 * Ensure a `HsonNode` tree is rooted at `_hson_root` with correct clustering.
 *
 * Rules:
 * - If `node.$_tag === ROOT_TAG`:
 *     - Return the node as-is (already rooted).
 * - A singleton OBJ scalar source carrier lowers to its universal STR/VAL.
 *   Nested object-member relationships are not passed through this boundary.
 * - If `node` is a cluster node (`_hson_obj`, `_hson_arr`, `_hson_elem`):
 *     - Wrap directly under a new `_hson_root`:
 *       `{ $_tag: _hson_root, $_content: [node] }`.
 * - Otherwise (normal HTML-ish element/leaf):
 *     - Wrap in an `_hson_elem` cluster, then under `_hson_root`:
 *       `{ $_tag: _hson_root, $_content: [ { $_tag: _hson_elem, $_content: [node] } ] }`.
 *
 * This keeps `_hson_root` as a pure structural top-level wrapper while
 * preserving the intended element vs. cluster semantics.
 *
 * @param node - The `HsonNode` to normalize as a root.
 * @returns A `_hson_root`-tagged `HsonNode` tree.
 */
function wrap_as_root(node: HsonNode): HsonNode {
    if (node.$_tag === ROOT_TAG) return node; // already rooted
    if (node.$_tag === OBJ_TAG && node.$_content.length === 1
        && is_Node(node.$_content[0])
        && (node.$_content[0].$_tag === STR_TAG || node.$_content[0].$_tag === VAL_TAG)) {
        return CREATE_NODE({ $_tag: ROOT_TAG, $_content: [node.$_content[0]] });
    }
    if (node.$_tag === OBJ_TAG || node.$_tag === ARR_TAG || node.$_tag === ELEM_TAG
        || node.$_tag === STR_TAG || node.$_tag === VAL_TAG) {
        return CREATE_NODE({ $_tag: ROOT_TAG, $_content: [node] });
    }
    const structure = classify_ordinary_hson_structure(node);
    if (structure.kind === "object" || structure.kind === "object-scalar" || structure.kind === "array") {
        return CREATE_NODE({
            $_tag: ROOT_TAG,
            $_content: [CREATE_NODE({ $_tag: OBJ_TAG, $_content: [node] })],
        });
    }
    return CREATE_NODE({
        $_tag: ROOT_TAG,
        $_content: [CREATE_NODE({ $_tag: ELEM_TAG, $_content: [node] })],
    });
}


/**
 * Convert a DOM child node list into a sequence of Hson children.
 *
 * Behavior:
 * - Iterates over the given `ChildNode`s:
 *   - `COMMENT_NODE`: trusted reserved text boundaries become exact string
 *     leaves and consume their following display text; other comments vanish.
 *   - `ELEMENT_NODE`:
 *       - Recursively converted via `convert`, returning a `HsonNode`.
 *   - `TEXT_NODE`:
 *       - Reads `textContent` and handles it in context:
 *         - If `trimmed === '""'`, emit an explicit `_hson_str` with `""`.
 *         - If `parentTag === "_hson_obj"`:
 *             - Whitespace is *data*, not layout.
 *             - Remove at most one leading newline and one trailing newline.
 *             - Do **not** trim; emit the remaining raw string if non-empty.
 *         - Otherwise:
 *             - Emit trimmed text when it has non-whitespace content.
 *             - Ignore pure layout whitespace.
 *   - Other node types are ignored.
 *
 * @param els - The DOM child nodes to transform.
 * @returns An array of `HsonNode | Primitive` representing the converted children.
 * @see convert
 */
function elementToNode(
    els: NodeListOf<ChildNode>,
    parentTag: string, // already lowercased
    allowHsonTransit: boolean,
    recordElement?: ElementProvenanceRecorder,
    exactRuntimeIdentity = false,
): (HsonNode | Primitive)[] {
    const contents: (HsonNode | Primitive)[] = [];
    let skipAnnotatedText = false;

    for (const item of Array.from(els)) {
        if (item.nodeType === 8) {
            const boundary = allowHsonTransit
                ? decode_html_text_boundary(item.textContent ?? "", "parse-html")
                : undefined;
            if (boundary !== undefined) {
                contents.push(CREATE_NODE({ $_tag: STR_TAG, $_content: [boundary] }));
                skipAnnotatedText = true;
            }
            continue;
        }
        if (item.nodeType === 1) {
            skipAnnotatedText = false;
            contents.push(convert(item as Element, parentTag, allowHsonTransit, recordElement, exactRuntimeIdentity));
            continue;
        }

        if (item.nodeType === 3) {
            if (skipAnnotatedText) continue;
            const raw = item.textContent ?? "";

            /* handle the empty-string sentinel after trimming */
            const trimmed = raw.trim();
            if (trimmed === '""') {
                contents.push(CREATE_NODE({
                    $_tag: STR_TAG,
                    $_content: [""],
                }));
                continue;
            }

            /* inside <_hson_obj>, whitespace is *data*, not layout;
                 remove a single leading/trailing newline wrapper, keep everything else */
            if (parentTag === OBJ_TAG) {
                let unboxed = raw;

                /* remove exactly one leading newline (and one trailing newline), if present */
                unboxed = unboxed.replace(/^\r?\n/, "");
                unboxed = unboxed.replace(/\r?\n$/, "");

                /* IMPORTANT: do NOT trim here. If the payload is "   ", we keep it */
                if (unboxed.length > 0) {
                    contents.push(unboxed);
                }
                continue;
            }

            /* ignore layout-only whitespace between elements */
            if (trimmed.length > 0) {
                contents.push(trimmed);
            }

            continue;
        }
    }

    return contents;
}
