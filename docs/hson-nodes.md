#### hson-live / hson.terminalgothic.com

# Hson Spec[1]
## Nodes, Structure, and Invariants
Updated: 2026-11-23

External Hson transformations lower into one ordered tree representation,
`HsonNode`; direct generic `fromNode()` admission accepts exactly or rejects.
The graph preserves the semantic structure needed to project JSON,
HTML, and Hson, but it is not a byte-for-byte record of source spelling.
External parsers lower source-specific surface forms; exact node admission
preserves member/content order and does not coerce attribute values.

Obtain nodes by parsing authored Hson, HTML or JSON, or by using Hson's construction APIs. The diagrams and TypeScript type describe how to inspect the resulting graph. Use structural JSON from `toJson()` for element interchange. It has a different vocabulary from a graph snapshot with `$_tag` and `$_content`. [JSON representation](hson-json.md)

---

## HsonNode

The current public shape is:

```ts
type HsonNode = {
  $_tag: string;
  $_content: (HsonNode | Primitive)[];
  $_attrs?: HsonAttrs;
  $_meta?: HsonMeta;
};
```

`$_tag` and `$_content` are required. Empty optional attribute and metadata containers are omitted by the node factory; empty content is `[]`.

- `$_tag` identifies an ordinary element/property node or a virtual structural node (VSN).
- `$_content` is physically ordered. Except for primitive VSN payloads, its entries must be nodes rather than raw primitives.
- `$_attrs` stores HTML-derived attributes and serializable inline style.
- `$_meta` stores exact registered metadata: optional `quid` on ordinary elements and required string `index` on `_hson_ii`. Invariant checking rejects every other key.

Cycles are invalid. The representation is structurally a rooted ordered tree,
even when application-level handles refer to its nodes from elsewhere.

---

## Virtual structural nodes

The `_hson_` prefix is reserved for hson-live's structural tags. Other leading
underscore names are not reserved by this rule.

### `_hson_root`

`_hson_root` is an internal attachment carrier. It contains zero or one child;
a present child must be exactly one of `_hson_obj`, `_hson_elem`, `_hson_arr`,
`_hson_str`, or `_hson_val`. `parse_hson()` uses one root while building and
validating Hson source, but public `fromHson().toNode()` returns the root's one
semantic child. It removes no further structural node.

Document Libraries have a separately owned `_hson_root` context with zero, one,
or many ordered document items. That runtime owner is not the generic parser
source carrier or a portable complete Transform value.

The root remains significant to canonical equality and to generic graph
validation. It is not equality-transparent and is not a semantic value. Every
root, empty or populated, rejects at the Hson serializer boundary. Internal
JSON/HTML parser frames and Hson-source frames explicitly detach their owned
root before Hson output; a caller-supplied root is never melted by the Hson
serializer.

### `_hson_obj`

Represents a JSON object cluster. Direct children are property nodes. Ordinary
property tags must be unique, must not carry attributes, and cannot be a direct
`_hson_elem` child. Every ordinary property must remain recursively
object-structured through its established scalar, nested-object, or array
value relationship; an empty element-shaped property is not an empty object.
Canonical object-member order is semantic Hson identity. JSON text serialization
preserves that order, including integer-like names; ordinary JavaScript
materialization can reorder integer-index keys.

### `_hson_elem`

Represents ordered HTML element content. Its direct children may be
`_hson_str` leaves or ordinary element nodes. Raw primitives, `_hson_val`,
`_hson_obj`, `_hson_arr`, and `_hson_ii` are forbidden directly inside it.
Ordinary descendants must themselves be empty or recursively
element-structured. This restriction keeps untyped HTML text separate from
typed JSON structure.

An empty ordinary element is represented by `$_content: []`. A retained empty
`_hson_elem` is invalid canonical state and rejects at direct generic node
admission. Some internal/external construction helpers retain the historical
empty-relationship normalization at their own boundaries; it is not a public
`fromNode()` fallback. Empty `_hson_obj` and `_hson_arr` remain valid and distinct.

### `_hson_arr` and `_hson_ii`

`_hson_arr` represents a JSON array and may contain only `_hson_ii` children.
Each `_hson_ii`:

- appears directly under `_hson_arr`;
- has exactly one node child;
- has no attributes; and
- carries required canonical decimal string metadata at `index`.

An ordinary array-item object must therefore sit beneath an `_hson_obj` child
of `_hson_ii`; an ordinary node directly beneath `_hson_ii` is invalid.

Wrapper-bearing graphs use `index` as semantic ordering metadata. The complete
sibling set must be the exact strings `"0"` through
`String(wrapperCount - 1)`: no gaps, duplicates, signs, leading zeros,
fractions, exponents, nonnumeric text, or out-of-range values are valid. A
physical permutation with otherwise valid indices rejects at strict generic
portable `fromNode()` admission. External JSON wrapper construction and explicit
runtime normalization helpers may order candidates by index at their own
construction boundaries; that behavior is not canonical direct-node admission.

Canonical graph state then requires physical wrapper order to match semantic
array order and every wrapper index to equal `String(physicalPosition)`.
Serializers follow that canonical physical order and reject noncanonical graph
input rather than repairing it at egress.

### `_hson_str` and `_hson_val`

These are the only nodes allowed to contain raw primitive payloads:

- `_hson_str` contains exactly one string;
- `_hson_val` contains exactly one finite number, boolean, or `null`.

Neither may carry attributes. The distinction preserves JSON primitive types
when values cross an untyped text/markup representation.

At the complete-value boundary, bare HTML text and its JSON string use the same STR. Structural HTML for a typed JSON primitive lowers to its VAL. Complete source carriers such as JSON singleton ELEM text or HTML OBJ scalar content supply context during parsing. Once that context has been consumed, the primitive is the complete value. A named element's text still has its ELEM relationship, and a scalar object member still has its OBJ relationship. Direct generic graph admission requires that distinction to be present already.

---

## Attributes and metadata

Attributes are data attached to an ordinary node; they are not child nodes.
VSNs cannot have attributes. Authored Hson attributes and presence flags belong
only to element mode; object members cannot author either. Other source parsers
may normalize attribute names and values according to their source format, so
source attribute order and exact spelling are not graph invariants.

Hson element presence flags use the canonical string-equals-key representation,
for example `{ disabled: "disabled" }`, and serialize as bare `disabled`.
LiveTree and LiveMap expose `flags` as semantic operations over the same complete
canonical attr bag, without separate provenance metadata. Attr reads observe the
same-name string, `attrs.set("disabled", "disabled")` naturally creates
flag-form state, and replacing that value changes the flag predicate. Attrs also
store canonical boolean and null values; deletion is explicit through
`attrs.drop`, and `undefined` is rejected.

The graph type continues to permit ordinary string, number, boolean, and null
attribute values for programmatic compatibility; this is not a promise of typed
wire attributes. Hson parsing stores ordinary attribute values as strings, and
Transform node admission rejects non-style attribute values that are not
strings. `{ count: 2 }` rejects while `{ count: "2" }` is admitted exactly
and serializes as `count="2"`. Runtime attribute APIs retain typed values;
an explicit runtime export may project them into portable strings. Canonical equality
does not imitate that projection: `{ count: 2 }` and `{ count: "2" }` are
distinct graphs. Direct serializer input must already satisfy its string-valued
Hson attribute domain. Direct admission preserves valid style storage without
CSS-string normalization; style notation closure remains deferred. Canonical no-attribute state omits
`$_attrs`; invariant validation rejects a present empty `$_attrs` container.

Metadata is structural support, not semantic JSON/HTML content. QUID identity
is stored as `$_meta["quid"]`; array index metadata uses
`$_meta["index"]`.

Ordinary authored Hson rejects generated QUID declarations. Object-member QUIDs and any
other object-member metadata are outside the Hson serialization domain and
reject rather than being silently omitted. Portable element output omits generated `quid`.
Array indexes are implicit in textual item order and rebuilt during parsing.

---

## Mixed content

HTML mixed content is preserved as physical order within `_hson_elem`, with
text represented by `_hson_str` leaves interleaved with ordinary element
nodes. JSON objects use `_hson_obj`, where duplicate ordinary property names
and keyless text are invalid. These cluster types make the two models explicit
rather than inferring them from a similar-looking child list.

The source format does not permanently own a node kind. Cross-format
serialization can expose structural scaffolding—for example, HTML structure in
JSON or typed JSON structure in HTML—so claims that a VSN can arise from only
one source format are too strong.

---

## Identity

A QUID is optional live identity used by LiveTree for DOM lookup, managed CSS,
and handle continuity. Internally authenticated same-runtime ownership can preserve identity; absent
identity is assigned where live behavior needs it. Public portable admission
rejects all supplied generated-QUID claims before establishing a runtime.
QUIDs are not a universal transform round-trip guarantee:

- public Hson, JSON, Binary, HTML, and raw graph admission reject generated-QUID claims;
- authenticated internal runtime handoffs and managed DOM graft use their own
  identity admission and uniqueness rules;
- detach, movement, and reattachment preserve QUID identity;
- cloned LiveTree branches receive fresh QUIDs;
- terminal destruction releases active QUID ownership;
- ordinary Hson output omits generated QUID metadata without mutating graph identity or
  runtime ownership; and
- external-format lowering and runtime construction may rebuild graphs;
  generic direct-node Transform snapshots preserve admitted semantics and
  remain independent of later runtime identity changes.

Application data should not depend on QUID spelling or persistence outside the
live runtime contract.

---

## Enforced invariants

Current invariant validation enforces, among other rules:

- valid VSN placement and payload cardinality;
- no attributes on VSNs;
- only the exact registered metadata keys on their allowed node kinds;
- zero or one valid semantic VSN child under internal `_hson_root`;
- unique ordinary property tags under `_hson_obj`;
- `_hson_ii`-only children under `_hson_arr`; and
- `_hson_str`/ordinary-element-only children under `_hson_elem`.

For successful nonempty Hson source, the internal root has exactly one child.
Generic, data, and document parsing reject empty, whitespace-only, and comment-only
Hson source rather than creating an empty object. Runtime graph ownership may
still contain an empty `_hson_root`; public document qualification and Hson
serialization reject that zero-item state. Bare strings detach as
`_hson_str`; in document context, authored `""` remains one empty text item.
Bare finite numbers, booleans, and `null` detach as `_hson_val`.

The useful round-trip promise is semantic equivalence within the target
format: values, relevant structure, and content order survive where the target
can represent them. Exact node-graph identity is not promised across every
cross-format route because serializers intentionally canonicalize and may add
format-bridging VSN structure.

---

## Non-goals

The node model does not enforce application schemas, business rules, CSS/HTML
safety, or source-text fidelity. Sanitization and runtime behavior are separate
layers.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
