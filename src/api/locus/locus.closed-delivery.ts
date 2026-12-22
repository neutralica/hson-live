import type { LocusSessionHtmlNow } from "../../types/locus.core.types.js";
import type { OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";
import type { ClosedCut, ClosedRulePin, ClosedProfile, BrowserLocalPlan } from "./closed/closed-publication.types.js";

/** Synchronous publication supplied by the hosted delivery that selects the scope. */
export type ClosedPublication = Pick<typeof import("./closed/authority-publication.js"),
  "publishClosedCut" | "publishClosedTransition" | "exceedsCompactDocumentProfile">;

type ClosedDelivery = Readonly<{ cut: ClosedCut; select: () => void }> | "SCOPE" | "SCHEMA" | "ENVELOPE" | "REPRESENTATION" | "REVISION";
export const closedDelivery = new WeakMap<LocusSessionHtmlNow, (publication: ClosedPublication, discloseEvents: boolean, browserLocal?: BrowserLocalPlan) => ClosedDelivery>();

type SelectedDelivery = { readonly publication: ClosedPublication; pin?: ClosedRulePin; discloseEvents: boolean; browserLocal?: BrowserLocalPlan; profile: ClosedProfile; promotionRequested?: true };
const selected = new WeakMap<OrdinaryDocumentScope, SelectedDelivery>();

export function select_closed_delivery(scope: OrdinaryDocumentScope, publication: ClosedPublication, discloseEvents: boolean, browserLocal?: BrowserLocalPlan): void {
  selected.set(scope, { publication, discloseEvents, browserLocal, profile: "compact" });
}
export function closed_delivery(scope: OrdinaryDocumentScope | undefined): SelectedDelivery | undefined {
  return scope === undefined ? undefined : selected.get(scope);
}
export function uses_closed_delivery(scope: OrdinaryDocumentScope | undefined): boolean {
  return closed_delivery(scope) !== undefined;
}
