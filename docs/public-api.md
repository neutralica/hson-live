# Refined public API map

`hson-live` is a set of cooperating capabilities, not a framework lifecycle.
Use only the pieces an application needs. A standalone `LiveTree`, a local
`LiveMap`, a direct Document attachment, and local document continuation are all valid
without a Locus, Echo, or LiveHost.

The package root (`hson-live`) is the normal application and high-level
composition surface. Import specialist capabilities from the subpath that owns
them: `/hson` for core graph/value types and authoring, `/transform` for
conversion, `/livemap`, `/livetree`, `/echo`, `/locus`, `/ssr`,
and `/livehost` for their respective advanced APIs. `/locus/node` and
`/livehost/node` are Node-specific. Diagnostics are intentionally on
`/diagnostics` (and its named diagnostics entrypoints), not the root.

`hson-live/types` and `hson-live/diagnostics/test-exports` are retired. Do not
replace either with deep imports: removal from the root does not remove a
specialist capability from its owning public subpath.

## Roles, without a mandatory sequence

- **Hson authoring and Transform** create and convert the canonical Hson graph.
  `Hson.canonical` authors canonical text and `Hson.data` authors serialized Data text; `.document` authors `HsonAuthored` source for governed admission; `Hson.schema` compiles an immutable Schema object; `hsonTransform` is the DOM-free converter.
  Choose `fromTrustedHtml` only for input already trusted by the application;
  `fromUntrustedHtml` is the explicit sanitizing ingress. There is no output
  sanitizer and no `sanitizeBEWARE`.
- **HsonDataValue** is the authenticated immutable value used for Data and normalized action payloads/results. Use `data.entries()` for ordered inspection, `data.materialize()` for a detached JavaScript view, and `data.toHson()` for explicit `HsonData` text. Ordinary strings are literal Data; admit JSON/Hson source with `Hson.data.fromSource(source)`.
- **HsonDocument** is a canonical primitive string in document context. It can be converted to a detached graph and admits one or many top-level items;
  it carries no LiveMap authority or browser realization behavior.
- **Hson Schema** validates canonical authored data/graphs. Generated Schema evidence supplies `HsonFromSchema<typeof Schema>` for either Hson family and data-only `JsonFromSchema<typeof DataSchema>` for JS/JSON-shaped values. `HsonDataValue<S>` and `HsonDocument<S>` carry the corresponding Schema proof; `HsonData` is serialized Data text.
- **LiveMap and Libraries** own local canonical state. `hsonLiveMap.create` and
  `create` construct bare state. `hsonLiveMap.locus` constructs an
  authoritative governor; `hsonLiveMap.echo` constructs a replica governor or
  an endpoint-only participant. A Libraries map is one named aggregate
  authority, not one authority per library.
- **LiveTree** owns a live browser projection and can be used by itself.
  Styling is `tree.style`, `tree.css`, and `tree.css.global`; synchronization
  is automatic—there is no public `syncNow`. `tree.content` is a returned
  `ContentManager` capability, not an implementation applications construct.
- **Document attachment** uses `hsonLiveTree.attach(page)` to realize a selected
  Document Library in LiveTree. Call `tree.disposeAttachment()` to release
  that realization while keeping the source map.
- **Locus and Echo** are optional hosted authority and replica/session layers.
  Locus orders and authorizes authority work; Echo carries a replica through
  session and synchronization. Transport closure, semantic session termination, and
  terminal disposal are distinct application lifecycle decisions.
- **LiveHost** is the runtime-neutral application component created by
  `hsonLiveHost.create`; `LiveHostRuntime` is a bound runtime lifecycle handle.
- **Canonical interactions** persist portable event intent; they are not a
  replacement for ordinary imperative listeners.
- **SSR composition and continuation** render one captured cut, encode it for
  delivery if needed, then install/restore and continue an already exact DOM.

## Nine normal paths

All imports below are public package imports. Snippets marked *compile-only*
use application-owned inputs. The current entrypoint fixtures cover the public surfaces;
the documentation examples are independently checked during reconciliation. Existing acceptance tests named below are
runtime/browser evidence, not proof that every documentation line executed.

### 1. Transform only — deterministic local conversion

```ts
import { hsonTransform } from "hson-live/transform";

const canonical = hsonTransform.fromUntrustedHtml(userHtml).toHson().serialize();
const transportHtml = hsonTransform.fromHson(canonical).toHtml().serialize();
```

The Transform facade also has `fromTrustedHtml`, `fromJson`, `fromHson`,
`fromBinary`, and `fromNode`. This path has no LiveMap or browser dependency.
`TransformOutput` is the public output type. Runtime coverage: Transform and
trust-ingress acceptance tests.

### 2. Local LiveMap — state without hosting

```ts
import { hsonLiveMap } from "hson-live/livemap";
import { Hson } from "hson-live/hson";

const StateSchema = Hson.schema`<hson:schema:data <object <'count' <number>>>>`;
const map = hsonLiveMap.create({ state: { data: { count: 0 }, schema: StateSchema } });
map.data.must("state").at(["count"]).set(1);
const count = map.data.must("state").at(["count"]).snap();
```

For exact data rather than a materialized object, admit the explicit read with `Hson.data.fromSource(map.data.must("state").must.hson())`; action
handlers receive `HsonDataValue | undefined`, so inspect it or call
`payload === undefined ? undefined : payload.materialize()` instead of assuming application properties are on the
payload object. Runtime coverage: LiveMap mutation and Data-value acceptance
tests.

### 3. Standalone LiveTree — a graph-owning browser tree

```ts
import { hsonLiveTree } from "hson-live/livetree";
import { hsonTransform } from "hson-live/transform";

const tree = hsonLiveTree.fromNode(
  hsonTransform.fromTrustedHtml("<main><p>Ready</p></main>").toNode(),
);
tree.attrs.set("data-ready", "yes");
tree.css.set.color("rebeccapurple");
```

`tree.listen.onClick(callback)` attaches a native callback. For named runtime
execution, define an action on `tree.actions`, trigger it directly, or attach
an authored Hson declaration with `tree.listen.event(source)`. See [LiveTree
actions and authored clicks](livetree/api-livetree.md#local-actions-and-authored-clicks).

### 4. LiveMap Document attachment

```ts
import { hsonLiveMap } from "hson-live/livemap";
import { hsonLiveTree } from "hson-live/livetree";
import { hsonTransform } from "hson-live/transform";
import { Hson } from "hson-live/hson";

const PageSchema = Hson.schema`<hson:schema:document any>`;
const map = hsonLiveMap.create({
  page: { document: hsonTransform.fromTrustedHtml("<main/>").toNode(), schema: PageSchema },
});
const tree = hsonLiveTree.attach(map.doc.must("page"));
const main = tree.find.must.byTag("main");
main.attrs.set("title", "Ready");
tree.disposeAttachment();
```

The authored root is completed to an `html/head/body` page before admission.
For a governing Schema, describe that [complete page](livemap/api-livemap.md#complete-governed-documents).
LiveMap accepts governed edits and owns the graph. The returned LiveTree owns
its native realization and exposes its status through `tree.realization`.

### 5. Hosted library-registry authority and replica

```ts
import { hsonLiveMap } from "hson-live/livemap";

const authority = hsonLiveMap.locus.create({
  page: { document: "<main/>", access: "shared" },
}, {
  authorizeProjection: () => ({ libraries: ["page"] }),
});
const session = await authority.session.create({ libraries: ["page"] });
const transport = hsonLiveMap.echo.transport.websocket({ url: "wss://example.test/echo" });
const echo = await hsonLiveMap.echo.create({ now: session.now(), credential: session.credential!, transport });
```

The same Echo creation surface accepts `hsonLiveMap.echo.transport.http({ endpoint:
"/_hson" })`. An application can host it with `bind_locus_http` from
`hson-live/locus`, passing authenticated request context for each finite
operation and continuing synchronization request. WebSocket and HTTP share
the semantic Locus authority; HTTP/1 and HTTP/2 use one HTTP adapter. HTTP/3
is an architectural fit for ordered response streams, not a tested runtime.

LiveMap owns local state, Locus owns authority state, and Echo owns composed replica/client state. Locus takes flat keyed definitions plus separate configuration: `locus.create({ page: { document, access: "shared", stylesheet } }, options)`. Access defaults to private. `options.local` holds client-local initializers outside authority state. `await locus.admit(definitions)` admits a later atomic authority batch. Local `map.admit(definitions)` returns `{ commit, libraries }`. Definitions discriminate with exactly one of `json`, `hson`, `document`, or `parts`. Select them through `.data`, `.doc`, or `.parts`; callable lookups are optional, `.must(name)` requires a match, and known safe names support property access. `locus.doc.must("page").css.stylesheet(cssText)` replaces a complete governed document stylesheet; `.css(operation)` applies a granular canonical CSS mutation. `locus.cut({ data, documents })` captures selected installed authority state, including private Libraries. `session.now(...)` captures an authorized client scope. Restore a saved cut with `hsonLiveMap.locus.create(definitions, { ...options, restore: cut })`. The application owns publication and can lose accepted changes made after its last successful save. `session.update(request, context?)` expands or contracts a retained grant through the ordinary authorizer. Echo reconciles shared state while preserving client-owned local roots, Schemas, CSS, handles, and qualified LiveTree attachment continuity. `echo.rev` tracks composed client state; `echo.sync.appliedRev` tracks processed authority revisions.

Use `map.queries.names()` or `locus.queries.names()` to discover established
Query addresses such as `presentation/activeSlide`. Call
`locus.queries.read("presentation/activeSlide", ["id"])` to inspect a path,
or omit the path to read the entire accepted result. Reads return an immutable
`HsonDataValue` with the usual exact serialization and materialization methods,
or `undefined` when the Query or path is absent. Locus inspection is available
during the authority's lifetime. Detached results remain readable after later
writes or disposal.

### 6. Parts — deferred authored invocation

Admit `{ components: { parts: { heading: { document: '<h2 hson:part "%{content}"/>' } } } }`
and select the member through `map.parts.must("components").at(["heading"])`.
Its `.write({ content: "Hello" })` returns detached `HsonAuthored` connector source.
Receiving admission resolves the immutable definition in the receiving owner and
realizes an independent occurrence; another owner can bind the coordinates differently.
See the [Part contract](contracts/styled-part-composition.md) for structured
`css: CssMap`, textual `stylesheet`, namespaces, protected fields, and lifetime rules.

### 7. Local rendering, selective transfer, and continuation

```ts
import { decode_ssr_bootstrap, encode_ssr_bootstrap } from "hson-live/ssr";

const html = documentMap.doc.must("page").render();
const stateOnly = documentMap.cut();
const rendered = documentMap.cut({ data: ["state"], documents: ["page"], html: "page" });
const encoded = encode_ssr_bootstrap(rendered.libs);
const decoded = decode_ssr_bootstrap(encoded);
```

A document library renders itself as `BrowserRealizationHtml`, including scoped Part documents.
Public local capture/cut currently rejects scoped documents; hosted scoped delivery uses
`session.now()`. Local SSR text encoding also rejects selected Parts collections, so
exclude source collections with an explicit `data` selection. A map cuts selected
transferable state: omitted data/document axes include every application library
of that family, and `[]` includes none. State-only cuts return `{ libs }`; HTML
cuts return `{ libs, html, document }`. HTML must name an already selected document.
The registry contains only selected contracts and roots, with applicable interaction
storage filtered by selected documents. Data-only, document-only, mixed, and empty
state selections are valid.

Use `install_libraries_snapshot(decoded.bootstrap)` to reconstruct the selected
local topology. Use `hsonLiveTree.attach(page, { adopt: document.documentElement })`
with the selected page's exact SSR output. Deliver state out-of-band or
use the documented [hosted delivery](document-continuation.md#ordinary-hosted-browser-delivery); the DOM and managed
style carriers must exactly match the selected page.
Return a standard Web `Response`; storage, routes, cache policy, and security
remain application-owned. Hosted cuts retain their existing session contract.

### 8. Hosted SSR — authorized current state and continuation

```ts
import { encode_ssr_bootstrap, continue_hosted_document } from "hson-live";

const session = await authority.session.create({ libraries: ["page"] });
const now = session.now({ html: "page" });
const encoded = encode_ssr_bootstrap(now);
// Deliver now.html and encoded in the application-owned response.
// In the browser, decode the projected state if its carrier required text.
const { tree, echo } = await continue_hosted_document({ now, credential, transport, root });
await tree.currentRoot()!.async.attrs.set("data-ready", "yes");
tree.disposeAttachment();
echo.dispose();
```

`session.now({ html: document })` requires an active authorized session.
The selected document must be a shared document in that session's projection.
The HTML and `AuthorityProjectionSnapshot` share one authority revision. The
structured result keeps `libs` and `local` distinct and carries a separate
initializer digest. Deliver `session.credential` separately. Hosted continuation
constructs one managed replica, adopts matching shared DOM, then completes Echo sync,
and returns the LiveTree and its Echo owner. `tree.disposeAttachment()` releases
the native attachment. `echo.dispose()` independently releases the replica.

### 9. Canonical interactions — portable intent plus runtime behavior

```ts
import { Hson, activate_interactions, add_interaction } from "hson-live";

libraries.actions.define("reveal", ({ subject }, args) => {
  if (subject) show(subject, args?.materialize());
});
add_interaction(libraries, descriptor);
const dispose = activate_interactions({
  map: libraries,
  tree,
  dispatch: async (key, payload) => { await echo.action(key, payload); },
});
dispose();
```

Define executable actions on the operating LiveMap and activate portable
descriptors on the intended tree. `kind: "browser"` resolves through `map.actions`.
`kind: "locus"` invokes the dispatcher. Subject
Library ownership, independently of kind, decides whether Locus or the client
owns canonical descriptor state. The runtime action registry grants no Locus
action authorization. Descriptors
do not serialize callbacks, auto-generate registrations, mint subject identity,
or intrinsically require Echo. Runtime coverage: canonical-interactions tests.

## Representation and delivery vocabulary

The **canonical Hson graph** is in-memory semantic structure. **Serialized
Hson** and branded `HsonCanonical` are authored/transport text forms. Hson
`.toHtml()` is Hson transport HTML, not parser-compatible SSR output.
`BrowserRealizationHtml` comes from document-library rendering and local or hosted
HTML cuts. A semantic bootstrap
is a captured map/authority state; `EncodedSsrBootstrap` is its deterministic
delivery encoding. The application can publish detached Locus cuts to its own storage.
HTML and continuation data must come from the same captured cut; Libraries SSR also
returns the selected document name and it must travel with that result.

For detailed contracts, see the linked subsystem references: Transform,
LiveMap, LiveTree attachment, Locus, canonical interactions, SSR composition,
and document continuation.

## LiveDemo / hson-demo2 migration checklist

- Replace retired `hson-live/types` imports with `/hson` core types and owning
  specialist subpaths; keep normal composition imports at the package root.
- Treat action payload/result values as `HsonDataValue`: check presence, use
  `value.entries()` for exact semantics or `value.materialize()` for a detached JS view.
- Construct Locus from flat keyed definitions with `access` metadata and a separate configuration argument; put local initializers in configuration. One-Library applications use the same path. Runtime authority admissions use `locus.admit(definitions)`. Save selected authority state through `locus.cut()` and restore it with the `restore` configuration field. Keep application saves server-side.
- Admit documents through `hsonLiveMap.create({ page: { document, schema } })`;
  use `map.doc.must("page").render()` for local HTML and path document requests for mutation.
- Use `TransformOutput`, `SsrBootstrapCodecError`, `tree.style`/`tree.css` or
  `tree.css.global` and `tree.css.snapshot()`. Remove `sanitizeBEWARE`, `ensureQuid`, `syncNow`, and
  independent `ContentManager` construction assumptions.
