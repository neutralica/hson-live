import { Hson } from "../../dist/index.js";
import definitions from "../hson-p14-m8a/definitions.mjs";

const fields = Array.from({ length: 35_000 }, (_, index) =>
  `data-p${index} <optional <string <prefix "ok">>>`).join(" ");

export default {
  ...definitions,
  oversized: {
    access: "shared",
    document: "<html <head/> <body/>/>",
    schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" attrs <props <${fields}>>>`),
  },
};
