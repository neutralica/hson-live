import { DocumentSequenceSchema, PageSchema } from "./producer.js";
import { Hson, hsonLiveMap, type HsonDocument } from "hson-live";

export const authored: HsonDocument<typeof PageSchema> = PageSchema.certify(Hson.document`<main <section "body"/>/>`);
export const sequence: HsonDocument<typeof DocumentSequenceSchema> =
  DocumentSequenceSchema.certify(Hson.document`<item/><item/>`);

const libraries = hsonLiveMap.fromLibraries({
  page: { document: "<main <section \"body\"/>>", schema: PageSchema },
  sequence: { document: "<item/><item/>", schema: DocumentSequenceSchema },
});
const pageMode: "document" = libraries.doc.must("page").mode;
void pageMode;
void libraries.doc.must("sequence").document.root();
