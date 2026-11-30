
# Transform API

## Package and environment boundaries

The canonical Transform facade is `hsonTransform` from `hson-live/transform`.
It is DOM-free, accepts strings for HTML ingress, and is also exposed as
`hson.transform` by the browser umbrella:

```ts
import { hsonTransform } from "hson-live/transform";

hsonTransform.fromUntrustedHtml(htmlString);
hsonTransform.fromTrustedHtml(htmlString);
hsonTransform.fromJson(input);
hsonTransform.fromJsonValue(value);
hsonTransform.fromHson(source);
hsonTransform.fromBinary(bytes, limits);
hsonTransform.fromNode(node);
```

The root `hson` facade adds browser `Element` overloads to its HTML shortcuts:

```ts
import { hson } from "hson-live";

hson.fromUntrustedHtml(stringOrElement) // sanitized HTML
hson.fromTrustedHtml(stringOrElement)   // unsanitized trusted HTML
hson.fromBinary(bytes, limits)
hson.fromJson(input)
hson.fromJsonValue(value)
hson.fromHson(input)
hson.fromNode(node)
```

The narrow and umbrella facades share the structural Hson, JSON, node, binary,
and output-chain implementations. Browser-only DOM query helpers on internal
source constructors are not package entrypoints.

`hson.transform` exposes synchronous numeric admission through `calc`.

```ts
hson.transform.calc(number): HsonNumber
hson.transform.calc(() => number): HsonNumber
```

The same numeric operation is exported as `hsonCalc`. Runtime authored-Hson text is admitted by `fromHson`.

External-format constructors parse and lower their source format. Direct node
and Binary ingress qualify an exact complete portable graph without repair.
Every generic source privately owns stable graph state; `toNode()` returns an
independent mutable copy, and all terminals observe that same source version.

Hson source parsing and data admission currently share a resource bound of 256: the root
value has depth zero, and every object member or array item adds one. Values at
depth 256 reject before publication; admitted data closes through serialization,
`fromHson`, and materialization within the same bound. This is an implementation
capacity safeguard, not canonical graph grammar. Direct node capture and role
verification are iterative and impose no semantic depth cutoff; individual
transports retain their existing capacity limits.

## Hson authoring and semantic strings

`Hson` is a frozen namespace with four member tags. Canonical returns canonical text; Data returns an immutable authenticated `HsonDataValue`; Document returns authored `HsonAuthored` source for governed admission, including authored QUAD declarations. Schema returns an immutable Schema object. Authored source is not itself canonical Document proof or runtime identity authority.

```ts
import { Hson, type HsonAuthored, type HsonCanonical, type HsonDataValue, type HsonDocument } from "hson-live/hson";

const canonical: HsonCanonical = Hson.canonical`<main/>`;
const data: HsonDataValue = Hson.data`<count -0>`;
const authored: HsonAuthored = Hson.document`<main/><aside/>`;
const document: HsonDocument = Hson.document.fromHson(Hson.canonical`<main/><aside/>`);
const schema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
```

`Hson.canonical` leaves data/document classification open. `Hson.data` parses in data context; `Hson.document` parses nonempty authored document source and retains declarations/connectors for later governed admission. `Hson.document.fromHson` and `.fromNode` qualify canonical `HsonDocument` values separately. All returned text values are primitive strings; ordinary string operations return plain `string` and lose their brands. Bare `Hson\`...\`` is not supported.

Canonical, Data, and Document use one syntax-driven interpolation engine. Unquoted `${value}` independently admits Hson structure/value: a runtime string is complete Hson source, while finite numbers, booleans, and null supply typed primitive nodes. Canonical retains generic roots; Data and Document apply their contextual admission rules. A string's TypeScript brand does not change its meaning. Empty or trivia-only unquoted source rejects.

A whole quoted slot `"${value}"` constructs string content directly. Strings preserve their exact contents; finite numbers, booleans, and null use their canonical Hson textual spelling, including `-0` → `"-0"`. Hson-looking quoted text stays text. Quoted strings and attribute values also support static prefixes/suffixes and multiple scalar slots, such as `href="/slides/${2}"`. Inserted values remain decoded string data and cannot escape into markup or Hson syntax. Quoted undefined and structural values reject.

Interpolation boundaries are semantic boundaries and never fuse into surrounding lexical tokens. `${1}${2}`, `${1}e${2}`, and `${1}.${2}` reject rather than manufacturing numeric tokens; `«${1}, ${2}»` contains two values. Grammar-valid adjacent element/string nodes remain valid. Deliberate source synthesis is available through ordinary JavaScript first: `` const source = `${1}e${2}` `` produces one source candidate `"1e2"`, which `` Hson.canonical`${source}` `` parses as numeric `100`. Schema tags remain substitution-free so generated proof can be checked statically.

### Data

`HsonDataValue` is the nominal, immutable Data representation. It retains exact member order, signed zero, nested values, and valid names such as `__proto__`. `HsonData` remains the serialized canonical text returned by `.toHson()` and explicit Library `.hson()` reads.

```ts
const ordinary = Hson.data.from({ enabled: true });
const literal = Hson.data.from("42"); // string Data
const parsed = Hson.data.fromSource("42"); // numeric Data; JSON or Hson source
const authored = Hson.data`<'10' -0 '2' 2 __proto__ true>`;
const entries = authored.entries(); // ordered [name, HsonDataValue] pairs
const view = authored.materialize(); // fresh detached ordinary JS
const text = authored.toHson(); // HsonData
const readBack = Hson.data.fromSource(text);
console.log(authored.equals(readBack)); // true
```

`Hson.data.from` authenticates existing carriers before ordinary-object capture and retains a genuine carrier by identity. Ordinary JavaScript strings are literal Data in Libraries, setters, Parts `.write()`, Data Schema `.certify()`, actions, Echo, and interaction descriptors. Serialized source requires `Hson.data.fromSource(source)`, which uses bilingual JSON/Hson admission. Nested strings remain literal. Carriers embedded within ordinary records are rejected; explicitly materialize them when constructing an ordinary record.

Admission reads own data descriptors and rejects accessors, cycles, unsupported values, sparse arrays, reserved Data names, and identity claims. `.materialize()` is a convenience view whose integer-like keys follow JavaScript enumeration rules; `.entries()` and `.toHson()` preserve exact semantic order. Template interpolation retains its primitive grammar: serialize a carrier with `.toHson()` before using it in a source slot. Document admission remains source-oriented.

### Authored source and canonical Document

`HsonAuthored` retains authored `@:name` declarations and `<hson-part>` invocations
for Document Library admission. A Library realizes them into canonical state and
separate namespace/occurrence evidence. `Hson.document.toNode` expects a canonical
`HsonDocument`; it is not an authored-namespace reconstruction API. Canonical
Transform parsing and standalone LiveTree construction do not establish QUAD
namespaces. See the [Part contract](../contracts/styled-part-composition.md).

`HsonDocument` is a normalized primitive string for an exact notation-closed document. Document `fromHson` admission accepts presentation-equivalent valid Hson and returns normalized output without a source-byte equality gate. It supports text-only, single-root, and multi-root documents, each containing at least one item. `Hson.document.fromNode` admits only graphs that survive exact serialization and reparsing. Document admission also requires `<style/>` or one nonempty style string leaf, and permits `<script>` only with `src` and no content. Governed Document Libraries additionally require complete pages; see [authored completion and exact restoration](../livemap/api-livemap.md#complete-governed-documents).

```ts
const document = Hson.document.fromHson(Hson.canonical`<main/><aside/>`);
const detachedRoot = Hson.document.toNode(document);
const roundTrip = Hson.document.fromHson(document);
console.log(roundTrip === document); // true
```

`toNode` returns a detached mutable graph. Empty source rejects; the source `'""'` admits one actual empty top-level STR text item. Internal graph utilities may represent zero-item roots, but those roots cannot be admitted as governed Document Libraries or converted to public Hson text. Canonical bytes give exact equality within the document mode. A document Schema can certify a nonempty value separately from document admission. Schema graph validation may accept an internal `ROOT[]`; textual certification of `""` rejects because it cannot return a public document value.

### Schema definitions

`Hson.schema` returns a frozen nominal object that compiles a valid Schema. `schema.toHson()` returns `HsonSchemaData`, a primitive `HsonData` known to define a valid Schema. `Hson.schema.fromHson(schema.toHson())` validates and reconstructs an operational Schema object. Dynamic certification belongs to `schema.certify(candidate)`; a Data Schema returns `HsonDataValue<typeof Schema>` with Schema-specific proof; a Document Schema returns `HsonDocument<typeof Schema>`. Hosted transport compares deterministic identities of fully validated ordered Schema definitions. Exact source bytes remain provenance, while whitespace, quoting, escaping, and accepted syntax presentation do not change the runtime contract.

Runtime text containing arbitrary authored Hson is a separate operation:

```ts
import { hsonTransform } from "hson-live/transform";

const source: string = getTextAtRuntime();
const canonical: HsonCanonical = hsonTransform
  .fromHson(source)
  .toHson()
  .serialize();
```

Use `.toNode()` when validation is needed without serialized output. `fromHson`
truthfully owns runtime source admission. Unquoted `` Hson.canonical`${source}` ``
also parses that source independently; `Hson.document` and `Hson.data` narrow
the admitted candidate to their receiving domains. Use quoted interpolation
to construct string data.

Only unquoted document structural slots admit `undefined`, which contributes zero nodes directly. The completed document still requires at least one item: `<main ${undefined}/>` succeeds, while `${undefined}` alone throws. An unquoted `""` candidate rejects as empty source; quoted `"${""}"` inserts one empty STR. Quoted `undefined` rejects, and data/canonical interpolation does not gain omission semantics.

Hson string values use double quotes. Single quotes delimit authored Hson names;
they are not an alternate string-value spelling. JavaScript double quotes,
single quotes delimit authored names rather than string values.

---

## Numeric admission

`hson.transform.calc(value)` and the equivalent named export `hsonCalc(value)`
admit either an already-computed number or one synchronous calculation. Both
paths require a primitive finite number, perform no coercion, preserve negative
zero, and return `HsonNumber`:

```ts
import { hson } from "hson-live";
import { hsonCalc, type HsonNumber } from "hson-live/number";

const count: HsonNumber = hsonCalc(42);
const negativeZero: HsonNumber = hson.transform.calc(-0);
const total: HsonNumber = hsonCalc(() => 6 * 7);
```

`HsonNumber` is compile-time proof of completed universal numeric admission. At runtime it is an ordinary JavaScript number with no wrapper or brand metadata. It does not prove mathematical correctness, integer status, positivity, or a schema-specific range. Serialization and transport carry an ordinary number and erase the proof; decoded data must pass through numeric admission again.

The callback form executes exactly once with no arguments. Callback failures
propagate unchanged. A Promise result is not awaited and is rejected as a
non-number. `calc` validates the result; it does not claim mathematical or
schema-specific correctness.

Use `hson-live/number` when dependency weight matters. That entrypoint reaches only the numeric leaf implementation and portable structured-error support; it does not import the full `hson` or Transform facades. The root and Transform barrels also re-export the same function objects for namespace and established entrypoint parity.

---

## HsonNodes - the Intermediate Model

Hson's parsers and construction APIs produce `HsonNode`, the internal graph type. Author application content through those APIs. The shape below describes their storage. Use `fromNode()` when an existing graph qualifies as an exact portable complete value.

```ts
type HsonNode = {
  $_tag: string;
  $_content: (HsonNode | Primitive)[];
  $_attrs?: HsonAttrs;
  $_meta?: HsonMeta;
};
```

## Step 1: Source Constructor

### `hson.fromUntrustedHtml(input: string | Element)`

Parses external HTML through the safe HTML path.

- Applies source-aware duplicate/reserved-name checks, sanitizes unsafe markup   behavior with DOMPurify, then performs canonical node conversion.
- Accepts a string or an existing `Element`.
- A supplied `Element` is the source root. The canonical graph includes that   element itself, its attributes and metadata, and its descendants.
- Syntactic `hson:*` candidates remain observable after sanitization and are   admitted or rejected by the same metadata registry used for trusted input.
- Serialized `hson:quid` is rejected as runtime-local identity metadata. Unknown or malformed metadata also rejects rather than disappearing.
- `data-*` remains application-owned and is never reinterpreted as Hson   metadata.
- External SVG markup is rejected on this safe path.

This is the default choice for user-authored or third-party HTML. A receiving runtime establishes its own generated identity when needed.

### `hson.fromTrustedHtml(input: string | Element)`

Parses trusted raw HTML. Use only for developer-authored or otherwise trusted markup.

- Accepts a string or an existing `Element`.

- No sanitization is applied.
- A supplied `Element` is the source root, not an `innerHTML` snapshot.
- SVG markup is allowed on this path.

Normalization is lossy: duplicate attributes may be collapsed, HTML casing normalized, and original quote symbols, whitespace, and lexical spelling cannot be recovered. Trusted Elements are parsed directly. String and Element inputs that represent the same element normalize to canonically equal graphs.

For raw HTML strings, ordinary attribute names compare case-insensitively for duplicate detection; the last ordinary value wins. Duplicate `hson:*` metadata declarations reject.

Repeated `class` declarations merge unique tokens in the order encountered. Canonical-valid colonized ordinary names are carried reversibly through the XML-backed browser parser and admitted under their original semantic name. Invalid names and authored private parser-transit names reject.

HTML sources keep source-owned ROOT visible through independent `toNode()`
copies. Both parsers construct OBJ relationships for scalar object members;
complete OBJ scalar source carriers lower to STR/VAL without collapsing nested
member relationships. Generic standalone SVG sources own `ROOT[ELEM[svg…]]`,
including `ROOT[ELEM[svg[]]]` for `<svg/>`. The lower-level SVG converter and
LiveTree branch consumers retain their branch contract. These source conventions
do not make ROOT, bare branches or complete scalar carriers valid raw
`fromNode()` inputs.

Standalone SVG selection considers the entire parsed source. SVG with sibling
elements or surrounding text uses the full HTML source path, which preserves
content order and inspects every admitted sibling. The generic adapter qualifies
the complete semantic child before publication; ROOT ownership remains separate.
Failed standalone SVG XML parsing rejects before conversion. Array-item scalar
OBJ carriers reject instead of being unwrapped into complete data values.

### `hson.fromJson(input: string | JsonValue)`

Parses JSON data into Hson nodes.

- Reads top-level JavaScript strings as serialized JSON source. Other inputs go through native JSON value admission.
- Source-owned ROOT contains a complete value: explicit scalar `_hson_root` payloads use STR/VAL directly, and complete singleton `_hson_elem` text scaffolds lower to STR. Named element text constructs its nested ELEM relationship directly; empty and adjacent text in larger ordered content remains distinct.
- `fromTrustedHtml("<p>x</p>").toJson().value()` returns `{"_hson_elem":[{"p":{"_hson_elem":["x"]}}]}`. Bare HTML text `x` and the JSON string `"x"` both serialize to JSON `"x"`. The element-content envelope has no application siblings or metadata. Transform currently accepts some prohibited siblings on this envelope. [Structural JSON examples and field placement](../hson-json.md#html-structure-represented-in-json)
- Does not sanitize.
- Detaches caller-owned records and arrays before normalization. Parsing never   mutates the supplied value or retains mutable aliases into canonical graph   state.
- An explicit `_hson_root` source can supply an empty `$_meta` record, which lowers to absence. Populated or malformed ROOT metadata rejects. An empty runtime `_hson_root` remains a separate runtime-carrier exception outside direct Hson-text serialization.
- JSON string ingress preserves textual property sequence, including   integer-index property names, before constructing canonical `_hson_obj`   content.
- JSON string ingress rejects duplicate decoded property names with   `HSON_JSON_DUPLICATE_PROPERTY` before an earlier declaration can be   overwritten. Primary and first-declaration source evidence remain   structured.
- Already-parsed JavaScript objects admit the enumeration order the supplied   runtime value exposes. They cannot recover textual order or overwritten   duplicate declarations discarded before this API received the value.

### `hsonTransform.fromJsonValue(value: JsonValue)`

Admits a native JavaScript JSON value. A string is always taken literally, including an empty string or one that looks like serialized JSON. The root shortcut is `hson.fromJsonValue(value)`. This method shares the native-value validation, detachment, and structural JSON handling used by `fromJson`.

```ts
const json = hsonTransform.fromJsonValue("42").toJson();

hsonTransform.fromJsonValue(json.value()); // string "42"
hsonTransform.fromJson(json.serialize()); // string "42"
hsonTransform.fromJson("42"); // number 42
```

Use the serialized round trip when textual object-member order matters. Native objects follow JavaScript's enumeration order, which sorts integer-index keys.

### `hson.fromHson(input: string)`

```ts
const source = `
<
  unquotedName ""
  'ordinary quoted name' "value"
>
`;

const node = hson.fromHson(source).toNode();
```

Parses Hson text into HsonNodes.

- Does not sanitize.
- `.toNode()` returns exactly its one semantic child and never returns   `_hson_root`. Meaningful `_hson_elem`, `_hson_obj`, `_hson_arr`, `_hson_str`,   and `_hson_val` nodes remain intact.
- Bare quoted strings, finite numbers, booleans, and `null` are valid Hson values.
- Hson serializes numeric values unquoted and use JSON number syntax and admit only finite   JavaScript numbers: a leading plus is forbidden, while an exponent plus is allowed (for example, `1e+3`).
### `hson.fromNode(node: HsonNode)`

Captures own enumerable data descriptors, validates storage and contextual
relationships, and owns an exact private snapshot. Rejection is eager, with
`operation: fromNode`, `stage: source-admission`, and a graph storage path.

- Does not sanitize.
- Complete values are STR, VAL, canonical OBJ/ARR, and nonempty ELEM ordered
  content except a sole STR. Bare named branches, II, ROOT, complete OBJ/scalar
  and ELEM/STR carriers reject. Nested scalar relationships remain intact.
- Empty attrs/meta, unknown own fields or symbols, accessors, hidden semantic
  storage, sparse or decorated content arrays, cycles, misordered II indexes,
  and typed ordinary attributes reject without normalization. Plain and
  null-prototype records are supported; descriptor writable/configurable flags
  are nonsemantic. Ordinary attribute values must be strings; style storage
  retains its separate existing forms.
- Public graph admission rejects generated runtime QUID metadata with
  `PORTABLE_RUNTIME_QUID_FORBIDDEN`, including metadata in nested nodes.
- A qualifying QUID-free caller graph or returned copy can separately acquire
  identity through an authorized runtime owner. That mutation cannot affect
  the portable Transform snapshot.
- Proxy reflection can execute traps. Admission guarantees a validated private
  graph from observed descriptors, not an atomic view of an adversarial target.
- Mutable `toNode()` copies use null-prototype semantic records to exclude
  inherited storage; no inherited semantic getter is read during copying.

### `hson.fromBinary(input: Uint8Array, options?)`

Decodes canonical Binary Hson into the common Transform output chain. The
narrow spelling is `hsonTransform.fromBinary(...)`; the root `hson` facade is an
equivalent shortcut.

Only `Uint8Array` is accepted. Node `Buffer` works because it is a
`Uint8Array` subclass. Optional limits are positive safe integers:

```ts
type BinaryDecodeOptions = Readonly<{
  maxBytes?: number;      // default 1,048,576
  maxGraphDepth?: number; // default 256
  maxGraphNodes?: number; // default 100,000
}>;
```

The decoder rejects a wrong marker, truncation, trailing bytes, unknown
discriminators, non-finite numbers, malformed nodes, duplicate or unsorted
attribute/metadata keys, exceeded limits, and any accepted graph whose
re-encoded bytes differ from the input. Binary Hson has no numeric version
field or compatibility fallback. Serialized generated QUID metadata rejects
with `PORTABLE_RUNTIME_QUID_FORBIDDEN`.

---

## Step 2: Output Constructor

All transform source constructors return a common surface:

```ts
.toHtml()           // returns an HTML string
.toJson()           // returns a JSON object or string
.toHson()           // returns an Hson string
.toBinary()         // returns canonical Binary Hson bytes
.toNode()           // returns an independent exact graph copy
```

`toNode()` returns a separate copy of the privately owned source graph. During
the staged producer migration, this may retain a source-owned ROOT or branch
shape that does not qualify as a complete raw `fromNode()` input. LiveTree
`node` and `hostRootNode()` instead return fresh detached, deeply frozen
`ReadonlyHsonNode` observations of actual runtime state. Internal runtime
ownership handoffs use registered subjects rather than these observations; their generated
QUID metadata cannot be passed to public portable admission, even after JSON
stringification and parsing. A generic Transform snapshot does not acquire
identity when another runtime owner later mutates the original input.

HTML trust is selected when HTML enters Transform. Use `fromTrustedHtml` only
for trusted input and `fromUntrustedHtml` for external or user-authored input;
there is no universal post-output sanitizer operation.

### `.toHtml()`

Selects Hson transport HTML output. String leaves use HTML text with reserved
`hson-text` comments when exact boundaries or code units need them.
Every nonempty RAWTEXT body uses a reserved `hson-raw` lexical token.
Structural/type carriers `_hson_obj`, `_hson_arr`,
`_hson_ii`, and `_hson_val` remain where needed. `_hson_str` and `_hson_elem`
are never serialized as HTML elements. This is not the internal SSR continuation
renderer.

- `serialize()` returns an HTML string.
- No in-memory HTML parse terminal is exposed.

### `.toJson()`

Selects JSON output.

- `serialize()` returns JSON text preserving canonical graph member order and signed zero
- `value()` returns an in-memory `JsonValue` directly

Use `toJson()` for conventional JSON data or structural JSON interchange.
`toNode()` returns a detached copy of the graph with reserved `$_` storage
fields and, where applicable, source-owned ROOT or runtime metadata.

### `.toHson()`

Selects Hson output.

- `serialize()` returns `HsonCanonical`, a primitive Hson string.
- Use the source constructor's `.toNode()` terminal for the canonical graph.
- Hson text is produced lazily by `serialize()`, after Hson options have been   accumulated. The source graph is not cloned or mutated.
- Hson output omits literal structural VSN names, raw metadata containers,
  array-index metadata and generated QUID metadata. Structural closure is tested
  on the supported domain; style notation closure remains unresolved in the
  deferred ledger. Exact runtime comparison can distinguish QUID metadata.
  Object-member metadata is outside this domain and rejects.
- For QUID-free admitted nodes, direct `serialize_hson(node)` and
  `hson.fromNode(node).toHson().serialize()` use the same canonical serializer.
  `noBreak` changes presentation only: readable strings containing LF use physical formatted multiline syntax, while compact output uses escaped newlines. Attributes remain escaped on one line. Both outputs preserve exact decoded values.
- Canonical names use the established preferred bare grammar where possible.   Names requiring quoting use apostrophe delimiters, escape apostrophes as   `\'`, and treat backticks as ordinary data. Canonical Hson never emits a   backtick-delimited name.
- Direct or fluent Hson serialization of any caller-supplied `_hson_root` rejects before layout options. Parser-owned JSON/HTML roots and the Hson parser root are explicitly detached by their source pipeline first.
- `fromNode()` rejects redundant complete scalar carriers instead of collapsing
  them. Object-member relationships and nested element text remain intact.
  Generic Hson egress qualifies a complete value after established source-owner
  extraction; explicit owned Document/runtime serializers remain separate.

### `.toBinary()`

Selects the canonical portable binary representation of the detached Hson graph:

```ts
const binary = hsonTransform.fromHson(`<note "hello"/>`).toBinary();
const bytes: Uint8Array = binary.serialize();
const digest: string = await binary.sha256();
```

`serialize()` returns a fresh `Uint8Array` copy each time. The bytes are
deterministic for the admitted graph: the codec uses fixed discriminators and
widths, preserves graph/content order and UTF-16 code units, sorts
attribute/metadata record keys by code unit, and writes finite numbers as
big-endian binary64. It is a graph transport, not the UTF-8 bytes of serialized
Hson, JSON, or HTML. A `_hson_root` carrier is not a detached Binary Hson value
and rejects. Generated QUID metadata is omitted; other admitted metadata keeps
its binary representation.

Binary uses the same private source snapshot and complete portable domain as
generic Hson. No original-input bypass exists. Decode validates raw wire shape
and complete-value qualification; present-empty metadata is not removed.
Source-owned ROOT shapes remain inspectable through copied `toNode()` results,
with JSON/HTML owner extraction at egress. JSON constructs its complete child
before snapshot capture; ROOT retention expresses source ownership.

### `HsonCanonical`

`HsonCanonical` is a TypeScript-only branded primitive string returned by official Hson serialization APIs. Import it as a type from `hson-live/hson` or `hson-live/transform`.

It is assignable to `string`, but an arbitrary `string` is not assignable to `HsonCanonical`. The brand records compile-time producer provenance only: it adds no runtime marker, wrapper, prefix, property, or other change to the serialized text. It is not a security, trust, validation-token, sanitization, authentication, or cryptographic guarantee.

Transport and persistence boundaries such as HTTP, WebSocket, JSON, storage, environment variables, process boundaries, and third-party APIs typed as plain strings normally erase the brand. Receivers accept transported Hson text as an ordinary `string` and parse it normally. Parsing arbitrary text produces canonical `HsonNode` graph state after success; it does not brand the input text.

Readable and compact (`noBreak`) Hson serialization return `HsonCanonical`. The type does not imply preservation of source spelling, whitespace, quoting, comments, formatting, generated identity, or JavaScript object identity for shared references. Direct/general serialization still rejects every empty or populated `_hson_root`. The owned-document serializer is a separate internal boundary: it melts a nonempty root into ordered document content and rejects a zero-item root. An internal empty carrier is not an admissible governed Document or restorable Library state and has no public Hson text representation.

## Hson Serialization Options

After `toHson()`, the API exposes a composable option/finalizer surface:

```ts
.noBreak()
.withOptions(options)
.serialize()
```

The active Hson options are:

```ts
type FrameOptions = {
  noBreak?: boolean;
};
```

Readable, two-space-indented Hson is the default. `noBreak` selects canonical compact Hson without cosmetic newlines or indentation while retaining conventional spaces between tag/header/content terms. Portable Hson always omits generated `quid` metadata without altering live identity registration. `index` is the separate operational field on `_hson_ii`. Every `data-*` spelling is an ordinary application attribute.

Ordinary portable Hson attributes have string-valued semantics in either layout. Ordinary literal values require double quotes: `count="2"` yields `{ count: "2" }`, while `count=2` rejects. Complete Part reference operands and recognized static Part selectors have separate unquoted forms; see [attribute syntax](../hson-syntax.md#element-attributes-flags-and-metadata). HTML ingestion has its own permissive quotation rules. Strict raw portable `fromNode()` requires string ordinary attributes and rejects number, boolean, null, and undefined candidates rather than stringifying them. Runtime attribute mutation and construction retain typed values; an explicit runtime-to-portable projection may stringify them at its export boundary. Presence flags are the distinct exact-equality form `{ disabled: "disabled" }` and serialize as bare `disabled`. Style storage has its separate, richer representation and deferred notation-closure limitations. CSS-string style admission is whole-input and strict; malformed or nonrepresentable lists reject. CSS/HTML text is a browser projection, not an exact typed-style encoding. See the active [style contracts](../contracts/hson-node-representation.md).

### Generated QUID boundary

Generated `$_meta.quid` is runtime-local identity. Ordinary Hson, JSON, Transform HTML, and Binary Hson serialization omit it. Ordinary parsing rejects `@quid`, structural JSON `$_meta.quid`, HTML `hson:quid`, and binary QUID metadata with `PORTABLE_RUNTIME_QUID_FORBIDDEN`. The receiving runtime creates identity under its normal local rules; portable round trips preserve application structure and content rather than exact QUID equality. Other metadata, including array ordering, retains its established behavior.

Same-runtime capture keeps exact graph identity through an internal capability. Hosted recovery carries document state through structural graph codecs. Browser-facing SSR HTML and local continuation state omit server-generated QUIDs; the browser establishes its own runtime identity after structural adoption.

Options compose and are idempotent:

```ts
hson.fromNode(node).toHson().noBreak().serialize();
hson.fromNode(node).toHson().withOptions({ noBreak: true }).serialize();
```

The former `spaced`, `linted`, and `lineLength` options have been removed. `.toJson()` selects a projection of the private admitted source state. `value()` returns an independently materialized JavaScript value; `serialize()` emits ordered JSON text directly from the admitted graph. Both observe the same semantic version. Ordinary JavaScript object enumeration can reorder integer-like keys, while text emission preserves graph member order and signed zero. This does not claim full JSON transport closure; existing sidecar representation limitations remain deferred. HTML output behavior is unchanged.

---

## Finalizers

### `.serialize()`

Returns a string for the chosen output:

- after `.toHtml()` - HTML string
- after `.toJson()` - JSON string
- after `.toHson()` - `HsonCanonical`

Binary output has its own `serialize(): Uint8Array` terminal.

### `.value()`

Returns the in-memory JSON projection:

- after `.toJson()` - `JsonValue`

The terminal vocabulary is deliberately explicit:

```ts
source.toNode()                 // canonical HsonNode
source.toJson().value()         // in-memory JsonValue
source.toJson().serialize()     // JSON text
source.toHson().serialize()     // Hson text
source.toHtml().serialize()     // HTML text
source.toBinary().serialize()   // Binary Hson Uint8Array
```

Public output finalizers do not expose `parse()`.

### `.sha256()`

Every selected representation exposes asynchronous
`sha256(): Promise<string>`. It returns a lowercase 64-character hexadecimal
SHA-256 digest of the exact bytes emitted by that representation:

- Hson, JSON, and HTML hash the UTF-8 bytes produced by `TextEncoder` from
  their exact `serialize()` string;
- Binary Hson hashes the exact `Uint8Array` returned by its serializer.

Formatting and representation are significant. Readable and compact Hson may
hash differently, and one graph's Hson, JSON, HTML, and binary hashes are not
expected to match. The operation uses `globalThis.crypto.subtle.digest` with
`SHA-256`; it rejects when WebCrypto or SHA-256 support is unavailable. This is
a representation digest, not an authentication or trust proof.

---

## LiveTree Construction

LiveTree construction is a separate public facade:

```ts
hson.liveTree.fromUntrustedHtml(input)
hson.liveTree.fromTrustedHtml(input)
hson.liveTree.fromJson(input)
hson.liveTree.fromHson(input)
hson.liveTree.fromNode(node)
hson.liveTree.queryDom(selector).graft()
hson.liveTree.queryBody().graft()
hson.liveTree.create.div()
```

The `from*` LiveTree methods return detached branches. The DOM query methods return a graft handle; calling `.graft()` parses and adopts the selected live DOM subtree and returns the controlling `LiveTree`. Graft-compatible ordinary Elements retain object identity. Graft may remove or recreate non-Element children to match canonical Hson text/child positions and may write required `hson:quid` metadata, but it does not rebuild ordinary attributes/styles merely for adoption. Valid supplied QUIDs are preserved, missing required QUIDs are added, and inadmissible QUIDs reject. Physical `_hson_*` carriers and incompatible namespace realizations reject rather than silently reconstruct Elements. Text/Comment identity and mutation-observer silence are not guaranteed, and graft does not track later out-of-band DOM structure changes. Synchronous custom-element reactions run before runtime publication; graft reverifies afterward and rejects incompatible mutations or overlapping graft attempts. Rollback restores graft-owned DOM changes without claiming to undo arbitrary application callback side effects.

Use `queryDom`, not `queryDOM`, on the public `hson.liveTree` facade.

Internal browser source constructors still contain child/body snapshot helpers,
but they are not exported by `hson-live`, `hson-live/transform`, or the public
`hson` facade.

---

## Security Summary

| Source | Sanitized by default | Intended use |
| --- | --- | --- |
| `fromUntrustedHtml` | yes | external or user-authored HTML |
| `fromTrustedHtml` | no | trusted developer-authored HTML |
| `fromJson` | no | serialized JSON or native non-string values |
| `fromJsonValue` | no | native JSON values, including literal strings |
| `fromHson` | no | Hson text |
| `fromNode` | no | QUID-free graph admission |

Other formats are treated as data. If an existing graph is intentionally
re-admitted as untrusted HTML, serialize it to HTML and pass that string to
`fromUntrustedHtml` so the trust decision remains explicit at ingress.

---

## Errors

Transform parser and serializer failures generally use the exported
`TransformError` class. Its stable readable fields are `operation`, `code`, and
optional `stage`, source position, graph `path`, and related source positions:

```ts
import {
  is_transform_error,
  read_transform_error_details,
} from "hson-live/transform";

try {
  hsonTransform.fromHson(source).toNode();
} catch (error) {
  if (is_transform_error(error)) {
    console.error(read_transform_error_details(error));
  }
}
```

`read_transform_error_details` returns immutable structured details or
`undefined` for another failure type. Do not parse the human message to recover
source evidence.

Not every terminal failure is a `TransformError`: Binary encoding/resource
failures may throw ordinary `Error` values prefixed with `Binary Hson`, while
public Binary decode/admission failures are structured. WebCrypto hashing rejects
with an ordinary `Error`, and a caller's `hsonCalc` callback failure propagates
unchanged. Consumers should classify with `is_transform_error` before relying
on Transform fields.

Public Binary failures retain `operation: fromBinary` and distinguish:

| Failure | Code | Stage |
| --- | --- | --- |
| Configured capacity exhausted | `HSON_BINARY_CAPACITY_EXCEEDED` | `source-decoding` |
| Invalid/unreadable decoding options | `HSON_BINARY_OPTIONS_INVALID` | `source-options` |
| Malformed wire representation | `HSON_BINARY_WIRE_INVALID` | `source-decoding` |
| Invalid decoded canonical graph | Existing exact-admission code/path | `source-admission` |

Resource limits do not redefine canonical graph validity.

---

## Design Notes

- External formats lower into source graphs; direct node admission is exact.
- Transform sources do not mutate the DOM.
- LiveTree construction is explicit and separate.
- Public output finalizers expose no `.parse()` terminal.
- Binary ingress accepts only canonical bytes and has no version fallback.
- `sha256()` hashes the selected serialized representation, not an abstract
  format-independent graph.
- VSN tag values remain in the `_hson_` namespace; internal node fields use the   `$_` names.
- Every `toNode()` result is independent of the private source state and of
  other results. Later caller or returned-copy mutations do not affect any
  terminal, options, or representation hash.
- Exact admission and snapshot consistency do not imply total transport
  closure. Style notation, JSON sidecars/materialization order, HTML/SVG
  transport gaps, producer alignment and transport resource limits remain
  tracked in [the representation contract](../contracts/hson-node-representation.md#pass-1-deferred-failure-ledger).

A separate `hson-transform.md` overview is not currently necessary. The pipeline is small, while `hson-syntax.md`, `hson-nodes.md`, `hson-json.md`, and `hson-html.md` already document the parsers' shared model and format-specific behavior. This file is the appropriate home for the callable transform chain.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
