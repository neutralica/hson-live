import { ContinuationRootReservedError } from "./continuation.common.js";
import { DocumentContinuationError } from "./continuation.error.js";
import { decode_ignition, ignition_path } from "./hosted-ignition.js";
import { HOSTED_IGNITION_ATTRIBUTE } from "../../internal/hosted-ignition-attribute.js";

type StartBrowserDocument = (view: Window, root: Element, state: ReturnType<typeof decode_ignition>) => Promise<void>;

function bootstrap(doc: Document, moduleUrl: string, start: StartBrowserDocument): void {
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
  void start(view, doc.documentElement, state).catch(report_failure);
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

export function ignite_hosted_document(moduleUrl: string, start: StartBrowserDocument): void {
  if (typeof document === "undefined") return;
  try { bootstrap(document, moduleUrl, start); }
  catch (cause) { report_failure(cause); }
}
