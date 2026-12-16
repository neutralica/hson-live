import { canonical_hson_data_from_node } from "../../core/hson-data-canonical-codec.js";
import { assemble_hson_source } from "../transform/parsers/parse-hson-source.js";
import { tokenize_authored_data_library } from "../transform/parsers/tokenize-hson.js";
import { lower_executable_application, lower_executable_value, type ExecutableApplication } from "../../internal/executable-application.js";
import type { OrderedProjectedValue } from "../../core/ordered-projected-value.js";
import type { AuthoredReference } from "../../internal/maintained-reference.js";
import type { AuthoredDataField } from "./livemap.data.maintained.js";

export type AuthoredExecutableField = Readonly<{ key: string; application: ExecutableApplication }>;

 /** Capture trusted Data source as canonical material and separate receiver declarations. */
export function parse_authored_data_library(source: string, profile?: "executable") {
  const fields: (AuthoredDataField & { fallback?: { value: OrderedProjectedValue } | { reference: AuthoredReference } })[] = [];
  const members: string[] = [];
  const applications: AuthoredExecutableField[] = [];
  const root = assemble_hson_source(tokenize_authored_data_library(source, (key, reference, fallback) => {
    fields.push({ key, reference, ...(fallback === undefined ? {} : {
      fallback: "tokens" in fallback ? { value: lower_executable_value(fallback).shape } : { reference: fallback },
    }) });
  }, name => members.push(name), profile === "executable" ? (key, tokens) => {
    applications.push({ key, application: lower_executable_application(tokens) });
  } : undefined), raw => {
    if (raw.length !== 0) throw new TypeError("Hson data cannot carry attributes or authored metadata.");
    return { attrs: {}, meta: {} };
  }, {}, undefined, false);
  return { value: canonical_hson_data_from_node(root), fields, members, applications };
}
