import { enumerable_own_data_array_items } from "../../core/node-storage.js";

/** Read detached CSS payloads without invoking accessors or caller array methods. */
export function read_css_record(input: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> {
  if (input === null || typeof input !== "object" || Array.isArray(input)
    || ![Object.prototype, null].includes(Object.getPrototypeOf(input))) throw new TypeError("Invalid stylesheet record.");
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (required.some(key => !Object.hasOwn(descriptors, key))) throw new TypeError("Missing stylesheet field.");
  return Object.fromEntries(Reflect.ownKeys(descriptors).map(key => {
    if (typeof key !== "string" || !required.includes(key) && !optional.includes(key)) throw new TypeError("Invalid stylesheet field.");
    const field = descriptors[key];
    if (!field?.enumerable || !Object.hasOwn(field, "value")) throw new TypeError("Expected an own CSS data field.");
    return [key, field.value];
  }));
}

export function css_array_items(input: unknown): readonly unknown[] {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype
    || Reflect.ownKeys(input).length !== input.length + 1) throw new TypeError("Expected a dense, undecorated CSS array.");
  const items = enumerable_own_data_array_items(input);
  if (!items) throw new TypeError("Expected enumerable own CSS array entries.");
  return items;
}
