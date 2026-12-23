#### hson-live / hson.terminalgothic.com

# Hson Spec[0]
## Serialized Syntax
Updated: 2026-07-31

Hson is the textual serialization of an Hson node graph. Object values and elements deliberately use asymmetric angle syntax and neither repeats a closing name.

---

## Tags and closers

```hson
<tag attrs? content? />
<object-member-name value ... >
```

The closer selects cluster semantics:

- `/>` selects the existing named-element grammar and `_hson_elem` semantics;
- `>` selects the object grammar. One angle pair represents one complete semantic `_hson_obj` value.

The space before `/>` is optional. A construct may be inline or multiline:

```hson
<h1 "Title"/>

<article id="post"
  <h1 "Title"/>
/>
```

Multiple top-level element nodes remain ordered document content beneath the parser-owned internal root. Multiple top-level object values do not merge: one object pair must contain all sibling members. A sequence that mixes object and element values, such as `<a/><b 2>`, also rejects.

The same rule is recursive: `<wrapper <child/>/>` and `<record <field 2>>` are coherent, while object values beneath an element branch and element values beneath an object or array branch reject.

---

## Names

Bare header names use an ASCII, case-sensitive grammar:

```text
[A-Za-z_:][A-Za-z0-9:._-]*
```

The parser accepts every spelling in that grammar. The serializer deliberately uses a narrower preferred bare spelling, so accepted names containing a leading colon, any colon, or a dot are emitted as single-quoted names:

```hson
<':x' 1 'a:b' 2 'a.b' 3 'display name' "Ada">
```

That serializer-owned spelling change does not change the decoded name or graph. Single-quoted names accept `\'` for an apostrophe, plus `\\`, `\b`, `\f`, `\n`, `\r`, `\t`, and exactly four hexadecimal digits after `\u`. Unknown, malformed, incomplete, trailing, and unterminated escapes reject. Raw unescaped U+0000 through U+001F also reject. Literal backticks and forward slashes need no escape. The serializer uses the same closed grammar and can therefore spell every admitted decoded name.

An empty decoded quoted name is accepted only as an object member key:

```hson
<'' 1>
```

It is serialized with explicit apostrophe delimiters. Empty element, attribute, and flag names reject; `<''/>` is a missing element name. Single-quoted names are otherwise for element or object-member names only. Double quotes delimit string values. Backticks have no Hson syntactic role and remain ordinary data inside quoted names and string values.

The `_hson_` prefix is reserved for structural nodes and cannot be authored as an ordinary user element/member name. This applies to bare and quoted spellings, to known VSN names such as `_hson_obj`, and to future `_hson_*` names. Parser synthesis may still create those internal names for objects, arrays, primitive leaves, clusters, and the attachment root.

---

## Primitive content

Double-quoted values are strings. Unquoted `true`, `false`, and `null` are typed primitives. Numeric forms follow JSON number syntax: an optional minus, an integer part, optional fraction, and optional exponent. Leading plus and leading-dot forms reject; exponent plus is supported:

```hson
<title "On Trees"/>
<count 42>
<ratio -0.25>
<distance 1.2e+3>
<enabled true>
<missing null>
```

A complete Hson document may also be one bare primitive:

```hson
"hello"
42
-0
true
false
null
```

The parser attaches that value directly beneath its internal `_hson_root` as `_hson_str` or `_hson_val`. Public `fromHson().toNode()` detaches exactly that leaf; it does not imply `_hson_elem` or `_hson_obj`. A bare name such as `value` is not a string and remains invalid.

Only double quotes are supported for quoted text. The JSON escapes `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`, and `\uXXXX` are decoded. Unknown, incomplete, malformed, and unterminated escapes reject. Single quotes and backticks are not text delimiters. Content, Data and quoted attribute strings accept physical LF, CR and CRLF, decoded as LF, and literal tabs. Attribute values retain leading and trailing whitespace, margins and blank lines. Explicit JSON escapes preserve their decoded characters. Other raw C0 controls reject at their source position. Backslash followed by a physical newline is invalid; there is no line continuation.

A content or Data string enters formatted multiline mode only when its opening quote is immediately followed by a physical line ending. That first newline is layout. If the closing quote is preceded only by indentation on its source line, that indentation and the immediately preceding formatting newline are layout too. Other physical newlines remain semantic.

```hson
<message "
  first line
    indented second line
  third line
">
```

The decoded value is `first line\n  indented second line\nthird line`. The margin is the longest common literal space/tab prefix of nonblank physical content lines. Spaces and tabs are distinct characters, without visual-column interpretation. Remove that margin from nonblank lines; on whitespace-only lines remove matching prefix characters up to the margin, leaving excess whitespace semantic and making shorter blank lines empty. All-blank content has an empty common margin, so its whitespace survives apart from delimiter framing. Explicit escapes decode after layout removal and remain semantic. Extra physical blank lines or explicit `\n` preserve leading/trailing semantic LF.

An inline opening quote followed later by a newline does not trigger dedent: `"first\n  second"` and a physical newline after `first` decode to the same literal indentation. Formatted strings have ordinary string values, without source-style metadata.

Readable serialization emits physical formatted multiline strings for LF-bearing values. Compact `noBreak` serialization uses escaped `\n`/`\r`; attributes always use escaped single-line values. Semantic leading spaces may be escaped in readable output to keep the layout margin from consuming them. Both outputs reparse to the exact same value, including empty/adjacent text leaves, consecutive LF, boundary LF, CR, controls, quotes and backslashes.

Data/document admission accepts equivalent valid syntax presentations, including readable/compact layouts and accepted array delimiters. It validates family and semantic rules before returning normalized branded output. Ordering, signed zero, missing versus present-empty, duplicate decoded names, reserved names, portable QUID restrictions, metadata, document notation closure and style/script rules remain exact. `HsonCanonical` is a producer-provenance brand for both readable and compact output; `.sha256()` hashes the exact selected representation.

JavaScript template literals can contain ordinary Hson quoted-name delimiters directly:

```ts
const source = `
<
  'major problem here:' ""
  'ordinary quoted name' "value"
>
`;
```

When the decoded Hson name itself contains an apostrophe, preserve the normal host-language layering by escaping the Hson backslash for JavaScript: ``const source = `<'don\\'t' 1>`;``.

An inline node may have attributes and one primitive value:

```hson
<button id="save" disabled "Save"/>
```

The parser accepts this combined form and multiple inline content nodes, such as `<p "first" <em "middle"/> "last"/>`. Canonical readable serialization keeps one primitive content node inline and expands complex mixed content.

Internally, strings become `_hson_str`; non-string primitives become `_hson_val`. Those leaf VSNs normally melt into literal syntax when Hson is serialized.

Authored ordinary quoted strings may span physical source lines; escapes such as `\n` also create semantic newline code units. A whole quoted interpolation such as `<style "${cssText}"/>` inserts one runtime primitive string directly, so multiline CSS does not need multiline Hson literal syntax. HsonDocument admits `<style/>` or exactly one nonempty string leaf, and `<script src="..."/>` with no content. These are document admission rules, not general parser grammar.

`Hson.document` produces `HsonAuthored` source, retaining authored QUAD declarations and Part connectors for governed admission. Canonical `HsonDocument` is a separate qualified representation obtained through `Hson.document.fromHson` / `.fromNode` or Schema certification. Canonical, Data, and Document share syntax-driven interpolation. Unquoted `${value}` independently admits Hson structure/value at a legal grammatical position. A runtime string is complete Hson source: `<p/>` supplies an element, `'"hello"'` supplies a STR, and bare `hello`, empty source, or trivia-only source rejects. Finite numbers, booleans, and null supply typed primitives in canonical/data value positions; Document rejects those VAL candidates. Object-member values and array items require exactly one data value; document and generic ordered element content may contain adjacent strings/elements. Slots never spread object members or array items.

Whole quoted `"${value}"` constructs one string directly: strings retain their contents, and finite numbers, booleans, and null use canonical Hson textual spelling (`1`, `-0`, `true`, `false`, `null`). Hson-looking text remains text. Dynamic attribute values require quotation, such as `class="${name}"`. Static prefixes/suffixes and multiple scalar slots inside one quoted string or attribute are supported, for example `href="/slides/${2}"` and `"pre${true}${null}${-0}post"`. Interpolated strings stay decoded text; they never become markup or Hson tokens.

Interpolation boundaries cannot combine into lexical tokens with neighboring slots or source characters. `${1}${2}`, `${1}e${2}`, `${1}.${2}`, and `«${1}${2}»` reject; `«${1}, ${2}»` contains two numbers. Adjacent elements remain valid where the grammar permits them. An author may deliberately construct source in JavaScript first: `` const source = `${1}e${2}` `` supplies the single candidate `"1e2"`, which unquoted canonical interpolation parses normally as `100`.

Only unquoted structural interpolation in `Hson.document` accepts `undefined`, resolving directly to zero nodes. A nested omission such as `<main ${undefined}/>` is valid; whole-result `${undefined}` or `${undefined}${undefined}` throws because a public document requires at least one item. Unquoted `""` is invalid empty Hson source, while quoted `"${""}"` is one real empty STR. Quoted `undefined` remains invalid; neither data nor canonical tags gain undefined semantics. The complete result must pass receiving-tag admission. Public values remain primitive strings, and child Schema proof does not certify the result. TypeScript brands do not affect interpolation meaning; contextual qualification determines whether the resulting structure belongs to Data or Document. `Hson.schema` admits genuine Data Schema handles at complete `def:Name` expression positions. See [independent Schemas](contracts/hson-schema-authoring.md#independent-schemas).

Element mixed content means strings interleaved with recursively element-structured ordinary children. It does not permit object or array relationships inside the same `_hson_elem` branch.

---

## Element attributes, flags, and metadata

Attributes and flags appear only after an element name:

```hson
<article id="post-042" class="entry featured"/>
```

Ordinary Hson attributes use HTML-compatible string semantics. Ordinary literal values require double quotes and produce string-valued ordinary attributes. Complete `%{...}` / `^{...}` reference operands and recognized static `hson-part` selectors may be unquoted; mixed literal/reference values require quotes. These are governed authoring forms, not permission for unquoted ordinary literals. Quoted values use Hson/JSON string escapes; no HTML entity decoding occurs on this parser edge. `style` is parsed separately into the graph's structured style map.

Attribute declaration names are case-sensitive and duplicates reject before canonical attribute storage. Thus `a` and `A` are distinct, while repeated valued, flag, `style`, or colonized names reject even when comments or layout separate the declarations. This is an authored-Hson rule. Raw HTML retains its separate case-insensitive duplicate policy.

Quoted attribute values accept exactly the same JSON escape set as quoted content: `\"`, `\\`, `\/`, `\b`, `\f`, `\n`, `\r`, `\t`, and `\uXXXX`. Unknown, incomplete, malformed, and unterminated escapes reject; `\/` decodes to `/`.

For example, `<tag count="2"/>` parses as `{ count: "2" }`; `<tag count=2/>` rejects. [HTML ingestion](hson-html.md) retains its separate permissive grammar. Direct node ingress rejects programmatic number, boolean, and null ordinary attribute values instead of converting them. Primitive content retains its primitive type, and runtime attribute APIs retain their separate typed domain.

A bare attribute is a presence flag:

```hson
<input disabled/>
```

Before element content begins, the bare names `true`, `false`, and `null` are ordinary flags, not typed content. Thus `<input true false null/>` has three flags, and explicit `true="true"`-style declarations normalize equivalently. Numeric tokens are not names: `<a 1/>` rejects as typed element content. Once content has begun, every subsequent flag or attribute rejects as a header item after content.

The canonical graph representation is the string-valued entry `{ disabled: "disabled" }`. Exact `value === key` equality distinguishes a flag; for example, programmatic `{ disabled: true }` serializes as the ordinary valued attribute `disabled="true"`, not as a flag. Input `disabled="disabled"` is normalized to the canonical flag representation. 

All attribute names, including every `data-*` spelling, go to `$_attrs`. Generated QUID metadata is runtime-local. Ordinary portable Hson rejects `@quid`, and Transform HTML rejects `hson:quid`; other registered metadata follows its existing grammar. Metadata is exact-allowlist and default-deny. Backtick quoting never applies to attribute or metadata names. Object members cannot author QUIDs, metadata, attributes, or flags. An object-structured ordinary node carrying metadata is outside the Hson-serializable domain; serialization rejects it.

---

## Children and comments

Child nodes and primitive leaves are ordered:

```hson
<p
  "JSON and"
  <em "HTML"/>
  "share a graph."
/>
```

The authored trivia alphabet is exactly SPACE (U+0020), horizontal tab (U+0009), LF (U+000A), and CR (U+000D). CRLF is the ordinary CR-plus-LF pair. Vertical tab, form feed, nonbreaking space, Unicode line/paragraph separators, and other ECMAScript or Unicode whitespace are not trivia and reject.

`//` starts a comment wherever trivia is legal and consumes through LF, CR, or CRLF. It may run to end of source after a complete semantic value. Comments may appear between structural tokens, are not stored in the node graph, and are not reserialized. A comment alone still has no semantic value. Block comments are unsupported.

---

## Arrays

Canonical arrays use guillemets and comma-separated items:

```hson
<tags
  «
    "hson",
    "json",
    "html"
  »
>
```

The parser also accepts `[` and `]`, including `[]`; serialization uses `«` and `»`. Arrays may be inline or multiline and may contain primitives, nested arrays, or object values. Commas separate top-level items. One optional trailing comma is accepted with either delimiter family (`[1,2,]` and `«1,2,»`) and is never emitted. Missing, leading, extra, and doubled commas reject. An array does not collapse when it has one item and cannot bridge an object branch to element-mode content.

Internally, an array is `_hson_arr` with ordered `_hson_ii` children. Each item receives a canonical decimal string `index`. Wrapper-bearing inputs are sorted by a valid complete index permutation during admission; canonical physical order and index order must then agree. `_hson_ii` wrappers and their indexes melt from ordinary Hson array text because Hson array order is intrinsic; parsing rebuilds sequential indexes from source order.

---

## Objects

One object angle pair contains repeated punctuation-free `name value` members:

```hson
<
  author <
    handle "Neutralica"
    roles « "author", "maintainer" »
  >
>
```

The grammar is:

```text
object-value :=
  "<" trivia*
  (object-member (required-trivia object-member)*)?
  trivia* ">"

object-member := source-name required-trivia object-member-value

object-member-value :=
    quoted-string | number | true | false | null
  | object-value | array-value
```

Trivia is whitespace or a `//` physical-line comment. At least one trivia unit is required between a member name and value and between sibling members; the amount and indentation are not semantic. Block comments remain unsupported. Object members use no colon and no comma. Arrays retain commas.

The exact token `<>` represents an empty object. The same pair remains the object boundary at zero, one, or many members. An object array item uses that pair directly:

```hson
<people
  «
    <
      name "Jo"
      age 31
    >
  »
>
```

Ordinary member names are case-sensitive and must be unique. A member must own exactly one value. Thus `<a>` is invalid and an empty object value is written `<a <>>`.

The `$_content` member sequence is authoritative graph identity. Parsing, admission, serialization, reparsing, canonical equality, browsers, and Workers preserve that sequence; serializers never alphabetize object members.

The former property-angle and anonymous-wrapper grammar has been removed. Adjacent root properties (`<a 1><b 2>`), doubled objects (`<<a 1>>`), and doubled array objects (`«<<a 1>>»`) are invalid rather than compatibility aliases.

---

## Canonicalization and VSNs

Serialization melts semantic `_hson_obj`, `_hson_elem`, `_hson_arr`, `_hson_ii`, `_hson_str`, and `_hson_val` nodes into syntax. `_hson_root` is different: it is an internal attachment carrier and every root rejects direct Hson serialization. Hson, JSON, and HTML source pipelines detach their parser-owned root before Hson output. A root supplied through `fromNode()` is not silently unwrapped. VSNs remain explicit in the IR. HTML uses structural/type carriers only where needed; it never emits `_hson_str` or `_hson_elem` elements.

Hson output itself is VSN-free. Every semantic object value uses one object angle pair, arrays use array notation while their `_hson_ii` indexes are reconstructed from order, strings and scalar values use primitive notation, and document content uses ordinary element-mode tags in canonical order. The serializer never writes `_hson_*` tag spellings, `$_meta`, or array-index metadata as Hson source. Generated QUID metadata is omitted from ordinary Hson output. Object-member metadata rejects.

The canonical closure rule is semantic rather than byte-oriented:

```text
admitted Hson-serializable semantic value
  -> serialize_hson(node)
  -> parse_hson(output)
  -> detach_hson_root_value()
  -> equivalent application structure/content (generated QUIDs omitted)
```

Readable and compact layouts can differ in whitespace, and canonical spelling can differ from authored input, but both must reconstruct the same application structure and content.

Canonical Hson is not a preservation of authored layout. The serializer can change indentation, line breaks, array delimiters, key quoting, attribute spelling, and compact/expanded node form while preserving the represented graph semantics.

Canonical readable Hson is the default and uses two-space indentation. `noBreak()` selects canonical compact Hson: it removes cosmetic line breaks and indentation but retains conventional spaces between a tag name, attributes, flags, and content. Both layouts are emitted structurally rather than by rewriting whitespace in an already serialized string.

Portable Hson output always omits generated `quid` without mutating the graph or identity registry. This does not legalize object metadata. Structural VSN metadata is restricted to the operational `index` on `_hson_ii`; it is omitted because array order carries the same information and parsing regenerates it. `_hson_root`, `_hson_elem`, `_hson_obj`, `_hson_arr`, `_hson_str`, and `_hson_val` accept no metadata. Every other `$_meta` key is undefined and rejected on every node kind; it is never silently stripped. Adding metadata requires an explicit future field/node-kind contract in the registry.

An empty `_hson_root` remains an internal structural mechanism. Like every populated root, it rejects direct/general Hson egress and is never substituted with `<>`, `{}`, or another value. The owned-document serializer melts populated roots into ordered document content and rejects zero items. Graph-native runtime ownership and structural persistence can retain an empty root without creating Hson text.

---

## Parse boundary

Hson has its own tokenizer and parser; it is not parsed as HTML or XML. The HTML transform path is separately XML-backed and has different repair, attribute, entity, and sanitization behavior.

At generic, data, and document source boundaries, empty, whitespace-only, and comment-only Hson source has no semantic value and rejects consistently. A public `HsonDocument` contains at least one item. Internal runtime owners may contain zero items, but no public Hson source represents that state. The authored source `""` contains two quote characters and remains one empty text item, not a zero-item document. Explicit empty data values use `""`, `<>`, or `«»` (`[]` is accepted and canonicalizes to `«»`).

Authored-source failures use portable `TransformError` details. Stable identity is read from `operation`, `code`, optional `stage`, and exact zero-based index / one-based line and column in `source`; graph-only failures retain graph `path` instead of fabricated source coordinates. Duplicate object members and element attributes identify the duplicate as primary `source` and the first declaration as structured `related` evidence. Diagnostic prose is informative but is not the machine-readable identity.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
