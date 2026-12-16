import { canonical_hson_data_from_node } from "../../core/hson-data-canonical-codec.js";
import { assemble_hson_source } from "../transform/parsers/parse-hson-source.js";
import { tokenize_authored_data_library, type AuthoredDataFallback } from "../transform/parsers/tokenize-hson.js";
import { lower_executable_application, lower_executable_value, type ExecutableApplication } from "../../internal/executable-application.js";
import type { AuthoredDataField, MaintainedDataFallback } from "./livemap.data.maintained.js";

export type AuthoredExecutableField = Readonly<{ key: string; application: ExecutableApplication }>;

export function lower_authored_data_fallback(input: AuthoredDataFallback): MaintainedDataFallback {
  if ("tokens" in input) return {value: lower_executable_value(input).shape};
  const {alternative, ...reference} = input;
  return {reference, ...(alternative === undefined ? {} : {alternative: lower_authored_data_fallback(alternative)})};
}

/** Capture trusted Data source as canonical material and separate receiver declarations. */
export function parse_authored_data_library(source: string, profile?: "executable") {
  const fields: AuthoredDataField[] = [];
  const members: string[] = [];
  const applications: AuthoredExecutableField[] = [];
  const root = assemble_hson_source(tokenize_authored_data_library(source, (key, reference, fallback) => {
    fields.push({key, reference, ...(fallback === undefined ? {} : {fallback: lower_authored_data_fallback(fallback)})});
  }, name => members.push(name), profile === "executable" ? (key, tokens) => {
    applications.push({ key, application: lower_executable_application(tokens) });
  } : undefined), raw => {
    if (raw.length !== 0) throw new TypeError("Hson data cannot carry attributes or authored metadata.");
    return { attrs: {}, meta: {} };
  }, {}, undefined, false);
  return { value: canonical_hson_data_from_node(root), fields, members, applications };
}
