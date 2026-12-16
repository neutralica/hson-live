import { HSON_MAX_NESTING } from "../core/constants.js";
import { assert_valid_hson_data_name, is_hson_identifier } from "../core/hson-name.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { invalidBrowserQueryValue, type BrowserMaintainedProgram, type ResidualReference } from "./browser-maintained-program.js";
import { is_executable_data, type ExecutableDataType, type ExecutableSignature } from "./executable-signature.js";

export type BrowserGraphEdit = Readonly<{ name: string; binding: string; source: number; field: string }>;
type Operand = ResidualReference | string;
type Destination = Readonly<{ library: string; key: string; fallback?: Operand }>;
type Site = Destination & Readonly<{
  name: string;
  signature: ExecutableSignature;
  operands: readonly Operand[];
}>;
export type BrowserOccurrenceReturn = Readonly<{
  name: string; binding: string; library: string; key: string; signature: ExecutableSignature;
}>;
type Copy = Destination & Readonly<{ from: ResidualReference }>;
type Field = Site | Copy;

export type BrowserExecutableGraph = Readonly<{
  /** The name under which the route requests its collective standing grant. */
  library: string;
  libraries: readonly Readonly<{ name: string; members: readonly string[]; initial: string }>[];
  sites: readonly Site[];
  copies: readonly Copy[];
  returns?: readonly BrowserOccurrenceReturn[];
  edit?: BrowserGraphEdit;
}>;

function check(value: unknown): asserts value {
  if (!value) throw new TypeError("Invalid authored browser executable graph.");
}

function object(value: unknown, keys: readonly string[]): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}

function boundedArray(value: unknown, limit: number): boolean {
  return Array.isArray(value) && value.length <= limit;
}

function qualifySignature(signature: ExecutableSignature): void {
  let remaining = 1024;
  const visit = (type: ExecutableDataType, depth: number) => {
    check(--remaining >= 0 && depth <= 32);
    if (typeof type === "string") {
      check(["data", "str", "num", "bool", "null"].includes(type));
      return;
    }
    check(type !== null && typeof type === "object");
    if ("exact" in type) {
      check(object(type, ["exact"]) && (type.exact === null || typeof type.exact === "string"
        || typeof type.exact === "boolean" || typeof type.exact === "number" && Number.isFinite(type.exact)));
    } else if ("array" in type) {
      check(object(type, ["array"]));
      visit(type.array, depth + 1);
    } else if ("union" in type) {
      check(object(type, ["union"]) && boundedArray(type.union, 64) && type.union.length > 0);
      for (const member of type.union) visit(member, depth + 1);
    } else {
      const key = "object" in type ? "object" : "tuple";
      const slots = "object" in type ? type.object : type.tuple;
      check(object(type, [key]) && boundedArray(slots, 256));
      const names = new Set<string>();
      for (const slot of slots) {
        check(object(slot, ["name", "type", ...(slot?.optional === true ? ["optional"] : [])])
          && typeof slot.name === "string" && !names.has(slot.name));
        names.add(slot.name);
        visit(slot.type, depth + 1);
      }
    }
  };
  check(object(signature, ["parameters", "result", "successive"]));
  for (const parameter of signature.parameters) {
    check(object(parameter, ["name", "type", ...(parameter?.optional === true ? ["optional"] : []),
      ...(parameter?.exactData === true ? ["exactData"] : [])]) && typeof parameter.name === "string");
    visit(parameter.type, 0);
  }
  visit(signature.result, 0);
}

function address(library: string, key: string): string {
  return JSON.stringify([library, key]);
}

function link(graph: BrowserExecutableGraph, localSlot: number) {
  const libraries = new Map(graph.libraries.map(library => {
    const initial = parse_ordered_json_text(library.initial);
    check(is_ordered_projected_object(initial));
    return [library.name, { ...library, initial: new Map(initial.entries) }] as const;
  }));
  check(libraries.size === graph.libraries.length && libraries.has(graph.library));
  const fields = new Map<string, Field>();
  for (const field of [...graph.sites, ...graph.copies]) {
    const key = address(field.library, field.key);
    check(libraries.get(field.library)?.members.includes(field.key) && !fields.has(key));
    fields.set(key, field);
  }

  // A descendant of a plain copy depends on the source descendant. The
  // separate demand to materialize the complete copy still reads all members.
  function resolvePath(operand: ResidualReference): ResidualReference {
    let reference = operand;
    const seen = new Set<Copy>();
    while (reference[0] === localSlot) {
      const [name, key, ...tail] = reference[1];
      if (typeof name !== "string" || typeof key !== "string" || tail.length === 0) break;
      const field = fields.get(address(name, key));
      if (field === undefined || !("from" in field) || field.fallback !== undefined) break;
      if (seen.has(field)) throw new TypeError(`Invalid authored browser executable graph. Dependency cycle at ${address(name, key)}.`);
      seen.add(field);
      const [slot, path] = field.from;
      reference = [slot, [...path, ...tail]];
      check(reference[1].length <= HSON_MAX_NESTING);
    }
    return reference;
  }

  function dependencies(operand: Operand): readonly Field[] {
    if (typeof operand === "string") return [];
    const [slot, path] = resolvePath(operand);
    if (slot !== localSlot) return [];
    const [name, key] = path;
    const library = typeof name === "string" ? libraries.get(name) : undefined;
    check(library !== undefined);
    if (key === undefined) return library.members.flatMap(member => {
      const field = fields.get(address(library.name, member));
      return field === undefined ? [] : [field];
    });
    check(typeof key === "string" && library.members.includes(key));
    const field = fields.get(address(library.name, key));
    return field === undefined ? [] : [field];
  }
  const order: Field[] = [];
  const active = new Set<Field>(), complete = new Set<Field>();
  const producers = new Map<Field, readonly Site[]>();
  function visit(field: Field) {
    if (complete.has(field)) return;
    if (active.has(field)) throw new TypeError(`Invalid authored browser executable graph. Dependency cycle at ${address(field.library, field.key)}.`);
    active.add(field);
    const reads: readonly Operand[] = "from" in field ? [field.from] : field.operands;
    const sources = reads.flatMap(dependencies);
    for (const source of sources) visit(source);
    if (field.fallback !== undefined) for (const source of dependencies(field.fallback)) visit(source);
    producers.set(field, "name" in field ? [field] : [...new Set([
      ...sources.flatMap(source => producers.get(source)!),
      ...(field.fallback === undefined ? [] : dependencies(field.fallback).flatMap(source => producers.get(source)!)),
    ])]);
    active.delete(field);
    complete.add(field);
    order.push(field);
  }
  for (const field of fields.values()) visit(field);
  return { libraries, fields, order, producers, dependencies, resolvePath };
}

export function qualifyBrowserExecutableGraph(graph: BrowserExecutableGraph, program: BrowserMaintainedProgram): void {
  check(object(graph, ["library", "libraries", "sites", "copies", ...(graph?.edit === undefined ? [] : ["edit"]), ...(graph?.returns === undefined ? [] : ["returns"])])
    && is_hson_identifier(graph.library) && boundedArray(graph.libraries, 32)
    && boundedArray(graph.sites, 64) && (graph.sites.length > 0 || graph.returns?.length) && boundedArray(graph.copies, 192) && program[4]);
  const localSlot = program[0].length;
  let material = 0;
  let members = 0;
  function qualifyOperand(operand: Operand) {
    if (typeof operand === "string") {
      material += operand.length;
      return parse_ordered_json_text(operand);
    }
    check(Array.isArray(operand) && operand.length === 2 && Number.isSafeInteger(operand[0]) && !Object.is(operand[0], -0)
      && operand[0] >= 0 && operand[0] <= localSlot && Array.isArray(operand[1]) && operand[1].length <= 65
      && operand[1].every(part => typeof part === "string" ? part.length <= 2048
        : Number.isSafeInteger(part) && part >= 0 && !Object.is(part, -0)));
    return undefined;
  }

  for (const library of graph.libraries) {
    check(object(library, ["name", "members", "initial"]) && is_hson_identifier(library.name)
      && typeof library.initial === "string" && library.initial.length <= 262144
      && boundedArray(library.members, 256) && new Set(library.members).size === library.members.length
      && library.members.every(key => typeof key === "string" && key.length <= 2048));
    for (const key of library.members) assert_valid_hson_data_name(key);
    material += library.initial.length;
    members += library.members.length;
  }
  for (const site of graph.sites) {
    check(object(site, ["library", "key", "name", "signature", "operands", ...(site?.fallback === undefined ? [] : ["fallback"])])
      && typeof site.key === "string" && is_hson_identifier(site.name) && boundedArray(site.operands, 64)
      && boundedArray(site.signature?.parameters, 64) && typeof site.signature.successive === "boolean");
    qualifySignature(site.signature);
    check(site.operands.length <= site.signature.parameters.length
      && site.signature.parameters.slice(site.operands.length).every(parameter => parameter.optional === true));
    for (const [index, operand] of site.operands.entries()) {
      const value = qualifyOperand(operand);
      check(value === undefined || is_executable_data(site.signature.parameters[index].type, value));
    }
    if (site.fallback !== undefined) {
      const value = qualifyOperand(site.fallback);
      check(value === undefined || is_executable_data(site.signature.result, value));
    }
  }
  for (const copy of graph.copies) {
    check(object(copy, ["library", "key", "from", ...(copy?.fallback === undefined ? [] : ["fallback"])])
      && typeof copy.key === "string" && Array.isArray(copy.from));
    qualifyOperand(copy.from);
    if (copy.fallback !== undefined) qualifyOperand(copy.fallback);
  }
  check(material <= 262144 && members <= 1024);
  const {libraries, fields} = link(graph, localSlot);
  const destinations = new Set<string>(), bindings = new Set<string>();
  check(graph.returns === undefined || boundedArray(graph.returns, 64));
  for (const site of graph.returns ?? []) {
    check(object(site, ["name", "binding", "library", "key", "signature"]) && is_hson_identifier(site.name)
      && typeof site.binding === "string" && /^[a-f0-9]{64}$/u.test(site.binding)
      && boundedArray(site.signature?.parameters, 64) && site.signature.successive === false
      && !graph.sites.some(writer => writer.name === site.name) && graph.edit?.name !== site.name);
    qualifySignature(site.signature);
    const id = address(site.library, site.key);
    const fallback = libraries.get(site.library)?.initial.get(site.key);
    check(!destinations.has(id) && !bindings.has(site.binding) && !fields.has(id)
      && fallback !== undefined && is_executable_data(site.signature.result, fallback));
    destinations.add(id);
    bindings.add(site.binding);
  }
  for (const site of graph.sites) {
    const fallback = site.fallback;
    if (fallback === undefined || typeof fallback === "string" || fallback[0] !== localSlot) continue;
    const [name, key, ...path] = fallback[1];
    if (typeof name !== "string" || typeof key !== "string") continue;
    const literal = libraries.get(name)?.initial.get(key);
    if (literal === undefined) continue;
    const value = ordered_projected_value_at(literal, path);
    if (value === undefined || !is_executable_data(site.signature.result, value)) {
      throw new TypeError(`The OR fallback does not satisfy the return type of ${site.name}.`);
    }
  }
  for (const library of libraries.values()) {
    for (const key of library.initial.keys()) {
      check(library.members.includes(key) && !fields.has(address(library.name, key)));
    }
    check(library.members.every(key => library.initial.has(key) || fields.has(address(library.name, key))));
  }

  const overlaps = (left: readonly number[], right: readonly number[]) =>
    left.slice(0, Math.min(left.length, right.length)).every((part, index) => part === right[index]);
  for (const [[source]] of program[0]) {
    check(!program[2].some(([[target], attribute]) => attribute === null && overlaps(source, target)));
  }
  if (graph.edit !== undefined) {
    const edit = graph.edit;
    check(object(edit, ["name", "binding", "source", "field"]) && is_hson_identifier(edit.name)
      && is_hson_identifier(edit.field) && typeof edit.binding === "string" && edit.binding.length <= 16384
      && Number.isSafeInteger(edit.source) && !Object.is(edit.source, -0) && program[0][edit.source] !== undefined
      && !graph.sites.some(site => site.name === edit.name));
  }
}

type Selection = Readonly<{
  value?: OrderedProjectedValue;
  producers: readonly Site[];
  provenance?: readonly object[];
  withdrawn?: boolean;
}>;
type Writer = Site | BrowserOccurrenceReturn;
type Accepted = Readonly<{ value?: OrderedProjectedValue; provenance: readonly object[]; publication?: object; lifetime?: object; retired?: true }>;
type Projected = OrderedProjectedValue | undefined | typeof invalidBrowserQueryValue;
const absent: Selection = { producers: [] };

/** Resolve ordered visitor Data and the provenance of the selected OR branches. */
export function prepareBrowserGraph(graph: BrowserExecutableGraph, localSlot: number) {
  const { libraries, fields, order, producers, dependencies, resolvePath } = link(graph, localSlot);
  const literals = new Map<string, OrderedProjectedValue>();
  const alternatives = new Map<Copy, object>();
  const returns = new Map((graph.returns ?? []).map(site => [address(site.library, site.key), site]));
  // The same immutable object can appear under several authored members. Each
  // occurrence counts against the expanded material limit.
  const sizes = new WeakMap<object, { work: number; depth: number }>();
  function size(value: OrderedProjectedValue, nesting = 0): { work: number; depth: number } {
    if (nesting >= HSON_MAX_NESTING) throw new RangeError("Maintained browser Data exceeds its nesting limit.");
    if (typeof value !== "object" || value === null) return { work: 1 + (typeof value === "string" ? value.length * 6 : 0), depth: 0 };
    const cached = sizes.get(value);
    if (cached !== undefined) return cached;
    let work = 1, depth = 0;
    function add(child: OrderedProjectedValue, key = "") {
      const nested = size(child, nesting + 1);
      work += nested.work + key.length * 6;
      depth = Math.max(depth, nested.depth + 1);
      if (work > 1_000_000 || depth >= HSON_MAX_NESTING) throw new RangeError("Maintained browser Data exceeds its material limit.");
    }
    if (is_ordered_projected_object(value)) for (const [key, child] of value.entries) add(child, key);
    else for (const child of value) add(child);
    const measured = { work, depth };
    sizes.set(value, measured);
    return measured;
  }
  for (const field of order) {
    if ("from" in field && field.fallback !== undefined) alternatives.set(field, {});
    for (const operand of [...("from" in field ? [] : field.operands), field.fallback]) {
      if (typeof operand === "string" && !literals.has(operand)) literals.set(operand, parse_ordered_json_text(operand));
    }
  }
  return {
    producers(operand: ResidualReference) {
      return [...new Set(dependencies(operand).flatMap(field => producers.get(field)!))];
    },
    sample(projected: readonly Projected[], accepted: ReadonlyMap<Writer, Accepted>): Readonly<{
      data: OrderedProjectedValue;
      accepted: ReadonlyMap<Writer, Accepted>;
      withdrawal: boolean;
      select(operand: ResidualReference): Selection;
      provenance(site: Site): readonly object[];
    }> {
      const resolved = new Map<Field, Selection>();
      const retained = new Map(accepted);
      const lost = new Set<object>();
      for (const result of accepted.values()) if (result.retired && result.lifetime !== undefined) lost.add(result.lifetime);
      const origins = new Map<Site, readonly object[]>();
      const whole = new Map<string, Selection>();
      let withdrawal = false;
      function member(name: string, key: string): Selection {
        const id = address(name, key);
        const field = fields.get(id);
        if (field !== undefined) return resolved.get(field)!;
        const writer = returns.get(id);
        const result = writer === undefined ? undefined : accepted.get(writer);
        const value = result?.value;
        return { value: value === undefined ? libraries.get(name)?.initial.get(key) : value, producers: [],
          ...(result?.publication === undefined || result.retired ? {} : {provenance: [result.lifetime!, result.publication]}) };
      }
      function libraryValue(name: string): Selection {
        const prior = whole.get(name);
        if (prior !== undefined) return prior;
        const entries: [string, OrderedProjectedValue][] = [];
        const sources = new Set<Site>(), provenance = new Set<object>();
        let withdrawn = false;
        for (const key of libraries.get(name)!.members) {
          const field = member(name, key);
          if (field.value !== undefined) entries.push([key, field.value]);
          for (const source of field.producers) sources.add(source);
          for (const token of field.provenance ?? []) provenance.add(token);
          withdrawn ||= field.withdrawn === true;
        }
        const value = ordered_projected_object(entries);
        size(value);
        const result = { value, producers: [...sources], provenance: [...provenance], withdrawn };
        whole.set(name, result);
        return result;
      }
      function select(operand: Operand | undefined): Selection {
        if (operand === undefined) return absent;
        if (typeof operand === "string") return { value: literals.get(operand), producers: [] };
        const [slot, path] = resolvePath(operand);
        if (slot !== localSlot) {
          const value = projected[slot];
          return value === undefined || value === invalidBrowserQueryValue ? absent
            : { value: ordered_projected_value_at(value, path), producers: [] };
        }
        const [name, key, ...tail] = path as readonly [string, string?, ...(string | number)[]];
        const item = key === undefined ? libraryValue(name) : member(name, key);
        return item.value === undefined || !tail.length ? item
          : { ...item, value: ordered_projected_value_at(item.value, tail) };
      }
      for (const field of order) {
        if ("from" in field) {
          const primary = select(field.from);
          const fallback = select(field.fallback);
          if (primary.value === undefined || primary.withdrawn) lost.add(field);
          const alternative = alternatives.get(field);
          if (alternative !== undefined && (fallback.value === undefined || fallback.withdrawn)) lost.add(alternative);
          if (primary.value !== undefined && !primary.withdrawn || field.fallback === undefined) {
            resolved.set(field, { ...primary, provenance: [...new Set([field, ...(primary.provenance ?? [])])] });
          } else {
            resolved.set(field, {
              ...fallback,
              producers: primary.withdrawn ? fallback.producers : [...new Set([...primary.producers, ...fallback.producers])],
              provenance: [...new Set([alternative!, ...(fallback.provenance ?? [])])],
            });
          }
          continue;
        }
        const inputs = field.operands.map(select);
        const invalid = inputs.some((read, index) =>
          read.withdrawn || read.value === undefined || !is_executable_data(field.signature.parameters[index].type, read.value));
        const previous = retained.get(field);
        const retired = previous?.provenance.some(token => lost.has(token)) === true;
        if (invalid || retired) {
          withdrawal ||= previous?.value !== undefined;
          retained.set(field, {provenance: []});
        }
        origins.set(field, [...new Set(inputs.flatMap(read => read.provenance ?? []))]);
        const value = retained.get(field)?.value;
        const fallback = value === undefined ? select(field.fallback) : absent;
        const alternative = !fallback.withdrawn && fallback.value !== undefined
          && is_executable_data(field.signature.result, fallback.value) ? fallback.value : undefined;
        resolved.set(field, { value: value === undefined ? alternative : value,
          producers: [field], withdrawn: invalid || retired || retained.has(field) && value === undefined });
      }
      const data = ordered_projected_object([...libraries.keys()].map(name => [name, libraryValue(name).value!]));
      size(data);
      return {
        data,
        accepted: retained,
        withdrawal,
        provenance: site => origins.get(site) ?? [],
        select(operand: ResidualReference) {
          const selection = select(operand);
          return selection.withdrawn ? { ...selection, value: undefined } : selection;
        },
      };
    },
  };
}
