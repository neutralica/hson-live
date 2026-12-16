import { qualifyVisitorRegions, type BrowserVisitorRegion, type BrowserNestedVisitorRegion, type VisitorBranch } from "./browser-visitor-regions.js";
import { qualifyBrowserPartExecutions, type BrowserPartExecution, type BrowserPartOperand } from "./browser-part-execution.js";
import { check_data_construction, construct_data } from "./data-construction.js";
import { HSON_MAX_NESTING } from "../core/constants.js";
import { assert_valid_hson_data_name, is_hson_identifier } from "../core/hson-name.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { ordered_projected_value_at } from "../core/ordered-projected-value-mutation.js";
import { is_ordered_projected_object, ordered_projected_object, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { invalidBrowserQueryValue, type BrowserMaintainedProgram, type MaintainedRole, type ResidualReference } from "./browser-maintained-program.js";
import { is_executable_data, type ExecutableDataType, type ExecutableSignature } from "./executable-signature.js";

export type BrowserGraphEdit = Readonly<{ name: string; binding: string; source: number; field: string }>;
export type BrowserGraphOperand = ResidualReference | string
  | Readonly<{ or: readonly [BrowserGraphOperand, BrowserGraphOperand] }>
  | Readonly<{ shape: string; slots: readonly Readonly<{ path: readonly (string | number)[]; operand: BrowserGraphOperand }>[] }>;
type Operand = BrowserGraphOperand;
function residual(operand: Exclude<Operand, string>): operand is ResidualReference {
  return Array.isArray(operand);
}
function operands(operand: Operand): readonly Operand[] {
  if (typeof operand === "string" || residual(operand)) return [];
  return "or" in operand ? operand.or : operand.slots.map(slot => slot.operand);
}
type Destination = Readonly<{ library: string; key: string; fallback?: Operand }>;
type Site = Destination & Readonly<{
  name: string;
  signature: ExecutableSignature;
  operands: readonly Operand[];
}>;
export type BrowserOccurrenceReturn = Readonly<{
  name: string; binding: string; anchor: string; contract: string; ordinal: number; library: string; key: string; signature: ExecutableSignature;
  absent?: true;
  outcomes?: readonly Readonly<{ phase: "pend" | "ok" | "fail"; name: string; parameters: ExecutableSignature["parameters"] }>[];
  document?: Readonly<{ target: MaintainedRole; input?: Readonly<{ name: string; role: MaintainedRole }> }>;
}>;
export type BrowserHostedOutcome = Readonly<{
  contract: string;
  effects: readonly Readonly<{phase: "pend" | "ok" | "fail" | "unk"; name: string; parameters: ExecutableSignature["parameters"]}>[];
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
  hostedOutcomes?: readonly BrowserHostedOutcome[];
  parts?: readonly BrowserPartExecution[];
  edit?: BrowserGraphEdit;
  regions?: readonly BrowserVisitorRegion[];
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
    if (!residual(operand)) return operands(operand).flatMap(dependencies);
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
  check(object(graph, ["library", "libraries", "sites", "copies", ...(graph?.edit === undefined ? [] : ["edit"]), ...(graph?.returns === undefined ? [] : ["returns"]),
    ...(graph?.hostedOutcomes === undefined ? [] : ["hostedOutcomes"]), ...(graph?.parts === undefined ? [] : ["parts"]), ...(graph?.regions === undefined ? [] : ["regions"])])
    && is_hson_identifier(graph.library) && boundedArray(graph.libraries, 32)
    && boundedArray(graph.sites, 64) && (graph.sites.length > 0 || graph.returns?.length || graph.parts?.length || graph.regions?.length || graph.hostedOutcomes?.length) && boundedArray(graph.copies, 192) && program[4]);
  const localSlot = program[0].length;
  let material = 0;
  let members = 0;
  let remaining = 4096;
  function qualifyOperand(operand: Operand, type?: ExecutableDataType, depth = 0): OrderedProjectedValue | undefined {
    check(--remaining >= 0 && depth <= 32);
    if (typeof operand === "string") {
      material += operand.length;
      check(material <= 262144);
      const value = parse_ordered_json_text(operand);
      check(type === undefined || is_executable_data(type, value));
      return value;
    }
    check(operand !== null && typeof operand === "object");
    if (!residual(operand)) {
      if ("or" in operand) {
        check(object(operand, ["or"]) && boundedArray(operand.or, 2) && operand.or.length === 2);
        for (const choice of operand.or) qualifyOperand(choice, type, depth + 1);
      } else {
        check(object(operand, ["shape", "slots"]) && typeof operand.shape === "string"
          && boundedArray(operand.slots, 128) && operand.slots.length > 0);
        material += operand.shape.length;
        check(material <= 262144);
        check_data_construction({shape: parse_ordered_json_text(operand.shape), slots: operand.slots});
        for (const slot of operand.slots) {
          check(object(slot, ["path", "operand"]) && Array.isArray(slot.path) && slot.path.length <= 64);
          qualifyOperand(slot.operand, undefined, depth + 1);
        }
      }
      return undefined;
    }
    check(Array.isArray(operand) && operand.length === 2 && Number.isSafeInteger(operand[0]) && !Object.is(operand[0], -0)
      && operand[0] >= 0 && operand[0] <= localSlot && Array.isArray(operand[1]) && operand[1].length <= 65
      && operand[1].every(part => typeof part === "string" ? part.length <= 2048
        : Number.isSafeInteger(part) && part >= 0 && !Object.is(part, -0)));
    return undefined;
  }

  if (graph.regions !== undefined) {
    qualifyVisitorRegions(graph.regions, qualifyOperand, qualifySignature, qualifyEffects, reference => {
      check(Array.isArray(reference) && reference.length === 2 && Number.isSafeInteger(reference[0])
        && reference[0] > localSlot && reference[0] <= localSlot + program[1].length && Array.isArray(reference[1])
        && reference[1].length <= 64 && reference[1].every(part => typeof part === "string" ? part.length <= 2048
          : Number.isSafeInteger(part) && part >= 0 && !Object.is(part, -0)));
    });
    for (const {holder: [holder]} of graph.regions) {
      check(!program[2].some(([[path], field, , , , omission]) => field === null
        && (path.every((segment, index) => holder[index] === segment)
          || omission === "omit" && holder.every((segment, index) => path[index] === segment))));
    }
  }
  if (graph.parts !== undefined) qualifyBrowserPartExecutions(graph.parts, qualifySignature, qualifyOperand);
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
      qualifyOperand(operand, site.signature.parameters[index].type);
    }
    if (site.fallback !== undefined) {
      qualifyOperand(site.fallback, site.signature.result);
    }
  }
  for (const copy of graph.copies) {
    check(object(copy, ["library", "key", "from", ...(copy?.fallback === undefined ? [] : ["fallback"])])
      && typeof copy.key === "string" && Array.isArray(copy.from));
    qualifyOperand(copy.from);
    if (copy.fallback !== undefined) qualifyOperand(copy.fallback);
  }
  check(material <= 262144 && members <= 1024);
  const {libraries, fields, dependencies: linkedDependencies} = link(graph, localSlot);
  const destinations = new Set<string>(), bindings = new Set<string>();
  const documentRoles: MaintainedRole[] = [];
  const branches = (regions: readonly (BrowserVisitorRegion | BrowserNestedVisitorRegion)[]): VisitorBranch[] =>
    regions.flatMap(region => region.branches.flatMap(branch => [branch, ...branches(branch.regions ?? [])]));
  for (const site of [...graph.parts ?? [], ...branches(graph.regions ?? []).flatMap(branch => branch.parts ?? [])]) {
    for (const operand of partSources(site.operands)) linkedDependencies(operand);
  }
  function qualifyRole(role: MaintainedRole) {
    check(Array.isArray(role) && role.length === 3 && Array.isArray(role[0]) && role[0].length <= 64
      && role[0].every(index => Number.isSafeInteger(index) && index >= 0)
      && typeof role[1] === "string" && typeof role[2] === "string");
  }
  function qualifyEffects(effects: BrowserHostedOutcome["effects"], hosted: boolean) {
    check(boundedArray(effects, hosted ? 4 : 3) && effects.length > 0
      && new Set(effects.map(effect => effect.phase)).size === effects.length);
    for (const effect of effects) {
      check(object(effect, ["phase", "name", "parameters"])
        && (["pend", "ok", "fail"].includes(effect.phase) || hosted && effect.phase === "unk")
        && is_hson_identifier(effect.name) && boundedArray(effect.parameters, 64));
      qualifySignature({parameters: effect.parameters, result: "null", successive: false});
    }
  }
  if (graph.hostedOutcomes !== undefined) {
    check(boundedArray(graph.hostedOutcomes, 64) && graph.hostedOutcomes.length > 0);
    const contracts = new Set();
    for (const link of graph.hostedOutcomes) {
      check(object(link, ["contract", "effects"]) && /^[a-f0-9]{64}$/u.test(link.contract) && !contracts.has(link.contract));
      qualifyEffects(link.effects, true);
      contracts.add(link.contract);
    }
  }
  check(graph.returns === undefined || boundedArray(graph.returns, 64));
  for (const site of graph.returns ?? []) {
    check(object(site, ["name", "binding", "anchor", "contract", "ordinal", "library", "key", "signature", ...(site?.absent === undefined ? [] : ["absent"]), ...(site?.document === undefined ? [] : ["document"]), ...(site?.outcomes === undefined ? [] : ["outcomes"])]) && is_hson_identifier(site.name)
      && [site.binding, site.anchor, site.contract].every(value => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value))
      && Number.isSafeInteger(site.ordinal) && site.ordinal >= 0 && site.ordinal < 64
      && boundedArray(site.signature?.parameters, 64) && site.signature.successive === false
      && !graph.sites.some(writer => writer.name === site.name) && graph.edit?.name !== site.name);
    qualifySignature(site.signature);
    if (site.outcomes !== undefined) qualifyEffects(site.outcomes, false);
    const id = address(site.library, site.key);
    const fallback = libraries.get(site.library)?.initial.get(site.key);
    check(!destinations.has(id) && !bindings.has(site.binding) && !bindings.has(address(site.anchor, String(site.ordinal))) && !fields.has(id)
      && libraries.get(site.library)?.members.includes(site.key)
      && (site.absent === true ? fallback === undefined && site.document === undefined
        : site.absent === undefined && fallback !== undefined && is_executable_data(site.signature.result, fallback)));
    if (site.document !== undefined) {
      const {target, input} = site.document;
      check(object(site.document, ["target", ...(input === undefined ? [] : ["input"])]) && site.signature.result === "str");
      qualifyRole(target);
      documentRoles.push(target);
      if (input !== undefined) {
        check(object(input, ["name", "role"]) && site.signature.parameters.some(parameter => parameter.name === input.name && parameter.type === "str"));
        qualifyRole(input.role);
      }
    }
    destinations.add(id);
    bindings.add(site.binding);
    bindings.add(address(site.anchor, String(site.ordinal)));
  }
  for (const {holder: [holder]} of graph.regions ?? []) for (const [path] of documentRoles) {
    const shared = Math.min(path.length, holder.length);
    check(!path.slice(0, shared).every((segment, index) => holder[index] === segment));
  }
  check(new Set(documentRoles).size + (graph.regions?.length ?? 0) <= 128);
  for (const site of graph.sites) {
    const fallback = site.fallback;
    if (fallback === undefined || typeof fallback === "string" || !residual(fallback) || fallback[0] !== localSlot) continue;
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
    check(library.members.every(key => library.initial.has(key) || fields.has(address(library.name, key)) || destinations.has(address(library.name, key))));
  }

  const overlaps = (left: readonly number[], right: readonly number[]) =>
    left.slice(0, Math.min(left.length, right.length)).every((part, index) => part === right[index]);
  for (const [index, [target]] of documentRoles.entries()) {
    check(!documentRoles.slice(0, index).some(([path]) => overlaps(target, path))
      && !program[2].some(([[path]]) => overlaps(target, path))
      && !program[0].some(([[path]]) => overlaps(target, path))
      && !graph.returns?.some(site => site.document?.input !== undefined && overlaps(target, site.document.input.role[0])));
  }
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

function partSources(operands: readonly BrowserPartOperand[]): readonly Operand[] {
  return operands.flatMap(operand => operand[0] === "source" ? [operand[1]]
    : operand[0] === "construct" ? partSources(operand[2].map(([, nested]) => nested)) : []);
}

/** Resolve ordered visitor Data and the provenance of the selected OR branches. */
export function prepareBrowserGraph(graph: BrowserExecutableGraph, localSlot: number) {
  const { libraries, fields, order, producers, dependencies, resolvePath } = link(graph, localSlot);
  const literals = new Map<string, OrderedProjectedValue>();
  const alternatives = new Map<Copy, object>();
  const choices = new Map<Operand, readonly [object, object]>();
  const shapes = new Map<string, OrderedProjectedValue>();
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
  function prepare(operand: Operand | undefined) {
    if (operand === undefined) return;
    if (typeof operand === "string") {
      if (!literals.has(operand)) literals.set(operand, parse_ordered_json_text(operand));
    } else if (!residual(operand)) {
      if ("or" in operand) choices.set(operand, [{}, {}]);
      else if (!shapes.has(operand.shape)) shapes.set(operand.shape, parse_ordered_json_text(operand.shape));
      for (const child of operands(operand)) prepare(child);
    }
  }
  for (const field of order) {
    if ("from" in field && field.fallback !== undefined) alternatives.set(field, {});
    for (const operand of [...("from" in field ? [] : field.operands), field.fallback]) prepare(operand);
  }
  const branches = (regions: readonly (BrowserVisitorRegion | BrowserNestedVisitorRegion)[]): VisitorBranch[] =>
    regions.flatMap(region => region.branches.flatMap(branch => [branch, ...branches(branch.regions ?? [])]));
  for (const site of [...graph.parts ?? [], ...branches(graph.regions ?? []).flatMap(branch => branch.parts ?? [])]) {
    for (const operand of partSources(site.operands)) prepare(operand);
  }
  return {
    producers(operand: Operand) {
      return [...new Set(dependencies(operand).flatMap(field => producers.get(field)!))];
    },
    sample(projected: readonly Projected[], accepted: ReadonlyMap<Writer, Accepted>): Readonly<{
      data: OrderedProjectedValue;
      accepted: ReadonlyMap<Writer, Accepted>;
      withdrawal: boolean;
      select(operand: Operand, type?: ExecutableDataType): Selection;
      provenance(site: Site): readonly object[];
      sourceLost(provenance: readonly object[]): boolean;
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
      function choice(primary: Selection, alternative: Selection, tokens: readonly [object, object]): Selection {
        const usable = (value: Selection) => value.value !== undefined && !value.withdrawn;
        const first = usable(primary);
        if (!first) lost.add(tokens[0]);
        if (!usable(alternative)) lost.add(tokens[1]);
        const selected = first ? primary : alternative;
        return {
          ...selected,
          producers: first || primary.withdrawn ? selected.producers : [...new Set([...primary.producers, ...alternative.producers])],
          provenance: [...new Set([tokens[first ? 0 : 1], ...(selected.provenance ?? [])])],
        };
      }
      function select(operand: Operand | undefined, type?: ExecutableDataType): Selection {
        const chosen = project(operand, type);
        return type !== undefined && chosen.value !== undefined && !is_executable_data(type, chosen.value)
          ? {...chosen, value: undefined, withdrawn: true} : chosen;
      }
      function project(operand: Operand | undefined, type?: ExecutableDataType): Selection {
        if (operand === undefined) return absent;
        if (typeof operand === "string") return { value: literals.get(operand), producers: [] };
        if (!residual(operand)) {
          if ("or" in operand) return choice(select(operand.or[0], type), select(operand.or[1], type), choices.get(operand)!);
          const inputs = new Map(operand.slots.map(slot => [slot, select(slot.operand)]));
          const items = [...inputs.values()];
          const producers = [...new Set(items.flatMap(input => input.producers))];
          const provenance = [...new Set(items.flatMap(input => input.provenance ?? []))];
          if (items.some(input => input.withdrawn || input.value === undefined)) {
            return {producers, provenance, withdrawn: items.some(input => input.withdrawn)};
          }
          const value = construct_data({shape: shapes.get(operand.shape)!, slots: operand.slots.map(slot => ({path: slot.path, operand: slot}))},
            slot => inputs.get(slot)?.value);
          size(value);
          return {value, producers, provenance};
        }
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
          resolved.set(field, field.fallback === undefined ? primary
            : choice(primary, select(field.fallback), [field, alternatives.get(field)!]));
          continue;
        }
        const inputs = field.operands.map((operand, index) => select(operand, field.signature.parameters[index].type));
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
        const fallback = value === undefined ? select(field.fallback, field.signature.result) : absent;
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
        sourceLost: provenance => provenance.some(token => lost.has(token)),
        select(operand: Operand, type?: ExecutableDataType) {
          const selection = select(operand, type);
          return selection.withdrawn ? { ...selection, value: undefined } : selection;
        },
      };
    },
  };
}
