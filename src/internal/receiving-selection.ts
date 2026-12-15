/** A receiving preference indexes a projected collection without owning it. */
export function is_receiving_ordinal(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
}

/** An unchanged preference may remain unavailable after authoritative reception. */
export function qualify_receiving_selection(current: number, next: unknown, available: (index: number) => boolean): asserts next is number {
  if (!is_receiving_ordinal(next)) throw new TypeError("Invalid receiving ordinal.");
  if (next !== current && !available(next)) throw new Error("Invalid receiving selection.");
}
