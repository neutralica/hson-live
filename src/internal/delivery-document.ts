import type { BrowserHtmlProducer } from "./browser-html-producer.js";
import type { Locus } from "../types/locus.core.types.js";

/** A selected Library's original handle is the only input to this registry. */
export type DeliveryDocument = Readonly<{ mode: "document"; render: BrowserHtmlProducer }>;
export type HostedDocumentLocus = Pick<Locus, "session">;
type SelectedDocument = Readonly<{
  name: string;
  authority?: () => HostedDocumentLocus;
  assertCurrent(): void;
}>;

const documents = new WeakMap<object, SelectedDocument>();

export function register_delivery_document(handle: DeliveryDocument, selected: SelectedDocument): void {
  documents.set(handle, selected);
}

export function is_delivery_document(input: unknown): input is DeliveryDocument {
  return typeof input === "object" && input !== null && documents.has(input);
}

export function select_delivery_document(handle: DeliveryDocument): SelectedDocument {
  const selected = documents.get(handle);
  if (selected === undefined) throw new TypeError("LiveHost requires an original Document handle.");
  selected.assertCurrent();
  return selected;
}

