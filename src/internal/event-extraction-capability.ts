export const EVENT_EXTRACTION_CAPABILITIES = ["structured", "modifier", "transfer", "alias", "native-placement", "predicate"] as const;
export type EventExtractionCapability = typeof EVENT_EXTRACTION_CAPABILITIES[number];

// A qualified deployment binds this constant into its immutable browser asset.
declare const __HSON_LINKED_EVENT_EXTRACTION__: string;
const linked = typeof __HSON_LINKED_EVENT_EXTRACTION__ === "undefined"
  ? undefined : __HSON_LINKED_EVENT_EXTRACTION__.split(",");

export class EventExtractionCapabilityError extends TypeError {
  readonly code = "HSON_EVENT_EXTRACTION_CAPABILITY_UNAVAILABLE";
  constructor(readonly capability: EventExtractionCapability) {
    super(capability === "native-placement"
      ? "The receiving generation lacks the native-placement Event capability."
      : `The receiving generation lacks the ${capability} Event extraction capability.`);
  }
}
export function require_event_extraction(capability: EventExtractionCapability, approved?: readonly EventExtractionCapability[]) {
  if (linked !== undefined && !linked.includes(capability) || approved !== undefined && !approved.includes(capability)) {
    throw new EventExtractionCapabilityError(capability);
  }
}

export function validate_event_extraction_envelope(input: unknown): readonly EventExtractionCapability[] {
  if (!Array.isArray(input) || input.some(value => !EVENT_EXTRACTION_CAPABILITIES.includes(value))
    || new Set(input).size !== input.length || input.includes("alias") && !input.includes("structured")) {
    throw new TypeError("Invalid reviewed Event extraction capability envelope.");
  }
  return Object.freeze(EVENT_EXTRACTION_CAPABILITIES.filter(value => input.includes(value)));
}
