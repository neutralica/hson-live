import { DocumentSequenceSchema, PageSchema } from "./producer.js";
import type { HsonDocument, HsonSchema } from "hson-live";

type DocumentSchemaGraph<S extends HsonSchema<unknown, "document">> =
  S extends HsonSchema<infer TGraph, "document"> ? TGraph : never;
declare const page: DocumentSchemaGraph<typeof PageSchema>;
const rootTag: "_hson_root" = page.$_tag;
void rootTag;

// @ts-expect-error structural nodes lack the generated Schema proof
const fabricated: DocumentSchemaGraph<typeof PageSchema> = { $_tag: "_hson_root", $_content: [] };
declare const other: HsonDocument<typeof DocumentSequenceSchema>;
// @ts-expect-error permissive declarations still have distinct evidence identities
const wrong: HsonDocument<typeof PageSchema> = other;
void fabricated; void wrong;
