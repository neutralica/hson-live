import { observed_event_tokens } from "../api/transform/parsers/hson-scanner.js";
import type { EventAuthoringObservation, EventRange } from "./event-authoring-source.js";
import { create_host_source_locator } from "./embedded-hson/embedded-hson-source.js";
import { decode_hson_quoted_source } from "./hson-quoted-source.js";
import { read_data_construction } from "./data-construction-source.js";
import { construct_data, type DataConstruction } from "./data-construction.js";
import type { PredicateOperand } from "./authored-predicate.js";
import type { Position } from "../api/transform/token.types.js";
import { AUTHORED_EVENT_FLAGS, EVENT_OCCURRENCE_EFFECTS, type AuthoredEventOutcomeName } from "../core/authored-event-names.js";
import { _throw_transform_err } from "../core/errors.js";
import { ordered_projected_object, type OrderedProjectedObject, type OrderedProjectedValue } from "../core/ordered-projected-value.js";
import { lower_executable_application, type ExecutableApplication } from "./executable-application.js";
import { tokenize_authored_event } from "../api/transform/parsers/hson-scanner.js";
import type { InteractionListener } from "../types/interaction.descriptor.types.js";
import { DOCUMENT_CLICK_LISTENER } from "./listener-config.js";
import { PART_LOCAL_REFERENCE_MIGRATION, part_reference_text, type PartReference } from "./part-placeholder.js";
import { interpolate_part_string, part_scalar_operand } from "./part-scalar.js";
import { decode_part_string_sigils } from "./part-scalar-source.js";
import type { Primitive } from "../core/types.js";
import { is_projected_scalar, same_scalar } from "../core/exact-scalar.js";
import { event_alias_lookup, event_native_alias, event_local_lookup, event_local_path_possible, event_native_accepts_qualifier, is_event_argument_value, native_event_operation, native_event_paths, native_event_scalar_qualifier, predicate_value_kind, read_event_local_value, read_event_path,
  native_event_root, type DeferredEventArgument, type EventArgumentField, type EventArgumentQualifier, type EventProjectionSlot, type EventOccurrenceStep, type EventLookup, type EventLocalLookup, type EventNativeAlias, type NativeEventFamily, type NativeEventOperand } from "./event-argument-plan.js";
import { is_native_listener_target, is_related_listener_target, validate_native_placement } from "./native-listener-placement.js";
import { native_default_target, native_origin_rule } from "./native-event-profiles.js";
import { event_outcome_root } from "./event-outcomes.js";
import { scan_native_event_operation } from "./event-operation-source.js";

import { authored_event_selector, authored_event_selectors, is_reserved_native_event } from "./authored-event-selectors.js";

// The private ordinary bootstrap admits canonical interactions only.
const ordinaryHostedBuild: boolean = false;

export type AuthoredEventReference = Readonly<{ reference: PartReference; start: Position; end: Position; root: Readonly<{ start: number; end: number }> }>;
type EventReferenceOperand =
  | Readonly<{ kind: "reference"; site: AuthoredEventReference }>
  | Readonly<{ kind: "binding"; site: AuthoredEventReference; lookup: EventLocalLookup }>
  | Readonly<{ kind: "native"; site: AuthoredEventReference }> & NativeEventOperand
  | Readonly<{ kind: "alias-member"; site: AuthoredEventReference }> & NonNullable<ReturnType<typeof event_alias_lookup>>;
type EventOperand =
  | EventReferenceOperand
  | Readonly<{ kind: "alias-declaration"; plan: EventNativeAlias }>
  | Readonly<{ kind: "literal"; value: OrderedProjectedValue }>
  | Readonly<{ kind: "projection"; construction: DataConstruction<EventReferenceOperand> }>
  | Readonly<{ kind: "interpolation"; text: string; sites: readonly AuthoredEventReference[] }>;
export type AuthoredEventArgument = Readonly<{
  name: string;
  local?: true;
  qualifier: EventArgumentQualifier;
  header: Position;
  start: Position;
  end: Position;
  operand: EventOperand;
}>;
type AuthoredInvocation = Readonly<{
  kind: "locus" | "browser";
  key: string;
  actionStart: Position;
  application: ExecutableApplication;
  args: readonly AuthoredEventArgument[];
}>;
type AuthoredEventOutcome = AuthoredInvocation & Readonly<{
  name: AuthoredEventOutcomeName;
}>;
type AuthoredOccurrenceStep = Readonly<{ header: Position; step: EventOccurrenceStep }>;
export type AuthoredEvent = AuthoredInvocation & Readonly<{
  listener: InteractionListener;
  family?: NativeEventFamily;
  bindings: readonly AuthoredEventArgument[];
  steps: readonly AuthoredOccurrenceStep[];
  outcomes: readonly AuthoredEventOutcome[];
}>;
export type InformationalDocumentEvent = Readonly<{
  kind: "informational";
  key: "";
  outcomes: readonly [];
  bindings: readonly AuthoredEventArgument[];
  steps: readonly AuthoredOccurrenceStep[];
  listener: InteractionListener;
  family?: NativeEventFamily;
  args: readonly AuthoredEventArgument[];
}>;

function action_destination(raw: string, actionStart: Position): Omit<AuthoredInvocation, "args" | "application"> {
  return { kind: raw.startsWith("host:") ? "locus" : "browser",
    key: raw.slice(raw.indexOf(":") + 1), actionStart };
}

/** Parse one declaration and bind native lookups, leaving Part references unresolved. */
export function parse_authored_event(source: string, operation = "Authored event declaration"): AuthoredEvent {
  if (!ordinaryHostedBuild) return read_event(source, operation, false);
  throw new TypeError("Event source requires the authoring entry.");
}

/** Named declarations may publish information before a consumer is authored. */
export function parse_named_document_event(source: string, operation = "Document Event declaration"): AuthoredEvent | InformationalDocumentEvent {
  if (!ordinaryHostedBuild) return read_event(source, operation, true);
  throw new TypeError("Event source requires the authoring entry.");
}

type EventLocalRead = Readonly<{origin: EventRange; target: EventRange}>;
const observedLocalReads = new WeakMap<EventAuthoringObservation, readonly EventLocalRead[]>();

/** Use the same occurrence binder as admission on the already observed tokens. */
export function observed_event_local_reads(source: string, observation: EventAuthoringObservation): readonly EventLocalRead[] {
  const cached = observedLocalReads.get(observation);
  if (cached !== undefined) return cached;
  let reads: EventLocalRead[] = [];
  const tokens = observed_event_tokens(observation);
  if (tokens !== undefined) {
    try {
      read_event(source, "Event binding evidence", true, tokens, (site, declaration) => {
        const start = source.indexOf(":", declaration.header.index) + 1;
        reads.push({origin: site.root, target: {start, end: start + declaration.name.length}});
      });
    } catch {
      reads = [];
    }
  }
  observedLocalReads.set(observation, reads);
  return reads;
}

/** Recover independent operand failures only inside a production-framed Event.
 * A failed local declaration withholds proof from the reads that depend on it. */
export function independent_event_operand_issues(source: string, operation: string): readonly unknown[] {
  const issues: unknown[] = [];
  try { read_event(source, operation, true, undefined, undefined, cause => issues.push(cause)); }
  catch { /* Header, local binding and whole-declaration admission remain fail-fast. */ }
  return issues;
}

function read_event(source: string, operation: string, allowInformational: false): AuthoredEvent;
function read_event(source: string, operation: string, allowInformational: true,
  observed?: ReturnType<typeof tokenize_authored_event>,
  observeLocal?: (site: AuthoredEventReference, declaration: AuthoredEventArgument) => void,
  reportOperand?: (cause: unknown) => void): AuthoredEvent | InformationalDocumentEvent;
function read_event(source: string, operation: string, allowInformational: boolean,
  observed?: ReturnType<typeof tokenize_authored_event>,
  observeLocal?: (site: AuthoredEventReference, declaration: AuthoredEventArgument) => void,
  reportOperand?: (cause: unknown) => void): AuthoredEvent | InformationalDocumentEvent {
  if (typeof source !== "string") throw new TypeError(`${operation} requires Hson source text.`);
  const { start, flags, custom, args, action, timing, conditions, outcomes } = observed ?? tokenize_authored_event(source, authored_event_selector);
  let family: NativeEventFamily | undefined;
  let eventPosition: Position | undefined;
  let event: string | undefined;
  let placement: Position | undefined;
  let target: InteractionListener["target"] | undefined;
  let passive: Position | undefined;
  const fail = (message: string, position: Position, first?: Position): never =>
    _throw_transform_err(message, operation, undefined, undefined, {
      code: "HSON_EVENT_DECLARATION_INVALID", stage: "source-admission", source: event_source_position(position),
      ...(first === undefined ? {} : { related: [{ role: "first-declaration", source: event_source_position(first) }] }),
    });
  for (const [flag, position] of flags) {
    if (flag !== "element" && is_native_listener_target(flag)) {
      if (placement !== undefined) fail("Ambiguous listener target. Native placement flags are mutually exclusive.", position, placement);
      placement = position;
      target = flag;
    }
    if (flag === "passive" || flag === "active") {
      if (passive !== undefined) fail("Passive and active listener flags are mutually exclusive.", position, passive);
      passive = position;
    }
    if (AUTHORED_EVENT_FLAGS.has(flag)) continue;
    if (eventPosition !== undefined) fail("An authored event requires exactly one on: selector.", position, eventPosition);
    eventPosition = position;
    const selector = authored_event_selector(flag);
    if (selector === undefined) {
      const standard = authored_event_selectors().find(({ event }) => `on:${event}` === flag);
      return fail(`Unsupported Event selector ${JSON.stringify(flag)}.`
        + (standard === undefined ? " Use a standard on: selector or on=\"name\" for a custom Event." : ` Use ${standard.selector}.`), position);
    }
    ({ event, family } = selector);
  }
  if (custom !== undefined) {
    if (eventPosition !== undefined) {
      const [first, second] = eventPosition.index < custom.start.index
        ? [eventPosition, custom.start] : [custom.start, eventPosition];
      return fail("An authored event requires exactly one Event selector.", second, first);
    }
    if (custom.name === "") return fail("A custom Event name cannot be empty.", custom.value);
    if (is_reserved_native_event(custom.name)) {
      const standard = authored_event_selectors().find(({ event }) => event === custom.name);
      return fail(`Event name ${JSON.stringify(custom.name)} is reserved for the platform.`
        + (standard === undefined ? " Choose an application-defined name." : ` Use ${standard.selector}.`), custom.value);
    }
    event = custom.name;
    family = "custom";
  }
  if (event === undefined || action === undefined && !allowInformational) {
    return fail("An authored Event requires a selector and a meaningful operation.", args[0]?.header ?? start);
  }
  if (family === "viewport" && target === "viewport") family = "visual-viewport";
  target ??= (family === undefined ? undefined : native_default_target(family)) ?? "element";
  const missingTarget = is_related_listener_target(target) ? "throw" : DOCUMENT_CLICK_LISTENER.missingTarget;
  try { validate_native_placement(target, event, missingTarget, false, family === undefined ? undefined : [[family]]); }
  catch (cause) { return fail(cause instanceof Error ? cause.message : String(cause), placement ?? eventPosition ?? start); }
  const listener: InteractionListener = { ...DOCUMENT_CLICK_LISTENER, event, target, missingTarget,
    capture: flags.has("capture"), passive: flags.has("passive") ? true : flags.has("active") ? false : null };
  const steps: AuthoredOccurrenceStep[] = [];
  for (const effect of EVENT_OCCURRENCE_EFFECTS) {
    const header = flags.get(effect);
    if (header !== undefined) steps.push({ header, step: ["@effect", effect] });
  }
  if (timing !== undefined) {
    steps.push({ header: timing.header, step: ["@time", timing.policy.kind, timing.policy.milliseconds] });
  }
  const environment = family === undefined ? {} : { family };
  const bindings: AuthoredEventArgument[] = [], outgoing: AuthoredEventArgument[] = [];
  const visible = new Map<string, EventArgumentQualifier>();
  const aliases = new Map<string, EventNativeAlias>();
  const localDeclarations = observeLocal === undefined ? undefined : new Map<string, AuthoredEventArgument>();
  const declared = new Set(args.filter(arg => arg.local).map(arg => arg.name));
  const nativeRoot = family === undefined ? undefined : native_event_root(family);
  const unavailable = Symbol();
  const failedLocals = reportOperand === undefined ? undefined : new Set<string>();
  const reportFailure = (cause: unknown): void => {
    if (reportOperand === undefined) throw cause;
    if (cause !== unavailable) reportOperand(cause);
  };
  const bind = (leaf: AuthoredEventArgument): AuthoredEventArgument => {
    const site = event_argument_references(leaf).find(({ reference }) => reference.namespace === "local" && declared.has(reference.name));
    if (site === undefined) return bind_event_argument(family, event, leaf, operation);
    if (failedLocals?.has(site.reference.name)) throw unavailable;
    const alias = aliases.get(site.reference.name);
    if (alias !== undefined) {
      const { reference } = site;
      const member = leaf.operand.kind === "reference" && !reference.reference.includes('."')
        ? event_alias_lookup(alias, reference.path, reference.optional, leaf.qualifier) : undefined;
      if (member === undefined) return fail_event_reference("A native alias can only supply a qualified member value.", site, operation);
      observeLocal?.(site, localDeclarations!.get(site.reference.name)!);
      return { ...leaf, operand: { kind: "alias-member", site, ...member } };
    }
    const qualifier = visible.get(site.reference.name);
    if (qualifier === undefined) return fail_event_reference("An Event-local reference requires an earlier declaration.", site, operation);
    if (leaf.operand.kind !== "reference" || site.reference.path.length > 24) {
      return fail_event_reference("Use an entire Event-local reference with dot path segments.", site, operation);
    }
    if (!event_local_path_possible(qualifier, leaf.qualifier, site.reference.path)) {
      return fail_event_reference(`An Event-local ${qualifier} binding cannot supply this ${leaf.qualifier} path.`, site, operation);
    }
    observeLocal?.(site, localDeclarations!.get(site.reference.name)!);
    return { ...leaf, operand: { kind: "binding", site, lookup: event_local_lookup(site.reference.name, site.reference.path, site.reference.optional) } };
  };
  const lowerApplication = (token: NonNullable<typeof action>) => token.application === undefined
    ? fail("Apply the Event Action with an explicit parenthesized argument list.", token.start)
    : lower_executable_application(token.application);
  const application = action === undefined ? undefined : lowerApplication(action);
  let locator: ReturnType<typeof create_host_source_locator>;
  const sourcePosition = (index: number): Position => {
    locator ??= create_host_source_locator(source);
    const { line, column } = locator!.positionAt(index)!;
    return { index, line, col: column };
  };
  const applicationRead = (read: import("../api/transform/parsers/tokenize-hson.js").ExecutableRead): EventReferenceOperand => {
    const { reference } = read;
    const start = sourcePosition(reference.start), end = sourcePosition(reference.end);
    if (read.kind === "maintained") {
      return fail("An Event executable requires its occurrence values or explicit lexical Part bindings.", start);
    }
    const root = start.index + (source[start.index + 1] === "{" ? 2 : 1);
    return { kind: "reference", site: { reference: read.reference, start, end,
      root: { start: root, end: root + read.reference.name.length } } };
  };
  const positional = (application: ReturnType<typeof lower_executable_application>, names: readonly string[],
    header: Position): AuthoredEventArgument[] =>
    application.operands.map((input, index) => {
      const start = sourcePosition(input.start), end = sourcePosition(input.end);
      const operand: EventOperand = input.kind === "value"
        ? input.value.slots.length === 0 ? { kind: "literal", value: input.value.shape }
          : { kind: "projection", construction: { shape: input.value.shape,
            slots: input.value.slots.map(({ path, operand }) => ({ path, operand: applicationRead(operand) })) } }
        : applicationRead(input);
      return { name: names[index]!, qualifier: "data", header, start, end, operand };
    });
  const applicationNames: string[] = [];
  if (application !== undefined && action !== undefined) {
    let next = 0;
    while (applicationNames.length < application.operands.length) {
      let name: string;
      do { name = "arg_" + next++; } while (declared.has(name));
      applicationNames.push(name);
    }
    steps.push({ header: sourcePosition(application.end), step: ["@apply", applicationNames] });
  }
  const inputs = application === undefined || action === undefined ? []
    : positional(application, applicationNames, action.start).map(arg => ({ ...arg, local: true as const }));
  const reads = [...args.map(token => ({ header: token.header, token })),
    ...conditions.map(condition => ({ header: condition.header, condition })), ...inputs.map(input => ({ header: input.header, input }))]
    .sort((a, b) => a.header.index - b.header.index);
  const qualifyRead = (entry: typeof reads[number]): void => {
    if ("condition" in entry) {
      const { header, left, right } = entry.condition;
      const qualify = (operand: PredicateOperand): Primitive | EventLookup => {
        if (operand.kind === "scalar") return operand.value;
        const { reference } = operand;
        const start = sourcePosition(reference.start), end = sourcePosition(reference.end);
        const root = start.index + (source[start.index + 1] === "{" ? 2 : 1);
        const site = { reference, start, end, root: { start: root, end: root + reference.name.length } };
        const bound = bind({ name: "when", qualifier: "data", header, start, end, operand: { kind: "reference", site } }).operand;
        if (bound.kind === "binding") {
          const qualifier = visible.get(reference.name);
          if (reference.path.length === 0 && (qualifier === "arr" || qualifier === "obj")) {
            return fail_event_reference("An Event condition requires a scalar value.", site, operation);
          }
        } else if (bound.kind === "native" || bound.kind === "alias-member") {
          if (!predicate_value_kind(bound.valueKind)) return fail_event_reference("An Event condition requires a scalar value.", site, operation);
        } else return fail_event_reference("An Event condition requires a qualified native reference or an earlier occurrence-local binding.", site, operation);
        return bound.lookup;
      };
      const check = (operand: PredicateOperand) => {
        try { return qualify(operand); }
        catch (cause) { reportFailure(cause); return undefined; }
      };
      const leftValue = check(left), rightValue = check(right);
      if (leftValue !== undefined && rightValue !== undefined) steps.push({header, step: event_condition(leftValue, rightValue)});
      return;
    }
    let arg = "input" in entry ? entry.input : read_event_argument(entry.token, operation, source, sourcePosition);
    if (arg.local && arg.name === nativeRoot) {
      return fail(`An Event-local declaration cannot shadow the native ${nativeRoot} binding.`, arg.header);
    }
    if ("token" in entry && entry.token.alias) {
      if (arg.operand.kind !== "reference") return fail("A native alias requires one bare native relationship reference.", arg.start);
      const { site } = arg.operand;
      const { reference } = site;
      const alias = family !== undefined && reference.namespace === "local" && reference.name === nativeRoot && !reference.reference.includes('."')
        ? event_native_alias(arg.name, family, reference.path, reference.optional) : undefined;
      if (alias === undefined) return fail_event_reference("A native alias requires a relationship with a qualified native interface.", site, operation);
      aliases.set(arg.name, alias);
      localDeclarations?.set(arg.name, arg);
      bindings.push({ ...arg, operand: { kind: "alias-declaration", plan: alias } });
      return;
    }
    if (arg.operand.kind === "projection") {
      const { shape, slots } = arg.operand.construction;
      let invalid = false;
      const bound = slots.flatMap(({ path, operand }) => {
        let leaf: EventOperand;
        try { leaf = bind({ ...arg, qualifier: "data", operand }).operand; }
        catch (cause) {
          reportFailure(cause);
          invalid = true;
          return [];
        }
        if (leaf.kind !== "reference" && leaf.kind !== "binding" && leaf.kind !== "native" && leaf.kind !== "alias-member") {
          throw new TypeError("Invalid structured Event reference.");
        }
        return [{ path, operand: leaf }];
      });
      if (invalid) {
        if (arg.local) failedLocals?.add(arg.name);
        return;
      }
      arg = { ...arg, operand: { kind: "projection", construction: { shape, slots: bound } } };
    } else arg = bind(arg);
    if (arg.local) {
      bindings.push(arg);
      visible.set(arg.name, arg.qualifier);
      if ("token" in entry) localDeclarations?.set(arg.name, arg);
    }
    else outgoing.push(arg);
  };
  for (const entry of reads) {
    try { qualifyRead(entry); }
    catch (cause) {
      reportFailure(cause);
      if ("token" in entry && entry.token.local) failedLocals?.add(entry.token.name);
    }
  }
  if (timing?.policy.kind === "debounce") {
    const after = ({ header }: { header: Position }) => header.index > timing.header.index;
    const native = (operand: EventOperand): boolean => operand.kind === "native" || operand.kind === "alias-member"
      || operand.kind === "alias-declaration" || operand.kind === "projection" && operand.construction.slots.some(slot => native(slot.operand));
    const unsafe = [...bindings, ...outgoing].filter(after).find(({ operand }) => native(operand))
      ?? steps.filter(after).find(({ step }) =>
        step[0] === "@effect" && step[1] !== "once" || step[0] === "@when" &&
          (step.length === 3 ? step[1][0] !== "@local" || step[2].length > 0 && step[2][0] !== "@local"
            : step.length > 3 && step[2] !== "@local"));
    if (unsafe !== undefined) return fail("Native Event access and controls must precede debounce. Capture immutable Data before scheduling.",
      unsafe.header, timing.header);
  }
  if (action === undefined || application === undefined) {
    if (outcomes.length !== 0) return fail("Event outcomes require a primary executable application.", outcomes[0]!.start);
    if (outgoing.length === 0 && !steps.some(({ step }) => step[0] === "@effect" && step[1] !== "once")) {
      return fail("An Actionless Event requires outgoing information or a native control.", start);
    }
    return { kind: "informational", listener, ...environment, args: outgoing, bindings, steps, key: "", outcomes: [] };
  }
  const destination = action_destination(action.raw, action.start);
  const uncertainty = outcomes.find(outcome => outcome.name === "unk");
  if (destination.kind === "browser" && uncertainty !== undefined) {
    return fail("The unk Event outcome requires a hosted primary Action.", uncertainty.start);
  }
  return { ...destination, application, listener, ...environment, args: outgoing, bindings, steps,
    outcomes: outcomes.map(outcome => {
      if (outcome.action === undefined) return fail(`Expected a braced local Action reference for ${outcome.name}.`, outcome.start);
      if (outcome.args.length !== 0) return fail("Write outcome arguments inside its executable application.", outcome.start);
      const application = lowerApplication(outcome.action);
      const args = positional(application, application.operands.map((_, index) => "arg_" + index), outcome.action.start).map(arg => {
        if (arg.operand.kind === "native") {
          return fail_event_reference("An Event outcome has no active native Event operands.", arg.operand.site, operation);
        }
        if (arg.operand.kind === "projection") {
          for (const { operand } of arg.operand.construction.slots) {
            if (operand.kind === "native") return fail_event_reference("An Event outcome has no active native Event operands.", operand.site, operation);
          }
        }
        for (const site of event_argument_references(arg)) {
          if (site.reference.namespace === "local" && declared.has(site.reference.name) && event_outcome_root(site.reference) === undefined) {
            return fail_event_reference("Event-local bindings are available only during the primary occurrence. Forward through args for an outcome.", site, operation);
          }
          const root = event_outcome_root(site.reference);
          if (root === undefined) {
            if (missing_native_event_binding(site.reference) !== undefined) {
              return fail_event_reference("An Event outcome has no active native Event operands.", site, operation);
            }
            continue;
          }
          if (arg.operand.kind !== "reference" && arg.operand.kind !== "projection") {
            return fail_event_reference("A contextual outcome reference requires a whole value position.", site, operation);
          }
          if (root === "result" && outcome.name !== "ok") {
            return fail_event_reference("The result binding is available only in an ok outcome.", site, operation);
          }
          const [property, extra] = site.reference.path;
          if (root === "settlement" && site.reference.path.length !== 0 && (property !== "status" || extra !== undefined)) {
            return fail_event_reference("The settlement binding exposes only status.", site, operation);
          }
        }
        return arg;
      });
      return { ...action_destination(outcome.action.raw, outcome.action.start), name: outcome.name, application, args };
    }),
  };
}

export function missing_native_event_binding(reference: PartReference): string | undefined {
  if (ordinaryHostedBuild || reference.namespace !== "local") return undefined;
  const { name } = reference;
  const selectors = authored_event_selectors().filter(({ family }) => native_event_root(family) === name).map(({ selector }) => selector);
  if (selectors.length === 0) return undefined;
  return `The native ${name} binding requires ${selectors.join(" or ")}.`;
}

function bind_event_argument(family: NativeEventFamily | undefined, event: string, argument: AuthoredEventArgument, operation: string): AuthoredEventArgument {
  if (argument.operand.kind === "native") {
    if (family !== argument.operand.lookup[0]) return fail_event_reference(
      family === "formdata" || argument.operand.lookup[0] === "formdata"
        ? "The native formdata operation requires on:formdata." : "The native operation requires its matching Event family.",
      argument.operand.site, operation);
    const lookup = argument.operand.lookup;
    if (lookup[1] === "call" && native_event_operation(lookup[0], lookup[2], lookup[3], event) === undefined) {
      return fail_event_reference("The native operation requires a readable Event phase.", argument.operand.site, operation);
    }
    const scalar = native_event_scalar_qualifier(argument.operand.valueKind);
    if (argument.qualifier !== "data" && argument.qualifier !== scalar) {
      return fail_event_reference(`A native Event operation requires a whole :${scalar} or :data argument.`, argument.operand.site, operation);
    }
    return argument;
  }
  if (family === undefined) return argument;
  const root = native_event_root(family);
  const site = event_argument_references(argument).find(({ reference }) => reference.namespace === "local" && reference.name === root);
  if (site === undefined) return argument;
  const native = read_event_path(family, site.reference.path, site.reference.optional);
  if (native === undefined) {
    return fail_event_reference(`Unsupported ${root} Event lookup ${part_reference_text(site.reference)}. Use ${[...native_event_paths(family).keys()].map(name => `${root}.${name}`).join(", ")}.`, site, operation);
  }
  const { valueKind } = native;
  if (valueKind !== "data" && site.reference.reference.includes('."')) {
    return fail_event_reference("Native Event members use their bare names in dot paths.", site, operation);
  }
  const scalar = native_event_scalar_qualifier(valueKind);
  if (argument.operand.kind !== "reference" || !event_native_accepts_qualifier(argument.qualifier, valueKind)) {
    return fail_event_reference(`A ${root} Event lookup supplies a ${valueKind} and requires a whole ${scalar === undefined ? "" : `:${scalar} or `}:data argument.`, site, operation);
  }
  return { ...argument, operand: { kind: "native", site, ...native } };
}

export function standalone_event_reference_issue(site: AuthoredEventReference): string {
  return missing_native_event_binding(site.reference)
    ?? "Standalone event arguments cannot resolve Part references. Supply literals or a lookup from the selected native Event.";
}

export function fail_event_reference(message: string, site: AuthoredEventReference, operation: string): never {
  return _throw_transform_err(message, operation, undefined, undefined, {
    code: "HSON_EVENT_REFERENCE_INVALID", stage: "source-admission", source: event_source_position(site.start),
    related: [{ role: "value-end", source: event_source_position(site.end) }],
  });
}

function read_event_argument(token: ReturnType<typeof tokenize_authored_event>["args"][number], operation: string,
  source: string, positionAt: (offset: number) => Position): AuthoredEventArgument {
  const { operand, alias: _alias, ...argument } = token;
  const { name, qualifier, start, end } = argument;
  const fail = (cause: unknown): never => _throw_transform_err(
    `Event argument ${JSON.stringify(`${name}:${qualifier}`)}. ${cause instanceof Error ? cause.message : String(cause)}`,
    operation, undefined, cause, {
      code: "HSON_EVENT_DECLARATION_INVALID", stage: "source-admission", source: event_source_position(start),
      related: [{ role: "value-end", source: event_source_position(end) }],
    });
  try {
    const rootRange = (position: Position, reference: PartReference) => {
      const begin = position.index + (source[position.index + 1] === "{" ? 2 : 1);
      return {start: begin, end: begin + reference.name.length};
    };
    if (operand.kind === "scalar") return { ...argument, operand: { kind: "literal", value: operand.value } };
    if (operand.kind === "data") {
      const { shape, slots } = read_data_construction(operand.tokens, operand.slots);
      if (!is_event_argument_value(qualifier, shape)) throw new TypeError(`Expected a ${qualifier} value.`);
      if (slots.length === 0) return { ...argument, operand: { kind: "literal", value: shape } };
      const construction: DataConstruction<EventReferenceOperand> = {
        shape,
        slots: slots.map(({ path, operand: { reference, operation, start, end } }) => {
          const site = { reference, start, end, root: rootRange(start, reference) };
          return { path, operand: operation === undefined ? { kind: "reference", site }
            : { kind: "native", site, lookup: operation.lookup, valueKind: operation.valueKind } };
        }),
      };
      return { ...argument, operand: { kind: "projection", construction } };
    }
    if (operand.kind === "operation") {
      const { reference, ...native } = operand.operation;
      return { ...argument, operand: { kind: "native", ...native, site: {
        reference, start, end, root: rootRange(start, reference),
      } } };
    }
    if (operand.kind === "reference") {
      const { reference } = operand;
      // A quoted key in a bare reference may contain escaped characters, but
      // the authored reference itself retains its full source spelling.
      return { ...argument, operand: { kind: "reference", site: {
        reference, start, end, root: rootRange(start, reference),
      } } };
    }

    const raw = operand.raw;
    const text: string = JSON.parse('"' + raw + '"');
    const literalSigils = decode_part_string_sigils(raw);
    const from = start.index + 1;
    let boundaries: readonly number[] | undefined;
    const site = (reference: PartReference): AuthoredEventReference => {
      boundaries ??= decode_hson_quoted_source(source.slice(from, end.index - 1),
        operand.embedded?.map(range => ({ start: range.start - from, end: range.end - from }))).boundaries;
      const position = (offset: number): Position => positionAt(from + boundaries![offset]!);
      return { reference, start: position(reference.start), end: position(reference.end),
        root: { start: position(reference.start + 2).index, end: position(reference.start + 2 + reference.name.length).index } };
    };
    const native = literalSigils.has(0) ? undefined : scan_native_event_operation(text, 0);
    if (native !== undefined) throw new TypeError("Write native Event operations as bare whole operands.");
    if (qualifier !== "str") {
      if (text.startsWith("#{") && !literalSigils.has(0)) throw new TypeError(PART_LOCAL_REFERENCE_MIGRATION);
      throw new TypeError(qualifier === "num" || qualifier === "bool"
        ? `Write Event :${qualifier} literals and typed references bare.`
        : "Expected {Hson Data} or one bare whole Part reference.");
    }
    const scalar = part_scalar_operand("str", text, literalSigils, true);
    if (scalar.kind === "literal") return { ...argument, operand: scalar };
    if (scalar.kind === "reference") return { ...argument, operand: { kind: "reference", site: site(scalar.reference) } };
    return { ...argument, operand: { kind: "interpolation", text, sites: scalar.references.map(site) } };
  } catch (cause) { return fail(cause); }
}

export function event_argument_references({ operand }: AuthoredEventArgument): readonly AuthoredEventReference[] {
  if (operand.kind === "literal" || operand.kind === "binding" || operand.kind === "alias-declaration" || operand.kind === "alias-member") return [];
  if (operand.kind === "interpolation") return operand.sites;
  if (operand.kind === "projection") {
    return operand.construction.slots.flatMap(({ operand }) => operand.kind === "reference" ? [operand.site] : []);
  }
  return [operand.site];
}

type ConditionStep = Extract<EventOccurrenceStep, readonly ["@when", ...unknown[]]>;
type ConditionValue = Primitive | EventLookup;

function is_condition_lookup(value: ConditionValue): value is EventLookup {
  return Array.isArray(value);
}

function event_condition(left: ConditionValue, right: ConditionValue): ConditionStep {
  if (is_condition_lookup(left)) {
    return is_condition_lookup(right) ? ["@when", left, right] : ["@when", right, ...left];
  }
  return is_condition_lookup(right) ? ["@when", left, ...right] : ["@when", same_scalar(left, right)];
}

export type AuthoredEventArguments = Readonly<{ data: OrderedProjectedObject | undefined; eventArgs?: readonly DeferredEventArgument[] }>;

/** Lower arguments and immutable occurrence-local declarations in source order. */
export function authored_event_args(args: readonly AuthoredEventArgument[],
  read: (site: AuthoredEventReference) => OrderedProjectedValue | undefined,
  invalid: (message: string, site: AuthoredEventReference) => never,
  bound: (length: number) => void,
  family?: NativeEventFamily, bindings: readonly AuthoredEventArgument[] = [],
  steps: readonly AuthoredOccurrenceStep[] = []): AuthoredEventArguments {
  const requiresOrigin = family !== undefined && native_origin_rule(family);
  if (args.length === 0 && bindings.length === 0 && steps.length === 0 && !requiresOrigin) return { data: undefined };
  const fields: DeferredEventArgument[] = requiresOrigin ? [[family]] : [];
  let deferred = requiresOrigin || steps.length !== 0;
  // Fold immutable lexical values without publishing unused Part Data. A
  // statically known failed read remains a failure at its occurrence step.
  const staticBindings = new Map<string, OrderedProjectedValue | undefined>();
  const applicationBindings = new Set(steps.flatMap(({ step }) => step[0] === "@apply" ? step[1] : []));
  const invalidRead = Symbol();
  const readStatic = ([, binding, path, optional]: EventLocalLookup, qualifier: EventArgumentQualifier) => {
    try { return read_event_local_value(staticBindings.get(binding), path, optional, qualifier); }
    catch { return invalidRead; }
  };
  const argumentsInOrder = bindings.length === 0 && steps.length === 0 ? args
    : [...args, ...bindings, ...steps].sort((a, b) => a.header.index - b.header.index);
  for (const argument of argumentsInOrder) {
    if ("step" in argument) {
      const step = argument.step;
      if (step[0] !== "@when" || step.length === 2) fields.push(step);
      else {
        const resolveCondition = (lookup: EventLookup): ConditionValue | undefined => {
          if (lookup[0] !== "@local" || !staticBindings.has(lookup[1])) return lookup;
          const value = readStatic(lookup, "data");
          if (value === undefined) return undefined;
          if (value !== invalidRead && is_projected_scalar(value)) return value;
          return ["@invalid", null];
        };
        if (step.length === 3) {
          const left = resolveCondition(step[1]);
          const right = step[2].length === 0 ? undefined : resolveCondition(step[2]);
          fields.push(left === undefined ? ["@when", false]
            : right !== undefined ? event_condition(left, right)
            : is_condition_lookup(left) ? ["@when", left, []] : ["@when", false]);
        } else {
          const [, literal, ...lookup] = step;
          const left = resolveCondition(lookup);
          fields.push(left === undefined ? ["@when", false] : event_condition(left, literal));
        }
      }
      continue;
    }
    const { name, qualifier, operand, local } = argument;
    const append = (field: EventArgumentField): void => { fields.push(local ? ["@bind", field] : field); };
    let value: OrderedProjectedValue | undefined;
    if (operand.kind === "alias-declaration") {
      fields.push(operand.plan);
      deferred = true;
      continue;
    }
    if (operand.kind === "native" || operand.kind === "alias-member") {
      append([name, qualifier, ...operand.lookup]);
      deferred = true;
      continue;
    }
    if (operand.kind === "binding") {
      const lookup = operand.lookup;
      if (!staticBindings.has(lookup[1])) {
        append([name, qualifier, ...lookup]);
        continue;
      }
      const resolved = readStatic(lookup, qualifier);
      if (resolved === invalidRead) {
        append([name, qualifier, "@invalid", null]);
        deferred = true;
        continue;
      }
      value = resolved;
    } else if (operand.kind === "projection") {
      const slots: EventProjectionSlot[] = [];
      const prepared = operand.construction.slots.map(({ path, operand }) => ({ path, operand: { path, operand } }));
      value = construct_data({ shape: operand.construction.shape, slots: prepared }, ({ path, operand }) => {
        if (operand.kind === "reference") return read(operand.site);
        if (operand.kind === "binding" && staticBindings.has(operand.lookup[1])) {
          const resolved = readStatic(operand.lookup, "data");
          if (resolved !== invalidRead) return resolved;
          slots.push([path, ["@invalid", null]]);
        } else slots.push([path, operand.lookup]);
        return null;
      });
      if (slots.length > 0) {
        append([name, qualifier, "@project", value, slots]);
        deferred = true;
        continue;
      }
    } else if (operand.kind === "literal") value = operand.value;
    else if (operand.kind === "reference") {
      value = read(operand.site);
      if (value !== undefined && !is_event_argument_value(qualifier, value)) {
        invalid(`Event argument ${JSON.stringify(name)} requires a ${qualifier} value.`, operand.site);
      }
    } else {
      let at = 0;
      value = interpolate_part_string(operand.text, operand.sites.map(site => site.reference), (): Primitive | undefined => {
        const site = operand.sites[at++]!;
        const value = read(site);
        if (value !== null && typeof value === "object") return invalid(`Event argument ${JSON.stringify(name)} interpolation requires a primitive value.`, site);
        return value;
      }, bound);
    }
    if (local && !applicationBindings.has(name)) staticBindings.set(name, value);
    else if (operand.kind === "literal" && value !== undefined && applicationBindings.has(name)) append([name, qualifier, "@literal", value]);
    else append(value === undefined ? [name, qualifier] : [name, qualifier, value]);
  }
  return deferred ? { data: undefined, eventArgs: fields }
    : args.length === 0 ? { data: undefined } : { data: ordered_projected_object(fields.flatMap(field => field.length === 3 ? [[field[0], field[2]] as const] : [])) };
}

export function event_source_position(position: Position) {
  return { index: position.index, line: position.line, column: position.col };
}
