// schema.ts — user comment, deliberately spaced

import { Hson, type HsonSchema } from "hson-live";
import { untouched } from "@support/config.js";


// spacing deliberately retained
export const slideSchema = Hson.schema`
<hson:schema:document any>
`;
export const twinSchema = Hson.schema`
<hson:schema:document any>
`;

export const RecordSchema = Hson.schema`
<hson:schema:data <
  root <
    'name' <string>
    'nickname' optional <string>
    'age' <number int min=0>
    'status' "ready"
    'choice' <oneof ["left", "right"]>
    'flags' <array unique <boolean>>
    'pair' <tuple [<string>, <number>]>
  >
>>
`;

export const TreeSchema = Hson.schema`
<hson:schema:data <def:Tree <'value' <string> 'children' <array ^{Tree}>> root ^{Tree}>>
`;

export const PageSchema = Hson.schema`
<hson:schema:document any>
`;

export const CompletedPageSchema = Hson.schema`
<hson:schema:document any>
`;

// These have no value-level refinement classes; only Schema identity distinguishes them.
export const PlainA = Hson.schema`<hson:schema:data <root <any>>>`;
export const PlainB = Hson.schema`<hson:schema:data <root <any>>>`;

export const annotatedSchema: HsonSchema = Hson.schema`<hson:schema:data <root <any>>>`;
const unrelated: "leave me alone" = untouched;
// Deliberately collide with the legacy generator's preferred local import names.
const __HsonSchema = 1;
const __slideSchemaEvidence = 2;
void unrelated; void __HsonSchema; void __slideSchemaEvidence;
throw new Error("Schema generation must never execute this authored module.");
