# LiveMap registries

`hsonLiveMap.create(...)` creates one standalone LiveMap with initial named libraries at revision 0. A one-library LiveMap uses the same API. Local code may admit more libraries later with `map.admit(...)`.

```ts
const map = hsonLiveMap.create({
  state: { json: { count: 0 }, schema: StateSchema },
  colors: { json: { primary: "blue" }, schema: ColorsSchema },
  page: { document: "<main/>", schema: PageSchema },
});

map.data.must("colors").at(["primary"]).set("green");
map.data.must("state").at([]).object.setKey("count", 1);
```

Each entry has exactly one family discriminator:

- `json` accepts a literal Data value or an explicit Data carrier. Use `json: "hello"` for a literal string root, or `json: Hson.data.fromSource('"hello"')` to explicitly admit encoded JSON or HSON.
- `hson` accepts authored HSON Data source.
- `document` accepts authored Hson source text or a canonical Hson node, with optional `stylesheet` and named `events` declarations.
- `parts` accepts keyed Part definitions governed intrinsically; it forbids a supplemental `schema` and a Library-level `stylesheet`.

`schema` may be omitted. A data library then uses `ANY_DATA`; a document library uses `ANY_DOCUMENT`. Initial material is validated during construction or runtime admission. An explicit Schema retains its generated type evidence, so `JsonFromSchema<typeof ColorsSchema>` supplies the selected data and handle types; callers do not pass a duplicate type parameter.

The governing Schema is selected during Library construction or admission.
Omitting `schema` establishes the real family-top binding, which is immutable
for the Library's lifetime. Post-admission `.schema.use(...)` cannot tighten,
loosen, or replace that binding. On an unmanaged local Library, a canonically
equal Schema is permitted as an unchanged no-op: it preserves the original
governing Schema object without revision or authority changes and does not
strengthen TypeScript proof. Different Libraries may be admitted with different
governing Schemas. Locus-managed Libraries and projected Echo clients continue
to fence direct `.schema.use(...)` calls.

The `map.data`, `map.doc`, and `map.parts` selectors preserve construction-time family evidence. `map.doc(name)` returns `undefined` for absence or a wrong family; `map.doc.must(name)` requires a match. An optional second Schema argument checks the installed Schema digest. Safe known names also support property access; use callable lookup for Function/Object names such as `must` or `constructor`. Runtime admission leaves the existing map and selectors intact. A selected data Library has `root()`, `snap()`,
`at(path)`, and `schema.get()`; a selected document Library has document-wide
observation/identity operations plus logical `at(path)` locations. No second
`.data` or `.document` selection is required. Handle paths are relative to that
Library, so nested operations never repeat the library name.

For generated Schema evidence, `library.at(path)` derives its capability set
from the existing path-value resolver. Object operations (`setKey`, `setMany`,
`renameKey`, and related reads) live under `.object`; array operations (`push`,
`splice`, `insert`, `move`, and related reads) live under `.array`. Endpoint
`set`, `replace`, and `delete` remain on the handle. Optional, union-shaped, broad, or ungoverned endpoints use
`present()`, `asObject()`, `asArray()`, or `asScalar()`. Runtime-refined
capabilities re-check the current occupant on every operation, so a retained
array refinement cannot mutate an endpoint that has since become an object.

Document element locations expose `attrs`, `flags`, insertion, and movement;
text/content locations do not expose those element-only capabilities.
`hsonLiveTree.attach(map.doc.must("page"))` realizes one named Document
Library. Release that realization with `tree.disposeAttachment()`.

The Library handle itself exposes `page.listen`, with native Document placement
by default and `.window` for explicit Window placement. `page.listen.event(source)`
creates a canonical Document-owned relationship; element `.listen.event(source)`
retains element ownership. Input `events: { name: source }` creates deterministic
`document-event/<library>/<name>` IDs atomically with admission. Supported local
Library-add replay includes the corresponding `interactionAdds`. Local
initializers fingerprint and install those contributions once; existing client
Library and Event state takes precedence. See [Document Library listeners](api-livemap.md#selection-and-reads)
and [canonical interactions](../canonical-interactions.md).

A `LiveMapCommit` holds one map-wide `prevRev`/`rev` transition and one ordered `operations` array. Ordinary content/CSS entries are `{ library, operation }`; topology admission uses the tagged `library-add` shape. The library name is public and the engine's opaque library identity is never exposed.

Local `map.admit(definitions)` synchronously returns a `LiveMapLibraryAdmission<D>` receipt: `{ commit, libraries }`. For a nonempty batch, `receipt.commit` is one `LiveMapCommit` containing one `library-add` operation and advancing revision once. `receipt.libraries` carries typed handles for the admitted literal names. An empty local batch returns a receipt with an unchanged commit and no admitted handles, and publishes nothing.

A hosted Locus maintains one global revision as its registry grows. Each connected Echo feed follows a current authorized cut. Each successor carries a projected graph commit or generic progress.

An ordinary selected write installs immediately and synchronously. To describe several writes as one map transition, use `map.batch(callback)`:

```ts
const commit = map.batch(map => {
  map.data.must("state").at(["count"]).set(1);
  map.data.must("colors").at(["primary"]).replace("green");
});
```

The callback is synchronous and its setters return `void`; the outer call returns one `LiveMapCommit`. The writes are ordered, final affected Library candidates are Schema-validated, and failure installs none of them. Reads through `map` during the callback see the installed state. Batch handles expire when the callback exits. Nested batches and direct writes on the same map during a batch are rejected. `batch` is callback-only; ordinary `map.data.must(name).at(path).set(value)` remains the single-write form. `set` keeps its selected graph meaning in both contexts, including its shallow object patch behavior; `replace` remains exact replacement.

There is no default Library on a multi-map and no public removal, replacement, or rename operation. `map.admit(...)` changes local topology. A hosted Locus exposes `locus.admit(definitions)`, returning `Promise<void>` after atomic admission under the authority ownership policy. An empty batch leaves the graph revision and observations alone after the authority checks. After admission, select hosted libraries through `locus.data`, `locus.doc`, or `locus.parts`, using callable lookup or `.must(...)` for runtime-added names. QUID allocation remains map-wide within the underlying authority, but raw QUIDs do not route mutation requests across Libraries and identities cannot be transferred between Libraries. `root` and `snap` are selected-Library operations.

`map.capture()` synchronously returns one detached `LiveMapSnapshot`.
For supported flat documents it contains the complete ordered registry, QUID-free public and hidden roots,
exact Schema sources and digests, root codecs, registry digest, and one global
revision. It contains no generated identity epoch or issued-QUID ledger.
Later source mutation cannot change the snapshot. `install_libraries_snapshot`
validates every Library before publishing anything and installs the complete cut
into a fresh local runtime/capability domain. The receiving map owns fresh
generated identity and does not inherit source QUID claims or issued history.

Public local `capture()`/`cut()` currently reject scoped Part documents.
Document `render()` supports scoped first paint, while authorized `session.now()`,
Echo synchronization and Locus application saves support scoped Documents.
The local SSR text encoder rejects a selected governed Parts collection.

## Hosted use

Locus constructs its managed authoritative map from private and shared definitions. Local initializers remain outside that map.

```ts
import { Hson } from "hson-live/hson";
import { hsonLiveHost, type LiveHostGovernedActionDefinition } from "hson-live/livehost";
import { hsonLiveMap } from "hson-live/livemap";

const StateSchema = Hson.schema`<hson:schema:data <root <'count' <number>>>>`;
const ColorsSchema = Hson.schema`<hson:schema:data <root <'primary' <string>>>>`;
const locus = hsonLiveMap.locus.create({
  state: { json: { count: 0 }, schema: StateSchema, access: "shared" },
  colors: { json: { primary: "blue" }, schema: ColorsSchema, access: "shared" },
}, {
  authorizeProjection: () => ({ libraries: ["state", "colors"] }),
});

const setTheme: LiveHostGovernedActionDefinition = {
  target: "host", authority: "locus",
  handler({ stage }) {
    stage.data.must("state").at(["count"]).set(1);
    stage.data.must("colors").at(["primary"]).set("green");
  },
};
const app = hsonLiveHost.create({ name: "theme", actions: { "theme-all": setTheme } });
app.bind(locus);
const outcome = await app.actions.invokeOn(locus, "theme-all");
```

The Application owns the executable Action catalog. The example uses trusted server invocation. A remote Action also needs an affirmative `authorize` policy on its definition and an authorized Session. The binding borrows the Locus. Dispose the Application and the independently owned Locus when finished. See [Application Actions](../locus/api-locus.md#application-actions).

An action handler may await application work, then use `context.stage` for synchronous writes into that action's one candidate. The handler returns before the staged candidate is validated, installed and published. Each Library keeps its own HsonSchema. Initial state, server Action preparation, connected update admission, current replacement, and application restore validate those Schemas.

Outside an action, use the callable `locus.stage` for authoritative writes:

```ts
await locus.data.must("state").at(["count"]).set(1);

await locus.stage(loc => {
  loc.data.must("state").at(["count"]).set(2);
  loc.data.must("colors").at(["primary"]).set("blue");
});
```

A direct terminal setter returns `Promise<void>` for one authority transition. The grouped callback stages synchronously, and its outer call returns `Promise<void>` after the same authority admission path. Stage callbacks must be synchronous; await external work before entering one. Nested or direct stages invoked during an active stage callback are rejected. Locus owns reads, cuts, rendering, and commit observation directly; its subordinate LiveMap remains private.

Staged scopes are write-oriented. They offer selected `set`, `replace`, and `delete`, bounded document location/content/attribute operations, portable document graph operations, stylesheet operations, and canonical interaction helpers. They support candidate-relative `.object` / `.array` commands and supported shape refinements, but expose no candidate snapshots, watches, or `update` callback. Reads through Locus family selectors during authoring see committed state, not earlier staged writes. Stage handles expire when the callback exits.

For a client, `await hsonLiveMap.echo.create({ now, credential, transport })` admits the
authorized current session composition and returns an attached, caught-up
replica. `now.libs` contains the visible shared authority registry and its
contracts; `now.local` contains authorized local initializers. Excluded
authority Library names and state remain unavailable. An action-only session
with no projected application Libraries uses endpoint-only Echo without a LiveMap.

Echo owns the composed replica. `echo.rev` counts changes to that composed
state in this client runtime. `echo.sync.appliedRev` is the latest contiguous
authority revision it processed. A progress-only authority revision advances
that cursor without a composed-state commit, `echo.rev` change, value
observation or native placement work. Local writes advance only `echo.rev`.

The replica map and qualified LiveTree attachment survive recoverable connection loss.
After reconnecting transport, awaiting `echo.session.reattach()` synchronizes
the replica. Live projection expansion and contraction update authority-owned
libraries in that same map. After interruption, Echo installs or confirms the
current authorized projection in place before applying live successors.
Authorized local initializers are installed only when the
named local instance is absent; later local state is client-owned and survives
shared synchronization. `hsonLiveMap.echo.create(...)` has no receiving-runtime local
library input. Echo has no public dynamic local-topology admission API in this
pass. Authorized local initializers can arrive in later session grants and
install into an already-running Echo.

Actions use the same retry-safe client request identity, action status, authorization evidence, and resumable session semantics for a one-library registry Locus. A Library name is target evidence within the validated payload; it does not scope sessions, dedupe records, status, ordering, or revision authority. Application actions and named document actions enter one FIFO and complete against the aggregate revision.

The application can save selected Data and Documents from `locus.cut()` and restore them through `hsonLiveMap.locus.create(definitions, { ...configuration, restore: cut })`. Supply compatible definitions for each selected Library, including saved runtime additions. The new authority derives its ownership and local initializers from current configuration and generates fresh runtime identities. See [Application saves and restoration](../locus/api-locus.md#application-saves-and-restoration).

Hosted authority topology grows through explicit `await locus.admit(definitions)` admissions; authorized projection changes update client-visible topology. The current local initializer catalog comes from Locus construction and may be granted later. Public Library removal, replacement, and rename remain unsupported, as do a default Library and cross-Library QUID transfer. Locus and Echo each own local generated QUID identity, so equal subjects may have different QUIDs. Hosted continuation attaches the selected projected Document Library to one LiveTree realization. Hosted LiveTree authoring becomes visible after Locus acceptance and Echo installation.

## Linked Vite SSR

When linked packages exchange Schema or live handles with a Node SSR host,
all participants must use one HSON runtime instance. Externalize the linked
`hson-live` package and resolve its entry points from the same installation
used by the host.

```ts
export default {
  ssr: { external: ["hson-live"] },
};
```

A second inlined copy has independent runtime identity. Its Schema handles
remain valid inside that copy and fail authenticity checks when passed into
the host copy. Keep root and subpath imports tied to the same package instance.

### Vite output for Local App browser executables

Local App starts the built JavaScript entry from disk. When a route needs a
browser Action, Query executable, or Part executable, register the demanded
key on the application and import the handler from a browser-compatible
module. The linker follows static relative imports and re-exports in emitted
`.js` and `.mjs` files inside the workspace. It matches the registered
function to a named export in a reachable module beside the application
entry. Export aliases work. Dynamic imports, CommonJS `require`, default-only
exports and exports on the entry itself cannot supply a handler origin.

Vite 8 can preserve the emitted modules. For example, run
`vite build --ssr src/main.ts` with the following configuration.

```ts
export default {
  ssr: { external: ["hson-live"] },
  build: {
    rolldownOptions: {
      output: { preserveModules: true, preserveModulesRoot: "src" },
    },
  },
};
```

A dedicated handler entry also works when the resulting application module
statically imports the emitted handler. Run `vite build` with the SSR entries
in configuration so a positional `--ssr src/main.ts` does not replace them.

```ts
export default {
  ssr: { external: ["hson-live"] },
  build: {
    ssr: true,
    rolldownOptions: {
      input: { main: "src/main.ts", actions: "src/actions.ts" },
    },
  },
};
```

Keep your existing linked dependency, rebuild the application output, and
restart Local App. Apps without browser executable demand can use ordinary SSR
bundling. Check that the browser actually runs a handler when validating a
layout.

- **`HSON_LOCAL_APP_RUNTIME_IDENTITY`** means the host could not see the
  application's runtime registration. Check externalization and the physical
  package resolved by the built application and the host.
- **`HSON_LOCAL_APP_REGISTRATION`** identifies demanded Action keys missing
  from the application's local registrations.
- **`HSON_LOCAL_APP_HANDLER_ORIGIN`** identifies registered functions for which
  discovery could not find an eligible named export. Inspect the emitted graph
  and confirm the handler survived as the same function object.

These build arrangements apply to loopback development hosting. Reviewed
production delivery uses its separate application entry and browser asset
admission requirements. [Production delivery policy](../tooling-validation.txt)
