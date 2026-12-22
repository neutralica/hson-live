import { qualifyExecutableSignature, is_executable_data } from "./executable-signature.js";
import { qualifyBrowserExecutableGraph } from "./browser-executable-graph.js";
import { qualifyBrowserQueryPlan } from "./browser-query-plan.js";
import { is_hson_identifier } from "../core/hson-name.js";
import { validate_event_extraction_envelope } from "./event-extraction-capability.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { construction_has_only_slots } from "./data-construction.js";
import { read_event_argument_plan, reject_unordered_event_controls, validate_event_application } from "./event-argument-plan.js";
import { browserMaintainedProgram } from "./browser-maintained-program.js";

// Private release ABI. A plan is reviewed with its Application, route and linked code.
const digest = value => typeof value === "string" && /^[a-f0-9]{64}$/u.test(value);
const label = value => typeof value === "string" && /^[A-Za-z_$][A-Za-z0-9_$-]{0,127}$/u.test(value);
const identifier = value => is_hson_identifier(value) && value.length <= 128;
const path = value => Array.isArray(value) && value.length <= 64
  && value.every(index => Number.isSafeInteger(index) && index >= 0 && !Object.is(index, -0));
const exact = (value, keys) => value !== null && typeof value === "object" && !Array.isArray(value)
  && Reflect.ownKeys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const unique = list => new Set(list).size === list.length;
const key = JSON.stringify;
export function browserLocalArgumentSignature(binding, name, extraction, signature) {
  const [subject, normalized] = JSON.parse(binding);
  const fields = JSON.parse(normalized);
  if (subject !== null && !path(subject) || fields.length !== 8 || fields[0] !== ""
    || !Array.isArray(fields[1]) || fields[3] !== "browser" || fields[4] !== name
    || fields[5] !== null || fields[6] !== null) throw new TypeError("Invalid browser-local Event binding.");
  reject_unordered_event_controls(fields[1][4], fields[1][6], fields[1][7], fields[1][8], fields[2] ?? undefined);
  if (fields[7] === null) {
    if (signature !== undefined) throw new TypeError("A typed Event requires an explicit executable application.");
    return "[]";
  }
  const value = parse_ordered_json_text(fields[7]);
  const args = read_event_argument_plan(fields[1][0], value, extraction);
  validate_event_application(args, false);
  const application = args.find(row => row[0] === "@apply");
  if (signature !== undefined && application === undefined) throw new TypeError("A typed Event requires an explicit executable application.");
  if (signature !== undefined && application !== undefined) {
    const selected = application[1].map(slot => args.find(row => row[0] === "@bind" && row[1][0] === slot)?.[1]);
    if (selected.length > signature.parameters.length) throw new TypeError("Extra local Event argument for " + name);
    for (const [index, parameter] of signature.parameters.entries()) {
      const field = selected[index];
      if (field === undefined || field.length === 2) {
        if (!parameter.optional) throw new TypeError("Missing local Event argument " + parameter.name);
      } else if (field[2] === "@literal" && !is_executable_data(parameter.type, field[3])) {
        throw new TypeError("Invalid local Event argument " + parameter.name);
      }
    }
  }
  // A public link can carry structural names and native operands. A projection
  // must not hide captured values in its shape, including empty containers.
  for (const row of args) {
    if (row[0] === "@effect" || row[0] === "@time" || row[0] === "@when" || row[0] === "@apply" || row[0] === "@dispatch") continue;
    const field = row[0] === "@bind" ? row[1] : row;
    if (field[0] === "@data" || field.length === 3 || field.length === 5 && field[2] === "@project"
      && !construction_has_only_slots({ shape: field[3], slots: field[4].map(([path, operand]) => ({ path, operand })) })) {
      throw new TypeError("Browser-local Event binding contains unsupported operands.");
    }
  }
  if (application !== undefined) {
    const bindings = new Map(args.filter(row => row[0] === "@bind").map(([, field]) => [field[0], field]));
    const qualifier = field => field?.[2] === "@local" && field[4].length === 0
      ? qualifier(bindings.get(field[3])) : field?.[1] ?? "data";
    return key(application[1].map((slot, index) => [index, signature?.parameters[index]?.type ?? qualifier(bindings.get(slot))]));
  }
  return "[]";
}

export function isBrowserStandingPlan(plan) {
  return plan?.query !== undefined || plan?.graph !== undefined;
}

export const BROWSER_LOCAL_PLAN_ABI = 4;

export function browserLocalPlan(input) {
  if (input?.abi !== BROWSER_LOCAL_PLAN_ABI) throw new TypeError("Invalid browser-local receiving plan.");
  const restricted = Object.hasOwn(input, "extraction");
  const graphed = Object.hasOwn(input, "graph");
  const queried = Object.hasOwn(input, "query");
  const maintained = Object.hasOwn(input, "maintained");
  const envelope = ["abi", "receiver", "application", "route", "document", "definitions",
    ...(restricted ? ["extraction"] : []), ...(graphed ? ["graph"] : []),
    ...(maintained ? ["maintained"] : []), ...(queried ? ["query", "presentation"] : [])];
  if (!exact(input, envelope) || !digest(input.receiver) || !digest(input.application)
    || typeof input.route !== "string" || !input.route.startsWith("/") || input.route.length > 2048
    || !is_hson_identifier(input.document) || input.document.length > 2048) {
    throw new TypeError("Invalid browser-local receiving plan.");
  }
  if (graphed && !maintained || queried && (maintained || input.presentation !== "scalar")) {
    throw new TypeError("Incompatible hosted presentation plan.");
  }
  if (maintained) browserMaintainedProgram(input.maintained);
  if (!Array.isArray(input.definitions) || (input.definitions.length === 0 && !input.query?.events?.length) || input.definitions.length > 64) {
    throw new TypeError("Browser-local plan requires named definitions.");
  }
  if (!input.definitions.every(definition => exact(definition, ["name", "version", "bindings", ...(definition?.signature === undefined ? [] : ["signature"])])
    && identifier(definition.name) && label(definition.version)
    && Array.isArray(definition.bindings) && (graphed || queried || definition.bindings.length > 0) && definition.bindings.length <= 64
    && definition.bindings.every(binding => typeof binding === "string" && binding.length <= 16384)
    && unique(definition.bindings))) throw new TypeError("Invalid browser-local definition.");
  const extraction = restricted ? validate_event_extraction_envelope(input.extraction) : undefined;
  if (extraction && JSON.stringify(input.extraction) !== JSON.stringify(extraction)) throw new TypeError("Noncanonical Event extraction capability envelope.");
  if (!unique(input.definitions.map(definition => definition.name))) throw new TypeError("Duplicate browser-local definition.");
  for (const definition of input.definitions) {
    if (definition.signature !== undefined) qualifyExecutableSignature(definition.signature);
    const signatures = definition.bindings.map(binding => browserLocalArgumentSignature(binding, definition.name, extraction, definition.signature));
    if (definition.signature === undefined && new Set(signatures).size > 1) throw new TypeError("Incompatible browser-local argument contracts for " + definition.name);
    Object.freeze(definition.bindings);
    Object.freeze(definition);
  }
  if (graphed) {
    qualifyBrowserExecutableGraph(input.graph, input.maintained);
    const names = new Set([...input.graph.sites, ...(input.graph.returns ?? []), ...(input.graph.parts ?? [])].map(site => site.name));
    function visitorNames(regions) {
      for (const region of regions ?? []) for (const branch of region.branches) {
        for (const event of branch.events) {
          names.add(event.spec.key);
          for (const reaction of event.effects ?? []) names.add(reaction.name);
        }
        for (const part of branch.parts ?? []) names.add(part.name);
        visitorNames(branch.regions);
      }
    }
    visitorNames(input.graph.regions);
    for (const site of input.graph.returns ?? []) for (const outcome of site.outcomes ?? []) names.add(outcome.name);
    for (const link of input.graph.hostedOutcomes ?? []) for (const effect of link.effects) names.add(effect.name);
    if (names.size !== input.definitions.length || input.definitions.some(definition => !names.has(definition.name)
      || definition.bindings.length)) {
      throw new TypeError("Unexpected executable graph definition.");
    }
    const edit = input.graph.edit;
    if (edit !== undefined) {
      const [subject, normalized] = JSON.parse(edit.binding);
      const [, listener] = JSON.parse(normalized);
      if (subject === null || listener[0] !== "input" || listener[1] !== "element"
        || browserLocalArgumentSignature(edit.binding, edit.name, extraction) !== '[[0,"str"]]') {
        throw new TypeError("The reviewed draft edit requires a single element input value.");
      }
    }
  }
  if (queried) {
    qualifyBrowserQueryPlan(input.query);
    const names = new Set(input.query.sites.map(site => site.name));
    if (input.definitions.some(definition => names.has(definition.name)
      ? definition.bindings.length && definition.signature === undefined : (definition.bindings.length === 0 && !(input.query.parts !== undefined && definition.signature !== undefined)))
      || [...names].some(name => !input.definitions.some(definition => definition.name === name))) {
      throw new TypeError("Unresolved or ambiguous hosted Query definition.");
    }
  }
  Object.freeze(input.definitions);
  if (restricted) Object.freeze(input.extraction);
  return Object.freeze(input);
}
