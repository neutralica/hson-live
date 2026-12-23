import { is_transform_error } from "../../core/errors.js";
import { parse_named_document_event } from "../authored-events.js";
import { PREDICATE_SCALARS } from "./predicate.js";
import { is_native_listener_target, is_related_listener_target, validate_native_placement } from "../native-listener-placement.js";
import { native_alias_paths, native_relationship_paths } from "../native-event-structured.js";
import { authored_event_completion_checkpoint } from "../hson-declarative.js";
import { AUTHORED_EVENT_FLAGS, AUTHORED_EVENT_OUTCOMES, AUTHORED_EVENT_TAG, EVENT_OCCURRENCE_EFFECTS } from "../../core/authored-event-names.js";
import { is_hson_bare_name_char, is_valid_hson_attribute_name } from "../../core/hson-name.js";
import { encode_static_hson_insert, map_static_hson_range, static_hson_cursor, static_hson_literal_correspondence } from "../embedded-hson/static-hson-source.js";
import { EVENT_OUTCOME_ROOTS } from "../event-outcomes.js";
import { event_destination_domain, type EventRange } from "../event-authoring-source.js";
import {
  EVENT_ARGUMENT_QUALIFIERS, FORMDATA_OPERATIONS, formdata_operation,
  native_event_class, native_event_root, native_event_paths, native_event_scalar_qualifier, event_native_accepts_qualifier, native_event_operation, predicate_value_kind,
} from "../event-argument-plan.js";
import { authored_event_selector, authored_event_selectors } from "../authored-event-selectors.js";
import { scan_native_event_operation } from "../event-operation-source.js";
import { part_source_bindings_at, type EventLiteral, type PartLocalSource, type PartSourceFacts } from "../hson-schema/part-source.js";
import { scan_part_reference } from "../part-placeholder.js";
import { common_action_names, document_action_owners, event_action_owners, project_application_uses } from "./project-evidence.js";
import type { HsonEditorCandidate } from "./query.js";

export type EventCompletion = Readonly<{ candidate: HsonEditorCandidate; range: EventRange; cursorInInsert?: number }>;

const operationExamples: readonly (readonly [method: string, argument: string])[] = [
  ...FORMDATA_OPERATIONS.map(method => [method, ""] as const),
  ["getModifierState", "CapsLock"], ["getData", "text/plain"],
];

const actionDestinations = ["host:", "local:"] as const;
type EventCompletionContext = Readonly<{
  destinations: readonly typeof actionDestinations[number][];
  partReferences: boolean;
  actionNames?: readonly string[];
  partBindings?: readonly PartLocalSource[];
}>;
// The public tag admits both destinations and Part reference syntax. It
// establishes no binding or destination key at a future attachment.
const tagContext: EventCompletionContext = { destinations: actionDestinations, partReferences: true };

export function part_event_completion_context(bindings: readonly PartLocalSource[] | undefined,
  project?: Readonly<{facts: PartSourceFacts; file: string; offset: number}>): EventCompletionContext {
  const actionNames = project === undefined ? undefined
    : common_action_names(project.facts, document_action_owners(project.facts, project.file, project.offset));
  return {...tagContext, partBindings: bindings, actionNames};
}

function event_completion_context(facts: PartSourceFacts, literal: EventLiteral): EventCompletionContext {
  const uses = facts.eventLiterals.get(literal);
  const owners = facts.eventOwners.get(literal);
  const onlyDocument = facts.informationalEventLiterals.has(literal) && owners?.size === 1 && uses?.size === 1 && uses.has("document");
  const actionNames = common_action_names(facts, event_action_owners(facts, literal));
  const attachments = facts.eventAttachments.get(literal) ?? [];
  const scopes = attachments.map(({part, location}) => part === undefined ? undefined
    : part_source_bindings_at(part.lexicalScopes, location.start));
  const partBindings = scopes[0]?.filter(binding => scopes.every(scope => scope?.some(candidate =>
    candidate.name === binding.name && candidate.kind === binding.kind && candidate.incoming === binding.incoming)));
  return { destinations: actionDestinations, actionNames, partBindings,
    partReferences: !onlyDocument && (!uses?.has("document") || uses.has("part") || !facts.inlineEventLiterals.has(literal)) };
}

export function tagged_event_completion_context(facts: PartSourceFacts, file: string, start: number): EventCompletionContext {
  const evidence = [...facts.eventLiterals].find(([literal]) => literal.getSourceFile().fileName === file
    && literal.getStart() === start);
  return evidence === undefined || evidence[1].size === 0 ? tagContext : event_completion_context(facts, evidence[0]);
}

export function query_hson_event_completion(facts: PartSourceFacts, file: string, offset: number): readonly EventCompletion[] {
  const evidence = [...facts.eventLiterals].find(([literal]) => literal.getSourceFile().fileName === file
    && literal.getStart() < offset && offset < literal.getEnd()
    && !("template" in literal.parent && literal.parent.template === literal));
  if (evidence === undefined) return [];
  const [literal] = evidence;
  const host = literal.getSourceFile();
  const correspondence = static_hson_literal_correspondence(host.text, host, literal);
  if (correspondence === undefined) return [];
  const cursor = static_hson_cursor(correspondence, offset);
  if (cursor === undefined) return [];
  const quote = host.text[correspondence.bodyRange.start - 1];
  return map_event_completions(complete_authored_event(literal.text, cursor, event_completion_context(facts, literal)),
    range => map_static_hson_range(correspondence, range), text => encode_static_hson_insert(text, quote));
}

export function complete_project_application(facts: PartSourceFacts, file: string, offset: number, text: string): readonly EventCompletion[] {
  const site = project_application_uses(facts, file).find(({action}) => action.location.start <= offset && offset <= action.location.end);
  if (site === undefined) return [];
  const {location: range, domain} = site.action;
  const prefix = text.slice(range.start, offset);
  return common_action_names(facts, site.owners).flatMap((qualified, index) => {
    if (!qualified.startsWith(domain + ":")) return [];
    const name = qualified.slice(domain.length + 1);
    if (!is_valid_hson_attribute_name(qualified) || !name.startsWith(prefix)) return [];
    return [{range, candidate: {label: name, insertText: name, kind: "reference", detail: "Registered Action", sortText: String(index).padStart(4, "0")}}];
  });
}

/** Source and insertion encodings are independent. Map the requested cursor through the same encoding as the edit. */
export function map_event_completions(edits: readonly EventCompletion[], map: (range: EventRange) => EventRange | undefined,
  encode: (text: string) => string = text => text): readonly EventCompletion[] {
  return edits.flatMap(edit => {
    const range = map(edit.range);
    if (range === undefined) return [];
    const { insertText } = edit.candidate;
    return [{ range, candidate: { ...edit.candidate, insertText: encode(insertText) },
      ...(edit.cursorInInsert === undefined ? {} : { cursorInInsert: encode(insertText.slice(0, edit.cursorInInsert)).length }) }];
  });
}

export function complete_authored_event(source: string, cursor: number, context = tagContext): readonly EventCompletion[] {
  const observation = authored_event_completion_checkpoint(source, cursor);
  const slot = observation?.slot;
  if (slot === undefined || observation === undefined) return [];
  const result: EventCompletion[] = [];
  const add = (label: string, insertText: string, detail: string, cursorInInsert?: number,
    range = slot.range, kind: HsonEditorCandidate["kind"] = "syntax"): void => {
    result.push({ range, cursorInInsert, candidate: { label, kind, insertText, detail, sortText: String(result.length).padStart(4, "0") } });
  };
  const closeDeclaration = (): void => {
    const range = slot.range;
    const admits = (start: number, insert: string) => {
      try {
        parse_named_document_event(source.slice(0, start) + insert + source.slice(range.end));
        return true;
      } catch (error) {
        if (!is_transform_error(error)) throw error;
        return false;
      }
    };
    if (admits(range.start, ">")) {
      add(">", ">", "Close the Event declaration");
      return;
    }
    const missing = observation.applications.filter(application => application.name !== undefined
      && application.argumentsAt !== undefined && application.argumentsOpen === undefined && application.end !== undefined);
    if (missing.length !== 1) return;
    const at = missing[0]!.argumentsAt!;
    if (at > range.start) return;
    const insert = "()" + source.slice(at, range.start) + ">";
    if (admits(at, insert)) {
      add("Apply Action and close Event", insert, "Insert an explicit argument list and close the Event declaration",
        undefined, {start: at, end: range.end});
    }
  };
  const prefix = source.slice(slot.range.start, cursor);
  switch (slot.kind) {
    case "head": {
      const head = (slot.hasOpener ? "" : "<") + AUTHORED_EVENT_TAG;
      const empty = /^\s*$/.test(source.slice(slot.range.end));
      add(AUTHORED_EVENT_TAG, empty ? head + " >" : head, "Authored Event declaration", empty ? head.length + 1 : undefined);
      break;
    }
    case "action": {
      for (const domain of context.destinations) {
        if (slot.localOnly && domain !== "local:") continue;
        if (domain.startsWith(prefix)) add(domain, domain + (slot.closed ? "" : "}"), "Enter the Action key", domain.length);
      }
      for (const name of context.actionNames ?? []) {
        if ((!slot.localOnly || name.startsWith("local:")) && name.startsWith(prefix)) add(name, name + (source[slot.range.end] === "(" ? "" : "()") + (slot.closed ? "" : "}"), "Apply a registered Action");
      }
      break;
    }
    case "outcome": {
      if (slot.missingClose) closeDeclaration();
      const quoted = source[slot.range.start] === "'";
      const before = slot.range.start === cursor && source[cursor - 1] === "}" ? " " : "";
      for (const name of AUTHORED_EVENT_OUTCOMES) {
        if (name === "unk" && observation.primaryActionDomain !== "host") continue;
        if (name.startsWith(quoted ? prefix.slice(1).replace(/'$/, "") : prefix) && !slot.names.includes(name)) {
          add(name, before + name, "Local Event outcome");
        }
      }
      break;
    }
    case "predicate": {
      if (slot.part === "operator") {
        if ("IS".startsWith(prefix.trim())) add("IS", (slot.range.start === cursor && /[}"\w]/.test(source[cursor - 1] ?? "") ? " " : "") + "IS ",
          "Exact scalar comparison", undefined, prefix.trim() === "" ? { start: cursor, end: cursor } : slot.range);
      } else {
        for (const literal of PREDICATE_SCALARS) {
          if (literal.startsWith(prefix)) add(literal, literal, "Event condition scalar", literal === '""' ? 1 : undefined,
            slot.range, "literal");
        }
      }
      break;
    }
    case "header": {
      if (slot.contentless) add("..", "..", "End this header without a body");
      const item = slot.item;
      const others = observation.flags.filter(flag => flag !== item);
      const selected = observation.selectors.filter(found => found !== item);
      const selector = selected.length !== 0;
      const standard = selected.length === 1 ? authored_event_selector(selected[0]!.raw) : undefined;
      const hasFlag = (name: string) => others.some(flag => flag.raw === name);
      const afterDebounce = observation.timing.some(timing => timing.raw === "debounce" && timing.start < slot.range.start);
      const before = item === undefined && cursor > 0 && !/[ \t\r\n]/.test(source[cursor - 1]!) ? " " : "";
      const after = item === undefined && (source[cursor] === "{" || is_hson_bare_name_char(source[cursor] ?? "")) ? " " : "";
      const header = (label: string, text: string, detail: string, caret?: number) =>
        add(label, before + text + after, detail, caret === undefined ? undefined : before.length + caret);
      const afterApplication = observation.applicationEnd !== undefined && observation.applicationEnd <= slot.range.start;
      if (!slot.outcome && afterApplication && !item?.valued) for (const name of AUTHORED_EVENT_OUTCOMES) {
        if (name.startsWith(prefix) && !observation.outcomes.includes(name)
          && (name !== "unk" || observation.primaryActionDomain === "host")) header(name, name, "Local Event outcome");
      }
      const actionValue = /^\s*(?:>|$)/.test(source.slice(slot.range.end));
      const obsoleteDomain = item !== undefined && !item.valued ? event_destination_domain(item.raw) : undefined;
      if (item !== undefined && obsoleteDomain !== undefined && !item.raw.endsWith(":")) {
        if (actionValue && (!slot.outcome || obsoleteDomain === "local")) {
          const reference = `{${item.raw}()}`;
          add(reference, reference, "Enclose the Action reference in braces");
        }
        break;
      }
      if (slot.outcome && !item?.valued) {
        if (actionValue && "local:".startsWith(prefix)) {
          header("local:", "{local:}", "Enter the local outcome Action key", "{local:".length);
        }
      }
      if (!slot.outcome && !item?.valued) {
        if (slot.missingClose && item === undefined && selector) closeDeclaration();
        if (!selector) {
          const colon = prefix.lastIndexOf(":");
          const stem = colon === -1 ? "" : prefix.slice(0, colon + 1);
          const choices = new Set<string>();
          for (const { selector: name } of authored_event_selectors()) {
            if (!name.startsWith(prefix)) continue;
            const next = name.indexOf(":", stem === "" ? 3 : stem.length);
            choices.add(next === -1 ? name : name.slice(0, next + 1));
          }
          for (const name of choices) {
            header(name, name, name.endsWith(":") ? "Continue Event selector" : "Native Event selector",
              name.endsWith(":") ? name.length : undefined);
          }
          if ("on".startsWith(prefix)) header('on="..."', 'on=""', "Custom Event selector", 'on="'.length);
        }
        if (actionValue && !afterApplication) {
          for (const domain of context.destinations) {
            if (domain.startsWith(prefix)) header(domain, `{${domain}}`, "Enter the Action key", domain.length + 1);
          }
          for (const name of context.actionNames ?? []) {
            if (name.startsWith(prefix)) header(name, `{${name}()}`, "Apply a registered Action", name.length + 2);
          }
        }
        for (const [name, detail] of AUTHORED_EVENT_FLAGS) {
          if (afterDebounce && name !== "once" && EVENT_OCCURRENCE_EFFECTS.some(effect => effect === name)) continue;
          if (is_native_listener_target(name)) {
            if (others.some(flag => is_native_listener_target(flag.raw))) continue;
            if (standard !== undefined || selected.length === 1 && selected[0]!.valued) {
              const family = standard?.family === "viewport" && name === "viewport" ? "visual-viewport" : standard?.family;
              try {
                validate_native_placement(name, standard?.event, is_related_listener_target(name) ? "throw" : "ignore",
                  false, family === undefined ? undefined : [[family]]);
              } catch { continue; }
            }
          }
          if (name === "active" && hasFlag("passive") || name === "passive" && hasFlag("active")) continue;
          if (name.startsWith(prefix) && !hasFlag(name)) header(name, name, detail);
        }
        if (!observation.timing.some(existing => existing !== item)) {
          if ("debounce".startsWith(prefix)) header("debounce", 'debounce=250', "Trailing debounce in milliseconds", 9);
          if ("throttle".startsWith(prefix)) header("throttle", 'throttle=16', "Leading throttle in milliseconds", 9);
        }
        if ("when".startsWith(prefix)) header("when", "when={^{} IS true}", "Require an exact scalar match", "when={^{".length);
        if (item === undefined) header(":name:type=value", ":", "Declare outgoing information", 1);
        for (const type of EVENT_ARGUMENT_QUALIFIERS) if (`${type}:`.startsWith(prefix) && !item?.raw.includes(":")) {
          header(`${type}:name=value`, `${type}:`, "Declare Event-local information", type.length + 1);
        }
        if (!afterDebounce && observation.family !== undefined && "native:".startsWith(prefix)
          && native_relationship_paths(observation.family).length > 0) {
          header("native:name=value", "native:", "Declare a qualified occurrence-local native relationship", 7);
        }
      }
      if (!item?.local && item?.argument !== undefined && item.raw.includes(":") && !observation.arguments.some(other => other !== item && other.argument === item.argument)) {
        const name = item.argument;
        const colon = item.raw.indexOf(":", Number(item.raw.startsWith(":")));
        const domain = !item.valued && item.raw.startsWith("on:");
        const typePrefix = colon < 0 || cursor <= item.start + colon ? "" : prefix.slice(colon + 1);
        // A valued spelling, including one named host/local/on, uses argument grammar.
        if (!domain) {
          for (const type of EVENT_ARGUMENT_QUALIFIERS) {
            if (!type.startsWith(typePrefix)) continue;
            const label = `${item.raw.startsWith(":") ? ":" : ""}${name}:${type}`;
            add(label, label + (item.valued ? "" : "="), "Typed Event argument");
          }
        }
      }
      break;
    }
    case "operand": {
      const { operand, reference } = slot;
      const afterDebounce = observation.timing.some(timing => timing.raw === "debounce" && timing.start < operand.start);
      const family = operand.outcome || afterDebounce ? undefined : observation.family;
      const root = family === undefined ? undefined : native_event_root(family);
      const qualifier = operand.qualifier;
      const outcomeRoots = EVENT_OUTCOME_ROOTS.filter(root => root !== "result" || operand.outcomePhase === "ok");
      const fits = (kind: Parameters<typeof native_event_scalar_qualifier>[0]) => event_native_accepts_qualifier(qualifier, kind)
        && (!operand.predicate || predicate_value_kind(kind));
      if (operand.form === "data") {
        const start = operand.start + 1, end = operand.end - Number(operand.closed);
        if (cursor < start || cursor > end) break;
        const inner = source.slice(start, end);
        const prefix = source.slice(start, cursor).trimStart();
        const empty = inner.trim() === "";
        if (!empty && !/^[ \t]*[a-z]+[ \t]*$/.test(inner)) break;
        const range = empty ? { start: cursor, end: cursor } : {
          start: start + inner.length - inner.trimStart().length, end: start + inner.trimEnd().length,
        };
        if (cursor < range.start || cursor > range.end) break;
        const values = qualifier === "arr" ? ["[]"] : qualifier === "obj" ? ["<>"]
          : qualifier === "data" ? ["null", "true", "false", "[]", "<>"] : [];
        for (const text of values) {
          if (text.startsWith(prefix)) add(text, text + (operand.closed ? "" : "}"), `:${qualifier} literal`,
            text === "[]" || text === "<>" ? 1 : undefined, range, "literal");
        }
        break;
      }
      const registration = observation.selectors.length === 1 ? authored_event_selector(observation.selectors[0]!.raw)?.event : undefined;
      const locals = operand.outcome ? [] : observation.locals.filter(local => local.end < operand.start && local.argument !== root);
      const introducingAlias = observation.locals.some(local => local.raw.startsWith("native:")
        && local.assignment !== undefined && local.assignment < operand.start
        && source.slice(local.assignment + 1, operand.start).trim() === "");
      const aliases = family === undefined ? [] : locals.flatMap(local => {
        if (!local.raw.startsWith("native:") || local.argument === undefined || local.assignment === undefined) return [];
        const after = local.assignment + 1;
        const reference = scan_part_reference(source, after + source.slice(after).search(/[^ \t\r\n]/));
        return reference !== undefined && reference.name === root ? [{ name: local.argument, paths: native_alias_paths(family, reference.path) }] : [];
      });
      if (operand.form === "missing") {
        const range = { start: cursor, end: cursor };
        const space = /^[\w{]/.test(source[cursor] ?? "") ? " " : "";
        if (introducingAlias) {
          if (family !== undefined && root !== undefined) for (const path of native_relationship_paths(family)) {
            add(`${root}.${path}`, `^{${root}.${path}}` + space, "Qualified native relationship", undefined, range, "reference");
          }
          break;
        }
        const literal = (text: string, at?: number) => add(text, text + space, `:${qualifier} literal`, at, range, "literal");
        if (operand.predicate) {
          for (const text of PREDICATE_SCALARS) {
            add(text, text + space, "Event condition scalar", text === '""' ? 1 : undefined, range, "literal");
          }
        }
        if (qualifier === "str") literal('""', 1);
        if (qualifier === "num") literal("0");
        if (qualifier === "bool") for (const text of ["true", "false"]) literal(text);
        if (!operand.predicate && (qualifier === "arr" || qualifier === "data")) literal("{[]}", 2);
        if (!operand.predicate && (qualifier === "data" || qualifier === "obj")) literal("{<>}", 2);
        if (qualifier === "data" && !operand.predicate) literal("{null}");
        if (operand.outcome) for (const root of outcomeRoots) {
          if (root === "settlement" && qualifier !== "data" && qualifier !== "str") continue;
          const lookup = root === "settlement" ? "settlement.status" : root + ".";
          add(root, "^{" + lookup + "}" + space, "Invocation binding", root === "settlement" ? undefined : lookup.length + 2,
            range, "reference");
        }
        if (!operand.outcome && !operand.predicate && context.partReferences) {
          add("%{name}", "%{}" + space, "Incoming Part reference syntax", 2, range, "reference");
          add("^{name}", "^{}" + space, "Local Part reference syntax", 2, range, "reference");
        }
        for (const { argument, raw } of locals) if (argument !== undefined && !raw.startsWith("native:")) {
          const member = operand.predicate && /^(obj|arr):/.test(raw);
          add(argument, `^{${argument}${member ? "." : ""}}` + space, "Earlier Event-local declaration",
            member ? argument.length + 3 : undefined, range, "reference");
        }
        for (const alias of aliases) if (operand.predicate && [...alias.paths.values()].some(fits)) {
          add(alias.name, `^{${alias.name}.}` + space, "Native alias member", alias.name.length + 3, range, "reference");
        }
        if (family !== undefined && root !== undefined) {
          const paths = [...native_event_paths(family)].some(([, kind]) => fits(kind));
          if (paths) add(root, `^{${root}.}` + space, `Native ${native_event_class(family)} lookup`, root.length + 3, range, "reference");
          for (const [method, example] of operand.predicate ? [] : operationExamples) {
              const operation = native_event_operation(family, method, example, registration);
              if (operation === undefined || !fits(operation.valueKind)) continue;
              const text = `^{${root}:${method}(${JSON.stringify(example)})}`;
              add(`${root}:${method}`, text + space, "Bounded native Event operation", text.indexOf('"') + 1, range, "reference");
          }
        }
        break;
      }
      if (reference === undefined || reference.quoted && qualifier !== "str") break;
      if (reference.escapedSigil) {
        if (reference.quoteMissing && qualifier === "str" && reference.cursor === reference.source.length
          && !/[<>]/.test(reference.source) && (context.partReferences || !reference.hasPartReference)) {
          add('"', '"', "Close the string literal", undefined, { start: cursor, end: cursor });
        }
        break;
      }
      const value = reference.source;
      const at = reference.cursor;
      const encode = (text: string) => reference.quoted ? JSON.stringify(text).slice(1, -1) : text;
      const quote = reference.quoteMissing ? '"' : "";
      const referenceEdit = (label: string, text: string, detail: string, range: EventRange, caret?: number) => {
        if (reference.quoteMissing && /[ \t\r\n<>]/.test(value)) return;
        const opener = value.slice(0, 2);
        const keep = range.start === 0 && (opener === "^{" || opener === "%{") && text.startsWith(opener) ? 2 : 0;
        const mapped = reference.map({ ...range, start: range.start + keep });
        if (mapped !== undefined) add(label, encode(text.slice(keep)) + quote, detail,
          caret === undefined ? undefined : encode(text.slice(keep, caret)).length, mapped, "reference");
      };
      const whole = { start: 0, end: value.length };
      const referencePrefix = value === "^" ? "" : value.startsWith("^{") ? value.slice(2, at).replace(/[?}]$/g, "")
        : !reference.quoted && value.startsWith("^") ? value.slice(1, at).replace(/[?]$/g, "") : undefined;
      if (introducingAlias) {
        if (!reference.quoted && family !== undefined && root !== undefined && referencePrefix !== undefined) {
          for (const path of native_relationship_paths(family)) {
            const spelling = root + "." + path;
            if (spelling.startsWith(referencePrefix)) referenceEdit(spelling, `^{${spelling}}`, "Qualified native relationship", whole);
          }
        }
        break;
      }
      if (!reference.quoted && referencePrefix !== undefined) for (const alias of aliases) {
        for (const [path, kind] of alias.paths) {
          const spelling = alias.name + "." + path;
          if (fits(kind) && spelling.startsWith(referencePrefix)) referenceEdit(spelling, `^{${spelling}}`, "Native alias member", whole);
        }
      }

      if (!reference.quoted && qualifier === "bool" && /^[A-Za-z]*$/.test(value)) {
        const range = reference.map(whole);
        if (range !== undefined) for (const text of ["true", "false"]) {
          if (text.startsWith(value.slice(0, at))) add(text, text, "Boolean literal", undefined, range, "literal");
        }
      }
      if (!reference.quoted && qualifier === "num" && value === "") {
        add("0", "0", "Finite number literal", undefined, { start: cursor, end: cursor }, "literal");
      }
      if (operand.outcome) {
        if (!reference.quoted && (value === "^" || /^\^\{[A-Za-z0-9_.-]*}?$/.test(value))) {
          const entered = value === "^" ? "" : value.slice(2, at).replace(/}$/, "");
          for (const root of outcomeRoots) {
            if (!root.startsWith(entered)) continue;
            if (root === "settlement" && qualifier !== "data" && qualifier !== "str") continue;
            const lookup = root === "settlement" ? "settlement.status" : root + ".";
            referenceEdit(root, "^{" + lookup + "}", "Invocation binding", whole, root === "settlement" ? undefined : lookup.length + 2);
          }
          if (entered.startsWith("args.")) for (const argument of observation.arguments) {
            const root = "args." + argument.argument;
            if (root.startsWith(entered) && (qualifier === "data" || argument.raw.endsWith(":" + qualifier))) {
              referenceEdit(root, "^{" + root + "}", "Captured primary argument", whole);
            }
          }
          if ("settlement.status".startsWith(entered) && entered.startsWith("settlement.")
            && (qualifier === "str" || qualifier === "data")) {
            referenceEdit("settlement.status", "^{settlement.status}", "Observed outcome", whole);
          }
        }
        if (reference.quoteMissing && at === value.length && qualifier === "str"
          && !/[<>]/.test(value) && !reference.hasPartReference && !/[%^]\{/.test(value)) {
          add('"', '"', "Close the string literal", undefined, { start: cursor, end: cursor });
        }
        break;
      }
      if (!operand.predicate && context.partReferences && (value === "%" || value === "^")) {
        referenceEdit(value + "{name}", value + "{}", "Part reference syntax", whole, 2);
      }
      if (reference.operation !== undefined) {
        if (reference.quoted) break;
        if (operand.predicate || family === undefined || root === undefined || !value.startsWith(`^{${root}:`)) break;
        const { complete, field, methodEnd } = reference.operation;
        const methodStart = root.length + 3;
        const methodPrefix = value.slice(methodStart, Math.min(at, methodEnd));
        const suffix = value.slice(methodEnd);
        for (const [method, example] of operand.predicate ? [] : operationExamples) {
          const literal = field === undefined ? JSON.stringify(example) : value.slice(field.start, field.end);
          let argument = example;
          try { if (field !== undefined) argument = JSON.parse(literal); } catch { /* An incomplete string can still be edited. */ }
          const operation = native_event_operation(family, method, argument, registration);
          if (operation === undefined || !fits(operation.valueKind)) continue;
          const text = `^{${root}:${method}(${literal})}`;
          if (at >= methodStart && at <= methodEnd + Number(suffix === "(") && method.startsWith(methodPrefix)
            && (complete || ["", "}", "("].includes(suffix) || field !== undefined && /^\("[\s\S]*"\)?$/.test(suffix))) {
            referenceEdit(`${root}:${method}`, text, "Bounded native Event operation", whole, field === undefined ? text.indexOf('"') + 1 : undefined);
          } else if (!complete && at === value.length && value.slice(methodStart, methodEnd) === method) {
            const closing = [")}", "}", '")}'].find(suffix => {
              try { return scan_native_event_operation(value + suffix, 0)?.reference.end === value.length + suffix.length; }
              catch { return false; }
            });
            if (closing !== undefined) referenceEdit(family === "formdata" ? "Close FormData operation" : "Close native Event operation", closing, "Complete the operation punctuation", { start: at, end: at });
          }
        }
        break;
      }
      if (reference.quoteMissing && at === value.length && qualifier === "str" && !/[<>]/.test(value)
        && (context.partReferences || !reference.hasPartReference)
        && (!value.startsWith("%{") && !value.startsWith("^{") || scan_part_reference(value, 0)?.end === value.length)) {
        add('"', '"', "Close the string literal", undefined, { start: cursor, end: cursor });
      }
      const { parsed, checkpoint } = reference.part ?? {};
      const explicitBraces = value[1] === "{";
      const spelled = (sigil: string, body: string) => explicitBraces ? `${sigil}{${body}}` : sigil + body;
      if (!reference.quoted && !operand.predicate && family === "formdata" && checkpoint?.start === 2 && "formdata".startsWith(checkpoint.prefix)
        && /^\^\{[A-Za-z]*}?$/.test(value)) {
        for (const method of FORMDATA_OPERATIONS) {
          const operation = formdata_operation(method, "");
          if (operation === undefined || !fits(operation.valueKind)) continue;
          const text = `^{formdata:${method}("")}`;
          referenceEdit(`formdata:${method}`, text, "Native FormData operation", whole, text.indexOf('"') + 1);
        }
      }
      if (parsed === undefined || parsed.end !== value.length) {
        if (!reference.quoted && value === "^" && family !== undefined && root !== undefined && [...native_event_paths(family)].some(([, kind]) => fits(kind))) {
          referenceEdit(root, `^{${root}.}`, "Native Event lookup", whole, root.length + 3);
        }
        break;
      }
      if (!reference.quoted && checkpoint && (checkpoint.start === 1 || checkpoint.start === 2) && parsed.namespace === "local" && family !== undefined && root !== undefined) {
        if (/^[A-Za-z]*$/.test(parsed.reference) && root.startsWith(checkpoint.prefix)
          && [...native_event_paths(family)].some(([, kind]) => fits(kind))) {
          referenceEdit(root, spelled("^", root + "."), "Native Event lookup", whole, root.length + (explicitBraces ? 3 : 2));
        }
        for (const [path, kind] of native_event_paths(family)) {
          if (!fits(kind)) continue;
          const parts = checkpoint.prefix.split(".");
          const spelling = root + "." + path.split(".").map((part, index) =>
            part === "0" && /^(0|[1-9][0-9]*)$/.test(parts[index + 1] ?? "") ? parts[index + 1] : part).join(".");
          if (spelling.startsWith(checkpoint.prefix)) {
            const text = spelled("^", spelling + (parsed.optional ? "?" : ""));
            referenceEdit(root + "." + path, text, `${native_event_class(family)} ${kind === "number" ? "finite number" : kind}`, whole);
          }
        }
      }
      if (!reference.quoted && (checkpoint?.start === 1 || checkpoint?.start === 2) && parsed.namespace === "local") {
        for (const { argument, raw } of locals) if (!raw.startsWith("native:") && argument?.startsWith(checkpoint.prefix)) {
          referenceEdit(argument, spelled("^", argument + (parsed.optional ? "?" : "")), "Earlier Event-local declaration", whole);
        }
      }
      if (context.partReferences && (checkpoint?.start === 1 || checkpoint?.start === 2) && !checkpoint.prefix.includes(".")) {
        for (const binding of context.partBindings ?? []) {
          const name = parsed.namespace === "local" ? binding.name : binding.incoming;
          if (name === undefined || !name.startsWith(checkpoint.prefix) || binding.kind === "doc"
            || parsed.namespace === "local" && (name === root || locals.some(local => local.argument === name))) continue;
          const sigil = parsed.namespace === "local" ? "^" : "%";
          referenceEdit(name, spelled(sigil, name + (parsed.optional ? "?" : "")), "Part binding at this Event attachment", whole);
        }
      }
      if (context.partReferences && checkpoint && checkpoint.start === 2 && (parsed.namespace !== "local" || parsed.name !== root)) {
        if (parsed.name === "") {
          referenceEdit(value[0] + "{name}", value[0] + "{}", "Enter a Part reference source name", whole, 2);
        } else if (at === value.length && !checkpoint.complete) {
          const closing = ["}", '"}'].find(suffix =>
            scan_part_reference(value + suffix, 0)?.end === value.length + suffix.length);
          if (closing !== undefined) referenceEdit("Close Part reference", closing, "Complete the Part reference punctuation", { start: at, end: at });
        }
      }
      break;
    }
  }
  return result;
}
