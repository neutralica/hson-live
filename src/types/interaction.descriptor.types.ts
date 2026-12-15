import type { HsonDataInput } from "../api/data/hson-data.js";
import type { LiveMapDocumentPathInput } from "./livemap.types.js";
import type { DocumentCallbackListener, DocumentLibraryCallbackListener } from "./native-listener.types.js";

/** Client-side occurrence handling for an authored Event. */
export type InteractionTiming = Readonly<{
  kind: "debounce" | "throttle";
  milliseconds: number;
}>;

/** Complete normalized portable semantics of one LiveTree listener registration. */
export type InteractionListener = Readonly<{
  event: string;
  target: "element" | "document" | "window" | "viewport" | "fonts" | "orientation" | "textTracks"
    | "cookieStore" | "mediaDevices" | "performance" | "serviceWorker" | "speechSynthesis" | "remotePlayback" | "shadowRoot" | "navigation" | "audioTracks" | "videoTracks";
  capture: boolean;
  once: boolean;
  /** Null delegates the passive default to the browser. */
  passive: boolean | null;
  missingTarget: "ignore" | "warn" | "throw";
  preventDefault: boolean;
  stopPropagation: boolean;
  stopImmediatePropagation: boolean;
  timing?: InteractionTiming;
}>;

type InteractionDataInput = HsonDataInput;

/** Portable element coordinate or explicit Document Library ownership. */
export type InteractionSubject = Readonly<{
  library: string;
  path: LiveMapDocumentPathInput;
  kind?: never;
}> | Readonly<{
  library: string;
  kind: "document";
  path?: never;
}>;

export type BrowserInteractionDescriptor = Readonly<{
  id: string;
  subject: InteractionSubject;
  listener: InteractionListener;
  kind: "browser";
  key: string;
  args?: InteractionDataInput | undefined;
  /** Portable authored argument plan. @internal */
  eventArgs?: InteractionDataInput | undefined;
  /** Portable authored local outcome plan. @internal */
  eventOutcomes?: InteractionDataInput | undefined;
}>;

export type LocusInteractionDescriptor = Readonly<{
  id: string;
  subject: InteractionSubject;
  listener: InteractionListener;
  kind: "locus";
  key: string;
  payload?: InteractionDataInput | undefined;
  /** Portable authored argument plan. @internal */
  eventArgs?: InteractionDataInput | undefined;
  /** Portable authored local outcome plan. @internal */
  eventOutcomes?: InteractionDataInput | undefined;
}>;

export type InteractionDescriptor = BrowserInteractionDescriptor | LocusInteractionDescriptor;

/** Author canonical Events or click conveniences with receiver-specific acceptance. */
export type DocumentListener<TResult> = Readonly<{
  event: (source: string) => TResult;
  local: Readonly<{ onClick: (key: string, input?: HsonDataInput) => TResult }>;
  host: Readonly<{ onClick: (key: string, input?: HsonDataInput) => TResult }>;
}>;

export type DocumentElementListener<TResult> = DocumentListener<TResult> & DocumentCallbackListener;

export type DocumentLibraryListener<TResult> = DocumentListener<TResult> & DocumentLibraryCallbackListener;
