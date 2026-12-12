import type { ClosedRulePin } from "./closed-publication.types.js";

const isDigest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);

export function qualify_closed_deployment_pins(input: unknown): readonly ClosedRulePin[] {
  if (!Array.isArray(input) || input.length > 1024) throw new TypeError("Invalid closed Schema deployment manifest.");
  const keys = new Set<string>();
  return Object.freeze(input.map((entry: unknown) => {
    if (typeof entry !== "object" || entry === null || Object.keys(entry).length !== 3
      || !("document" in entry) || typeof entry.document !== "string" || entry.document.length === 0 || entry.document.length > 2048
      || !("definition" in entry) || !isDigest(entry.definition)
      || !("rules" in entry) || !isDigest(entry.rules)) {
      throw new TypeError("Invalid closed Schema deployment pin.");
    }
    const key = JSON.stringify([entry.document, entry.definition]);
    if (keys.has(key)) throw new TypeError("Duplicate closed Schema deployment pin.");
    keys.add(key);
    return Object.freeze({ document: entry.document, definition: entry.definition, rules: entry.rules });
  }));
}
