import type { HsonNode } from "./types.js";

export const AUTHORED_EVENT_TAG = "hson:event";
export const AUTHORED_EVENT_OUTCOMES = ["pend", "ok", "fail", "unk"] as const;
export type AuthoredEventOutcomeName = typeof AUTHORED_EVENT_OUTCOMES[number];

export const EVENT_OCCURRENCE_EFFECTS = ["once", "preventDefault", "stopProp", "stopImmediateProp"] as const;
export type EventOccurrenceEffect = typeof EVENT_OCCURRENCE_EFFECTS[number];

/** Bare native listener options shared by Event admission and editor completion. */
export const AUTHORED_EVENT_FLAGS: ReadonlyMap<string, string> = new Map([
  ["once", "Consume this registration when the occurrence reaches this step"],
  ["capture", "Listen during the native capture phase"],
  ["passive", "Register a passive native listener"],
  ["active", "Register an explicitly non-passive native listener"],
  ["preventDefault", "Attempt native default cancellation during dispatch"],
  ["stopProp", "Stop native propagation"],
  ["stopImmediateProp", "Stop native immediate propagation"],
  ["document", "Listen on the subject's owning Document"],
  ["window", "Listen on the subject's owning Window"],
  ["viewport", "Listen on the owning Window's VisualViewport"],
  ["fonts", "Listen on the owning Document's FontFaceSet"],
  ["orientation", "Listen on the owning screen's ScreenOrientation"],
  ["textTracks", "Listen on the media subject's TextTrackList"],
  ["cookieStore", "Listen on the owning Window's CookieStore"],
  ["mediaDevices", "Listen on the owning Navigator's MediaDevices"],
  ["performance", "Listen on the owning Window's Performance"],
  ["serviceWorker", "Listen on the owning Navigator's ServiceWorkerContainer"],
  ["speechSynthesis", "Listen on the owning Window's SpeechSynthesis"],
  ["remotePlayback", "Listen on the media subject's RemotePlayback"],
  ["shadowRoot", "Listen on the subject's open ShadowRoot"],
  ["navigation", "Listen on the owning Window's Navigation"],
  ["audioTracks", "Listen on the media subject's AudioTrackList"],
  ["videoTracks", "Listen on the media subject's VideoTrackList"],
]);

export function is_event_attachment_attribute(name: string): boolean {
  return name.toLowerCase().startsWith("event:");
}

type AttachmentPosition = Readonly<{ index: number; line: number; column: number; inlineEvent?: string }>;
const attachments = new WeakMap<object, ReadonlyMap<string, AttachmentPosition>>();

/** Scanner evidence belongs to privately owned source, outside canonical graph storage. */
export function record_event_attachments(attrs: object, flags: ReadonlyMap<string, AttachmentPosition>): void {
  if (flags.size) attachments.set(attrs, flags);
}

export function copy_event_attachments(source: object, target: object): void {
  const flags = attachments.get(source);
  if (flags !== undefined) attachments.set(target, flags);
}

export function event_attachment_position(node: HsonNode, name: string): AttachmentPosition | undefined {
  const attrs = node.$_attrs;
  return attrs === undefined ? undefined : attachments.get(attrs)?.get(name);
}
