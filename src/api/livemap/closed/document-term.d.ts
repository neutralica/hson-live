import type { HsonNode, Primitive } from "../../../core/types.js";

type DocumentTermLimits = Readonly<{ maxDepth?: number; maxNodes?: number }>;
type DocumentTermMetrics = { encodedNodeTerms?: number; decodedNodeTerms?: number };

export function packTerm(input: HsonNode | Primitive, metrics?: DocumentTermMetrics, limits?: DocumentTermLimits): unknown;
export function unpackTerm(input: unknown, metrics?: DocumentTermMetrics, limits?: DocumentTermLimits): HsonNode | Primitive;
