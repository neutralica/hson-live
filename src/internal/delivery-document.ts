import type { BrowserHtmlProducer } from "./browser-html-producer.js";
import type { Locus } from "../types/locus.core.types.js";

/** A selected Library's original handle is the only input to this registry. */
export type DeliveryDocument = Readonly<{ mode: "document"; render: BrowserHtmlProducer }>;
export type HostedDocumentLocus = Pick<Locus, "session">;
export type SelectedDeliveryDocument = Readonly<{
  name: string;
  /** Exact runtime binding of the original Document, shared by its governed facade. */
  binding: object;
  authority?: () => HostedDocumentLocus;
  assertCurrent(): void;
}>;

const documents = new WeakMap<object, SelectedDeliveryDocument>();

export function register_delivery_document(handle: DeliveryDocument, selected: SelectedDeliveryDocument): void {
  documents.set(handle, Object.freeze(selected));
}

export function is_delivery_document(input: unknown): input is DeliveryDocument {
  return typeof input === "object" && input !== null && documents.has(input);
}

/** Original issuer identity for ownership conflict detection, without qualifying delivery. */
export function delivery_document_authority(handle: DeliveryDocument): HostedDocumentLocus | undefined {
  return documents.get(handle)?.authority?.();
}

export function select_delivery_document(handle: DeliveryDocument): SelectedDeliveryDocument {
  const selected = documents.get(handle);
  if (selected === undefined) throw new TypeError("LiveHost requires an original Document handle.");
  selected.assertCurrent();
  return selected;
}

