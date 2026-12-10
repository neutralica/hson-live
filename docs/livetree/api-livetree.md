#### hson-live / hson.terminalgothic.com

# LiveTree API
Updated: 2026-07-13

This is the current public LiveTree-facing reference. For the architecture and
behavioral model, see [LiveTree](../hson-livetree.md). For stylesheet details, see
[CSS APIs](api-css-manager.md).

LiveTree is independently usable. Its constructors create or graft a LiveTree
directly; LiveMap, Mirror, Locus, and LiveHost are optional integrations, not
prerequisites. Detached construction and graph mutation work before DOM
attachment, while DOM reads, events, canvas, and rendered CSS naturally require
a browser document and an applicable projection.

---

## Public Constructors

### Transform Pipeline

```ts
hson.fromUntrustedHtml(input)
hson.fromTrustedHtml(input)
hson.fromJson(input)
hson.fromHson(input)
hson.fromNode(node)
```

Every transform constructor returns a normalized-source surface with:

```ts
.toNode()
.toHtml()
.toJson()
.toHson()
```

HTML trust is selected at ingress with `fromTrustedHtml` or
`fromUntrustedHtml`; transform outputs do not expose a generic sanitizer.

Hson text parses directly to the canonical graph:

```ts
const node = hson.fromHson(source).toNode();
```

The Hson-source surface retains `.toHson().serialize()` and all other output
projections. Canonical graph access uses the source-level `.toNode()` terminal.

After `toHson()`, readable Hson is the default and these Hson options compose:

```ts
.noBreak()
.withOptions(options)
.serialize()
```

`noBreak` produces canonical compact Hson. Ordinary portable Hson output
always omits generated `quid`; it does not mutate the graph, touch the identity
registry, or remove array `index` metadata. Hson serialization is delayed
until `serialize()` so options selected after `toHson()` take effect. The former
`spaced`, `linted`, and `lineLength` options are not part of this surface.

Ordinary JSON and Transform HTML serialization omit generated QUID metadata.
`.toHtml()` means Hson transport HTML, not browser SSR realization HTML.

Normal browser projection is derived from the same internal realization plan
used by exact continuation and its internal SSR serializer. Derived `<tbody>`
wrappers and template-content targeting are realization-only. Ordinary adjacent
text leaves are separated by private `hson-boundary` comments; explicit empty
leaves are represented by an evidence-only Hson boundary marker. Raw DOM
`childNodes` can observe these comments. They do not enter canonical data,
captures, equality, revisions, selector element-sibling semantics, or QUID
indexes.

### LiveTree Facade

```ts
hson.liveTree.fromUntrustedHtml(input)
hson.liveTree.fromTrustedHtml(input)
hson.liveTree.fromJson(input)
hson.liveTree.fromHson(input)
hson.liveTree.fromNode(node)
hson.liveTree.queryDom(selector).graft()
hson.liveTree.queryBody().graft()
hson.liveTree.create
```

Use `queryDom`, not `queryDOM`.

Public `from*` source selection requires one named branch. A ROOT/ELEM carrier
is qualified in full before extracting its sole branch; empty carriers, extra
branches and meaningful sibling text reject. Public raw `new LiveTree(node)`
expects a named branch directly; `fromNode` additionally supports that qualified
single-branch source carrier.

Public raw input is descriptor-captured into a private mutable owned graph.
`tree.node !== input`; construction does not mutate or freeze caller input, and
later caller changes do not affect the tree. Valid named element branches and
object/array-mode branches retain their contextual relationships. Invalid raw
storage rejects before normalization or identity registration. Public supplied
QUID claims reject, including metadata in an active tree's `node` observation.
New local identity is issued on the admitted owned graph. Fresh construction
materializes storage by structural occurrence: repeating one source object twice
creates two independent owned subjects, including their content, attributes and
styles. Incidental source sharing is not active runtime identity. Generic
Transform snapshots keep their separate sharing-preserving contract.

Existing handles and internally proven ownership handoffs retain references
and identity continuity. This includes linked/Mirror/LiveMap/continuation paths
and non-destructive managed DOM graft/adoption.

Public `create.p(markup)`, SVG helpers and detached markup helpers parse and
qualify their source before constructing identity-bearing branches. Authored
markup has no authority to import generated QUIDs. A matching single root is
required, and SVG fragment selection does not discard meaningful siblings or
text. Trusted markup remains trusted; untrusted facade sources retain the
existing sanitizer. These rules do not imply full HTML/XML transport closure.

A direct HTML or SVG `Element` is the source root, not an `innerHTML` snapshot.
Its attributes, metadata, and descendants enter the graph. `queryDom` and
`queryBody` likewise graft the selected Element itself. This differs from the
lower-level Transform `queryDOM`/`queryBody` snapshot helpers, which
intentionally parse only selected children/body content.

Graft adopts graft-compatible ordinary Elements in place: the selected root
and its ordinary descendants keep exact DOM object identity, while required
`hson:quid` metadata is installed. Ordinary attributes and styles are not
rebuilt from the parsed graph. To retain LiveTree's canonical child-index
semantics, graft removes comments, ignored whitespace, empty/unrepresented
nodes, and recreates represented Text nodes in parser-canonical form. Text and
Comment identity, text-anchored Ranges, and MutationObserver silence are not
guaranteed. Physical `_hson_*` carrier Elements and HTML/SVG namespace shapes
that cannot satisfy current mutation semantics reject before normalization.
Graft captures initial structure only; later direct DOM structural writes are
not automatically synchronized back into LiveTree.

Valid supplied QUIDs are preserved and missing required QUIDs are added;
malformed, duplicate, reused, conflicting, or otherwise inadmissible QUIDs
reject. QUID attribute writes may synchronously invoke custom-element
reactions. Graft verifies the retained realization after those reactions and
before publishing runtime ownership. Incompatible synchronous mutations and
overlapping graft attempts on the same, ancestor, or descendant subtree
reject. Failure does not publish a successful adoption and does not
intentionally replace retained ordinary Elements during rollback, but graft
cannot transactionally undo arbitrary application side effects performed by a
custom-element callback.

---

## Core LiveTree

### Explicit async document authoring

Ordinary `LiveTree` remains genuinely synchronous. `tree.async` returns an
`AsyncLiveTree` facade whose authoring methods return Promises; `.sync` returns
the exact originating ordinary tree (including its more specific subtype).

```ts
const authored = await tree.async.attrs.set("title", "accepted");
await authored.text.add("done");
authored.sync.dom.el();
```

The first facade contains attrs `set`, `setMany`, `drop`, `dropMany`, `clear`,
and `replace`; flags `set`/`clear`; id `set`/`clear`; classlist `set`, `add`,
`remove`, `toggle`, and `clear`; text `set`, `add`, and `insert`; form
`setValue`/`setChecked`; exact `empty()`; and non-root terminal `remove()`.
There are no reads or DOM/runtime/listener/binding/creation APIs on this facade.

Standalone settlement follows the completed local LiveTree operation. Local
Mirror settlement follows the synchronous canonical LiveMap commit. Hosted
settlement requires authoritative success and matching Echo logical-map,
incarnation, and `completionRev` convergence. Mirror and DOM realization are
not part of hosted success. Use `.sync` for projected/runtime reads and inspect
Mirror health independently. A hosted canonical mutation attempted through
ordinary LiveTree—including through `.async.sync`—throws synchronously before
enqueueing any request.

`tree.node` and `tree.hostRootNode()` return `ReadonlyHsonNode`: fresh detached,
deeply frozen observations on every invocation. The latter observes the stored
historic root, which need not equal the current subject or current parent root.
Neither observation grants mutation or runtime identity authority. Earlier
observations remain unchanged after authorized mutation. Existing runtime QUIDs
remain visible, but reading never issues or registers identity. Runtime scalar
styles, selected-value arrays, typed style units (including own-present
`undefined`) and exact relationship/optional-container presence are preserved.
Unsupported runtime storage fails explicitly rather than being repaired.

Use `attrs`, `style`, `text`, `form`, content and lifecycle operations to mutate
the tree. Internal linked and ownership handoffs resolve actual registered
subjects and stored historic context independently of these public observations.
Mutable `HsonNode` remains the raw authoring/admission type; the readonly runtime
observation type does not widen public raw admission or portable QUID policy.

`adoptRoots(root)` requires an actual same-runtime owned graph object. Detached
observations, copied roots and unregistered inputs cannot establish historic-root
authority; rejection preserves the existing context. Internal owned ROOTs and
sparse linked roots qualify by runtime provenance without requiring a QUID.
Internal handle inheritance instead carries forward an authenticated active
same-runtime handle's pinned context, even after the historic root retires.
It neither re-registers that root nor permits public unregistered-root adoption.

```ts
tree.node
tree.quid
tree.hostRootNode()
tree.adoptRoots(root)
tree.append(branch, index?)
tree.empty()
tree.detachContents()
tree.detach()
tree.remove()
tree.isDisposed
tree.cloneBranch()
tree.bind
```

### Lifecycle

- `empty()` terminally disposes every direct content subtree and all of its
  descendants. The caller, its QUID, metadata, attributes, managers, DOM
  mapping, listeners, and CSS remain active and the method is chainable.
- `detachContents()` removes the exact ordered contents without destroying
  identity or runtime state. It returns `DetachedLiveContent`, whose
  `appendTo(target)` transfers that content once to a new active owner.
- `detach()` unlinks and unmounts this branch while retaining its Hson graph,
  QUIDs, metadata, mappings, listeners, CSS, disposables, and current bindings.
  It returns `1` for a transition and `0` when already detached.
- `remove()` requests terminal removal and returns `void`. Standalone and local
  Mirror authority complete synchronously; hosted Mirror submits the request
  through Echo and removal becomes visible after authoritative acceptance.
  Repeated calls remain safe. Every retained alias eventually reports
  `isDisposed === true`; meaningful APIs throw `LiveTreeDisposedError` with
  code `LIVETREE_DISPOSED`.

Detached DOM is retained as the same off-document projection. Reattachment
therefore preserves attached element listeners and current runtime state rather
than rebuilding an equivalent element. A branch has at most one parent;
appending an attached branch throws `LiveTreeAlreadyAttachedError`. Browser-owned
`documentElement`, `head`, and `body` roots throw `LiveTreeProtectedRootError`
for `detach()` and `remove()`; ordinary application roots are removable. A
`Document` is not an Hson element and therefore cannot currently be wrapped by
LiveTree; any future document adapter is covered by the same protection policy.

Owned structural writes qualify their complete receiving context before mutation.
Ordinary append accepts element branches and rejects OBJ/ARR-mode crossings,
duplicate subjects, overlapping forests, cycles and existing attachments. Multiple
handles for one subject remain valid; a detach/reuse move preserves that subject.
Batch attachment and tag creation preflight the whole request.

Removing the last element-content item removes its now-empty ELEM relationship,
leaving the ordinary owner empty. Empty OBJ/ARR relationships and internal ROOT[]
ownership remain intact. Detached element contents merge into the destination's
one ELEM relationship while retaining exact child references and text order,
including adjacent and empty STR nodes. Failed transfer leaves the single-use
capability available for a valid retry. Incompatible data/element transfer rejects.
Namespace compatibility follows the receiving child context in the shared
realization plan: SVG `foreignObject` receives HTML children. Valid transfer
retains native Element references throughout nested namespace transitions.

Text writes preserve the receiver's relationship role. Scalar OBJ relationships
support lawful scalar replacement; text cannot be appended directly inside ARR or
beside named OBJ members. Clearing an object member rejects if it would remove
its required relationship. New and displaced text receives appropriate runtime,
parent and native-node bookkeeping.

Native child reconciliation/cleanup precedes new identity publication or terminal
resource retirement. Final identity-attribute writes remain transactional: failure
restores operation-owned graph, native placement, mappings and active claims, but
issued history survives if callbacks or native records could observe the values.
Successful realization notifications occur after coherent publication.

Realization notifications are post-commit and best effort. Each listener in the
notification's registration-order snapshot receives an attempt; a synchronous
listener exception cannot reject or reverse the completed mutation. Detached
capabilities are consumed and factory results and identities are complete before
notification. Validation, graph, DOM, identity and resource-cleanup failures
remain separate from this observer policy.

Observer errors use platform `reportError` when available. Without it, or when it
throws, the existing runtime-manager console reporting convention reports the
observer error and any reporting failure. Failures or inaccessible reporting
facilities are caught. If every available nonfatal reporting attempt fails, the
error remains unreported so the host and Worker can continue; no uncaught throw
is scheduled. This exceptional limitation does not suppress ordinary reportable
errors or transactional failures. Reporting does not interrupt fan-out.

Rollback-capable publication protects its exact ownership region against
conflicting synchronous LiveTree writes from native callbacks. Aliases share
that protection; independent regions and post-commit observer mutations remain
usable. Graft completes internal QUID issuance before writing native identity
attributes and protects issued history before any custom-element reaction or
queued MutationObserver evidence can expose it. Failed graft removes its active
claims and restores native state without making exposed QUIDs available again.

Reusable detach intentionally retains runtime registrations rather than
suspending them. Observers, timers, and subscriptions that are not already
lifecycle-owned may continue while the retained element is off-document.

Valid QUIDs already present on a local canonical graph remain available to
runtime realization. Ordinary portable Hson, JSON, and Transform HTML input
reject serialized generated QUID claims. Internal exact capture and local DOM
realization retain their own identity-sensitive paths.
Activation claims QUIDs and enforces uniqueness atomically. Detach and
reattachment retain identity, `cloneBranch()` assigns fresh identity throughout
the clone, terminal removal releases active ownership while retaining the QUID
as issued for that runtime lifetime, and ordinary portable serialization omits generated QUID metadata without
changing the graph or runtime.

An ordinary graph supplying an issued-but-inactive QUID is rejected rather than
treated as restoration. Copying, serializing, decoding, or rebuilding equal
content supplies no continuation authority. `find.byQuid(q)` is absent after
terminal removal and cannot later retarget inside that runtime. Equal bytes may
be admitted in a separately created runtime.

The removed `removeSelf()` and `removeChildren()` compatibility methods have no
public aliases. Use `remove()` or `detach()` for the branch, and `empty()` or
`detachContents()` for its complete contents.

---

## DOM Helper

```ts
tree.dom.el()
tree.dom.htmlEl()
tree.dom.innerHtml
tree.dom.outerHtml
tree.dom.isConnected()
tree.dom.matches(sel)
tree.dom.contains(other)
tree.dom.contains.node(node)
tree.dom.contains.target(target)
tree.dom.contains.tree(other)
tree.dom.rect()
tree.dom.closest(sel)
tree.dom.parent()
tree.dom.computed()
tree.dom.computedProp(name)
tree.dom.clientRects()
tree.dom.scrollSize()
tree.dom.clientSize()
tree.dom.treeFromEl(el, label?)
tree.dom.doc
```

Document helper:

```ts
tree.dom.doc?.elementAtPoint(x, y)
tree.dom.doc?.elementsFromPoint(x, y)
tree.dom.doc?.treeAtPoint(x, y)
tree.dom.doc?.treesFromPoint(x, y)
```

Strict DOM helper:

```ts
tree.dom.must.el(label?)
tree.dom.must.htmlEl(label?)
tree.dom.must.innerHtml
tree.dom.must.outerHtml
tree.dom.must.rect(label?)
tree.dom.must.closest(sel, label?)
tree.dom.must.parent(label?)
tree.dom.must.treeFromEl(el, label?)
tree.dom.must.computed(label?)
tree.dom.must.computedProp(name, label?)
tree.dom.must.clientRects(label?)
tree.dom.must.scrollSize(label?)
tree.dom.must.clientSize(label?)
tree.dom.must.doc
```

---

## Querying

### `find`

```ts
tree.find(query)
tree.find.byId(id)
tree.find.byQuid(quid)
tree.find.byAttribute(attr, value)
tree.find.byFlag(flag)
tree.find.byClass(className)
tree.find.byData(key, value)
tree.find.byTag(tag)
```

The search includes `tree` itself. String queries support hson-live's limited
selector syntax, not arbitrary CSS selectors. `byClass` compares the complete
stored class attribute rather than testing one whitespace-separated token.

String queries accept one simple compound selector: a leading alphanumeric tag,
`#id`, one or more `.class` parts, and `[attr="value"]`. They do not support
combinators, selector lists, pseudo selectors, namespaces, or escaping. A bare
`[attr]` is parsed but currently adds no presence constraint; use `byFlag()` or
an object query instead. Multiple `.class` parts are joined and compared as one
complete class string.

Strict variants:

```ts
tree.find.must(query, label?)
tree.find.must.byId(id)
tree.find.must.byQuid(quid)
tree.find.must.byAttribute(attr, value)
tree.find.must.byFlag(flag)
tree.find.must.byClass(className)
tree.find.must.byData(key, value)
tree.find.must.byTag(tag)
```

SVG-narrowing variants:

```ts
tree.find.asSvg(query)
tree.find.asSvg.byId(id)
tree.find.asSvg.byQuid(quid)
tree.find.asSvg.byAttribute(attr, value)
tree.find.asSvg.byFlag(flag)
tree.find.asSvg.byClass(className)
tree.find.asSvg.byData(key, value)
tree.find.asSvg.byTag(tag)

tree.find.must.asSvg(query, label?)
tree.find.must.asSvg.byId(id)
tree.find.must.asSvg.byQuid(quid)
tree.find.must.asSvg.byAttribute(attr, value)
tree.find.must.asSvg.byFlag(flag)
tree.find.must.asSvg.byClass(className)
tree.find.must.asSvg.byData(key, value)
tree.find.must.asSvg.byTag(tag)
```

### `findAll`

```ts
tree.findAll(query)
tree.findAll([queryA, queryB])
tree.findAll.id(idOrIds)
tree.findAll.byId(id)
tree.findAll.byIds(...ids)
tree.findAll.byAttribute(attr, value)
tree.findAll.byAttr(attr, value)
tree.findAll.byAttrs(attr, value)
tree.findAll.byFlag(flag)
tree.findAll.byFlags(flag)
tree.findAll.byClass(className)
tree.findAll.byData(key, value)
tree.findAll.byTag(tag)
```

Array queries concatenate each query's matches without deduplication.

Strict variants:

```ts
tree.findAll.must(query, label?)
tree.findAll.must.id(idOrIds)
tree.findAll.must.byId(id)
tree.findAll.must.byIds(...ids)
tree.findAll.must.byAttribute(attr, value)
tree.findAll.must.byAttr(attr, value)
tree.findAll.must.byAttrs(attr, value)
tree.findAll.must.byFlag(flag)
tree.findAll.must.byFlags(flag)
tree.findAll.must.byClass(className)
tree.findAll.must.byData(key, value)
tree.findAll.must.byTag(tag)
```

Structural query shape:

```ts
type HsonQuery = {
  tag?: string;
  attrs?: Partial<HsonAttrs>;
  meta?: Partial<HsonMeta>;
  text?: string | RegExp;
};
```

Tag matching is case-insensitive. Specified `attrs` and `meta` entries are
conjunctive. A query attribute value of `true` tests presence; ordinary values
use strict equality. `text` searches recursively collected primitive content:
a string is a substring test and a `RegExp` is tested after resetting
`lastIndex`.

---

## TreeSelector

```ts
selector.array()
selector.length
selector.first()
selector.last()
selector.at(ix)
selector.each(fn)
selector.map(fn)
selector.filter(fn)
selector.removeAt(ix)
selector.removeAll()
```

`removeAt(ix)` reports whether the selection contained that index, not whether
the node was newly detached. `removeAll()` returns the number of selected
handles it attempted to remove.

Broadcast manager proxies:

```ts
selector.listen
selector.style
selector.css
selector.data
```

Broadcasting applies to calls on these top-level manager proxies. Nested
manager surfaces are not recursively broadcast.

---

## Creation

Detached:

```ts
hson.liveTree.create.tag(tag, source?)
hson.liveTree.create.tags(tags)
hson.liveTree.create.prepend()
hson.liveTree.create.at(index)
hson.liveTree.create.div(source?)
hson.liveTree.create.svg(source?)
hson.liveTree.create.canvas(source?)
```

Bound to a tree:

```ts
tree.create.tag(tag, source?)
tree.create.tags(tags)
tree.create.prepend()
tree.create.at(index)
tree.create.div(source?)
tree.create.svg(source?)
tree.create.canvas(source?)
```

The helper also exposes direct HTML tag helpers and direct SVG tag helpers.
In SVG scope, child creation uses SVG namespace semantics.

---

## Content

```ts
tree.content.count()
tree.content.at(ix)
tree.content.first()
tree.content.all()
tree.content.deep()
tree.content.mustOnly(opts?)
tree.content.markup.innerHTML
tree.content.markup.outerHTML
```

Content helpers operate on effective element children. They skip primitive
leaves, skip VSN leaves, and unwrap structural VSN containers.

---

## Text and Form

Text:

```ts
tree.text.set(value)
tree.text.add(value)
tree.text.insert(ix, value)
tree.text.overwrite(value)
tree.text.get()
```

Form:

```ts
tree.form.setValue(value, opts?)
tree.form.getValue()
tree.form.setChecked(value, opts?)
tree.form.getChecked()
tree.form.setSelected(value, opts?)
tree.form.getSelected()
```

Standalone form setters operate on current native properties. In a Document
binding, the sync and async `setValue` and `setChecked` methods author
attributes. Inputs reflect these as defaults and follow the browser's dirty
state rules. Textarea defaults come from child text and select defaults from
the options' `selected` attributes. Bound `setSelected` rejects.

Form options:

```ts
type SetNodeFormOpts = {
  silent?: boolean;
  strict?: boolean;
};
```

---

## Attributes

```ts
tree.attrs.get(name)
tree.attrs.must.get(name)
tree.attrs.has(name)
tree.attrs.keys()
tree.attrs.set(name, value)
tree.attrs.setMany(values)
tree.attrs.drop(name)
tree.attrs.dropMany(names)
tree.attrs.clear()
tree.attrs.replace(values)
```

LiveTree attributes use the same canonical graph value domain as
Document LiveMap: finite Hson primitives (`string`, `boolean`, `number`, and
`null`) plus canonical structured inline-style storage for `style`. This flat storage
is distinct from the nested Part `CssMap` authoring grammar; selector/pseudo/media
branches are not inline attribute values. `attrs.get()` returns
`undefined` only for absence. The values `false`, `0`, `null`, and `""` remain
present and are returned without truthiness coercion. `attrs.must.get()` throws
the structured `LiveTreeAttributeError` code `LIVETREE_ATTRIBUTE_NOT_FOUND`
when a valid public name is absent.

Structured reads are recursively detached and frozen. `attrs.keys()` returns a
fresh frozen list in lexical order over the complete public attr bag, including
flag-form members, while excluding `$_meta` and persisted QUID identity. Attrs
reject malformed and protected `hson:*` names;
every `data-*` name remains application-owned.

`attrs.set()` never deletes: `false` and `null` are canonical stored values,
while `undefined` is rejected. Use `attrs.drop()` for explicit single-name
deletion. `setMany()` overlays a complete validated input onto existing
ordinary attrs; `dropMany()` ignores valid absent and duplicate names;
`clear()` removes all attrs; and `replace()` installs the exact supplied bag.
Bulk calls validate and derive one canonical final bag
before changing graph or DOM state, and canonical equality is a no-op.

The Hson graph owns value distinctions. DOM attributes are only a projection:
strings and finite numbers use deterministic text, `true` projects as a present
empty attribute, `false` and `null` have no textual DOM attribute, and
structured style uses the established style serializer. This textual overlap
does not erase the distinct canonical values returned by `attrs.get()`.

Flags:

```ts
tree.flags.has(name)
tree.flags.set(...names)
tree.flags.clear(...names)
```

Flags are a semantic view over the same complete attr bag. `flags.has(name)` is
true exactly when the own attr value equals its canonical name;
`flags.set(...names)` atomically writes that form; and `flags.clear(...names)`
removes only members currently in that exact form. Thus
`attrs.set("selected", "selected")` is observable as a flag, while replacing
the value with another string makes it non-flag-form. `style` is not a semantic
flag. Complete attr replacement still preserves persisted QUID identity,
protected metadata, tag, and content.

Dataset:

```ts
tree.data.set(key, value)
tree.data.setMany(map)
tree.data.get(key)
tree.data.drop(key)
```

ID:

```ts
tree.id.get()
tree.id.set(id)
tree.id.clear()
```

Class:

```ts
tree.classlist.get()
tree.classlist.has(name)
tree.classlist.set(cls)
tree.classlist.add(...names)
tree.classlist.remove(...names)
tree.classlist.toggle(name, force?)
tree.classlist.clear()
```

---

## Inline Style

```ts
tree.style.set.backgroundColor(value)
tree.style.set["background-color"](value)
tree.style.set.var(name, value)
tree.style.setProp(prop, value)
tree.style.setMany(map)
tree.style.remove(prop)
tree.style.clear()
tree.style.get.property(prop)
tree.style.get.backgroundColor()
tree.style.get["background-color"]()
tree.style.get["--var-name"]()
tree.style.get.vars(names)
tree.style.getMany()
tree.style.var.name(name)
tree.style.var.key(name)
tree.style.var.set(name, value)
tree.style.var.value(name)
```

---

## QUID-Scoped CSS

```ts
tree.css.set.backgroundColor(value)
tree.css.set["background-color"](value)
tree.css.set.var(name, value)
tree.css.setProp(prop, value)
tree.css.setMany(map)
tree.css.remove(prop)
tree.css.clear()
tree.css.get.property(prop)
tree.css.getMany()
tree.css.var.name(name)
tree.css.var.key(name)
tree.css.var.set(name, value)
tree.css.var.value(name)
tree.css.selector(pattern)
tree.css.media(query)
tree.css.supports(cond)
tree.css.layer(layerName)
```

CSS sub-managers:

```ts
tree.css.atProperty.register(input)
tree.css.atProperty.registerMany(inputs)
tree.css.atProperty.unregister(name)
tree.css.atProperty.has(name)
tree.css.atProperty.get(name)

tree.css.keyframes.set(input)
tree.css.keyframes.setMany(inputs)
tree.css.keyframes.delete(name)
tree.css.keyframes.has(name)
tree.css.keyframes.get(name)

tree.css.anim.begin(spec)
tree.css.anim.restart(spec)
tree.css.anim.beginName(name)
tree.css.anim.restartName(name)
tree.css.anim.end(mode?)
tree.css.anim.setPlayState(state)
tree.css.anim.pause()
tree.css.anim.resume()
```

---

## LiveMap Binding

Bindings read the current data or document LiveMap passive location
immediately, subscribe to later changes, and return a disposer function.
`library.at(path)` is the source endpoint after family selection:

```ts
const dispose = tree.bind.text(map.data.must("state").at(["profile", "name"]));
dispose();
```

Initial synchronization is a synchronous location `snap()`. The binding then
registers `watch(...)`, which has no initial callback of its own. Because watch
is snapshot-aware, data bindings converge after `restore()`; a successful
equal-value restore also reapplies the destination once.

Complete surface:

```ts
tree.bind.path(location, (tree, value, previous) => {})
tree.bind.paths(locations, (tree, values, previous) => {})

tree.bind.text(location, (value, previous) => text)
tree.bind.textPaths(locations, (values, previous) => text)

tree.bind.attr(location, name, (value, previous) => attrValue)
tree.bind.attrs(location, (value, previous) => attrs)
tree.bind.attrsPaths(locations, (values, previous) => attrs)

tree.bind.css(location, (value, previous) => cssMap)
tree.bind.cssPaths(locations, (values, previous) => cssMap)
```

Each source is a genuine passive location returned by data or document
`library.at(path)` (including the identical location returned through a proxy
`$_` escape). Multi-source methods preserve heterogeneous tuple positions and
may combine locations from different maps. Raw callbacks receive the source's
exact detached value domain. Document locations therefore yield
`HsonNode | Primitive | undefined`; they retain their existing fixed-coordinate
semantics and restore convergence supplied by `watch(...)`.

The mapper is optional for data `text` and `attr`, preserving their
historical conversion behavior. A broad document location can contain an Hson
node, so document `text` and `attr` require an explicit formatter. No Hson or
JSON serialization is implicit. Explicit mappers on `text`, `textPaths`,
`attr`, `attrs`, `attrsPaths`, `css`, and `cssPaths` may inspect, extract, or
deliberately serialize document values. When a document source is truthfully
primitive-only, default text conversion is `String(value ?? "")`; default
attribute conversion uses the existing boolean/drop policy. A structured
document value that reaches either primitive destination without a formatter
throws before destination mutation.

Attribute bindings route mapped values of `false`, `null`, or `undefined`
through `attrs.drop()` before canonical `attrs.set()` is called. CSS mapper
entries with `null` or `undefined` remove the corresponding QUID-scoped
declaration.

Each callback receives the previous value(s), initially `undefined`. A
multi-source binding subscribes to every listed location; its disposer removes all
subscriptions. When one location publishes, the binding snapshots every source
again and applies one current complete tuple for that watcher callback. Multiple
affected locations can therefore produce multiple complete-tuple applications
for one same-map commit.

---

## Events

### Local actions and authored clicks

`tree.actions.define(name, handler, options?)` adds a local action to the owning
tree. Descendants and aliases of the same graph share its registry. Independently
created roots have separate registries. A detached subtree uses its own root
for new registry access, and reattachment restores access to the destination's
registry. Installed subscriptions keep their resolved action across detach and
reattachment. Terminal removal of the original action owner releases those
subscriptions, including on subjects that have moved to another root.

```ts
const tree = hsonLiveTree.queryDom("#panel-controls").graft();
const button = tree.find.must.byTag("button");
const panelSchema = Hson.schema`<hson:schema:data <object <'open' <boolean>>>>`;

tree.actions.define("PANEL_TOGGLE", ({ tree }, args) => {
  const open = args?.entries()?.find(([name]) => name === "open")?.[1].scalar();
  tree.attrs.set("data-open", open === true ? "yes" : "no");
  return args;
}, { args: { required: true, schema: panelSchema } });

const result = await tree.actions.trigger("PANEL_TOGGLE", { open: true });
const subscription = button.listen.event(`
  <hson:event on:click local:PANEL_TOGGLE open:data={true} <> >
`);
subscription.off();
```

Handlers receive `(context, args)`. `context.tree` is the owning root handle.
An authored listener also supplies the receiving handle as `context.subject`
and the native `context.event`. Arguments arrive as exact `HsonDataValue` when
present and `undefined` when omitted. Present arguments are Data objects, and
`{}` counts as present. A Schema checks the object and its fields.
`args.required: true` requires the object. Duplicate Action names throw.

`trigger` starts execution immediately and resolves to `{ ok: true, result? }`
or `{ ok: false, error: { message, cause } }`. Both synchronous and asynchronous
return values are admitted as exact Data. Definitions live in memory and
outlast individual listeners and child removal. Removing the owning root
retires its registry.

`listen.event(source)` accepts one `<hson:event>` declaration with `on:click`,
`on:pointer:down`, `on:pointer:move`, `on:pointer:up`, `on:pointer:cancel`,
`on:key:down`, `on:key:up`, `on:input`, `on:change`, `on:submit`, or `on:formdata`, one `local:` action, and an empty outcome object `<>`. The declaration
may include `once`, `stopProp`, and named arguments such as `title:str="Example"`,
`x:num="-0"`, `ready:bool="false"`, `tags:arr={["one","two"]}`, or `settings:data={<open true>}`. Declare zero arguments to
supply `undefined`. Pointer declarations can use whole native lookups such as
`id:num=^{pointer.pointerId}` and `primary:data=^{pointer.isPrimary}`.
Key declarations use `key`, as in `pressed:str=^{key.key}` and
`repeat:data=^{key.repeat}`. Input and change declarations follow the browser's
`Event.target`, as in `value:str=^{input.target.value}` and
`checked:data=^{change.target.checked}`. The subject remains the LiveTree handle
that owns the declaration, even when the event originated on a descendant.
The listener captures native values during dispatch and checks the assembled
arguments against the Action Schema.
Submit declarations can read `submit.target.id` and `submit.submitter.name`;
traversing a null submitter fails clearly. Formdata declarations can read
`formdata.target.id` and invoke `formdata:get("email")`, `formdata:getAll("tag")`,
or `formdata:has("upload")` on the existing native `FormDataEvent.formData`.
Use `str`, `arr`, and `bool` respectively, or `data`. Missing `get` results remain
null even under `str`; the Action Schema decides whether null is acceptable.
Selected Files cannot enter Data. Local Actions can synchronously mutate the
original collection via `ctx.event.formData`; the browser continues without
awaiting the Action. HSON never constructs FormData or cancels submission implicitly.
[Supported native properties](../canonical-interactions.md#authored-event-arguments)

A standalone declaration has no Part scope. Its other arguments use
literals, which are checked before attachment when the entire object is resolved.
A missing action throws and requires a fresh registration attempt.
Unsupported flags, `host:` actions, nonempty outcomes, and pending fluent builder
settings reject.
If the subject has no DOM target, the call returns an inert subscription.
Events dispatched synchronously by an overridden `addEventListener` are
ignored during installation. If such a dispatch consumes a native `once`
listener, installation throws and leaves no subscription.

`off()` removes that native registration. If native removal throws, the
listener stops dispatching immediately. A later `off()` or terminal cleanup
of either owner retries removal. If an overridden `removeEventListener`
removes a listener and then throws during terminal cleanup, rollback can
restore that listener only at the end of the native listener list.

Event-driven failures reach LiveTree's
runtime reporter through `globalThis.reportError` where available, with the
original cause. The runtime uses its console fallback on platforms without
that reporter. Ordinary `tree.listen.onClick(callback)` remains a native
callback registration.

### Native callback builders

Base listener calls:

```ts
tree.listen.on(type, handler)
tree.listen.onCustom(type, handler)
tree.listen.onCustomDetail(type, handler)
```

Targets:

```ts
tree.listen.element
tree.listen.document
tree.listen.window
tree.listen.toDocument()
tree.listen.toWindow()
```

Options and modifiers:

```ts
tree.listen.once()
tree.listen.passive()
tree.listen.capture()
tree.listen.strict(policy?)
tree.listen.preventDefault()
tree.listen.stopProp()
tree.listen.stopImmediateProp()
tree.listen.stopAll()
tree.listen.clearStops()
```

Options, target selection, missing-target policy, and event-flow modifiers apply
to the next registration only. A registration attempt consumes that configuration,
including when its target is missing or strict resolution throws.

Convenience event methods:

```ts
tree.listen.onInput(fn)
tree.listen.onChange(fn)
tree.listen.onSubmit(fn)
tree.listen.onClick(fn)
tree.listen.onDblClick(fn)
tree.listen.onContextMenu(fn)
tree.listen.onMouseMove(fn)
tree.listen.onMouseDown(fn)
tree.listen.onMouseUp(fn)
tree.listen.onMouseEnter(fn)
tree.listen.onMouseLeave(fn)
tree.listen.onPointerDown(fn)
tree.listen.onPointerMove(fn)
tree.listen.onPointerUp(fn)
tree.listen.onPointerEnter(fn)
tree.listen.onPointerLeave(fn)
tree.listen.onPointerCancel(fn)
tree.listen.onTouchStart(fn)
tree.listen.onTouchMove(fn)
tree.listen.onTouchEnd(fn)
tree.listen.onTouchCancel(fn)
tree.listen.onWheel(fn)
tree.listen.onScroll(fn)
tree.listen.onKeyDown(fn)
tree.listen.onKeyUp(fn)
tree.listen.onFocus(fn)
tree.listen.onBlur(fn)
tree.listen.onFocusIn(fn)
tree.listen.onFocusOut(fn)
tree.listen.onDragStart(fn)
tree.listen.onDragOver(fn)
tree.listen.onDrop(fn)
tree.listen.onDragEnd(fn)
tree.listen.onAnimationStart(fn)
tree.listen.onAnimationIteration(fn)
tree.listen.onAnimationEnd(fn)
tree.listen.onAnimationCancel(fn)
tree.listen.onTransitionStart(fn)
tree.listen.onTransitionEnd(fn)
tree.listen.onTransitionCancel(fn)
tree.listen.onTransitionRun(fn)
tree.listen.onCopy(fn)
tree.listen.onCut(fn)
tree.listen.onPaste(fn)
```

Listener return value:

```ts
sub.off()
```

Tree-local event bus:

```ts
tree.events.on(type, handler)
tree.events.once(type, handler)
tree.events.emit(type, payload?)
```

---

## SVG

```ts
tree.svg.inScope()
tree.svg.viewBox.get()
tree.svg.viewBox.set(value)
tree.svg.viewBox.set(x, y, w, h)
tree.svg.viewBox.clear()
tree.svg.preserveAspectRatio.get()
tree.svg.preserveAspectRatio.set(value)
tree.svg.preserveAspectRatio.none()
tree.svg.preserveAspectRatio.clear()
tree.svg.d.get()
tree.svg.d.set(value)
tree.svg.d.clear()
tree.svg.fill.get()
tree.svg.fill.set(value)
tree.svg.fill.none()
tree.svg.fill.clear()
tree.svg.stroke.get()
tree.svg.stroke.set(value)
tree.svg.stroke.clear()
tree.svg.strokeWidth.get()
tree.svg.strokeWidth.set(value)
tree.svg.strokeWidth.clear()
tree.svg.vectorEffect.get()
tree.svg.vectorEffect.set(value)
tree.svg.vectorEffect.nonScalingStroke()
tree.svg.vectorEffect.clear()
tree.svg.bbox()
tree.svg.must.bbox(label?)
```

---

## Canvas

```ts
tree.canvas.inScope()
tree.canvas.el()
tree.canvas.ctx2d(settings?)
tree.canvas.pointer(ev)
tree.canvas.width.get()
tree.canvas.width.set(value)
tree.canvas.width.clear()
tree.canvas.height.get()
tree.canvas.height.set(value)
tree.canvas.height.clear()
tree.canvas.size.get()
tree.canvas.size.set(width, height)
tree.canvas.size.clear()
tree.canvas.display.size(opts?)
tree.canvas.display.match(opts?)
tree.canvas.display.match.watch(opts?)
tree.canvas.clear()
tree.canvas.clear(x, y, w, h)
tree.canvas.plot(fn, settings?)
tree.canvas.must.el(label?)
tree.canvas.must.ctx2d(settings?, label?)
tree.canvas.must.pointer(ev, label?)
tree.canvas.must.plot(fn, settings?, label?)
```

---

## Current Internal Node Shape

```ts
type HsonNode = {
  $_tag: string;
  $_content: (HsonNode | Primitive)[];
  $_attrs?: HsonAttrs;
  $_meta?: HsonMeta;
};
```

VSN tag values remain strings such as `_hson_root`, `_hson_elem`, `_hson_obj`, `_hson_arr`,
`_hson_ii`, `_hson_str`, and `_hson_val`.

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0
