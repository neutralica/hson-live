import type { HsonNode } from "../src/core/types.js";
import { serialize_hson } from "../src/api/transform/serializers/serialize-hson.js";
import { hsonTransform } from "../src/api/transform/transform.facade.js";
import { hson } from "../src/hson.js";
import { Hson } from "../src/hson-authoring.js";
import type {
  HsonCanonical,
  TransformSerialize,
} from "../src/api/transform/transform.types.js";

type Equal<Left, Right> =
  (<Value>() => Value extends Left ? 1 : 2) extends
  (<Value>() => Value extends Right ? 1 : 2)
    ? true
    : false;
type Expect<Value extends true> = Value;

declare const node: HsonNode;
declare const arbitrary: string;
declare const dynamicSerializer: TransformSerialize;

const direct: HsonCanonical = serialize_hson(node);
const normalized: HsonCanonical = hsonTransform.fromHson(arbitrary).toHson().serialize();
const directlyTagged: HsonCanonical = Hson.canonical`<main/>`;
const taggedNumber: HsonCanonical = Hson.canonical`${42}`;
const taggedString: HsonCanonical = Hson.canonical`"${"42"}"`;
const taggedSource: HsonCanonical = Hson.canonical`${"<main/>"}`;
const dataIntoDocument = Hson.document`${Hson.data`"hello"`}`;
const documentIntoData = Hson.data`${Hson.document`"hello"`}`;
const quotedDocumentNumber = Hson.document`"${-0}"`;
const taggedBoolean: HsonCanonical = Hson.canonical`${true}`;
const taggedNull: HsonCanonical = Hson.canonical`${null}`;
const branded: HsonCanonical = normalized;
const repeated: HsonCanonical = hsonTransform.fromHson(branded).toHson().serialize();
const fluent: HsonCanonical = hsonTransform.fromNode(node).toHson().serialize();
const readable: HsonCanonical = hsonTransform.fromNode(node).toHson().serialize();
const compact: HsonCanonical = hsonTransform.fromNode(node).toHson().noBreak().serialize();
const portable: HsonCanonical = hsonTransform.fromNode(node).toHson().serialize();
// @ts-expect-error The redundant QUID serialization switch was retired.
hsonTransform.fromNode(node).toHson().noQuid();
// @ts-expect-error Portable serialization has no QUID option.
hsonTransform.fromNode(node).toHson().withOptions({ noQuid: true });
const html = hsonTransform.fromNode(node).toHtml().serialize();
const json = hsonTransform.fromNode(node).toJson().serialize();
const hsonHash: Promise<string> = hsonTransform.fromNode(node).toHson().sha256();
const htmlHash: Promise<string> = hsonTransform.fromNode(node).toHtml().sha256();
const jsonHash: Promise<string> = hsonTransform.fromNode(node).toJson().sha256();
const dynamicHash: Promise<string> = dynamicSerializer.sha256();

// @ts-expect-error Canonical graph terminals do not represent emitted bytes.
hsonTransform.fromNode(node).toNode().sha256();
const ordinary: string = direct;

// @ts-expect-error Ordinary calls are unsupported, including source arrays.
Hson(["<main/>"]);
// @ts-expect-error Template-like objects are not genuine tagged-template input.
Hson({ raw: ["<main/>"] });
// @ts-expect-error Ordinary source-string calls are unsupported.
Hson("<main/>");
// @ts-expect-error Ordinary source-string calls are unsupported.
Hson("37");
// @ts-expect-error Ordinary calls are unsupported.
Hson(42);
// @ts-expect-error Ordinary calls are unsupported.
Hson(true);
// @ts-expect-error Ordinary calls are unsupported.
Hson(null);
// @ts-expect-error Ordinary calls are unsupported.
Hson({});
// @ts-expect-error Tagged substitutions exclude undefined.
Hson.canonical`${undefined}`;
// @ts-expect-error Tagged substitutions exclude bigint.
Hson.canonical`${1n}`;
// @ts-expect-error Tagged substitutions exclude symbols.
Hson.canonical`${Symbol()}`;
// @ts-expect-error Tagged substitutions exclude objects.
Hson.canonical`${{}}`;
// @ts-expect-error Tagged substitutions exclude arrays.
Hson.canonical`${[]}`;
// @ts-expect-error Tagged substitutions exclude functions.
Hson.canonical`${() => {}}`;
// @ts-expect-error The Transform source-admission .string surface is removed.
hson.transform.string;
// @ts-expect-error The named Transform source-admission .string surface is removed.
hsonTransform.string;
// @ts-expect-error Hson finalizers serialize; they do not stringify.
hsonTransform.fromNode(node).toHson().string();

// @ts-expect-error Ordinary strings have no official-serializer provenance.
const invalid: HsonCanonical = arbitrary;
// @ts-expect-error HTML serialization does not carry Hson provenance.
const invalidHtml: HsonCanonical = html;
// @ts-expect-error JSON serialization does not carry Hson provenance.
const invalidJson: HsonCanonical = json;

function acceptsString(value: string): void {
  void value;
}

acceptsString(direct);
hsonTransform.fromHson(direct).toNode();
hsonTransform.fromHson(arbitrary).toNode();

type HsonCanonicalProducerReturnsExactlyHsonCanonical = Expect<
  Equal<typeof normalized, HsonCanonical>
>;
type CanonicalTagReturnsExactlyHsonCanonical = Expect<
  Equal<ReturnType<typeof Hson.canonical>, HsonCanonical>
>;
type CanonicalTagValuesArePrimitive = Expect<
  Equal<Parameters<typeof Hson.canonical>[1], string | number | boolean | null>
>;
type DataTagValuesArePrimitive = Expect<
  Equal<Parameters<typeof Hson.data>[1], string | number | boolean | null>
>;
type DocumentTagValuesAddOnlyUndefined = Expect<
  Equal<Parameters<typeof Hson.document>[1], string | number | boolean | null | undefined>
>;
// @ts-expect-error Public slots do not admit HsonNode objects.
Hson.canonical`${node}`;
// @ts-expect-error Public slots do not admit HsonNode arrays.
Hson.document`${[node]}`;
// @ts-expect-error Data has no undefined omission value.
Hson.data`${undefined}`;
// @ts-expect-error Schema interpolation requires a genuine HsonSchema handle.
Hson.schema`${"1"}`;

type NoUnsafeHsonCast = Expect<
  Equal<"asHsonCanonical" extends keyof typeof hson ? true : false, false>
>;
type NoUnsafeHsonBrandHelper = Expect<
  Equal<"brandHson" extends keyof typeof hson ? true : false, false>
>;
type NoUnsafeHsonCanonicalHelper = Expect<
  Equal<"unsafeHsonCanonical" extends keyof typeof hson ? true : false, false>
>;

type HtmlRemainsString = Expect<Equal<typeof html, string>>;
type JsonRemainsString = Expect<Equal<typeof json, string>>;
type DynamicRemainsString = Expect<
  Equal<ReturnType<typeof dynamicSerializer.serialize>, string>
>;
type ParserInputRemainsString = Expect<
  Equal<Parameters<typeof hsonTransform.fromHson>[0], string>
>;

void fluent;
void repeated;
void directlyTagged;
void taggedNumber;
void taggedString;
void taggedSource;
void dataIntoDocument;
void documentIntoData;
void quotedDocumentNumber;
void taggedBoolean;
void taggedNull;
void readable;
void compact;
void portable;
void invalidHtml;
void invalidJson;
void ordinary;
void hsonHash;
void htmlHash;
void jsonHash;
void dynamicHash;
