#### hson-live / hson.terminalgothic.com

# Hson Spec[2]
## JSON Representation in Hson
Updated: 2026-11-23

Transform reads JSON text with `fromJson` and native JSON values with `fromJsonValue`. The former also accepts native non-string values. Both accept conventional JSON data with admissible member names and the structural interchange forms described below. A record containing `_hson_elem` in a recognized carrier position describes ordered element content. A record with `$_tag` and `$_content` describes internal node storage and belongs to the separate exact graph contract. Obtain canonical nodes through Hson's transformation and construction APIs. [Canonical node representation](contracts/hson-node-representation.md)

Parsed values are detached recursively before normalization. JSON ingestion does not mutate caller-owned records or arrays and the resulting canonical graph does not retain mutable aliases into the supplied value.

---

## Source ROOT and complete values

Each admitted JSON source has a source-owned `_hson_root` with one complete value. For conventional JSON data the child is determined by its type.

- objects use `_hson_obj`
- arrays use `_hson_arr`
- strings use `_hson_str` directly, including the empty string
- finite numbers, booleans and null use `_hson_val` directly.

The explicit source form `{"_hson_root":"x"}` therefore constructs `ROOT[STR("x")]`, and `{"_hson_root":1}` constructs `ROOT[VAL(1)]`. Scalars have no element carrier or remembered source-format identity. Authored JSON numeric `-0` and supplied negative-zero values retain their sign.

Ordinary JSON property names become property tags. Both the `_hson_` structural prefix and the `$_` operator prefix are reserved in data member names. Structural JSON gives specific meanings and positions to `_hson_root`, `_hson_elem` and named-element sidecars such as `$_attrs`. Other leading underscores are ordinary under these rules.

The explicit `_hson_root` interchange form may omit `$_meta` or supply a neutral empty optional record as a compatibility candidate. Admission canonicalizes the empty record to absence; populated or malformed root metadata is invalid and rejects rather than being ignored. The empty `_hson_root` runtime carrier is a separate exception and remains outside direct Hson-text serialization.

This describes external JSON lowering, not direct graph admission. Generic
`fromNode()` rejects ROOT and present-empty optional bags without repair.
JSON sources privately retain their constructed source-owned graph and return
independent `toNode()` copies. Qualifying Hson and Binary terminals observe
the complete child, while `toNode()` retains its source ROOT.

---

## Objects

Each conventional data object maps to `_hson_obj`. Each property becomes one child node, and ordinary child tags must be unique.

For a scalar property, the actual graph retains an object cluster layer below the property node:

```text
_hson_obj
└─ title
   └─ _hson_obj
      └─ _hson_str ("Hello")
```

Nested objects recurse through the same property/cluster arrangement. This wrapper structure is part of the current IR even when serialized Hson presents the shorter form `<title "Hello">`.

An ordinary JavaScript record remains only an ingress representation, but once its properties become canonical `_hson_obj` content their sequence is graph identity. JSON text emission follows that canonical property sequence directly and does not alphabetize or integer-sort it.

JSON string ingress reads object entries in textual order before constructing the canonical graph. It does not first pass them through a JavaScript object, because ECMAScript enumeration would reorder integer-index property names. It also rejects duplicate decoded property names before construction, including equivalent spellings such as `"x"` and `"\u0078"`. The structured `HSON_JSON_DUPLICATE_PROPERTY` failure identifies the later declaration as primary source evidence and the first declaration as related evidence. Already-parsed JavaScript-value ingress can preserve only the enumeration order the supplied value currently exposes; it cannot recover earlier source order or overwritten duplicate declarations that were discarded before the value reached Hson.

---

## Arrays

An array maps to `_hson_arr`. Every item is wrapped by `_hson_ii`, which holds exactly one node and string metadata at `index`:

```text
_hson_arr
├─ _hson_ii { index: "0" }
│  └─ _hson_val (1)
├─ _hson_ii { index: "1" }
│  └─ _hson_str ("x")
└─ _hson_ii { index: "2" }
   └─ _hson_val (true)
```

JSON source order is intrinsic, so parsing creates wrappers in source order with indexes `"0"` through `String(length - 1)`. Ordinary JSON arrays construct II entries in source order. The reserved explicit `_hson_ii` wrapper candidate is not a way to supply or reorder those entries and rejects. Strict generic portable `fromNode()` also rejects noncanonical physical II order. Canonical graph state always has physical wrapper order equal to index order.

Array items can be scalars, arrays, or objects. An object item uses the same one angle-pair object value syntax as an object anywhere else:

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

---

## Primitives

JSON strings use `_hson_str`. Numbers, booleans, and `null` use `_hson_val`. Each leaf contains exactly one raw primitive.

```text
"42"  -> _hson_str ("42")
42    -> _hson_val (42)
false -> _hson_val (false)
null  -> _hson_val (null)
```

The VSN distinction prevents numbers, booleans, and null from being silently converted to strings when routed through Hson or markup.

---

## HTML structure represented in JSON

JSON output can carry element-mode graphs using a literal `_hson_elem` member whose value is an ordered array. This scaffolding preserves duplicate element tags, text/element interleaving, and attributes—properties that an ordinary JSON object cannot model directly.

These examples show actual `.toJson().serialize()` output with whitespace removed. The corresponding `.value()` returns the same JSON values.

| Transform source | JSON output |
|---|---|
| `fromTrustedHtml("x")` or `fromJsonValue("x")` | `"x"` |
| `fromTrustedHtml("<p>x</p>")` | `{"_hson_elem":[{"p":{"_hson_elem":["x"]}}]}` |
| `fromJsonValue({p:"x"})` | `{"p":"x"}` |
| `fromJsonValue(["x"])` | `["x"]` |

Transform emits the singleton scaffold as the content of `p`. When that scaffold is supplied as a **complete** JSON source (including an explicit ROOT payload), `{"_hson_elem":["x"]}` lowers to `ROOT[STR("x")]` and emits `"x"`. The same rule gives `ROOT[STR("")]` for `{"_hson_elem":[""]}`. A bare `[""]` is a one-item data array. Bare HTML text and a JSON string denote the same complete string. Typed JSON primitives retain their types through Hson's structural HTML carriers.

For example, `{"_hson_elem":[{"p":"x"}]}` constructs `ROOT[ELEM[p[ELEM[STR("x")]]]]` directly. A payload of `{"_hson_elem":["x"]}` inside `p` constructs the same single relationship. Empty named elements retain `p[]`, whether their source payload is `""` or the established `{"_hson_elem":[]}` empty-element projection. A complete empty ELEM source rejects. Typed values and object/array data payloads cannot serve as element content.

Larger ordered content retains every empty and adjacent STR node in order. Direct graph admission rejects a raw complete `ELEM[STR]` or a caller-supplied ROOT.

The element-content envelope has one member, `_hson_elem`. An ordinary sibling has no data-member role there. Attributes belong on the named element record, as in `{"p":{"_hson_elem":["x"]},"$_attrs":{"title":"ok"}}` inside the content list. Metadata has a closed registry. ELEM allows no metadata, and `note` is unregistered. Transform rejects envelopes with sibling fields before canonicalization. For `{"_hson_elem":["x"],"ordinary":1,"$_meta":{"note":"ignored"}}`, both `fromJson` and `fromJsonValue` report that the `_hson_elem` object may not have siblings. The complete string projection and the nested relationship follow the same canonical rules as in the valid examples above. [Metadata placement](contracts/hson-node-representation.md)

Conversely, converting JSON structure to HTML can emit literal VSN scaffolding needed to preserve JSON objects, arrays, and typed values. Cross-format output is therefore structurally faithful, but it is not promised to look like idiomatic hand-authored data in the other format.

---

## Round-trip contract

For admitted conventional JSON data, JSON -> node -> JSON preserves:

- object/array/scalar structure;
- property names;
- array order; and
- string, number, boolean, and null identity.

The serialized JSON string is deterministic. Numeric emission preserves the valid JSON spelling `-0`, so reparsing retains negative-zero identity rather than inheriting `JSON.stringify`'s conversion to `0`. Source whitespace is not preserved. Canonical object-property and array-item order are both retained. Calling `.toJson().value()` still returns an ordinary JavaScript value; exact transport order is contracted by JSON string ingress and `serialize()`, where it remains representable.

---

## Non-goals

This mapping does not validate schemas, infer application types, attach meaning to property order, or interpret ordinary JSON strings as markup.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
