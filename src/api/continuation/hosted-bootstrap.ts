import { ContinuationRootReservedError } from "./continuation.common.js";
import { DocumentContinuationError } from "./continuation.error.js";
import { start_browser_hosted_document } from "./continue-hosted-document.js";
import { decode_ignition, ignition_path } from "./hosted-ignition.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "../../internal/hosted-ignition-attribute.js";

function bootstrap(doc: Document, moduleUrl: string): void {
  const carriers = doc.querySelectorAll(`[${HOSTED_IGNITION_ATTRIBUTE}]`);
  if (carriers.length === 0) return;
  if (carriers.length !== 1) throw new Error("Ambiguous hosted ignition.");
  const carrier = carriers[0]!;
  const view = doc.defaultView;
  if (view === null || !/^https?:$/.test(view.location.protocol) || carrier.namespaceURI !== "http://www.w3.org/1999/xhtml"
    || carrier.localName !== "script" || carrier.parentNode !== doc.body || carrier.attributes.length !== 3
    || carrier.getAttribute("type") !== "module" || carrier.childNodes.length !== 0) {
    throw new Error("Malformed hosted bootstrap script.");
  }
  const source = ignition_path(carrier.getAttribute("src"));
  if (new URL(source, view.location.origin).href !== moduleUrl || new URL(source, doc.baseURI).href !== moduleUrl) {
    throw new Error("Hosted bootstrap script does not identify the executing module.");
  }
  const ignition = carrier.getAttribute(HOSTED_IGNITION_ATTRIBUTE);
  // Consume the only delivery carrier before exact native adoption.
  carrier.remove();
  if (carrier.isConnected) throw new Error("Hosted bootstrap script could not leave the Document.");
  const state = decode_ignition(ignition ?? undefined);
  void start_browser_hosted_document(view, doc.documentElement, state).catch(report_failure);
}

function report_failure(cause: unknown): void {
  const primary: unknown = cause instanceof AggregateError ? cause.errors[0] : cause;
  if (primary instanceof ContinuationRootReservedError) return;
  const message = primary instanceof DocumentContinuationError && primary.phase === "interactions"
    ? "[activation] Could not activate the hosted Event bindings."
    : "[startup] Could not start the hosted Document.";
  try { console.warn(`[HSON hosted Document] ${message}`); }
  catch { /* Reporting must not change startup settlement. */ }
}

if (typeof document !== "undefined") {
  try { bootstrap(document, import.meta.url); }
  catch (cause) { report_failure(cause); }
}
