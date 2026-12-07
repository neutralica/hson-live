import { type HsonNode } from "../../../core/types.js";
import { ROOT_TAG, ELEM_TAG, STR_TAG, EVERY_VSN, VAL_TAG, OBJ_TAG, ARR_TAG, II_TAG, HSON_SYS_PREFIX, HTML_KEY_PREFIX } from "../../../core/constants.js";
import { CREATE_NODE } from "../../../core/factories.js";
import { is_Primitive } from "../../../core/value-guards.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import { parse_html_attrs } from "../utils/html-utils/parse_html_attrs.js";
import { coerce } from "../utils/primitive-utils/coerce-string.utils.js";
import { assert_invariants } from "../../../core/assert-invariants.js";
import { normalize_html_source_attributes } from "../utils/html-preflights/ordinary-attribute-transit.js";
import { is_Node, is_indexed } from "../../../core/node-guards.js";
import { decode_html_key_tag, encode_html_key_tag } from "../utils/html-utils/encode-html-tag.js";
import { assign_ingested_hson_node_quid, scan_ingested_hson_node_quids } from "../utils/hson-utils/quid-ingress.js";
import { normalize_hson_array_index_order } from "../../../core/hson-array-indexes.js";
import { classify_ordinary_hson_structure } from "../../../core/hson-structural-mode.js";
import { decode_html_raw_text, decode_html_text_boundary } from "../utils/html-utils/html-text-transport.js";
import { HTML_NS, SVG_NS, SOURCE_ENVELOPE, is_markup_element, markup_children, markup_element_is_svg, type HtmlReader, type MarkupElement, type MarkupNode } from "./html-markup.js";

import { filter_untrusted_html, require_sanitized_content } from "./filter-untrusted-html.js";

type ElementProvenanceRecorder = (node: HsonNode, element: Element) => void;

export function decode_html_source<ElementType extends MarkupElement>(
    input: string, decode: (envelope: string) => ElementType, exactRuntimeIdentity = false,
): ElementType {
    const source = normalize_html_source_attributes(input, exactRuntimeIdentity);
    let envelope: ElementType;
    try {
        envelope = decode(`<${SOURCE_ENVELOPE} xmlns="${HTML_NS}">${source}</${SOURCE_ENVELOPE}>`);
    } catch (cause) {
        _throw_transform_err("HTML/XML parsing failed", "parse-html", undefined, cause, { stage: "source-decoding" });
    }
    validate_namespace_bindings(envelope);
    return envelope;
}

export function parse_html_string(input: string, sanitize: boolean, reader: HtmlReader): HsonNode {
    const root = decode_html_source(input, reader.decode);
    // Before filtering, even discarded source must pass identity and transport admission.
    const original = convert_html_source(root.childNodes);
    if (!sanitize) return original;
    reader.sanitize?.(root);
    const result = convert_html_source(filter_untrusted_html(root.childNodes));
    require_sanitized_content(result);
    return result;
}

function validate_namespace_bindings(root: MarkupElement): void {
    const xml = "http://www.w3.org/XML/1998/namespace";
    const xmlns = "http://www.w3.org/2000/xmlns/";
    const pending = [root];
    while (pending.length) {
        const element = pending.pop()!;
        for (const { name, value } of Array.from(element.attributes)) {
            if (name !== "xmlns" && !name.startsWith("xmlns:")) continue;
            const prefix = name === "xmlns" ? "" : name.slice(6);
            if (/\s/u.test(value) || prefix === "xmlns" || value === xmlns || (prefix !== "" && value === "")
                || (prefix === "xml" ? value !== xml : value === xml)) {
                _throw_transform_err("invalid XML namespace binding", "parse-html", undefined, undefined,
                    { stage: "source-decoding" });
            }
        }
        for (const child of Array.from(markup_children(element))) {
            if (is_markup_element(child)) pending.push(child);
        }
    }
}

export function convert_html_source(
    children: ArrayLike<MarkupNode>, exactRuntimeIdentity = false, sourceTransport = true,
): HsonNode {
    const values = elementToNode(children, ELEM_TAG, sourceTransport, undefined, exactRuntimeIdentity);
    const nodes = values.map(value => typeof value === "string"
        ? CREATE_NODE({ $_tag: STR_TAG, $_content: [value] }) : value);
    if (nodes.length === 1) return finish_root(wrap_as_root(nodes[0]));
    const content = nodes.length ? [CREATE_NODE({ $_tag: ELEM_TAG, $_content: nodes })] : [];
    return finish_root(CREATE_NODE({ $_tag: ROOT_TAG, $_content: content }));
}

export function convert_html_element(input: Element, exactRuntimeIdentity = false): HsonNode {
    return finish_root(wrap_as_root(convert(input, undefined, false, undefined, exactRuntimeIdentity)));
}

export function convert_html_branch(input: MarkupElement, source: boolean, exactRuntimeIdentity = false): HsonNode {
    const branch = normalize_hson_array_index_order(convert(input, undefined, source, undefined, exactRuntimeIdentity), "parse-html");
    scan_ingested_hson_node_quids(branch, "parse-html");
    assert_invariants(branch, "parse-html");
    return branch;
}

export function parse_html_with_element_provenance(input: Element) {
    const elements = new Map<HsonNode, Element>();
    const branch = convert(input, undefined, false, (node, element) => elements.set(node, element), true);
    return Object.freeze({ root: finish_root(wrap_as_root(branch)), elements });
}

function finish_root(root: HsonNode): HsonNode {
    const final = normalize_hson_array_index_order(root, "parse-html");
    scan_ingested_hson_node_quids(final, "parse-html");
    assert_invariants(final, "parse-html");
    return final;
}

function convert(
    el: MarkupElement,
    parentTag?: string,
    allowHsonTransit = false,
    recordElement?: ElementProvenanceRecorder,
    exactRuntimeIdentity = false,
    inheritedSvg = false,
): HsonNode {
    const baseTag = el.tagName;
    const member = parentTag === OBJ_TAG;
    const svg = !member && ((!allowHsonTransit && el.namespaceURI === SVG_NS)
        || markup_element_is_svg(el, inheritedSvg));
    const tagLower = baseTag.toLowerCase();
    const encoded = tagLower.startsWith(HTML_KEY_PREFIX);
    const foreign = el.namespaceURI !== null && el.namespaceURI !== HTML_NS && el.namespaceURI !== SVG_NS;
    const xmlNames = svg || foreign || baseTag.includes(":");
    const dec = xmlNames && !encoded && !tagLower.startsWith(HSON_SYS_PREFIX) ? baseTag : decode_html_key_tag(tagLower);
    if (encoded && (parentTag !== OBJ_TAG || encode_html_key_tag(dec) !== tagLower)) {
        _throw_transform_err(
            `encoded HTML tag "${baseTag}" must be canonical and owned by ${OBJ_TAG}`,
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
            svg,
            xmlNames,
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
        if (recordElement && "ownerDocument" in el) recordElement(finished, el as Element);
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

    // Transform tokens and literal native RAWTEXT share the same leaf representation.
    if (!member && !svg && (dec === "style" || dec === "script")) {
        if (Array.from(markup_children(el)).some(is_markup_element)) {
            _throw_transform_err("RAWTEXT elements cannot own element children", "parse-html");
        }
        const text = el.textContent ?? "";
        const leaves = allowHsonTransit ? decode_html_raw_text(text, "parse-html") : text ? [text] : [];
        return finishOrdinary(CREATE_NODE({
            $_tag: dec,
            $_attrs: sortedAcc,
            $_meta: metaAcc,
            $_content: leaves.length ? [CREATE_NODE({
                $_tag: ELEM_TAG,
                $_content: leaves.map(value => CREATE_NODE({ $_tag: STR_TAG, $_content: [value] })),
            })] : [],
        }));
    }

    const children = elementToNode(markup_children(el), dec, allowHsonTransit, recordElement,
        exactRuntimeIdentity, svg, svg && tagLower !== "foreignobject");
    const childNodes = children.map(child => typeof child === "string"
        ? CREATE_NODE({ $_tag: STR_TAG, $_content: [child] }) : child);

    // ---------- VSN tags in HTML ----------

    if (dec === VAL_TAG) {
        const leaf = childNodes[0];
        if (childNodes.length !== 1 || (leaf.$_tag !== STR_TAG && leaf.$_tag !== VAL_TAG)) {
            _throw_transform_err("<_hson_val> must contain exactly one primitive", "parse-html");
        }
        const input = leaf.$_content[0];
        const value = typeof input === "string" ? coerce(input) : input;
        if (!is_Primitive(value) || typeof value === "string") {
            _throw_transform_err("<_hson_val> must contain a non-string primitive", "parse-html");
        }
        return finish(CREATE_NODE({ $_tag: VAL_TAG, $_content: [value] }));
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

    if (svg && childNodes.some(child => EVERY_VSN.includes(child.$_tag) && child.$_tag !== STR_TAG)) {
        _throw_transform_err("SVG element content cannot carry Hson structural values",
            "parse-html", undefined, undefined,
            { code: "HSON_CANONICAL_INVARIANT_VIOLATION", stage: "source-admission" });
    }

    const only = childNodes.length === 1 ? childNodes[0] : undefined;
    const scalar = only !== undefined && (parentTag === OBJ_TAG || only.$_tag === VAL_TAG)
        && (only.$_tag === STR_TAG || only.$_tag === VAL_TAG);
    const cluster = only !== undefined && (only.$_tag === OBJ_TAG || only.$_tag === ARR_TAG || only.$_tag === ELEM_TAG);
    if (!scalar && !cluster && childNodes.some(child => child.$_tag === VAL_TAG)) {
        _throw_transform_err("<_hson_val> transport cannot be mixed into element content", "parse-html");
    }
    return finishOrdinary(CREATE_NODE({
        $_tag: dec,
        $_attrs: sortedAcc,
        $_meta: metaAcc,
        $_content: scalar ? [CREATE_NODE({ $_tag: OBJ_TAG, $_content: childNodes })]
            : cluster ? childNodes
            : childNodes.length ? [CREATE_NODE({ $_tag: ELEM_TAG, $_content: childNodes })] : [],
    }));
}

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


/** Convert ordered source children once for both XML readers and native Elements. */
function elementToNode(
    children: ArrayLike<MarkupNode>,
    parentTag: string,
    allowHsonTransit: boolean,
    recordElement: ElementProvenanceRecorder | undefined,
    exactRuntimeIdentity: boolean,
    svg = false,
    childSvg = false,
): (HsonNode | string)[] {
    const contents: (HsonNode | string)[] = [];
    let skipDisplay = false;

    for (const child of Array.from(children)) {
        if (child.nodeType === 8 && allowHsonTransit) {
            const boundary = decode_html_text_boundary(child.textContent ?? "", "parse-html");
            if (boundary !== undefined) {
                contents.push(CREATE_NODE({ $_tag: STR_TAG, $_content: [boundary] }));
                skipDisplay = true;
            }
        } else if (is_markup_element(child)) {
            skipDisplay = false;
            contents.push(convert(child, parentTag, allowHsonTransit, recordElement, exactRuntimeIdentity, childSvg));
        } else if (!skipDisplay && (child.nodeType === 3 || (child.nodeType === 4 && !svg))) {
            const raw = child.textContent ?? "";
            const trimmed = raw.trim();
            if (!svg && trimmed === '""') {
                contents.push(CREATE_NODE({ $_tag: STR_TAG, $_content: [""] }));
                continue;
            }
            const text = svg ? raw : parentTag === OBJ_TAG ? raw.replace(/^\r?\n|\r?\n$/g, "") : trimmed;
            if (text) contents.push(text);
        }
    }
    return contents;
}
