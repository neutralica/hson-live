import { is_css_custom_property } from "../core/css-custom-property.js";
import { is_public_attr_name } from "../core/public-attrs.js";
import { qualifyBrowserPartExecutions, type BrowserPartExecution, type BrowserPartOpening } from "./browser-part-execution.js";
import { authored_event_attachment } from "./authored-event-occurrence.js";
import { admit_data_input, hson_data_value } from "../api/data/hson-data.js";
import { emit_ordered_json, parse_ordered_json_text } from "../core/exact-data-codec.js";
import { check_data_construction } from "./data-construction.js";
import { declarative_data_qualifier, type DeclarativeDataQualifier } from "./declarative-data-qualifier.js";
import { qualifyExecutableSignature, type ExecutableSignature } from "./executable-signature.js";
import type { AuthoredPathPart } from "./maintained-reference.js";
import { is_maintained_definition_name } from "./maintained-reference.js";

type Path = readonly AuthoredPathPart[];
export type BrowserQueryInput = Readonly<{ kind: "data" | "query"; name: string; path: Path; libraries: readonly string[]; owner?: string }>;
export type BrowserQueryOperand = string
  | readonly ["input" | "answer" | "event", number]
  | Readonly<{ absent: true }>
  | Readonly<{ at: BrowserQueryOperand; path: Path; strict?: "required" | "optional" | "optional-base" }>
  | Readonly<{ assertion: BrowserQueryOperand; qualifier: DeclarativeDataQualifier; optional?: true }>
  | Readonly<{ interpolate: readonly (string | Readonly<{operand: BrowserQueryOperand}>)[] }>
  | Readonly<{ or: readonly BrowserQueryOperand[] }>
  | Readonly<{ value: BrowserQueryOperand; requires: readonly BrowserQueryRequirement[]; required?: true }>
  | Readonly<{ index: BrowserQueryOperand; array: BrowserQueryOperand }>
  | Readonly<{ pick: BrowserQueryOperand; left: BrowserQueryPredicate; right: BrowserQueryPredicate }>
  | Readonly<{ shape: string; omit?: true; slots: readonly Readonly<{path: Path; operand: BrowserQueryOperand}>[] }>;

export type BrowserQueryPredicate = "member" | "index" | Readonly<{ from: "member" | "index"; path: Path }>
  | Readonly<{operand: BrowserQueryOperand}>;
export type BrowserQueryRequirement = Readonly<{operand: BrowserQueryOperand; qualifier: DeclarativeDataQualifier}>;
export type BrowserQueryTextFragment = string | null
  | Readonly<{source: BrowserQueryOperand; required?: true; qualifier?: "str" | "num" | "bool"}>
  | Readonly<{fallback: string | readonly [number, number] | null; part?: number; selection?: Path; optional?: true; qualifier?: "str" | "num" | "bool"}>;
export type BrowserQueryPlan = Readonly<{
  inputs: readonly BrowserQueryInput[];
  events: readonly Readonly<{id?: string; proof: string; subject?: readonly number[]; row?: number}>[];
  sites: readonly Readonly<{
    library: string; key: string; name: string; operands: readonly BrowserQueryOperand[];
    owner?: string; signature?: ExecutableSignature; fallback?: string; fallbackInput?: number; fallbackSource?: BrowserQueryOperand;
  }>[];
  continuity?: true;
  parts?: readonly [sites: readonly BrowserPartExecution<BrowserQueryOperand>[], openings: readonly BrowserPartOpening[]];
  outputs: readonly Readonly<{
    path: readonly number[]; fragments: readonly BrowserQueryTextFragment[]; proof: string;
    attribute?: string; scalar?: true; optional?: true; authoredStyle?: true;
  }>[];
}>;

/** Preserve exact literals in checked signatures when embedding a Query plan. */
export function emitBrowserQueryData(value: unknown): string {
  return emit_ordered_json(hson_data_value(admit_data_input(value)));
}

export function legacyBrowserQuerySignature(length: number): ExecutableSignature {
  return {parameters: Array.from({length}, (_, index) => ({name: `arg${index}`, type: "str"})), result: "str", successive: true};
}

type SourceOperand = Extract<BrowserQueryOperand, readonly unknown[]>;
const isSource = (value: BrowserQueryOperand): value is SourceOperand => Array.isArray(value);

/** Visit the source leaves of one checked expression without following executable arguments. */
export function visitBrowserQuerySources(operand: BrowserQueryOperand, visit: (source: SourceOperand) => void): void {
  const child = (value: BrowserQueryOperand) => visitBrowserQuerySources(value, visit);
  if (typeof operand === "string") return;
  if (isSource(operand)) visit(operand);
  else if ("at" in operand) child(operand.at);
  else if ("assertion" in operand) child(operand.assertion);
  else if ("interpolate" in operand) {
    for (const fragment of operand.interpolate) if (typeof fragment !== "string") child(fragment.operand);
  }
  else if ("or" in operand) operand.or.forEach(child);
  else if ("requires" in operand) {
    child(operand.value);
    for (const requirement of operand.requires) child(requirement.operand);
  } else if ("index" in operand) {
    child(operand.array);
    child(operand.index);
  } else if ("pick" in operand) {
    child(operand.pick);
    for (const predicate of [operand.left, operand.right]) if (typeof predicate !== "string" && "operand" in predicate) child(predicate.operand);
  } else if ("slots" in operand) for (const slot of operand.slots) child(slot.operand);
}

/** A disclosure-only receiver can read text operands and authoritative fallbacks. */
export function browserInformationInputs(plan: BrowserQueryPlan): ReadonlySet<number> {
  const inputs = new Set<number>();
  for (const output of plan.outputs) for (const fragment of output.fragments) {
    if (fragment === null || typeof fragment === "string" || !("source" in fragment)) continue;
    visitBrowserQuerySources(fragment.source, ([kind, index]) => {
      if (kind === "input") inputs.add(index);
      if (kind === "answer") {
        const {fallbackInput, fallbackSource} = plan.sites[index]!;
        if (fallbackInput !== undefined) inputs.add(fallbackInput);
        if (fallbackSource !== undefined) visitBrowserQuerySources(fallbackSource, ([kind, index]) => {
          if (kind === "input") inputs.add(index);
        });
      }
    });
  }
  return inputs;
}

const count = (value: number) => Number.isSafeInteger(value) && value >= 0 && !Object.is(value, -0);
const name = (value: string) => typeof value === "string" && is_maintained_definition_name(value);
const qualified = (value: string) => typeof value === "string" && value.split("/").length === 2 && value.split("/").every(name);
const path = (value: Path) => Array.isArray(value) && value.length <= 64 &&
  value.every(part => typeof part === "string" ? part.length <= 2048 : count(part));
const hash = (value: string) => typeof value === "string" && /^[a-f\d]{64}$/u.test(value);

export function qualifyBrowserQueryPlan(plan: BrowserQueryPlan): void {
  const check = (ok: unknown) => { if (!ok) throw new TypeError("Invalid hosted Query plan."); };
  const exact = (value: object, keys: readonly string[]) => value !== null && typeof value === "object"
    && !Array.isArray(value) && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
  check(exact(plan, ["inputs", "events", "sites", "outputs", ...(plan.parts === undefined ? [] : ["parts"]),
    ...(plan.continuity === undefined ? [] : ["continuity"])])
    && (plan.continuity === undefined || plan.continuity === true && plan.parts !== undefined)
    && Array.isArray(plan.inputs) && plan.inputs.length <= 32
    && Array.isArray(plan.events) && plan.events.length <= 32
    && Array.isArray(plan.sites) && plan.sites.length <= 32
    && Array.isArray(plan.outputs) && (plan.outputs.length > 0 || plan.parts !== undefined) && plan.outputs.length <= 256);
  for (const input of plan.inputs) {
    check(exact(input, ["kind", "name", "path", "libraries", ...(input.owner === undefined ? [] : ["owner"])])
      && (input.owner === undefined || plan.parts !== undefined && hash(input.owner))
      && (input.kind === "data" ? name(input.name) : input.kind === "query" && qualified(input.name))
      && path(input.path) && Array.isArray(input.libraries) && input.libraries.length <= 32 && input.libraries.every(name));
    Object.freeze(input.libraries);
    Object.freeze(input.path);
    Object.freeze(input);
  }
  const eventIds = new Set<string>();
  const iterator = plan.events[0]?.subject !== undefined;
  check(!iterator || plan.events.length === plan.outputs.length && !plan.inputs.length && !plan.sites.length && plan.parts === undefined);
  for (const event of plan.events) {
    const recipe = event.subject !== undefined;
    const key = recipe ? JSON.stringify([event.subject, event.proof]) : event.id;
    check(recipe === iterator && exact(event, recipe ? ["proof", "subject", "row"] : ["id", "proof"])
      && (recipe ? Array.isArray(event.subject) && event.subject.length > 0 && event.subject.length <= 64
        && event.subject.every(count) && event.row !== undefined && count(event.row)
        && event.row < event.subject.length && event.subject[event.row] === 0
      : typeof event.id === "string" && (event.id.startsWith("document-event/") && qualified(event.id.slice("document-event/".length))
        || authored_event_attachment(event.id) !== undefined))
      && hash(event.proof) && key !== undefined && !eventIds.has(key));
    if (event.subject !== undefined) Object.freeze(event.subject);
    eventIds.add(key!);
    Object.freeze(event);
  }
  let remaining = 4096;
  function operand(value: BrowserQueryOperand, before: number, depth = 0): void {
    check(--remaining >= 0 && depth <= 32);
    const visit = (child: BrowserQueryOperand) => operand(child, before, depth + 1);
    if (typeof value === "string") {
      check(value.length <= 65536 && emit_ordered_json(parse_ordered_json_text(value)) === value);
      return;
    }
    if (isSource(value)) {
      const [kind, index] = value;
      check(value.length === 2 && count(index) && (kind === "input" ? index < plan.inputs.length
        : kind === "answer" ? index < before : kind === "event" && index < plan.events.length));
    } else if ("absent" in value) {
      check(exact(value, ["absent"]) && value.absent === true);
    } else if ("at" in value) {
      check(exact(value, ["at", "path", ...(value.strict === undefined ? [] : ["strict"])]) && path(value.path)
        && (value.strict === undefined || value.strict === "optional" || value.strict === "required" || value.strict === "optional-base"));
      Object.freeze(value.path);
      visit(value.at);
    } else if ("assertion" in value) {
      check(exact(value, ["assertion", "qualifier", ...(value.optional === undefined ? [] : ["optional"])])
        && (value.optional === undefined || value.optional === true) && declarative_data_qualifier(value.qualifier) !== undefined);
      visit(value.assertion);
    } else if ("interpolate" in value) {
      check(exact(value, ["interpolate"]) && Array.isArray(value.interpolate)
        && value.interpolate.length > 0 && value.interpolate.length <= 128);
      for (const fragment of value.interpolate) {
        if (typeof fragment === "string") {
          check(fragment.length <= 65536);
        } else {
          check(exact(fragment, ["operand"]));
          visit(fragment.operand);
          Object.freeze(fragment);
        }
      }
      Object.freeze(value.interpolate);
    } else if ("or" in value) {
      check(exact(value, ["or"]) && Array.isArray(value.or) && value.or.length >= 2 && value.or.length <= 32);
      value.or.forEach(visit);
      Object.freeze(value.or);
    } else if ("requires" in value) {
      check(exact(value, ["value", "requires", ...(value.required === undefined ? [] : ["required"])])
        && (value.required === undefined || value.required === true) && Array.isArray(value.requires) && value.requires.length <= 64);
      for (const requirement of value.requires) {
        check(exact(requirement, ["operand", "qualifier"]) && declarative_data_qualifier(requirement.qualifier) !== undefined);
        visit(requirement.operand);
        Object.freeze(requirement);
      }
      Object.freeze(value.requires);
      visit(value.value);
    } else if ("index" in value) {
      check(exact(value, ["index", "array"]));
      visit(value.index);
      visit(value.array);
    } else if ("pick" in value) {
      check(exact(value, ["pick", "left", "right"]));
      visit(value.pick);
      for (const predicate of [value.left, value.right]) {
        if (predicate === "index" || predicate === "member") continue;
        if ("from" in predicate) {
          check(exact(predicate, ["from", "path"]) && (predicate.from === "member" || predicate.from === "index"));
          check(path(predicate.path) && predicate.path.length > 0);
          Object.freeze(predicate.path);
        } else {
          check(exact(predicate, ["operand"]));
          visit(predicate.operand);
        }
        Object.freeze(predicate);
      }
    } else if ("shape" in value) {
      check(exact(value, ["shape", "slots", ...(value.omit === undefined ? [] : ["omit"])])
        && (value.omit === undefined || value.omit === true) && typeof value.shape === "string" && value.shape.length <= 65536
        && Array.isArray(value.slots) && value.slots.length <= 128);
      for (const slot of value.slots) {
        check(exact(slot, ["path", "operand"]) && path(slot.path));
        visit(slot.operand);
        Object.freeze(slot.path);
        Object.freeze(slot);
      }
      check_data_construction({shape: parse_ordered_json_text(value.shape), slots: value.slots});
      Object.freeze(value.slots);
    } else throw new TypeError("Invalid hosted Query operand.");
    Object.freeze(value);
  }
  const sites = new Set<string>(), paths = new Set<string>();
  for (const [index, site] of plan.sites.entries()) {
    const address = `${site.library}/${site.key}`;
    check(exact(site, ["library", "key", "name", "operands", ...(site.signature === undefined ? [] : ["signature"]),
      ...(site.owner === undefined ? [] : ["owner"]),
      ...(site.fallback === undefined ? [] : ["fallback"]), ...(site.fallbackInput === undefined ? [] : ["fallbackInput"]), ...(site.fallbackSource === undefined ? [] : ["fallbackSource"])]) && qualified(address) && name(site.name) && !sites.has(address)
      && (site.owner === undefined || plan.parts !== undefined && hash(site.owner))
      && Array.isArray(site.operands) && site.operands.length <= 64);
    if (site.signature !== undefined) qualifyExecutableSignature(site.signature);
    if (site.fallbackInput !== undefined) {
      check(count(site.fallbackInput) && site.fallbackInput < plan.inputs.length && site.fallback === undefined);
    } else if (site.fallback !== undefined) {
      check(typeof site.fallback === "string");
      operand(site.fallback, index);
    }
    if (site.fallbackSource !== undefined) {
      check(site.fallback === undefined && site.fallbackInput === undefined);
      operand(site.fallbackSource, index);
    }
    site.operands.forEach(value => operand(value, index));
    sites.add(address);
    Object.freeze(site.operands);
    Object.freeze(site);
  }
  if (plan.parts !== undefined) {
    const [recipes, openings] = plan.parts;
    check(Array.isArray(plan.parts) && plan.parts.length === 2 && Array.isArray(recipes)
      && Array.isArray(openings) && openings.length === recipes.length);
    if (recipes.length) qualifyBrowserPartExecutions(recipes, qualifyExecutableSignature, source => operand(source, plan.sites.length));
    const permits = new Set<string>();
    let bytes = 0;
    for (const [i, opening] of openings.entries()) {
      const site = recipes[i]!;
      check(Array.isArray(opening) && opening.length === 4 && JSON.stringify(opening[0]) === JSON.stringify(site.owner)
        && JSON.stringify(opening[1]) === JSON.stringify(site.text.map(([path]) => path))
        && Array.isArray(opening[2]) && opening[2].length === site.captures && opening[2].every(value =>
          value === null || typeof value === "string" && (bytes += value.length) <= 262144 && emit_ordered_json(parse_ordered_json_text(value)) === value)
        && hash(opening[3]) && !permits.has(opening[3]));
      permits.add(opening[3]);
      Object.freeze(opening[2]); Object.freeze(opening[1]); Object.freeze(opening);
    }
    Object.freeze(recipes); Object.freeze(openings); Object.freeze(plan.parts);
  }
  for (const output of plan.outputs) {
    const {attribute, scalar, optional, authoredStyle} = output;
    const key = JSON.stringify([output.path, attribute]);
    check(exact(output, ["path", "fragments", "proof", ...(attribute === undefined ? [] : ["attribute"]),
      ...(scalar === undefined ? [] : ["scalar"]), ...(optional === undefined ? [] : ["optional"]),
      ...(authoredStyle === undefined ? [] : ["authoredStyle"])])
      && (authoredStyle === undefined || authoredStyle === true && is_css_custom_property(attribute))
      && (attribute === undefined ? scalar === undefined && optional === undefined
        : plan.parts !== undefined && (is_css_custom_property(attribute) || is_public_attr_name(attribute) && !/^(?:on|style$)/i.test(attribute))
          && (scalar === undefined || scalar === true && output.fragments.length === 1)
          && (optional === undefined || optional === true))
      && Array.isArray(output.path) && output.path.length > 0 && output.path.length <= 64 && output.path.every(count)
      && !paths.has(key) && hash(output.proof)
      && Array.isArray(output.fragments) && output.fragments.length > 0 && output.fragments.some(fragment => fragment !== null && typeof fragment !== "string"));
    for (const fragment of output.fragments) {
      check(--remaining >= 0);
      if (fragment === null) {
        check(iterator);
        continue;
      }
      if (typeof fragment === "string") {
        check(fragment.length <= 65536);
        continue;
      }
      if ("fallback" in fragment) {
        const {part, selection, fallback, optional, qualifier} = fragment;
        check(plan.parts !== undefined && exact(fragment, ["fallback", ...(part === undefined ? [] : ["part", "selection"]),
          ...(optional === undefined ? [] : ["optional"]), ...(qualifier === undefined ? [] : ["qualifier"])])
          && (qualifier === undefined || ["str", "num", "bool"].includes(qualifier))
          && (part === undefined ? selection === undefined
            : count(part) && part < plan.parts[0].length && selection !== undefined && path(selection))
          && (optional === undefined || optional === true));
        if (typeof fallback === "string") {
          operand(fallback, plan.sites.length);
          const value = parse_ordered_json_text(fallback);
          check(value === null || ["string", "number", "boolean"].includes(typeof value));
        } else if (fallback !== null) {
          check(Array.isArray(fallback) && fallback.length === 2 && fallback.every(count) && fallback[0] <= fallback[1]);
          Object.freeze(fallback);
        }
        Object.freeze(selection);
        Object.freeze(fragment);
        continue;
      }
      check(exact(fragment, ["source", ...(fragment.required === undefined ? [] : ["required"]), ...(fragment.qualifier === undefined ? [] : ["qualifier"])])
        && (fragment.required === undefined || fragment.required === true && output.attribute === undefined)
        && (fragment.qualifier === undefined || ["str", "num", "bool"].includes(fragment.qualifier)));
      operand(fragment.source, plan.sites.length);
      Object.freeze(fragment);
    }
    Object.freeze(output.fragments);
    paths.add(key);
    Object.freeze(output.path);
    Object.freeze(output);
  }
  Object.freeze(plan.inputs);
  Object.freeze(plan.events);
  Object.freeze(plan.sites);
  Object.freeze(plan.outputs);
  Object.freeze(plan);
}

/** Exact JSON text carries present Data. A bare null indicates an unavailable input. */
export function isBrowserQueryInputs(input: unknown): input is readonly (string | null)[] {
  if (!Array.isArray(input) || input.length > 32) return false;
  let total = 0;
  try {
    return input.every(value => value === null || typeof value === "string" && value.length <= 65536
      && (total += value.length) <= 262144 && emit_ordered_json(parse_ordered_json_text(value)) === value);
  } catch {
    return false;
  }
}

export function isBrowserQueryLayout(value: unknown): value is string {
  return typeof value === "string" && value.length <= 524288 && value.length > 0;
}

export function readBrowserQueryLayout(text: string): BrowserQueryPlan {
  if (!isBrowserQueryLayout(text)) throw new TypeError("Invalid hosted Query layout.");
  const plan: BrowserQueryPlan = JSON.parse(text);
  qualifyBrowserQueryPlan(plan);
  if (plan.parts === undefined || plan.sites.some(site => site.owner === undefined) || plan.inputs.some(input => input.owner === undefined)) {
    throw new TypeError("Missing ordinary Part execution ownership.");
  }
  return plan;
}
