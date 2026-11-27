import { Hson, hsonLiveMap } from "hson-live";
// @ts-expect-error JsonFromSchema is the sole public Schema value projection.
import type { HsonSchemaValue } from "hson-live";
import type {
  HsonAuthored, HsonCanonical, HsonData, HsonDataValue, HsonDocument, HsonSchemaData, HsonFromSchema, JsonFromSchema,
  LiveMapDocumentLibrary, LiveMapDataLibrary, LiveMapStagedWriter, Locus,
  HsonSchema,
} from "hson-live";
import { SameShapeOneSchema, SameShapeTwoSchema, UserSchema } from "./fixtures/hson-schema-mvp/out/producer.js";
import { PageSchema } from "./fixtures/hson-schema-document/out/internal-document.js";

declare const canonical: HsonCanonical;
declare const unproved: HsonDataValue;
declare const document: HsonDocument;
declare const proved: HsonDataValue<typeof UserSchema>;
declare const schemaData: HsonSchemaData;
declare const firstProof: HsonDataValue<typeof SameShapeOneSchema>;
const documentSchemaMode: HsonSchema<unknown, "document"> = PageSchema;
void documentSchemaMode;
declare const documentValueProjection: DocumentSchemaGraph<typeof PageSchema>;
void documentValueProjection;

const dataCanonical: HsonCanonical = unproved.toHson();
const documentCanonical: HsonCanonical = document;
const proofBase: HsonDataValue = proved;
const schemaBase: HsonData = schemaData;
const schemaCanonical: HsonCanonical = schemaData;
const portable: HsonSchemaData = UserSchema.toHson();
declare const projected: JsonFromSchema<typeof SameShapeOneSchema>;
const sameShapedName: string = projected.name;
const crossProjected: JsonFromSchema<typeof SameShapeTwoSchema> = projected;
void dataCanonical; void documentCanonical; void proofBase; void schemaBase;
void schemaCanonical; void portable; void projected; void sameShapedName; void crossProjected;

// @ts-expect-error Context neutral Hson has no data classification.
const neutralAsData: HsonData = canonical;
// @ts-expect-error Data and document classifications differ.
const dataAsDocument: HsonDocument = unproved;
// @ts-expect-error Document and data classifications differ.
const documentAsData: HsonData = document;
// @ts-expect-error Unproved data cannot impersonate one Schema certificate.
const unprovedAsProved: HsonDataValue<typeof UserSchema> = unproved;
// @ts-expect-error Identically shaped Schemas retain separate identities.
const crossIdentity: HsonDataValue<typeof SameShapeTwoSchema> = firstProof;
// @ts-expect-error Arbitrary data does not define a validated Schema.
const dataAsSchema: HsonSchemaData = unproved;
// @ts-expect-error A document Schema cannot parameterize HsonData.
type WrongDataMode = HsonData<typeof PageSchema>;
// @ts-expect-error A data Schema cannot parameterize HsonDocument.
type WrongDocumentMode = HsonDocument<typeof UserSchema>;
// @ts-expect-error String operations drop semantic proof.
const sliced: HsonData = unproved.toHson().slice(0, 2);
// @ts-expect-error String concatenation drops semantic proof.
const appended: HsonDataValue = unproved.toHson() + "x";
// @ts-expect-error A document Schema rejects data candidates statically.
PageSchema.certify(unproved);
// Data receivers treat every string literally; certification still validates the Schema.
UserSchema.certify(document);
// @ts-expect-error The Schema namespace, not Hson itself, owns certification.
Hson.certify(UserSchema, canonical);
const serialized: HsonData = unproved.toHson();
void serialized;

void neutralAsData; void dataAsDocument; void documentAsData; void unprovedAsProved;
void crossIdentity; void dataAsSchema; void sliced; void appended;

const dataMap = hsonLiveMap.fromLibraries({ state: { hson: Hson.data`<name "Ada">`, schema: SameShapeOneSchema } });
const governedData: LiveMapDataLibrary<JsonFromSchema<typeof SameShapeOneSchema>, "state", typeof SameShapeOneSchema> = dataMap.data.must("state");
const documentMap = hsonLiveMap.fromLibraries({ page: { document: Hson.document`<main id="hero" <header/> <section "body"/>/>`, schema: PageSchema } });
const governedDocument: LiveMapDocumentLibrary<DocumentSchemaGraph<typeof PageSchema>> = documentMap.doc.must("page");
// @ts-expect-error A document Schema cannot govern a data map.
dataMap.data.must("state").schema.use(PageSchema);
// @ts-expect-error A data Schema cannot govern a document map.
documentMap.doc.must("page").schema.use(SameShapeOneSchema);
// @ts-expect-error Governing Schema handles retain declaration identity.
const wrongDataEvidence: LiveMapDataLibrary<JsonFromSchema<typeof SameShapeTwoSchema>, "state", typeof SameShapeTwoSchema> = governedData;
void governedDocument; void wrongDataEvidence;

type DocumentSchemaGraph<S extends import("hson-live").HsonSchema<unknown, "document">> = S extends import("hson-live").HsonSchema<infer TGraph, "document"> ? TGraph : never;

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Assert<T extends true> = T;
type DeckHson = HsonFromSchema<typeof UserSchema>;
type DeckJson = JsonFromSchema<typeof UserSchema>;
type DataRepresentation = Assert<Equal<DeckHson, HsonData<typeof UserSchema>>>;
type DocumentRepresentation = Assert<Equal<HsonFromSchema<typeof PageSchema>, HsonDocument<typeof PageSchema>>>;
declare const deckJson: DeckJson;
const deckHson: DeckHson = proved.toHson();
// @ts-expect-error A document Schema is not a JSON value Schema.
type PageJson = JsonFromSchema<typeof PageSchema>;
// @ts-expect-error Hson proof text is not a JSON value.
const jsonFromHson: DeckJson = deckHson;
// @ts-expect-error JSON values are not Hson proof text.
const hsonFromJson: DeckHson = deckJson;
// @ts-expect-error Document graph evidence is not Hson source.
const graphFromHson: DocumentSchemaGraph<typeof PageSchema> = Hson.document`<main/>`;
void jsonFromHson; void hsonFromJson; void graphFromHson;

// Document evidence also remains available through staged and Governor inference.
declare const documentWriter: LiveMapStagedWriter<typeof documentMap, void>;
documentWriter.doc.must("page").at([0, 0]).replace("new body");
// @ts-expect-error The document's main element has only one section child.
documentWriter.doc.must("page").at([1]);
// @ts-expect-error A text location does not expose element attributes.
documentWriter.doc.must("page").at([0, 0]).attrs;
// @ts-expect-error A text location accepts text, not a graph node.
documentWriter.doc.must("page").at([0, 0]).replace(documentMap.doc.must("page").root());
declare const documentLocus: Locus<typeof documentMap>;
const governorSchema: typeof PageSchema = documentLocus.doc.must("page").schema.get();
void governorSchema;

// Undefined is an input only for document structural slots; outputs remain total.
declare const optionalDocument: HsonAuthored | undefined;
const omittedDocument: HsonAuthored = Hson.document`<main ${optionalDocument}/>`;
// @ts-expect-error An authored document never inherits the canonical brand.
const omittedCanonical: HsonCanonical = omittedDocument;
type DocumentTagOutput = Assert<Equal<ReturnType<typeof Hson.document>, HsonAuthored>>;
// @ts-expect-error Data omission is not defined.
// @hson-expect-error HSON_INTERPOLATION_DATA_STATIC_TYPE
Hson.data`<value ${undefined}>`;
// @ts-expect-error Generic canonical substitution still excludes undefined.
// @hson-expect-error HSON_INTERPOLATION_CANONICAL_STATIC_TYPE
Hson.canonical`${undefined}`;
void omittedCanonical;

import type { HsonAuthored as NarrowAuthored } from "hson-live/hson";
type AuthoredExports = Assert<Equal<HsonAuthored, NarrowAuthored>>;
