import type { OrderedProjectedObject } from "../core/ordered-projected-value.js";
import type { AuthoredEventArgument } from "./authored-events.js";

/** Local Actions require a nonempty key. This portable representation confers no authority. */
export const DOCUMENT_OCCURRENCE_KEY = "";

export type DocumentOccurrenceField = AuthoredEventArgument & Readonly<{ absent?: true }>;

export type DocumentOccurrenceSource = Readonly<{
  address: string;
  id: string;
  fields: readonly DocumentOccurrenceField[];
  descriptor: OrderedProjectedObject;
}>;

const informational = new WeakMap<OrderedProjectedObject, DocumentOccurrenceSource>();

/** Associate only the owned descriptor produced by trusted definition admission. */
export function record_informational_document_event(source: DocumentOccurrenceSource): void {
  informational.set(source.descriptor, Object.freeze(source));
}

export function informational_document_event(descriptor: OrderedProjectedObject): DocumentOccurrenceSource | undefined {
  return informational.get(descriptor);
}
