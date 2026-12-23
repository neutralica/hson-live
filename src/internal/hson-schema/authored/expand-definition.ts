import {
  is_ordered_projected_object, ordered_projected_array, ordered_projected_object,
  ordered_projected_value_equal, type OrderedProjectedValue,
} from "../../../core/ordered-projected-value.js";
import { HSON_MAX_NESTING } from "../../../core/constants.js";
import { evaluate_canonical_projected_schema } from "../../canonical-schema/evaluate.js";
import { compile_hson_schema_definition } from "../compiler.js";
import { CANONICAL_SCHEMA_EVALUATOR_LIMITS, type VerifiedCanonicalSchemaGraph } from "../../canonical-schema/graph.js";
import type { HsonSchemaDefinitionSource } from "../definition-source.js";

type Value = OrderedProjectedValue;
type Entry = readonly [string, Value];
type Path = readonly (string | number)[];
type Member = { name: string; schema: Value; path: Path };
type Shape = { members: Member[]; additional?: Member };
type Contribution = { shape: Shape; site: Path; branch: Path };
type Provenance = {
  fail(path: Path, message: string, earlier?: Path): never;
  copy(source: Path, destination: Path): void;
};

const unavailableSource: HsonSchemaDefinitionSource = {
  kind: "data", sourceRange: { start: 0, end: 0 }, range: () => undefined,
};
const entriesOf = (value: Value | undefined): readonly Entry[] => is_ordered_projected_object(value) ? value.entries : [];
const field = (value: Value, name: string) => entriesOf(value).find(entry => entry[0] === name)?.[1];
const operation = (name: string, value: Value): Value => ordered_projected_object([[name, value]]);
const itemsOf = (value: Value): readonly Value[] => Array.isArray(value) ? value : [];

// Bounds apply to authored expansion before invoking the portable compiler.
const MAX_EAGER_DEPTH = 96;
const MAX_SHAPE_WORK = 24_000;
const MAX_PROOF_WORK = 48_000;
const MAX_MATERIALIZED_VALUES = 48_000;
const MAX_ENCODED_BYTES = 8 * 1024 * 1024;

type OriginRules = ReadonlyMap<string, Path>;
type Extent = { values: number; bytes: number; depth: number };
type Bound = { name: string; value: number; exclusive: boolean };

export function schema_extent_measure(): (value: Value) => Extent {
  const sizes = new WeakMap<object, Extent>();
  // Weight by expanded occurrences, counting shared subtotals on every edge.
  // Six bytes per UTF-16 unit covers quoted escapes and UTF-8. Allow
  // portable indentation and delimiters separately for every occurrence.
  function weight(value: Value): Extent {
    if (value === null || typeof value !== "object") {
      return { values: 1, bytes: typeof value === "string" ? 6 * value.length + 4 : 32, depth: 0 };
    }
    const prior = sizes.get(value);
    if (prior !== undefined) return prior;
    const extent = { values: 1, bytes: 768, depth: 0 };
    const add = (child: Value, keyBytes = 0) => {
      const nested = weight(child);
      extent.values += nested.values;
      extent.bytes += nested.bytes + keyBytes + 768;
      extent.depth = Math.max(extent.depth, nested.depth + 1);
    };
    if (Array.isArray(value)) {
      for (const child of value) {
        add(child);
        if (!fits_schema_extent(extent)) break;
      }
    } else {
      for (const [key, child] of entriesOf(value)) {
        add(child, key.length * 6 + 4);
        if (!fits_schema_extent(extent)) break;
      }
    }
    sizes.set(value, extent);
    return extent;
  }

  return weight;
}

export function fits_schema_extent(extent: Extent): boolean {
  return extent.values <= MAX_MATERIALIZED_VALUES && extent.bytes <= MAX_ENCODED_BYTES
    && extent.depth < HSON_MAX_NESTING;
}

/** Resolve eager dependencies and emit only ordinary ordered Schema descriptors. */
export function expand_schema_authoring(defs: Entry[], root: Value, provenance: Provenance) {
  const definitions = new Map(defs);
  const cache = new Map<string, Value>();
  const active = new Set<string>();
  const shapes = new WeakMap<object, Shape>();
  const weight = schema_extent_measure();
  const authored = new WeakMap<object, Path>();
  const ruleOrigins = new WeakMap<object, OriginRules>();
  const proofCache = new Map<Value, VerifiedCanonicalSchemaGraph>();
  let work = 0;
  let proofWork = 0;
  let distributedPairs = 0;

  const charge = (path: Path, amount = 1) => {
    work += amount;
    if (work > MAX_SHAPE_WORK) provenance.fail(path, "Schema expansion work budget exceeded.");
  };

  function remember(value: Value, path: Path): Value {
    if (value !== null && typeof value === "object" && !authored.has(value)) authored.set(value, path);
    return value;
  }

  function source(value: Value, fallback: Path): Path {
    return value !== null && typeof value === "object" ? authored.get(value) ?? fallback : fallback;
  }

  function emitObject(shape: Shape, path: Path): Value {
    const members: Entry[] = shape.members.map(member => {
      const destination = [...path, "object", member.name];
      provenance.copy(member.path, destination);
      return [member.name, member.schema];
    });
    const fields: Entry[] = [["object", ordered_projected_object(members)]];
    if (shape.additional !== undefined) {
      provenance.copy(shape.additional.path, [...path, "any"]);
      fields.push(["any", shape.additional.schema]);
    }
    const output = ordered_projected_object(fields);
    shapes.set(output, shape);
    return remember(output, path);
  }

  function named(name: string, site: Path): Value {
    const prior = cache.get(name);
    if (prior !== undefined) return prior;
    const input = definitions.get(name);
    if (input === undefined) return provenance.fail(site, "Unknown local Schema definition " + name + ".");
    if (active.has(name)) return provenance.fail(site, "Non-consuming Schema expansion cycle involving " + name + ".", ["defs", name]);
    if (active.size >= MAX_EAGER_DEPTH) provenance.fail(site, "Schema eager dependency depth exceeded.");
    charge(site);
    active.add(name);
    try {
      const result = expand(input, ["defs", name]);
      cache.set(name, result);
      return result;
    } finally {
      active.delete(name);
    }
  }

  function resolve(input: Value, site: Path): Value {
    const seen = new Set<string>();
    let value = input, name: unknown;
    while (typeof (name = field(value, "ref")) === "string") {
      charge(site);
      if (seen.has(name)) return provenance.fail(site, "Non-consuming Schema alias cycle involving " + name + ".", ["defs", name]);
      if (seen.size >= MAX_EAGER_DEPTH) provenance.fail(site, "Schema eager alias depth exceeded.");
      seen.add(name);
      value = named(name, site);
    }
    return value;
  }

  function compatibleReference(base: string, proposed: string, site: Path): boolean {
    const aliases = new Set<string>();
    let target = base;
    for (;;) {
      if (aliases.has(target)) return false;
      aliases.add(target);
      const entry = definitions.get(target);
      const alias = entry === undefined ? undefined : field(entry, "ref");
      if (typeof alias !== "string") break;
      target = alias;
      charge(site);
    }
    const visited = new Set<string>();
    let cursor: unknown = proposed;
    while (typeof cursor === "string" && !visited.has(cursor)) {
      charge(site);
      if (aliases.has(cursor)) {
        // A claimed specialization edge only proves anything after qualification.
        named(proposed, site);
        return true;
      }
      visited.add(cursor);
      const entry = definitions.get(cursor);
      if (entry === undefined) return false;
      const specialize = field(entry, "$specialize");
      const baseRef = specialize === undefined ? undefined : itemsOf(specialize)[0];
      cursor = baseRef === undefined ? field(entry, "ref") : field(baseRef, "ref");
    }
    return false;
  }

  function matchesExact(base: Value, literal: Value, path: Path): boolean {
    const chargeProof = (amount = 1) => {
      proofWork += amount;
      if (proofWork > MAX_PROOF_WORK) provenance.fail(path, "Schema specialization proof budget exceeded.");
    };
    const evaluate = (graph: VerifiedCanonicalSchemaGraph) => {
      chargeProof(graph.nodes.length + weight(literal).bytes);
      return evaluate_canonical_projected_schema(graph, literal, { maxSteps: MAX_PROOF_WORK, maxUnionWork: MAX_PROOF_WORK }).ok;
    };
    const cached = proofCache.get(base);
    if (cached !== undefined) return evaluate(cached);
    const reachable = new Map<string, Value>();
    const pending = [base];
    function scan(value: Value): void {
      chargeProof();
      const target = field(value, "ref");
      if (typeof target === "string" && !reachable.has(target)) {
        const targetValue = named(target, path);
        reachable.set(target, targetValue);
        pending.push(targetValue);
        return;
      }
      const head = entriesOf(value)[0];
      if (head === undefined) return;
      const [kind, child] = head;
      if (kind === "union" || kind === "tuple") itemsOf(field(child, "content") ?? child).forEach(scan);
      else if (kind === "array") scan(field(child, "content") ?? child);
      else if (kind === "optional") scan(child);
      else if (kind === "object") {
        entriesOf(child).forEach(([, member]) => scan(member));
        const extra = field(value, "any");
        if (extra !== undefined) scan(extra);
      }
    }
    while (pending.length !== 0) scan(pending.pop()!);
    const input: Entry[] = [["type", "data"]];
    if (reachable.size) input.push(["defs", ordered_projected_object([...reachable])]);
    input.push(["root", base]);
    const definition = ordered_projected_object(input);
    const extent = weight(definition);
    if (extent.values > MAX_MATERIALIZED_VALUES || extent.bytes > MAX_ENCODED_BYTES) {
      return provenance.fail(path, "Schema specialization proof material exceeds the output budget.");
    }
    chargeProof(extent.values);
    const compiled = compile_hson_schema_definition(definition, unavailableSource, chargeProof);
    if (!compiled.ok) return provenance.fail(path, "Cannot prove membership in the base Schema: " + compiled.issues[0]?.message);
    proofCache.set(base, compiled.value.graph);
    return evaluate(compiled.value.graph);
  }

  function alternatives(input: Value, site: Path, output: Contribution[], branch = site, depth = 0): void {
    charge(site);
    if (depth >= MAX_EAGER_DEPTH) provenance.fail(site, "Schema contribution alternative depth exceeded.");
    const value = resolve(input, site);
    const union = field(value, "union");
    if (union !== undefined) {
      const choices = itemsOf(union);
      if (choices.length < 2) provenance.fail(source(value, site), "oneof requires at least two branches.");
      for (const [index, choice] of choices.entries()) {
        alternatives(choice, site, output, source(choice, [...source(value, branch), "union", index]), depth + 1);
      }
      return;
    }
    const shape = typeof value === "object" && value !== null ? shapes.get(value) : undefined;
    if (shape === undefined) return provenance.fail(branch, "join requires object Schema contributions.");
    output.push({ shape, site, branch });
  }

  function joined(value: Value, path: Path): Value {
    const choices = itemsOf(value);
    if (choices.length < 2) return provenance.fail(path, "join expects at least two object contributions.");
    const contributions: Contribution[][] = [];
    let cardinality = 1;
    for (const [index, part] of choices.entries()) {
      const site = [...path, "join", index];
      const options: Contribution[] = [];
      alternatives(expand(part, site), site, options);
      cardinality *= options.length;
      const pairs = cardinality * (cardinality - 1) / 2;
      if (distributedPairs + pairs > CANONICAL_SCHEMA_EVALUATOR_LIMITS.maxUnionWork) {
        return provenance.fail(site, "Distributive Schema branch product exceeds the distinguishability proof budget.");
      }
      contributions.push(options);
    }

    function assemble(selected: readonly Contribution[], destination: Path): Value {
      const members = new Map<string, Member>();
      let additional: Member | undefined;
      for (const { shape, site } of selected) {
        for (const member of shape.members) {
          const first = members.get(member.name);
          if (first) return provenance.fail(first.path === member.path ? site : member.path,
            "Duplicate joined member " + JSON.stringify(member.name) + ".", first.path);
          members.set(member.name, member);
        }
        if (shape.additional) {
          if (additional) return provenance.fail(additional.path === shape.additional.path ? site : shape.additional.path,
            "Conflicting join wildcards.", additional.path);
          additional = shape.additional;
        }
      }
      return emitObject({ members: [...members.values()], additional }, destination);
    }

    if (cardinality === 1) {
      const selected = contributions.map(options => options[0]!);
      for (const { shape, site } of selected) charge(site, shape.members.length);
      return assemble(selected, path);
    }

    distributedPairs += cardinality * (cardinality - 1) / 2;
    // Count each member occurrence before producing any product branches. A
    // choice recurs once for every combination from the other contributions.
    const extent: Extent = { values: 2 + cardinality * 2, bytes: 2308 + cardinality * 3840, depth: 4 };
    for (const options of contributions) {
      const repetitions = cardinality / options.length;
      for (const { shape, site } of options) {
        charge(site, repetitions * (1 + shape.members.length + Number(shape.additional !== undefined)));
        function accountMember(member: Member, levels: number) {
          const nested = weight(member.schema);
          extent.values += repetitions * nested.values;
          extent.bytes += repetitions * (nested.bytes + 772 + member.name.length * 6);
          extent.depth = Math.max(extent.depth, nested.depth + levels);
        }
        for (const member of shape.members) accountMember(member, 4);
        if (shape.additional !== undefined) accountMember(shape.additional, 3);
        if (!fits_schema_extent(extent)) return provenance.fail(site, "Distributive Schema exceeds the materialized output budget.");
      }
    }

    const branches: Value[] = [];
    const offsets = contributions.map(() => 0);
    const lastAlternative = contributions.map(options => options.length > 1).lastIndexOf(true);
    for (let branch = 0; branch < cardinality; branch++) {
      const selected = contributions.map((options, index) => options[offsets[index]!]!);
      const destination = [...path, "union", branch];
      const alternative = selected[lastAlternative];
      if (alternative !== undefined) provenance.copy(alternative.branch, destination);
      branches.push(assemble(selected, destination));
      for (let index = offsets.length - 1; index >= 0; index--) {
        const next = offsets[index]! + 1;
        if (next < contributions[index]!.length) {
          offsets[index] = next;
          break;
        }
        offsets[index] = 0;
      }
    }
    return remember(operation("union", ordered_projected_array(branches)), path);
  }

  function mergeRules(base: readonly Entry[], patch: readonly Entry[], basePaths: OriginRules, patchPath: Path, arity?: number, inheritedArity?: Path) {
    const inherited = new Map(base);
    const authored = new Map(patch);
    const paths = new Map(basePaths);
    const reject = (name: string, message: string, prior = name): never =>
      provenance.fail([...patchPath, name], message, basePaths.get(prior));
    const bound = (rules: ReadonlyMap<string, Value>, names: readonly string[], lower: boolean): Bound | undefined => {
      let best: Bound | undefined;
      for (const name of names) {
        const value = rules.get(name);
        if (typeof value !== "number") continue;
        const exclusive = name === "over" || name === "under";
        if (best === undefined || (lower ? value > best.value : value < best.value)
          || value === best.value && exclusive && !best.exclusive) best = { name, value, exclusive };
      }
      return best;
    };
    const checkBounds = (names: readonly string[], lower: boolean) => {
      const before = bound(inherited, names, lower);
      if (before === undefined) return;
      for (const name of names) {
        const value = authored.get(name);
        if (typeof value !== "number" || Object.is(value, inherited.get(name))) continue;
        if ((lower ? value < before.value : value > before.value)
          || value === before.value && before.exclusive && name !== "over" && name !== "under") {
          reject(name, "Constraint " + name + " relaxes inherited " + before.name + ".", before.name);
        }
      }
    };
    checkBounds(["min", "over"], true);
    checkBounds(["max", "under"], false);
    checkBounds(["minlen", "len"], true);
    checkBounds(["maxlen", "len"], false);
    for (const authored of [base, patch]) {
      const input = new Map(authored);
      if (input.has("len") && (input.has("minlen") || input.has("maxlen"))) {
        return reject("len", "An authored len cannot be combined with minlen or maxlen.");
      }
      const alphabet = input.get("alphabet");
      if (typeof alphabet === "string" && new Set(alphabet).size !== [...alphabet].length) {
        return reject("alphabet", "An authored alphabet must not contain duplicate iteration units.");
      }
    }
    const merged = new Map<string, Value>(base);
    for (const [name, value] of patch) {
      const prior = merged.get(name);
      if (prior !== undefined && ordered_projected_value_equal(prior, value)) continue;
      if (prior !== undefined && name === "alphabet" && typeof prior === "string" && typeof value === "string") {
        const allowed = new Set(prior);
        if ([...value].some(unit => !allowed.has(unit))) reject(name, "The alphabet admits units excluded by the inherited alphabet.");
      } else if (prior !== undefined && typeof value === "string" && typeof prior === "string" && ["prefix", "suffix", "contains"].includes(name)) {
        const implies = (a: string, b: string) => name === "prefix" ? a.startsWith(b) : name === "suffix" ? a.endsWith(b) : a.includes(b);
        if (implies(prior, value)) reject(name, "Constraint " + name + " relaxes the inherited pattern.");
        if (!implies(value, prior)) reject(name, name === "contains" ? "Conjunction of independent contains rules needs a new representation." : "Contradictory " + name + " refinement.");
      } else if (prior !== undefined && (name === "unique" || name === "len")) {
        reject(name, "Incompatible inherited " + name + " refinement.");
      }
      merged.set(name, value);
      paths.set(name, [...patchPath, name]);
    }

    function contradiction(left: string, right: string, message: string): never {
      const primary = authored.has(left) ? left : right;
      return reject(primary, message, primary === left ? right : left);
    }
    const lower = bound(merged, ["min", "over"], true);
    const upper = bound(merged, ["max", "under"], false);
    if (lower?.exclusive && lower.value === Number.MAX_VALUE) {
      reject(lower.name, "Numeric refinement has no finite value above the bound.");
    }
    if (upper?.exclusive && upper.value === -Number.MAX_VALUE) {
      reject(upper.name, "Numeric refinement has no finite value below the bound.");
    }
    if (lower && upper) {
      if (lower.value > upper.value || lower.value === upper.value && (lower.exclusive || upper.exclusive)) {
        contradiction(lower.name, upper.name, "Numeric refinement bounds admit no value.");
      }
      if (merged.get("int") === true) {
        const first = lower.exclusive ? Math.floor(lower.value) + 1 : Math.ceil(lower.value);
        const last = upper.exclusive ? Math.ceil(upper.value) - 1 : Math.floor(upper.value);
        if (first > last) {
          if (authored.has("int")) reject("int", "Numeric refinement bounds admit no integer.", lower.name);
          contradiction(lower.name, upper.name, "Numeric refinement bounds admit no integer.");
        }
      }
    }
    const len = merged.get("len"), min = merged.get("minlen"), max = merged.get("maxlen");
    if (arity !== undefined) {
      for (const [name, rule] of [["len", len], ["minlen", min], ["maxlen", max]] as const) {
        if (typeof rule !== "number") continue;
        if (name === "len" ? rule !== arity : name === "minlen" ? rule > arity : rule < arity) {
          return provenance.fail([...patchPath, name], "Tuple length constraint contradicts its fixed arity.", basePaths.get(name) ?? inheritedArity);
        }
      }
    }
    if (typeof len === "number") {
      if (typeof min === "number" && min > len || typeof max === "number" && max < len) {
        return contradiction("len", typeof min === "number" && min > len ? "minlen" : "maxlen", "Contradictory length rules.");
      }
      merged.delete("minlen");
      merged.delete("maxlen");
      paths.delete("minlen");
      paths.delete("maxlen");
    }
    if (typeof min === "number" && typeof max === "number" && min > max) {
      contradiction("minlen", "maxlen", "Contradictory length rules.");
    }
    const alphabet = merged.get("alphabet");
    const allowed = typeof alphabet === "string" ? new Set(alphabet) : undefined;
    const maxLength = typeof len === "number" ? len : max;
    for (const rule of ["prefix", "suffix", "contains"]) {
      const pattern = merged.get(rule);
      if (typeof pattern !== "string") continue;
      const units = [...pattern];
      if (typeof maxLength === "number" && units.length > maxLength) {
        return contradiction(typeof len === "number" ? "len" : "maxlen", rule, "The refined maximum length excludes a required " + rule + ".");
      }
      if (allowed !== undefined && units.some((unit, i) => {
        if (allowed.has(unit)) return false;
        const code = unit.charCodeAt(0);
        // A pattern matches UTF-16 substrings. An unpaired boundary code
        // unit can be part of a supplementary character in the instance.
        if (i === 0 && rule !== "prefix" && code >= 0xDC00 && code <= 0xDFFF) {
          charge(patchPath, allowed.size);
          if ([...allowed].some(letter => letter.length === 2 && letter.endsWith(unit))) return false;
        }
        if (i === units.length - 1 && rule !== "suffix" && code >= 0xD800 && code <= 0xDBFF) {
          charge(patchPath, allowed.size);
          if ([...allowed].some(letter => letter.length === 2 && letter.startsWith(unit))) return false;
        }
        return true;
      })) {
        return contradiction("alphabet", rule, "The refined alphabet excludes a required " + rule + " unit.");
      }
    }
    const prefix = merged.get("prefix"), suffix = merged.get("suffix");
    if (typeof prefix === "string" && typeof suffix === "string" && typeof maxLength === "number") {
      // Only overlaps can produce a shorter spelling than concatenation.
      // Charge the compared units and stop as soon as one layout can fit.
      const baseline = [...(prefix + suffix)].length;
      if (baseline > maxLength) {
        let fitsLength = false;
        for (let length = Math.min(prefix.length, suffix.length); length > 0; length--) {
          charge(patchPath, length);
          if (prefix.endsWith(suffix.slice(0, length))
            && [...(prefix + suffix.slice(length))].length <= maxLength) {
            fitsLength = true;
            break;
          }
        }
        if (!fitsLength) {
          const message = "Required prefix and suffix cannot fit within the refined maximum length.";
          const maximum = typeof len === "number" ? "len" : "maxlen";
          if (authored.has(maximum)) reject(maximum, message, basePaths.has("prefix") ? "prefix" : "suffix");
          contradiction("prefix", "suffix", message);
        }
      }
    }
    if (allowed !== undefined) {
      if (!allowed.size && (typeof len === "number" && len > 0 || typeof min === "number" && min > 0)) {
        return contradiction("alphabet", typeof len === "number" ? "len" : "minlen", "Empty alphabet conflicts with positive minimum length.");
      }
    }
    return { rules: [...merged], paths };
  }

  function refineObjects(base: Shape, patch: Shape, path: Path): Value {
    const amended = new Map(patch.members.map(member => [member.name, member]));
    const members: Member[] = [];
    for (const old of base.members) {
      const proposed = amended.get(old.name);
      if (proposed === undefined) {
        members.push(old);
        continue;
      }
      amended.delete(old.name);
      const oldOptional = field(old.schema, "optional"), newOptional = field(proposed.schema, "optional");
      if (oldOptional === undefined && newOptional !== undefined) {
        return provenance.fail(proposed.path, "A required member cannot become optional.", old.path);
      }
      const child = narrow(oldOptional ?? old.schema, newOptional ?? proposed.schema, proposed.path);
      members.push({
        ...proposed,
        schema: newOptional === undefined ? child : operation("optional", child),
      });
    }
    const extra = amended.values().next().value;
    if (extra !== undefined) return provenance.fail(extra.path, "Cannot add member " + extra.name + " in specialization.");
    let additional = base.additional;
    if (patch.additional !== undefined) {
      if (additional === undefined) return provenance.fail(patch.additional.path, "Cannot add a wildcard to a closed object.");
      additional = { ...patch.additional, schema: narrow(additional.schema, patch.additional.schema, patch.additional.path) };
    }
    return emitObject({ members, additional }, path);
  }

  function checkLocalPatch(patch: Value, path: Path): void {
    const visited = new Set<string>();
    const pending = [{ patch, path }];
    for (const entry of pending) scanPatch(entry.patch, entry.path, visited, pending);
  }

  function scanPatch(patch: Value, path: Path, visited: Set<string>, pending: { patch: Value; path: Path }[]): void {
    charge(path);
    const head = entriesOf(patch)[0];
    if (head === undefined) return;
    const [kind, body] = head;
    const basePath = source(patch, path);
    const rulePath = [...basePath, kind];
    if (kind === "ref" && typeof body === "string" && !active.has(body) && !visited.has(body)) {
      // Walk definition edges once. A productive reference back to an
      // active definition will be checked by that definition's own pass.
      visited.add(body);
      pending.push({ patch: named(body, rulePath), path: rulePath });
      return;
    }
    if (kind === "number" || kind === "string") mergeRules([], entriesOf(body), new Map(), rulePath);
    if (kind === "array" || kind === "tuple") {
      const inside = field(body, "content");
      const content = inside ?? body;
      if (inside !== undefined) {
        mergeRules([], entriesOf(body).slice(1), new Map(), rulePath,
          kind === "tuple" ? itemsOf(content).length : undefined);
      }
      const site = inside === undefined ? rulePath : [...rulePath, "content"];
      if (kind === "array") scanPatch(content, site, visited, pending);
      else itemsOf(content).forEach((child, i) => scanPatch(child, [...site, i], visited, pending));
    } else if (kind === "object") {
      for (const [name, child] of entriesOf(body)) scanPatch(child, [...rulePath, name], visited, pending);
      const extra = field(patch, "any");
      if (extra !== undefined) scanPatch(extra, [...basePath, "any"], visited, pending);
    } else if (kind === "optional") scanPatch(body, rulePath, visited, pending);
    else if (kind === "union") itemsOf(body).forEach((child, i) => scanPatch(child, [...rulePath, i], visited, pending));
  }

  function narrow(baseValue: Value, patch: Value, path: Path): Value {
    charge(path);
    if (Object.is(baseValue, patch)) return baseValue;
    const patchOrigin = source(patch, path);
    const baseRef = field(baseValue, "ref"), proposedRef = field(patch, "ref");
    if (typeof baseRef === "string" && typeof proposedRef === "string"
      && (baseRef === proposedRef || compatibleReference(baseRef, proposedRef, path))) {
      checkLocalPatch(patch, patchOrigin);
      return patch;
    }
    const base = resolve(baseValue, path);
    if (base === "any") {
      checkLocalPatch(patch, patchOrigin);
      return patch;
    }
    if (typeof proposedRef === "string") return provenance.fail(patchOrigin, "Cannot prove that the proposed reference specializes the base Schema.",
      source(baseValue, source(base, path)));
    const exact = field(patch, "exact");
    if (exact !== undefined) {
      if (!matchesExact(base, exact, path)) return provenance.fail([...patchOrigin, "exact"], "The exact value is excluded by the base Schema.", source(base, path));
      return patch;
    }
    const proposedChoices = field(patch, "union");
    if (proposedChoices !== undefined && itemsOf(proposedChoices).every(branch => field(branch, "exact") !== undefined)) {
      for (const choice of itemsOf(proposedChoices)) narrow(base, choice, path);
      return patch;
    }
    const oldShape = is_ordered_projected_object(base) ? shapes.get(base) : undefined;
    const newShape = is_ordered_projected_object(patch) ? shapes.get(patch) : undefined;
    if (oldShape !== undefined && newShape !== undefined) return refineObjects(oldShape, newShape, path);
    for (const kind of ["number", "string", "array", "tuple"]) {
      const old = field(base, kind), proposed = field(patch, kind);
      const oldMatches = base === kind || old !== undefined, proposedMatches = patch === kind || proposed !== undefined;
      if (!oldMatches || !proposedMatches) continue;
      const merge = (oldRules: readonly Entry[], newRules: readonly Entry[], arity?: number) => {
        const basePath = [...source(base, path), kind];
        const basePaths = typeof base === "object" && base !== null ? ruleOrigins.get(base) : undefined;
        return mergeRules(oldRules, newRules, basePaths ?? new Map(oldRules.map(([name]) => [name, [...basePath, name]])),
          [...patchOrigin, kind], arity, arity === undefined ? undefined : basePath);
      };
      const emit = (value: Value, origins: OriginRules): Value => {
        const result = ordered_projected_object([[kind, value]]);
        ruleOrigins.set(result, origins);
        return remember(result, patchOrigin);
      };
      if (kind === "number" || kind === "string") {
        const { rules, paths } = merge(entriesOf(old), entriesOf(proposed));
        return rules.length === 0 ? kind : emit(ordered_projected_object(rules), paths);
      }
      if (old === undefined || proposed === undefined) break;
      const oldContent = field(old, "content") ?? old, newContent = field(proposed, "content") ?? proposed;
      const rulesOf = (value: Value) => field(value, "content") === undefined ? [] : entriesOf(value).filter(([key]) => key !== "content");
      const { rules, paths } = merge(rulesOf(old), rulesOf(proposed), kind === "tuple" ? itemsOf(oldContent).length : undefined);
      let content: Value;
      if (kind === "array") {
        content = narrow(oldContent, newContent, path);
      } else {
        const a = itemsOf(oldContent), b = itemsOf(newContent);
        if (a.length !== b.length) return provenance.fail(path, "Tuple refinement must retain arity.");
        content = ordered_projected_array(a.map((item, i) => narrow(item, b[i]!, path)));
      }
      return emit(rules.length === 0 ? content : ordered_projected_object([["content", content], ...rules]), paths);
    }
    if (base !== null && patch !== null && field(base, "exact") !== undefined &&
      (patch === "null" && field(base, "exact") === null)) return base;
    return provenance.fail(patchOrigin, "Cannot prove this specialization narrows the base Schema.", source(base, path));
  }

  function expand(input: Value, path: Path): Value {
    charge(path);
    const head = entriesOf(input)[0];
    if (head === undefined) return input;
    const [kind, value] = head;
    if (kind === "join") return joined(value, path);
    if (kind === "$specialize") {
      const [base, patch] = itemsOf(value);
      if (base === undefined || patch === undefined) throw new Error("Invalid internal specialization");
      const where = [...path, "specialize"];
      const baseSite = [...path, "base"];
      remember(base, baseSite);
      resolve(base, baseSite);
      const result = narrow(base, expand(patch, where), where);
      const shape = is_ordered_projected_object(result) ? shapes.get(result) : undefined;
      return shape === undefined ? result : emitObject(shape, path);
    }
    if (kind === "object") {
      const members = entriesOf(value).map(([name,schema]) => {
        const memberPath = [...path, "object", name];
        return { name, schema: expand(schema, memberPath), path: memberPath };
      });
      const extra = field(input, "any");
      const additional = extra === undefined ? undefined
        : { name: "any", schema: expand(extra, [...path,"any"]), path: [...path,"any"] };
      return emitObject({ members, additional }, path);
    }
    if (kind === "optional") return remember(operation(kind, expand(value, [...path, kind])), path);
    if (kind === "union") return remember(operation(kind, ordered_projected_array(itemsOf(value).map((item, i) => expand(item, [...path, kind, i])))), path);
    if (kind === "array" || kind === "tuple") {
      const inside = field(value, "content");
      const body = inside ?? value;
      const site = inside === undefined ? [...path,kind] : [...path,kind,"content"];
      const content = kind === "array" ? expand(body, site) :
        ordered_projected_array(itemsOf(body).map((item,i) => expand(item,[...site,i])));
      return remember(operation(kind, inside === undefined ? content : ordered_projected_object([["content", content], ...entriesOf(value).slice(1)])), path);
    }
    return remember(input, path);
  }

  function project(value: Value, path: Path): void {
    if (!is_ordered_projected_object(value)) return;
    const original = source(value, path);
    provenance.copy(original, path);
    const [kind, operand] = value.entries[0]!;
    const operandPath = [...path, kind], originalOperand = [...original, kind];
    provenance.copy(originalOperand, operandPath);
    if (kind === "object") {
      const shape = shapes.get(value);
      for (const member of shape?.members ?? []) {
        const to = [...operandPath, member.name];
        provenance.copy(member.path, to);
        project(member.schema, to);
      }
      if (shape?.additional) {
        provenance.copy(shape.additional.path, [...path, "any"]);
        project(shape.additional.schema, [...path, "any"]);
      }
    } else if (kind === "optional") {
      project(operand, operandPath);
    } else if (kind === "array" || kind === "tuple" || kind === "union") {
      const content = field(operand, "content");
      const to = content === undefined ? operandPath : [...operandPath, "content"];
      const from = content === undefined ? originalOperand : [...originalOperand, "content"];
      if (kind === "array") project(content ?? operand, to);
      else for (const [i, item] of itemsOf(content ?? operand).entries()) {
        provenance.copy([...from, i], [...to, i]);
        project(item, [...to, i]);
      }
    }
    const rules = ruleOrigins.get(value);
    for (const [name] of entriesOf(operand)) {
      if (name !== "content" && kind !== "object") {
        provenance.copy(rules?.get(name) ?? [...originalOperand, name], [...operandPath, name]);
      }
    }
  }

  const expanded: Entry[] = [];
  const total = { values: 0, bytes: 0, depth: 0 };
  const account = (value: Value, path: Path) => {
    const extent = weight(value);
    total.values += extent.values;
    total.bytes += extent.bytes;
    total.depth = Math.max(total.depth, extent.depth);
    if (!fits_schema_extent(total)) provenance.fail(path, "Expanded Schema exceeds the materialized output budget.");
  };
  for (const [name] of defs) {
    const path = ["defs", name];
    const result = named(name, path);
    account(result, path);
    expanded.push([name, result]);
  }
  const result = expand(root, ["root"]);
  account(result, ["root"]);
  for (const [name, value] of expanded) project(value, ["defs", name]);
  project(result, ["root"]);
  return { defs: expanded, root: result };
}
