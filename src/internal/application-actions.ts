import type { SelectedDeliveryDocument } from "./delivery-document.js";
import type { HsonDataInput, HsonDataValue } from "../api/data/hson-data.js";
import type { LiveHostActionAuthorizationContext } from "../types/livehost.types.js";
import type { LocusActionContext, LocusActionTerminalOutcome } from "../types/locus.types.js";

/** Exact input and the executable supplied by the owning Application for one invocation. */
export type PreparedLocusAction = Readonly<{
  run: (context: LocusActionContext) => HsonDataInput | void | Promise<HsonDataInput | void>;
  authorize?: (context: LiveHostActionAuthorizationContext) => boolean | Promise<boolean>;
}>;

export type LocusApplicationBinding = Readonly<{
  applicationIdentity?: object;
  resolve: (name: string) => ((payload: HsonDataValue | undefined) => PreparedLocusAction) | undefined;
  accepting: () => boolean;
  track: () => () => void;
}>;

export type LocusApplicationPort = Readonly<{
  bind: (binding: LocusApplicationBinding, onClose: () => void) => () => void;
  invoke: (action: PreparedLocusAction, selected?: SelectedDeliveryDocument) => Promise<LocusActionTerminalOutcome>;
}>;

const locusPorts = new WeakMap<object, LocusApplicationPort>();

export function register_locus_application_port(locus: object, port: LocusApplicationPort): void {
  locusPorts.set(locus, port);
}

export function locus_application_port(locus: object): LocusApplicationPort | undefined {
  return locusPorts.get(locus);
}
