import { writeFile } from "node:fs/promises";
import { Hson } from "../../src/index.ts";
import { schemaOffer } from "../../src/api/locus/closed/schema-authority.js";

const definition = '<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">,<tag "body" content <sequence [<tag "main">,<tag "aside" content "string">]>>]>>';
const { pin } = schemaOffer(Hson.schema.fromHson(definition));
await writeFile(process.argv[2], JSON.stringify([{ document: "page", ...pin }], null, 2) + "\n");
