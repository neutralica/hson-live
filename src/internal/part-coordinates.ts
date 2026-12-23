import { assert_hson_identifier_name, is_hson_identifier } from "../core/hson-name.js";
import { part_placeholder_matches, whole_part_reference } from "./part-placeholder.js";

/** Coordinates and selector expressions retain their authored, unquoted role. */
export function part_quoted_coordinate_issue(value: unknown, _literalSigils?: ReadonlySet<number>): string | undefined {
  return typeof value === "string" ? "A Part coordinate must be written bare, for example lib:at=library/member." : undefined;
}

export function part_coordinate_references(value: string) {
  const whole = whole_part_reference(value);
  return whole === undefined ? part_placeholder_matches(value, undefined, undefined, true) : [whole];
}

/** Recognize a coordinate expression even after portable reconstruction loses source sidecars. */
export function is_part_coordinate_operand(value: string, libraryOnly: boolean): boolean {
  const references = part_coordinate_references(value);
  if (references === undefined) return false;
  let cursor = 0, normalized = "";
  for (const reference of references) {
    normalized += value.slice(cursor, reference.start) + "_";
    cursor = reference.end;
  }
  normalized += value.slice(cursor);
  const segments = normalized.split("/");
  return segments.length <= (libraryOnly ? 1 : 2) && segments.every(is_hson_identifier);
}

/** Ordinary connector coordinates, after existing reference substitution. @internal */
export function part_coordinates(lib: unknown, at: unknown, enclosingLibrary?: unknown):
  | Readonly<{ library: string; member: string; qualified: boolean; issue?: never; field?: never }>
  | Readonly<{ issue: string; field: "lib" | "lib:at"; library?: never; member?: never; qualified?: never }> {
  if (typeof at !== "string") return { field: "lib:at", issue: 'hson-part requires lib:at=member with lib=library, or lib:at=library/member.' };
  const qualified = at.includes("/");
  if (qualified && lib !== undefined) return { field: "lib:at", issue: 'hson-part cannot combine lib with qualified lib:at=library/member; remove lib or use an unqualified member.' };
  const segments = qualified ? at.split("/") : [lib === undefined ? enclosingLibrary : lib, at];
  if (qualified && (segments.length !== 2 || segments.some(segment => segment === ""))) {
    return { field: "lib:at", issue: 'Qualified hson-part lib:at requires exactly one "/" between a nonempty Library and Part member.' };
  }
  const [library, member] = segments;
  if (typeof library !== "string" || library.length === 0) return { field: "lib", issue: 'Unqualified hson-part lib:at requires a nonempty lib=library; alternatively use lib:at=library/member.' };
  if (typeof member !== "string") return { field: "lib:at", issue: "hson-part requires a nonempty Part member." };
  try { assert_hson_identifier_name(library, "Library"); }
  catch (cause) { return { field: qualified ? "lib:at" : "lib", issue: cause instanceof Error ? cause.message : String(cause) }; }
  try { assert_hson_identifier_name(member, "Part"); }
  catch (cause) { return { field: "lib:at", issue: cause instanceof Error ? cause.message : String(cause) }; }
  return { library, member, qualified };
}
