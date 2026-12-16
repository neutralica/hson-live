import { qualifyBrowserExecutableGraph } from "./browser-executable-graph.js";
import { qualifyBrowserQueryPlan } from "./browser-query-plan.js";
import { is_hson_identifier } from "../core/hson-name.js";
import { validate_event_extraction_envelope } from "./event-extraction-capability.js";
import { parse_ordered_json_text } from "../core/exact-data-codec.js";
import { construction_has_only_slots } from "./data-construction.js";
import { read_event_argument_plan, reject_unordered_event_controls } from "./event-argument-plan.js";
import { declarative_data_qualifier } from "./declarative-data-qualifier.js";
import { browserMaintainedProgram, prepareBrowserQueries } from "./browser-maintained-program.js";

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
export function browserLocalArgumentSignature(binding, name, extraction) {
  const [subject, normalized] = JSON.parse(binding);
  const fields = JSON.parse(normalized);
  if (subject !== null && !path(subject) || fields.length !== 8 || fields[0] !== ""
    || !Array.isArray(fields[1]) || fields[3] !== "browser" || fields[4] !== name
    || fields[5] !== null || fields[6] !== null) throw new TypeError("Invalid browser-local Event binding.");
  reject_unordered_event_controls(fields[1][4], fields[1][6], fields[1][7], fields[1][8], fields[2] ?? undefined);
  if (fields[7] === null) return "[]";
  const value = parse_ordered_json_text(fields[7]);
  const args = read_event_argument_plan(fields[1][0], value, extraction);
  // A public link can carry structural names and native operands. A projection
  // must not hide captured values in its shape, including empty containers.
  for (const row of args) {
    if (row[0] === "@effect" || row[0] === "@time" || row[0] === "@when") continue;
    const field = row[0] === "@bind" ? row[1] : row;
    if (field[0] === "@data" || field.length === 3 || field.length === 5 && field[2] === "@project"
      && !construction_has_only_slots({ shape: field[3], slots: field[4].map(([path, operand]) => ({ path, operand })) })) {
      throw new TypeError("Browser-local Event binding contains unsupported operands.");
    }
  }
  return key(args.filter(row => row.length >= 4 && row[0] !== "@native" && row[0] !== "@when").map(row => row.slice(0, 2)));
}

const inertOutput = new Set(["output", "span", "strong", "em", "p", "div"]);
const capabilities = new Set(["read", "select", "propose", "focus"]);

/** Presentation links use neither Event admission nor a browser Data evaluator. */
export function isBrowserPresentationPlan(plan) {
  return plan?.abi === 2 && plan.assignment === undefined && plan.graph === undefined && plan.observations?.length > 0
    && plan.definitions.every(definition => definition.bindings.length === 0)
    && plan.observations.every(({source}) => !Object.hasOwn(source, "query"));
}

export function browserStandingExecutableName(plan) {
  if (plan?.abi !== 2) return undefined;
  return plan.query?.scope ?? plan.graph?.library ?? (plan.assignment?.standing === true ? plan.assignment.name : undefined);
}

export function isBrowserStandingPlan(plan) {
  return browserStandingExecutableName(plan) !== undefined;
}

export function browserLocalPlan(input) {
  const maintained = input?.abi === 2;
  const restricted = typeof input === "object" && input !== null && Object.hasOwn(input, "extraction");
  const observed = maintained && Object.hasOwn(input, "observations");
  const assigned = maintained && Object.hasOwn(input, "assignment");
  const graphed = maintained && Object.hasOwn(input, "graph");
  const queried = maintained && Object.hasOwn(input, "query");
  const standing = assigned && input.assignment?.standing === true;
  const envelope = ["abi", "receiver", "application", "route", "document", "definitions",
    ...(maintained ? ["maintained"] : ["collection", "outputs"]), ...(restricted ? ["extraction"] : []),
    ...(assigned ? ["assignment"] : []), ...(observed ? ["observations"] : []), ...(graphed ? ["graph"] : []), ...(queried ? ["query"] : [])];
  if (!exact(input, envelope)
    || ![1, 2].includes(input.abi) || !digest(input.receiver) || !digest(input.application)
    || typeof input.route !== "string" || !input.route.startsWith("/") || input.route.length > 2048
    || !is_hson_identifier(input.document) || input.document.length > 2048) {
    throw new TypeError("Invalid browser-local receiving plan.");
  }
  if (maintained) browserMaintainedProgram(input.maintained);
  else qualifySelection(input);
  if (!Array.isArray(input.definitions) || input.definitions.length === 0 || input.definitions.length > 64) {
    throw new TypeError("Browser-local plan requires named definitions.");
  }
  if (!input.definitions.every(definition => exact(definition, ["name", "version", "capabilities", "bindings", ...(maintained ? ["reads"] : [])])
    && identifier(definition.name) && label(definition.version) && Array.isArray(definition.capabilities)
    && definition.capabilities.every(capability => maintained ? ["publish", "focus"].includes(capability) : capabilities.has(capability)) && unique(definition.capabilities)
    && !(definition.capabilities.includes("select") && definition.capabilities.includes("propose"))
    && Array.isArray(definition.bindings) && (standing || observed || graphed || queried || definition.bindings.length > 0) && definition.bindings.length <= 64
    && definition.bindings.every(binding => typeof binding === "string" && binding.length <= 16384)
    && unique(definition.bindings)
    && (!maintained || Array.isArray(definition.reads) && definition.reads.length <= 64
      && definition.reads.every(row => Array.isArray(row) && row.length === 2 && identifier(row[0])
        && Number.isSafeInteger(row[1]) && row[1] >= 0 && row[1] < input.maintained[1].length)
      && unique(definition.reads.map(row => row[0]))))) throw new TypeError("Invalid browser-local definition or capability.");
  const extraction = restricted ? validate_event_extraction_envelope(input.extraction) : undefined;
  if (extraction && JSON.stringify(input.extraction) !== JSON.stringify(extraction)) throw new TypeError("Noncanonical Event extraction capability envelope.");
  if (!unique(input.definitions.map(definition => definition.name))) throw new TypeError("Duplicate browser-local definition.");
  for (const definition of input.definitions) {
    const signatures = definition.bindings.map(binding => browserLocalArgumentSignature(binding, definition.name, extraction));
    if (new Set(signatures).size > 1) throw new TypeError("Incompatible browser-local argument contracts for " + definition.name);
    if (maintained) {
      for (const row of definition.reads) Object.freeze(row);
      Object.freeze(definition.reads);
    }
    Object.freeze(definition.bindings);
    Object.freeze(definition.capabilities);
    Object.freeze(definition);
  }
  if (graphed) {
    if (assigned || observed) throw new TypeError("Authored graph owns the visitor result destination.");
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
      || definition.bindings.length || definition.capabilities.length || definition.reads.length)) {
      throw new TypeError("Unexpected executable graph definition.");
    }
    const edit = input.graph.edit;
    if (edit !== undefined) {
      const [subject, normalized] = JSON.parse(edit.binding);
      const [, listener] = JSON.parse(normalized);
      if (subject === null || listener[0] !== "input" || listener[1] !== "element"
        || browserLocalArgumentSignature(edit.binding, edit.name, extraction) !== '[["value","str"]]') {
        throw new TypeError("The reviewed draft edit requires a single element input value.");
      }
    }
  }
  if (assigned) qualifyAssignment(input, extraction);
  if (queried) {
    if (assigned || graphed || observed || input.maintained[2].length) throw new TypeError("Incompatible hosted Query realization plan.");
    qualifyBrowserQueryPlan(input.query);
    const names = new Set(input.query.sites.map(site => site.name));
    if (input.definitions.some(definition => names.has(definition.name)
      ? definition.bindings.length || definition.capabilities.length || definition.reads.length : definition.bindings.length === 0)
      || [...names].some(name => !input.definitions.some(definition => definition.name === name))) {
      throw new TypeError("Unresolved or ambiguous hosted Query definition.");
    }
  }
  if (observed) qualifyObservations(input);
  Object.freeze(input.definitions);
  if (restricted) Object.freeze(input.extraction);
  return Object.freeze(input);
}

function qualifyObservations({observations, definitions, maintained}) {
  const operations = new Map([
    ["frame", /^(?:h[1-6]|p|div)$/u],
    ["selection", /^(?:input|textarea)$/u],
    ["opacity", /^[a-z][a-z0-9-]{0,63}$/u],
    ["scaleX", /^[a-z][a-z0-9-]{0,63}$/u],
  ]);
  const observationOnly = definitions.filter(definition => definition.bindings.length === 0);
  const kinds = new Map();
  function coherentUse({name, source}) {
    const kind = Object.hasOwn(source, "query") ? "query" : source.operation;
    const prior = kinds.get(name);
    if (prior !== undefined) return kind !== "query" && kind === prior;
    kinds.set(name, kind);
    return true;
  }
  if (observationOnly.length === definitions.length && (maintained[2].length || maintained[3].length)) {
    throw new TypeError("Observations alone cannot install maintained presentation uses.");
  }
  if (!Array.isArray(observations) || observations.length === 0 || observations.length > 64
    || !observations.every(item => {
      if (!exact(item, ["name", "initial", "previous", "source"]) || typeof item.initial !== "boolean"
        || typeof item.previous !== "boolean" || !observationOnly.some(definition => definition.name === item.name)) return false;
      const source = item.source;
      if (exact(source, ["query"])) return Number.isSafeInteger(source.query) && !Object.is(source.query, -0)
        && source.query >= 0 && source.query < maintained[1].length;
      return exact(source, ["id", "tag", "namespace", "value", "operation"])
        && label(source.id) && typeof source.tag === "string" && typeof source.operation === "string"
        && operations.get(source.operation)?.test(source.tag)
        && ["html", "svg"].includes(source.namespace) && ["text", "none"].includes(source.value)
        && (source.operation !== "frame" || source.value === "text")
        && (!["frame", "selection"].includes(source.operation) || source.namespace === "html")
        && item.initial;
    }) || !observations.every(coherentUse)
    || !unique(observations.filter(item => !Object.hasOwn(item.source, "query")).map(item => item.source.id))
    || observationOnly.some(definition => definition.capabilities.length || definition.reads.length
      || !observations.some(item => item.name === definition.name))) {
    throw new TypeError("Invalid browser-local observation or presentation role.");
  }
  for (const item of observations) { Object.freeze(item.source); Object.freeze(item); }
  Object.freeze(observations);
}

function qualifyAssignment(input, extraction) {
  const {assignment, maintained, definitions} = input;
  const check = (condition, detail) => { if (!condition) throw new TypeError(detail); };
  const standing = assignment?.standing === true;
  check(exact(assignment, ["name", "mode", "inputs", "result", ...(standing ? ["standing"] : [])])
    && ["return", "current", "producer"].includes(assignment.mode),
  "Invalid executable result assignment.");
  const {name, mode, inputs, result} = assignment;
  const definition = definitions.find(definition => definition.name === name);
  check(definition?.bindings.length === (standing ? 0 : 1) && definition.reads.length === 0
    && !definitions.some(item => item.capabilities.includes("publish"))
    && definition.capabilities.length === 0,
  "Executable result requires one exclusive Data writer.");
  if (standing) {
    check(mode !== "return" && definitions.length === 1 && input.observations === undefined,
      "Standing execution requires a single independent producer.");
  } else {
    const [, normalized] = JSON.parse(definition.bindings[0]);
    const [, listener] = JSON.parse(normalized);
    // Related native receivers have a separate placement lifetime at dispatch.
    check(["window", "document", "element"].includes(listener[1]),
      "Executable result assignment requires a Document, Window or element Event target.");
  }
  const sources = maintained[0].length + 1;
  const count = maintained[1].length;
  check(Array.isArray(inputs) && (mode === "return" ? inputs.length === 0
    : inputs.length <= 32 && (standing
      || inputs.length > 0 && browserLocalArgumentSignature(definition.bindings[0], name, extraction) === "[]"))
    && inputs.every(row => Array.isArray(row) && row.length === 2 && identifier(row[0])
      && Number.isSafeInteger(row[1]) && row[1] >= 0 && row[1] < count)
    && unique(inputs.map(row => row[0])),
  "Invalid executable operand selection.");
  check(mode === "return" || maintained[4], "Maintained executable output requires current Data.");
  const evaluator = prepareBrowserQueries(maintained);
  check(!inputs.some(([, index]) => evaluator.dependsOnLocal([sources + index])),
    "Executable result dependency cycle.");
  check(exact(result, ["kind", "fields"]) && declarative_data_qualifier(result.kind)
    && Array.isArray(result.fields) && result.fields.length <= 64
    && result.fields.every(row => Array.isArray(row) && row.length === 2 && Array.isArray(row[0])
      && row[0].length > 0 && row[0].length <= 64
      && row[0].every(part => typeof part === "string" ? part.length <= 2048
        : Number.isSafeInteger(part) && part >= 0 && !Object.is(part, -0))
      && declarative_data_qualifier(row[1]))
    && unique(result.fields.map(([path]) => key(path))),
  "Invalid executable snapshot contract.");
  for (const row of inputs) Object.freeze(row);
  for (const row of result.fields) { Object.freeze(row[0]); Object.freeze(row); }
  Object.freeze(inputs);
  Object.freeze(result.fields);
  Object.freeze(result);
  Object.freeze(assignment);
}

function qualifySelection(input) {
  if (!exact(input.collection, ["path", "tag", "id", "member"]) || !path(input.collection.path)
    || !label(input.collection.tag) || !label(input.collection.id) || !path(input.collection.member)
    || !Array.isArray(input.outputs) || input.outputs.length < 1 || input.outputs.length > 16
    || !input.outputs.every(output => exact(output, ["path", "tag", "id", "kind"]) && path(output.path)
      && inertOutput.has(output.tag) && label(output.id) && ["index", "label"].includes(output.kind))
    || !unique(input.outputs.map(output => key(output.path)))) {
    throw new TypeError("Invalid browser-local receiving plan.");
  }
  const collectionPath = input.collection.path;
  if (input.outputs.some(output => {
    const length = Math.min(collectionPath.length, output.path.length);
    return collectionPath.slice(0, length).every((part, index) => part === output.path[index]);
  })) throw new TypeError("Browser-local output overlaps its authorized operand.");
  for (const output of input.outputs) { Object.freeze(output.path); Object.freeze(output); }
  Object.freeze(input.collection.path);
  Object.freeze(input.collection.member);
  Object.freeze(input.collection);
  Object.freeze(input.outputs);
}
