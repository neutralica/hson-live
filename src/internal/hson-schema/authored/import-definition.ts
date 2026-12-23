import { is_ordered_projected_object, ordered_projected_array, ordered_projected_object,
  type OrderedProjectedObject, type OrderedProjectedValue } from "../../../core/ordered-projected-value.js";
import { fits_schema_extent, schema_extent_measure } from "./expand-definition.js";
import { schema_definition_identity } from "../definition-identity.js";
import type { CompiledHsonSchema } from "../compiler.js";

type Value = OrderedProjectedValue;
type Entry = readonly [string, Value];

function field(input: OrderedProjectedObject, name: string): Value | undefined {
  return input.entries.find(([key]) => key === name)?.[1];
}

/** Reuse verified ordered material and rename only references in the Data expression grammar. */
export function schema_import_lowering(reserved: Set<string>) {
  const identities = new WeakMap<CompiledHsonSchema, string>();
  const imported = new Map<string, Value>();
  const measure = schema_extent_measure();
  const total = { values: 0, bytes: 0, depth: 0 };
  const inspected = { ...total };
  let index = 0;
  function name(): string {
    let candidate;
    do candidate = "SchemaImport-" + ++index;
    while (reserved.has(candidate));
    reserved.add(candidate);
    return candidate;
  }

  return function importDefinition(
    compilation: CompiledHsonSchema,
    add: (definition: Entry) => void,
    fail: (message: string) => never,
  ): Value {
    const definition = compilation.orderedDefinition;
    if (compilation.semantic.kind === "document" || !is_ordered_projected_object(definition)) {
      return fail("A Schema substitution requires a genuine Data Schema.");
    }
    function account(value: Value, tally = total) {
      const measured = measure(value);
      tally.values += measured.values;
      tally.bytes += measured.bytes;
      tally.depth = Math.max(tally.depth, measured.depth);
      if (!fits_schema_extent(tally)) fail("Imported Schema exceeds the materialized output budget.");
    }
    // Charge every slot identically, including when handles share a runtime object.
    account(definition, inspected);
    let identity = identities.get(compilation);
    if (identity === undefined) {
      identity = schema_definition_identity(compilation).encoding;
      identities.set(compilation, identity);
    }
    const prior = imported.get(identity);
    if (prior !== undefined) {
      account(prior);
      return prior;
    }

    const input = field(definition, "defs");
    const definitions = new Map(is_ordered_projected_object(input) ? input.entries : []);
    const references = new Map<string, string>();
    const pending: string[] = [];
    const relocated = new Map<string, Entry>();
    function mapObject(object: OrderedProjectedObject, map: (entry: Entry) => Value): Value {
      let changed = false;
      const fields = object.entries.map(entry => {
        const child = map(entry);
        changed ||= child !== entry[1];
        return [entry[0], child] as const;
      });
      return changed ? ordered_projected_object(fields) : object;
    }
    function mapItems(items: Value): Value {
      if (!Array.isArray(items)) return items;
      const values = items.map(rebase);
      return values.some((value, index) => value !== items[index]) ? ordered_projected_array(values) : items;
    }
    function rebase(value: Value): Value {
      if (!is_ordered_projected_object(value)) return value;
      const [kind, operand] = value.entries[0]!;
      if (kind === "ref" && typeof operand === "string") {
        let reference = references.get(operand);
        if (reference === undefined) {
          reference = name();
          references.set(operand, reference);
          pending.push(operand);
        }
        return ordered_projected_object([["ref", reference]]);
      }
      if (kind === "object" && is_ordered_projected_object(operand)) {
        return mapObject(value, ([key, child]) => key === "object" ? mapObject(operand, ([, member]) => rebase(member)) : rebase(child));
      }
      if (kind === "array" || kind === "tuple") {
        const map = kind === "array" ? rebase : mapItems;
        const child = is_ordered_projected_object(operand) && field(operand, "content") !== undefined
          ? mapObject(operand, ([key, value]) => key === "content" ? map(value) : value)
          : map(operand);
        return child === operand ? value : ordered_projected_object([[kind, child]]);
      }
      if (kind === "union" || kind === "optional") {
        const child = kind === "union" ? mapItems(operand) : rebase(operand);
        return child === operand ? value : ordered_projected_object([[kind, child]]);
      }
      return value;
    }

    const root = field(definition, "root");
    if (root === undefined) return fail("A Schema substitution requires an explicit Data Schema root.");
    account(root);
    const result = rebase(root);
    for (const target of pending) {
      const value = definitions.get(target);
      if (value === undefined) return fail("An imported Schema reference has no verified definition.");
      account(value);
      relocated.set(target, [references.get(target)!, rebase(value)]);
    }
    // Preserve the original encounter order among the reachable definitions.
    for (const [target] of definitions) {
      const entry = relocated.get(target);
      if (entry !== undefined) add(entry);
    }
    imported.set(identity, result);
    return result;
  };
}
