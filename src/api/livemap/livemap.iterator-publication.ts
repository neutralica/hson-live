import type { ClosedGraphStep } from "./livemap.closed-publication.js";
import type { DocumentScopedEffect } from "./livemap.document.scoped-effects.js";
import type { HostedAggregateCommit } from "./livemap.hosted.js";

export type IteratorPublication = Readonly<{
  source: string;
  eventRows?: readonly (readonly number[])[];
  alternative: (ClosedGraphStep & Readonly<{ effect: DocumentScopedEffect }>) | undefined;
}>;

/** Authority-side evidence only. The receiver gets one existing representation. */
export const iteratorPublication = new WeakMap<HostedAggregateCommit, ReadonlyMap<string, IteratorPublication>>();
