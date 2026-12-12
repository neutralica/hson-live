const { Hson } = await import(new URL("../../dist/index.js", import.meta.url).href);

const document = '<html <head/> <body <main/> <aside "static"/>/>/>';

export default {
  page: { access: "shared", document, schema: Hson.schema.fromHson(
    '<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">,<tag "body" content <sequence [<tag "main">,<tag "aside" content "string">]>>]>>',
  ) },
  unrelated: { access: "shared", document, schema: Hson.schema.fromHson(
    '<schema "hson:schema" type "document" tag "html">',
  ) },
  builtin: { access: "shared", document },
  state: { json: 0 },
};
