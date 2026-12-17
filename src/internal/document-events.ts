import { authored_event_occurrence_id } from "./authored-event-occurrence.js";
import { admit_data_input, hson_data_from_value, hson_data_value } from "../api/data/hson-data.js";
import { descriptor_to_value, interaction_descriptor } from "../api/interactions/interactions.descriptor.js";
import { is_ordered_projected_object, type OrderedProjectedObject } from "../core/ordered-projected-value.js";
import { is_part_parameter_name } from "./part-placeholder.js";
import { authored_event_args, fail_event_reference, parse_named_document_event,
  standalone_event_reference_issue, type AuthoredEventArguments, type InformationalDocumentEvent, type AuthoredEvent } from "./authored-events.js";
import { prepare_event_outcomes } from "./authored-event-outcomes.js";
import { encode_event_outcomes } from "./event-outcome-plan.js";
import { encode_event_argument_plan } from "./event-argument-plan.js";
import type { InteractionSubject } from "../types/interaction.descriptor.types.js";
import { DOCUMENT_OCCURRENCE_KEY, record_informational_document_event, type DocumentOccurrenceField } from "./document-occurrences.js";

/** Standalone declarations share the Part parser but have no Part lexical scope. */
export function authored_interaction_descriptor(source: string, subject: InteractionSubject, id: string) {
  const operation = "Document listen.event";
  const event = parse_named_document_event(source, operation);
  const occurrence = event.kind === "informational" ? authored_event_occurrence_id(id, subject.library, "document-listen") : id;
  return lower_document_event(event, subject, occurrence, operation).descriptor;
}

function lower_document_event(event: AuthoredEvent | InformationalDocumentEvent, subject: InteractionSubject, id: string, operation: string) {
  const prepared = authored_event_args(event.args,
    site => fail_event_reference(standalone_event_reference_issue(site), site, operation),
    (message, site) => fail_event_reference(message, site, operation), () => {}, event.family, event.bindings, event.steps);
  const { data, eventArgs } = prepared;
  const outcomes = event.kind === "informational" ? [] : prepare_event_outcomes(event.outcomes,
    site => fail_event_reference("Document Event outcomes have no lexical Part bindings.", site, operation),
    (message, site) => fail_event_reference(message, site, operation), () => {});
  const listener = subject.kind === "document" && event.listener.target === "element"
    ? { ...event.listener, target: "document" as const } : event.listener;
  const descriptor = interaction_descriptor(id, subject, listener,
    event.kind === "informational" ? "browser" : event.kind,
    event.kind === "informational" ? DOCUMENT_OCCURRENCE_KEY : event.key,
    data === undefined ? undefined : hson_data_from_value(data),
    eventArgs === undefined ? undefined : hson_data_from_value(encode_event_argument_plan(eventArgs)),
    outcomes.length === 0 ? undefined : hson_data_from_value(encode_event_outcomes(outcomes)));
  return { descriptor, prepared };
}

function informational_fields(event: Pick<AuthoredEvent, "args">, prepared: AuthoredEventArguments): readonly DocumentOccurrenceField[] {
  return event.args.map(field => {
    if (field.operand.kind !== "binding" && field.operand.kind !== "projection") return field;
    const plan = prepared.eventArgs?.find(row => row[0] === field.name);
    if (plan?.length === 5 && plan[2] === "@project" && field.operand.kind === "projection") {
      const [, , , shape, slots] = plan;
      const paths = new Set(slots.map(([path]) => JSON.stringify(path)));
      return { ...field, operand: { kind: "projection", construction: { shape,
        slots: field.operand.construction.slots.filter(({ path }) => paths.has(JSON.stringify(path))) } } };
    }
    if (plan !== undefined && plan.length > 3) return field;
    const value = plan?.length === 3 ? plan[2] : prepared.data?.entries.find(([name]) => name === field.name)?.[1];
    return value === undefined ? { ...field, absent: true } : { ...field, operand: { kind: "literal", value } };
  });
}

/** Construction input is lowered once into the sole canonical interaction root. */
export function document_event_contributions(library: string, input: unknown, _allowInformational = false, attached?: ReadonlySet<string>): readonly OrderedProjectedObject[] {
  const value = hson_data_value(admit_data_input(input));
  if (!is_ordered_projected_object(value)) throw new TypeError("Document events requires a record of authored declaration strings.");
  return Object.freeze(value.entries.filter(([name]) => !attached?.has(name)).map(([name, source]) => {
    if (!is_part_parameter_name(name) || typeof source !== "string") {
      throw new TypeError("Document events requires identifier keys and authored declaration strings.");
    }
    const address = `${library}/${name}`;
    const id = `document-event/${address}`;
    const operation = "Document Event declaration";
    const event = parse_named_document_event(source, operation);
    const lowered = lower_document_event(event, { library, kind: "document" }, id, operation);
    const descriptor = descriptor_to_value(lowered.descriptor);
    if (event.args.length !== 0 && (event.kind === "informational" || event.steps.some(({ step }) => step[0] === "@apply"))) {
      record_informational_document_event({ address, id, fields: informational_fields(event, lowered.prepared), descriptor });
    }
    return descriptor;
  }));
}
