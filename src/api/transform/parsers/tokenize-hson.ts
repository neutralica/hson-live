import type { HsonSourceLexicalCollector } from "../../../internal/hson-source-provenance/hson-source-provenance.js";
import { qualify_element_custom_properties } from "../utils/hson-utils/split-attrs-meta.js";
import {
  tokenize_hson as scan_hson,
  tokenize_authored_document_library as scan_authored_document,
  observe_element_header as scan_element_header,
  completed_hson_element_ranges as scan_element_ranges,
  hson_grammar_checkpoint as scan_checkpoint,
  hson_interpolation_roles as scan_interpolation_roles,
  type HsonEditorMode,
  type HsonTemplateSlot,
  type InlinePartEvent,
  type InlinePartStyle,
} from "./hson-scanner.js";

// Document and editor entry points qualify CSS at the scanner's header boundary.
// Shared Data, Event and application readers use the scanner directly.
export * from "./hson-scanner.js";

export function tokenize_hson(
  source: string, depth = 0, collector?: HsonSourceLexicalCollector,
  slots: readonly HsonTemplateSlot[] = [], mode?: "canonical" | "document" | "data",
  substitutions: readonly unknown[] = [], editorMode?: HsonEditorMode,
) {
  return scan_hson(source, depth, collector, slots, mode, substitutions, editorMode, qualify_element_custom_properties);
}

export function tokenize_authored_document_library(
  source: string, collector?: HsonSourceLexicalCollector,
  template?: Readonly<{ slots: readonly HsonTemplateSlot[]; substitutions: readonly unknown[] }>,
  inlineEvent?: InlinePartEvent,
  inlineStyle?: InlinePartStyle, legacyPart = false,
) {
  return scan_authored_document(source, collector, template, inlineEvent, qualify_element_custom_properties, inlineStyle, legacyPart);
}

export function observe_element_header(source: string, slots: readonly HsonTemplateSlot[] = [], root = true, governed = false) {
  return scan_element_header(source, slots, root, governed, qualify_element_custom_properties);
}

export function completed_hson_element_ranges(source: string, slots: readonly HsonTemplateSlot[], completePart = false) {
  return scan_element_ranges(source, slots, completePart, qualify_element_custom_properties);
}

export function hson_grammar_checkpoint(source: string, cursor: number, mode: HsonEditorMode, slots: readonly HsonTemplateSlot[] = []) {
  return scan_checkpoint(source, cursor, mode, slots, qualify_element_custom_properties);
}

export function hson_interpolation_roles(source: string, mode: HsonEditorMode, slots: readonly HsonTemplateSlot[]) {
  return scan_interpolation_roles(source, mode, slots, qualify_element_custom_properties);
}
