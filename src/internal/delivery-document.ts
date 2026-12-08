import type { BrowserHtmlProducer } from "./browser-html-producer.js";
import type { Locus } from "../types/locus.core.types.js";

/** A selected Library's original handle is the only input to this registry. */
export type DeliveryDocument = Readonly<{ mode: "document"; render: BrowserHtmlProducer }>;
export type HostedDocumentLocus = Pick<Locus, "session">;
export type SelectedDeliveryDocument = Readonly<{
  name: string;
  authority?: () => HostedDocumentLocus;
  assertCurrent(): void;
}>;

const documents = new WeakMap<object, SelectedDeliveryDocument>();

export function register_delivery_document(handle: DeliveryDocument, selected: SelectedDeliveryDocument): void {
  documents.set(handle, selected);
}

export function is_delivery_document(input: unknown): input is DeliveryDocument {
  return typeof input === "object" && input !== null && documents.has(input);
}

export function select_delivery_document(handle: DeliveryDocument): SelectedDeliveryDocument {
  const selected = documents.get(handle);
  if (selected === undefined) throw new TypeError("LiveHost requires an original Document handle.");
  selected.assertCurrent();
  return selected;
}

