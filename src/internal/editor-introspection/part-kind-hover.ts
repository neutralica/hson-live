import { part_inferred_lexical_argument_kind, type PartSourceFacts } from "../hson-schema/part-source.js";
import { inferred_part_argument_name } from "../part-placeholder.js";
import { project_documents } from "./project-evidence.js";

/** Hover uses the same proven lexical identity as runtime diagnostics. */
export function inferred_part_argument_hover(facts: PartSourceFacts, file: string, offset: number) {
  for (const document of project_documents(facts, file)) for (const connector of document.connectors) {
    for (const attribute of connector.attributes) {
      const location = [attribute.nameLocation, attribute.valueLocation].find(range => range?.file === file
        && range.start <= offset && offset < range.end);
      const name = inferred_part_argument_name(attribute.name);
      const kind = part_inferred_lexical_argument_kind(document, attribute);
      const reference = attribute.lexicalReference;
      if (location === undefined || name === undefined || kind === undefined || reference === undefined) continue;
      return {location, text: `Outgoing ${name}: ${kind}\nEstablished by the ${kind} lexical binding ${reference.name}.\nKind alone does not establish presence.`};
    }
  }
  return undefined;
}
