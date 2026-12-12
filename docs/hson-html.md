#### hson-live / hson.terminalgothic.com

# Hson Spec[3]
## HTML transport representation in Hson
Updated 2026-12-07

HTML maps into the Hson graph as ordered element content. The mapping preserves the structure required to re-emit useful equivalent markup, but it is canonicalizing rather than source-text-lossless.

Public `.toHtml()` is the Hson transport serializer. It retains structural/type
carriers such as `_hson_obj`, `_hson_arr`, `_hson_ii`, and `_hson_val` where
HTML would lose that information. It never emits `_hson_str` or `_hson_elem`
elements. This output is not the native-browser SSR realization
required by exact document continuation. The separate browser-realization
serializer remains internal in the current release.

In particular, `_hson_*` names are canonical/transport structure,
`hson-boundary` is derived browser-realization evidence, and `hson:quid` is
runtime identity evidence in managed browser markup. Ordinary Transform HTML
omits `hson:quid` on output and rejects it on input.

HTML source parsing retains source-owned ROOT in `toNode()` observations. Its
complete child is STR, VAL, OBJ, ARR or qualifying ELEM content. Empty HTML
source ownership can retain `ROOT[]`; it does not supply a complete value for
Hson/Binary egress. Generic raw `fromNode(ROOT)` continues to reject.

The shared HTML/XML converter constructs scalar object-member relationships
directly: `<_hson_obj><a><_hson_val>1</_hson_val></a></_hson_obj>` produces
`ROOT[OBJ[a[OBJ[VAL(1)]]]]`. Existing OBJ and ARR member relationships remain
single relationships, including empty containers. Names owned by an object
member remain data keys even when they spell an HTML void or raw-text tag.

At a complete HTML source boundary, a singleton OBJ scalar spelling lowers to
its universal primitive. For example,
`<_hson_obj><_hson_val>-0</_hson_val></_hson_obj>` produces `ROOT[VAL(-0)]`.
The same source convention supports strings, finite numbers, booleans and
null. Nested `a[OBJ[VAL(1)]]` retains its OBJ relationship. Unnamed structural
children such as `OBJ[OBJ[]]` reject during source construction; these source
rules do not admit raw complete OBJ/scalar aliases.

Trusted SVG retains its element and attribute case inside both standalone SVG and
mixed fragments. A standalone SVG is complete ELEM content in the source ROOT.
The same converter handles its children in context and transitions to HTML below
`foreignObject`. Typed LiveTree SVG creation selects one suitable branch after
validating the complete source.

---

## Element clusters

A normal HTML element becomes an ordinary node whose tag is the parsed element name, whose attributes are in `$_attrs`, and whose content is represented by one `_hson_elem` cluster:

```html
<p>Hello <em>world</em></p>
```

```text
p
└─ _hson_elem
   ├─ _hson_str ("Hello")
   └─ em
      └─ _hson_elem
         └─ _hson_str ("world")
```

`_hson_elem` is internal structure and melts into ordinary HTML children. Reserved `hson-text` comments preserve adjacent, empty, control-bearing, and whitespace-sensitive leaves; each string also appears as HTML text. Its direct children may be only `_hson_str` leaves or ordinary element nodes. Typed `_hson_val`, JSON object or array clusters, and array items cannot appear directly inside it.

Empty and void elements use canonical ordinary `$_content: []`; an empty `_hson_elem` is not retained. Voidness is inferred from tag semantics during HTML serialization; the source spelling `<img>`, `<img/>`, or an expanded repair form is not retained.

---

## Hson text for HTML graphs

Hson uses one tag construct rather than HTML opening/closing pairs:

```hson
<main id="root"
  <h1 "Title"/>
  <p "One"/>
/>
```

Simple text-only content may be emitted inline. Attributes and text remain separate in the graph. The parser accepts this compact combined spelling:

```hson
<button id="save" disabled "Save"/>
```

The current serializer expands attributes-plus-content:

```hson
<button id="save" disabled
  "Save"
/>
```

Mixed text and elements retain their graph order:

```hson
<p
  "Hello"
  <strong "world"/>
  "."
/>
```

The source's indentation, quote style, comments, entity spelling, and void-tag spelling are not preserved.

---

## Text behavior

General HTML parsing trims each non-empty text node and drops layout-only whitespace. This means boundary spaces can be lost:

```html
<p>Hello <em>world</em></p>
```

records `"Hello"`, not `"Hello "`, on the general parser path. Text is neither fully whitespace-lossless nor guaranteed to reproduce the exact original `textContent` around element boundaries.

Trusted Transform `style` and `script` RAWTEXT is never trimmed. Every nonempty serialized body uses one `/*hson-raw:<lowercase UTF-16 hex>*/` token. Generic Transform uses `/*hson-raw:a:<lowercase UTF-16 hex>*/` for multiple raw text leaves; the `a:` discriminator is needed only in that case. Empty content has no body payload. This single wire mode avoids collisions with literal reserved-token-looking stylesheet text without a separate escape grammar. The HTML tokenizer sees these ASCII tokens as raw text; trusted ingress decodes them before canonical construction. Literal CDATA-looking content remains literal. Ordinary source comments are ingress trivia, while reserved Hson text comments are decoded explicitly. Other non-element, non-text DOM nodes are ignored where the ingress route exposes them.

HsonDocument has narrower semantics: `<style/>` or one nonempty string leaf; `<script src="..."/>` with no content. An explicit empty style leaf, inline script, and structural content under either tag reject at document admission. Whole quoted string interpolation, such as ``<style "${css}"/>``, can supply multiline CSS without multiline Hson literal syntax. Browser realization is separate and rejects stylesheet text that actual HTML parsing cannot preserve exactly.

SVG text nodes retain decoded whitespace. SVG CDATA, processing instructions and ordinary
comments are trivia and can separate text nodes. The HTML `title` and `textarea`
bodies treat markup-shaped text literally and decode the supported references.
Their HSON wire format uses the same token grammar when a plain body cannot
preserve string boundaries or code units. A raw token is recognized at the
beginning of a supported body.

---

## Attributes

Attributes are stored on the ordinary element node rather than as children.
The parser canonicalizes them:

- HTML attribute names are lowercased.
- SVG attribute spelling reported by the namespace-aware DOM is preserved.
- Transform retains `style` as attribute text.
- Authored namespace declarations and XML attributes are retained. An
  `xmlns` equal to the standard SVG URI is implicit on a literal `svg` node.
  HTML transport supplies that binding on entry to an SVG subtree so the same
  representation can be read as XML.
- SVG `xlink:href` is mapped to `href` when no `href` is already present.
- Registered `hson:index` is routed to `$_meta`, not `$_attrs`, and is legal only on `_hson_ii`. Ordinary Transform input rejects `hson:quid`; local LiveTree realization handles runtime identity separately. Unknown `hson:*` names reject.
- Private transit names are rejected at public ingress and never enter the canonical graph.
- Every `data-*` attribute is routed to `$_attrs` as application data, including the literal name `data--attrmap`.
- Quoted attribute strings preserve decoded whitespace and empty values. Literal CR and CRLF use the HTML input newline rule. Character references can encode exact tabs, LF and CR.
- A bare ordinary attribute is stored as its canonical attribute name. Existing DOM Elements retain the empty-value presence interpretation because the source spelling is unavailable.

Untrusted ingress may remove disallowed attributes and amend link relationships for safety. Attribute order is not semantically significant after parsing.

Raw HTML-string duplicates are resolved while their original names are still visible. Names compare case-insensitively. Ordinary attributes use last-wins values and retain the position and spelling of their first occurrence. Repeated `class` declarations merge tokens in encounter order and remove repeated tokens. Duplicate registered or candidate `hson:*` metadata, namespace declarations, XML-context attributes and expanded names reject. An existing `Element` has already lost raw duplicate tokens and therefore begins at the post-token semantic boundary.

For XML-backed string parsing, canonical-valid ordinary names that are unsafe for XML transit, such as `a:b`, are encoded into deterministic, injective, self-decoding private names. They are decoded before canonical attribute admission; the temporary spelling never enters `$_attrs`. Invalid canonical names reject rather than being made valid by transport. Literal `hson:*` candidates use their separate metadata codec and still pass through the exact registry, so `hson:unknown` rejects. Authored names in either private transit domain reject on string, `Element`, raw-node, codec, and serializer boundaries.

## Source acceptance

All public HTML string constructors accept XML-compatible fragments after a
finite source normalization pass. Chrome and Firefox use native XML parsing.
The DOM-free reader runs synchronously in Node and Workers. Both feed the same
canonical conversion and validation.

- Meaningful text, multiple roots, and ordered siblings are accepted.
- Known HTML void tags can omit their closing syntax. Empty pairs from the
  Transform serializer and flags and supported unquoted attribute values are
  accepted. Ordinary HTML attributes keep the duplicate policy above.
- Text recognizes the five XML predefined entities, XML numeric references,
  `copy`, `nbsp` and `eacute`. Bare ampersands in ordinary text and literal
  unknown names in ordinary HTML attribute values retain their bounded
  conveniences. An unknown complete named reference in XML text rejects.
- A leading supported XML 1.0 declaration and a bare HTML doctype are treated as
  framing. DTD subsets, external IDs, declarations within the fragment, and
  external entities reject.
- Names and bindings must be legal after normalization. This includes
  underscore-leading VSNs and authored names such as `parsererror`. Reserved XML
  and XMLNS bindings are checked on their decoded values. Ordinary HTML names
  are case-folded. SVG names and namespaced XML names preserve case.
- Crossed or missing closing tags, unterminated comments, malformed attributes,
  and undeclared XML prefixes reject. Implied closing tags, foster parenting,
  malformed-comment recovery and diagnostic-dependent retries are outside this
  source contract.
- Source limits are 4 Mi UTF-16 code units, 16 Mi normalized code units, 127
  authored element levels, 100,000 opening tags, 256 attributes per opening tag
  and 64 in-scope namespace prefixes.

Reserved transport tags are lowered before an ordinary HTML element is constructed. `<_hson_obj>` establishes object mode; `_hson_arr` and `_hson_ii` preserve array structure; `_hson_val` retains non-string scalar type. `_hson_elem` is internal only and is forbidden as a serialized HTML carrier.

Strings use HTML text. When text topology or XML-hostile code units require exact evidence, a preceding `<!--hson-text:<lowercase UTF-16 hex>-->` annotation identifies one semantic leaf. Detached strings use this annotation and text under `_hson_obj`; detached typed values use `_hson_val` under `_hson_obj`. `_hson_str` is internal only and forbidden as an HTML carrier. Malformed reserved annotations reject on trusted ingress.

---

## Environment and trust

Use the same `hson-live/transform` import in Node, a Node worker thread, and
browser Workers. Ordinary Window builds select the `browser` condition. Worker
builds select `worker`, which takes precedence when both conditions apply.
For esbuild, use `conditions: ["worker"]` on the Worker build and keep the
Window build on the ordinary browser profile. Webpack's `webworker` target
activates the Worker condition. Node selects the published headless reader by
default. No runtime registration or application-provided parser is required.
[esbuild conditions](https://esbuild.github.io/api/#conditions) · [webpack resolution](https://webpack.js.org/configuration/resolve/#resolveconditionnames)

A supplied native `Element` is the source root. Transform snapshots that
element and its descendants directly. The internal `queryDOM` and `queryBody`
helpers traverse selected children. LiveTree graft preserves its native
Element correspondence and same-runtime identity through its own admission path.

`fromTrustedHtml` admits supported source without sanitation.
`fromUntrustedHtml` validates the original source and HSON claims first,
applies a finite HTML tag and attribute policy, then validates the surviving
graph. Window ingress also runs DOMPurify on the private inert XML tree. Headless
ingress applies the shared filter to decoded nodes. Blocked tags, foreign
namespaces and custom elements are removed with their subtrees. Standalone SVG
and all-removed input reject. The policy strips inline handlers and styles,
checks decoded link and image URLs, and applies `noopener noreferrer` to links
that can open a new browsing context. The headless filter implements this
portable policy and does not promise general DOMPurify equivalence.

Authored `hson:quid` claims reject on both paths before sanitation, including
claims on a subtree that would be removed. Malformed or misplaced registered
markers and HSON metadata reject during source admission. Native mounting and
SSR separately qualify the browser realization plan.

---

## Round-trip contract

Serializer-owned node -> HTML -> node transport preserves structural mode, typed values, ordered and empty text items, attributes, metadata, and `-0` on supported canonical graphs. Ordinary literal tag names must be XML qualified names. Object member keys can use their registered encoded spelling. Generic Transform RAWTEXT nodes with child elements or object/array/value content remain outside this HTML transport; the serializer rejects them rather than silently flattening their structure. HsonDocument admission excludes those shapes for `style` and `script`. Arbitrary authored HTML still passes through the documented HTML normalization rules and does not promise:

- the original source string;
- comments or layout-only whitespace;
- tag/attribute case on every path;
- raw style attribute spelling;
- namespace declaration spelling; or
- source-level distinctions that the HTML parser does not place in the graph.

HTML and JSON use different cluster semantics. `_hson_elem` preserves ordered markup and duplicate tags; `_hson_obj` preserves unique JSON properties; and `_hson_arr` preserves arrays. Cross-format serialization may expose literal VSN scaffolding where the target format otherwise could not express the source structure.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
