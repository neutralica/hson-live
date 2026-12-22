// parse-hson.ts


import { assert_invariants } from "../../../core/assert-invariants.js";
import { HsonNode } from "../../../core/types.js";
import { parse_tokens, type ParseTokensOptions } from "./parse-tokens.js";
import { assemble_hson_source, reject_portable_quid_tokens } from "./parse-hson-source.js";
import { tokenize_hson } from "./tokenize-hson.js";
import { split_attrs_meta } from "../utils/hson-utils/split-attrs-meta.js";
import type { Tokens } from "../token.types.js";
import { scan_ingested_hson_node_quids } from "../utils/hson-utils/quid-ingress.js";
import { _throw_transform_err } from "../utils/sys-utils/throw-transform-err.utils.js";
import type { HsonSourceProvenanceBuilder } from "../../../internal/hson-source-provenance/hson-source-provenance.js";


/**
 * Parse a Hson source string into a validated `HsonNode` tree.
 *
 * Pipeline:
 * 1. Tokenize the input via `tokenize_hson`.
 * 2. Build a node tree from the tokens via `parse_tokens`.
 * 3. Validate canonical QUID placement, values, and graph-wide uniqueness.
 * 4. Run `assert_invariants` to ensure the resulting tree satisfies all
 *    structural invariants for Hson.
 *
 * If invariants fail, a transform error is thrown.
 *
 * @param str - Raw Hson source text.
 * @returns A fully-parsed and validated `HsonNode` root.
 * @see tokenize_hson
 * @see parse_tokens
 * @see assert_invariants
 */
export function parse_hson(str: string, options: ParseTokensOptions = {}): HsonNode {
    return parse_hson_attached(str, options);
}

/** @internal Temporary exact-runtime Hson ingress for hosted recovery only. */
export function parse_hson_exact_runtime(str: string, options: ParseTokensOptions = {}): HsonNode {
    return assemble_hson_source(tokenize_hson(str), split_attrs_meta, options, undefined, true);
}

/** Private tagged-template path: slot content is resolved before validation. */
export function parse_hson_interpolated_template(
    source: string,
    mode: "canonical" | "document" | "data",
    values: readonly (readonly HsonNode[])[],
    tokens: Tokens[],
): HsonNode {
    if (tokens.length === 0) {
        _throw_transform_err("interpolated template has no semantic value", "parse_hson",
            undefined, undefined, { code: "HSON_SOURCE_EMPTY", stage: "source-admission", source: { index: 0, line: 1, column: 1 } });
    }
    reject_portable_quid_tokens(tokens);
    const root = parse_tokens(tokens, {
        allowTopLevelDocumentText: mode === "document",
        interpolation: { mode, values },
    });
    scan_ingested_hson_node_quids(root, "parse_hson");
    assert_invariants(root, "parse hson interpolated template");
    return root;
}

/** Shared private pipeline used by authored parsing and provenance capture. */
export function parse_hson_attached(
    str: string,
    options: ParseTokensOptions = {},
    provenance?: HsonSourceProvenanceBuilder,
): HsonNode {
    return assemble_hson_source(tokenize_hson(str, 0, provenance), split_attrs_meta, options, provenance, false);
}
