import type { LocusSessionHtmlNow } from "../../types/locus.core.types.js";
import type { OrdinaryDocumentScope } from "../../internal/ordinary-hosted-locus.js";
import type { ClosedCut, ClosedRulePin, ClosedProfile } from "./closed/closed-publication.types.js";

type ClosedDelivery = Readonly<{ cut: ClosedCut; select: () => void }> | "SCOPE" | "SCHEMA" | "ENVELOPE" | "REPRESENTATION" | "REVISION";
export const closedDelivery = new WeakMap<LocusSessionHtmlNow, (discloseEvents: boolean) => ClosedDelivery>();

type SelectedDelivery = { pin?: ClosedRulePin; discloseEvents: boolean; profile: ClosedProfile; promotionRequested?: true };
const selected = new WeakMap<OrdinaryDocumentScope, SelectedDelivery>();

export function select_closed_delivery(scope: OrdinaryDocumentScope, discloseEvents: boolean): void {
  selected.set(scope, { discloseEvents, profile: "compact" });
}
export function closed_delivery(scope: OrdinaryDocumentScope | undefined): SelectedDelivery | undefined {
  return scope === undefined ? undefined : selected.get(scope);
}
export function uses_closed_delivery(scope: OrdinaryDocumentScope | undefined): boolean {
  return closed_delivery(scope) !== undefined;
}
