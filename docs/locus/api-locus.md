# Locus API

`Locus` governs one application library registry and separate system state. The registry may grow while the authority runs. A hosted client obtains an authorized session projection before receiving framework state.

```ts
import { hsonLiveMap } from "hson-live/livemap";

const locus = hsonLiveMap.locus.create({
  page: { document: "<main/>", access: "shared" },
}, {
  authorizeProjection: () => ({ libraries: ["page"] }),
});
const page = locus.doc.must("page");
const authorityRev = locus.rev;
```

## HTTP binding

`bind_locus_http(locus, { endpoint: "/_hson" })` returns a Web
`Request`/`Response` binding with `handle(request, trustedContext)` and
`dispose()`. Register `POST /_hson` and `POST /_hson/sync` in the application
host and pass the principal established by its authentication policy:

```ts
import { bind_locus_http } from "hson-live/locus";

const http = bind_locus_http(locus, { endpoint: "/_hson" });
const requests = ["/_hson", "/_hson/sync"].map((path) => ({
  method: "POST",
  path,
  handle: (request: Request, context: LiveHostApplicationContext) =>
    http.handle(request, { principalId: context.principal.id }),
}));
```

The application supplies the authenticated context and owns origin/CSRF and
cross-origin policy. The binder checks a current attachment capability and
exact principal continuity on every attached request. It uses the same Locus
session, action, status, current-cut, projection, and publication authority as
`bind_locus_websocket`; no physical HTTP connection identifies a session.
The bearer capability is private runtime-local attachment authorization,
separate from the retained session credential. Dispose the binding with its
application or Locus host.
The HTTP endpoint must be direct: the Echo adapter rejects redirects for
session, finite, synchronization, and heartbeat requests. The binder keeps one
current response stream per attachment and fences establishment already in
progress when disposed. Its idle lease is refreshed by admitted requests and
stream opens; expiry releases the logical attachment under ordinary retained
session grace rules.

`hsonLiveMap.locus.create(definitions, configuration?)` takes a flat keyed authority inventory. Each definition has exactly one of `json`, `hson`, `document`, or `parts`; `access: "private" | "shared"` defaults to private. Authority configuration, including projection policy, is a separate second argument. Custom Action definitions belong to the Application. Client-local seeds use `configuration.local: [{ name, initializer }]` and remain outside authority state. Document definitions accept `stylesheet: string | CssMap`; Parts members accept structured `css: CssMap` and separate textual `stylesheet`. Data and Parts Library definitions cannot carry a Library stylesheet. Initial document CSS is admitted at revision zero. Empty authority definitions are valid. Shared eligibility lets the authorizer grant a Library. HTML delivered via `session.now()` must name an authorized shared Document. `defaultProjection` is only a default request and still passes authorization.

`await locus.admit({ nextPage: { document: "<main/>", access: "shared", stylesheet: "main{color:blue}" } })` admits one atomic flat keyed authority batch and returns `Promise<void>`. Names must be unique and the batch uses the construction grammar. An empty batch takes its turn in the authority queue without changing revision or notifying commit observers. The existing Locus and retained selectors/Library handles remain valid across admission. The current API has no dynamic client-local admission operation. Shared classification never changes an existing session grant automatically.

`await locus.doc.must("page").css.stylesheet(cssText)` replaces the complete document stylesheet with one opaque text contribution in a governed CSS transition. Empty and comment-only strings remain contributions; `await locus.doc.must("page").css.clearAll()` removes all managed contributions. Raw text is not automatically selector-scoped. See [document CSS](../livemap/api-livemap.md#selection-and-reads) for structured operations and transport validation. `await locus.doc.must("page").css(operation)` remains available for granular canonical CSS mutations. Both forms use the same document CSS state. A saved Document restores its captured stylesheet.

`locus.data`, `locus.doc`, and `locus.parts` select authoritative Libraries by family. For example, `locus.doc.must("page")` provides synchronous document reads, rendering, observations, and governed writes. Callable selection such as `locus.doc("missing")` returns `undefined` for absence or a wrong family; `.must(name)` throws. Known safe names also support property access, such as `locus.doc.page`. These are the same family selectors used by local maps, Echo replicas, staged writers, and read-only action contexts, with each owner's capabilities. A terminal Locus write enters its authority queue and ordinarily returns `Promise<void>`. Document `.listen.local.onClick(key, input)` and `.listen.host.onClick(key, input)` return `Promise<string>` resolving to the Descriptor ID after authoritative acceptance. `await locus.stage(writer => { ... })` collects synchronous writes into one atomic decision; its writer has `writer.doc`, `writer.data`, and `writer.parts`. Async stage callbacks are rejected. `locus.commits.observe(...)` observes map commits; activity and session events remain separate.

Document QUAD selections support recursive optional lookup, for example
`locus.doc.must("page").q("left")?.q("child")?.q("label")`. Successful
children retain managed `Promise<void>` writes targeting their own selected
subjects through the existing queue and capture fences. The same navigation
in an action context provides live observations with no mutation methods at
any depth. Each `.q()` child owns an independent disposal family; relative
`.at()` aliases share their anchor's disposal and occurrence namespace, including
absent relative coordinates. Surviving moves preserve selections; occurrence
loss or replacement retires them terminally. Lookup remains unique-only and
returns `undefined` for absence or ambiguity. See the
[QUAD navigation contract](../contracts/document-q-location.md).

The first argument to `locus.create(definitions, configuration?)` is the keyed Library inventory. Set graph constraints with each named Library's `schema` field. Supply initial canonical interactions as `{ interactions: [descriptor, ...] }` in the second argument. Locus enables the interaction system before applying those descriptors and claiming the map.

`await session.update({ libraries: ["page", "newPage"] })` reauthorizes a retained scope against current topology with the ordinary `authorizeProjection` callback. A connected session uses its attachment's current trusted context. A server-created session can use its creation context; an ordinary disconnected connection-created session requires current trusted context as the second argument, for example `{ principalId: "alice" }`. Principal continuity is enforced. Requests select libraries and system features; read and write grants come from the authorizer. Successful changes advance the session contract sequence and digest without creating an authority revision. Removed library handles become stale; a later grant produces new handles.

Server code can read private state through its family selectors. The application is responsible for private values it includes in HTML or responses.

## Application Actions

LiveHost owns custom Action definitions. Create an Application with a keyed `actions` catalog and explicitly bind each concrete Locus it serves. One definition can serve multiple Loci. A binding borrows the authority and leaves control of its lifetime with its caller.

```ts
import { Hson } from "hson-live/hson";
import { hsonLiveHost, type LiveHostGovernedActionDefinition } from "hson-live/livehost";

const AdvanceArgs = Hson.schema`<hson:schema:data <object <'step' <number>>>>`;
const advance: LiveHostGovernedActionDefinition<typeof AdvanceArgs, true> = {
  target: "host", authority: "locus",
  args: { schema: AdvanceArgs, required: true },
  authorize({ connection }) { return connection?.principalId === "presenter"; },
  handler(ctx, args) {
    const step = args.materialize().step;
    ctx.stage.data.must("slides").at(["position"]).set(step);
  },
};
const actions: Readonly<{ "deck-advance": typeof advance }> = { "deck-advance": advance };
const app = hsonLiveHost.create({ name: "deck", actions });
app.bind(locus);
const execution = await app.actions.invokeOn(locus, "deck-advance", { step: 1 });
```

Application initialization captures definitions, including their behavior, Data contract and operation policy. In a Schema-enabled authoring project, a named definition type gives the handler and policy the argument Schema's materialized types. Required arguments admit an exact object carrier or an ordinary Data object. `{}` is present, omission is optional by default, and `null` is not a top-level argument object. Use `Hson.data.fromSource()` to read encoded Hson or JSON Data. Use `target: "host", authority: "locus"` to select governed execution. Governed handler results admit as exact Data.

Trusted `app.actions.invokeOn` returns the authoritative `LocusActionTerminalOutcome` from the explicit bound Locus without a Session or remote request. It includes the execution state and completion revision. A successful outcome reflects an installed authoritative turn and may complete at the current revision.

Use `ctx.stage` for writes during the occupied authority turn. That turn includes governed reads, asynchronous handler work, result validation and acceptance. Awaiting another operation queued on the same Locus from inside a handler or execution-entry authorization callback can deadlock.

Remote custom Actions require affirmative Application authorization at admission and again in the authority turn before execution. Locus verifies the Session, principal and bound authority. Revocation prevents queued work from starting, while eligible disconnected and reattached sessions can retain admitted work. A projected Event descriptor supplies the Action name and argument plan. Its disclosure grants no permission to execute. Built-in Document operations require a writable-Document grant both at admission and at execution.

An admitted Action's original caller and any callers joined to the execution receive its completed outcome. If timing cannot qualify a receipt for retention, the receipt expires under the existing bounded tombstone policy. While the tombstone is retained, status reports expiration and retry returns an expired-request error. After that lineage is forgotten, status and retry use their existing unknown-request behavior. A retry does not execute the Action again.

Each Application supplies executable definitions and policies when it starts. Application disposal closes admission, drains admitted work, releases bindings and disposes its own resources. The caller retains responsibility for independently disposing the Loci.

## Application saves and restoration

Capture the installed state your application owns. Await an authoritative operation before taking a cut that must include its changes.

```ts
const cut = locus.cut({ data: ["notes"], documents: ["page"] });
const restored = hsonLiveMap.locus.create(definitions, {
  ...configuration,
  restore: cut,
});
```

To save a cut for a later process, the application can serialize the whole cut with `JSON.stringify(cut)` and pass the parsed value as `restore`.

The Data and Document selections are independent. Omit a family to include all of its Libraries, or pass an empty array to exclude it. A cut can include private Libraries and belongs on the server. It holds detached canonical Data and Document state, including exact value and ordering distinctions, governed CSS, authored occurrence correspondence, and symbolic Events for the selected Documents. A cut carrying rendered HTML uses the same state for restoration. The HTML is supplemental presentation. Generated QUIDs, allocation ledgers, credentials, grants, native DOM state and Action receipts stay with the runtime.

Supply compatible definitions for each selected Library, including any selected runtime additions. The constructor validates the saved state against the supplied root mode, Schema, and applicable Part contracts before publishing the new authority. Saved roots and symbolic Events take precedence for selected Libraries. Omitted Libraries and their Events start from the supplied definitions and configuration. The current configuration determines private/shared ownership, local initializers, and authorization. Application code still provides the executable Action and Event handlers.

Restoration requires the current ordered Document stylesheet companion
(`hson-document-css-2`) on every saved Document. A companion from an obsolete
format rejects the complete installation. Applications can create a fresh
authority from compatible definitions or supply a new cut in the current format.

Each Locus generates a fresh `incarnationId` using Web Crypto. Construction fails if secure randomness is unavailable. Applications can supply `logicalMapId` to identify the same logical resource across authorities. Restoration creates its own incarnation, generated graph identities, sessions, grants, and Action receipt lifetime. The saved revision describes the source cut. Acceptance means installation in the running authority. A process exit can lose accepted changes made after the last successful application save.

The application chooses what to save, when to save it, the storage destination, and how to publish it atomically. It also owns save concurrency, crash-loss policy, and migration. For concurrent writes to one destination, serialize publication or promote by capture order so a slower older save cannot replace a newer one. Locus runs with its normal configuration whether or not the application saves any state.

## Hosted cut and client state

A server-side `locus.cut(...)` can capture private Libraries and selected shared Libraries. Use `session.now(...)` to deliver an authorized client cut.

```ts
const session = await locus.session.create(
  { libraries: ["page", "state"], systemFeatures: ["interactions"] },
  { connection: { principalId: "alice" } },
);
const state = session.now();                 // { format, sessionBinding, libs, local, initializerDigest }
const response = session.now({ html: "page" }); // plus { html, document }
const credential = session.credential;
```

Creation requires no transport. One `libraries` request axis names shared authority libraries and local definitions. Shared inclusion requires read authorization; local inclusion requires authorization to deliver its seed. `writableDocuments` applies only to shared authority documents. Sessions are resumable by default; `{ resumable: false }` creates a session with no reattachment credential. Deliver the credential separately to the client. Neither current state nor HTML carries bearer authority.

Ordinary LiveHost delivery requests the selected shared Document and its Events.
Its Session is limited to that Document through updates, reattachment and recovery.
An explicitly composed hosted delivery can include assembled Documents and ordinary
Data, including Data from the local initializer catalog. The explicit response helper
validates its initial capture and applies delivery eligibility to subsequent grants.
Explicit Echo.create supports authorized local Documents and governed Part collections.

`session.now()` captures shared current authority state in `libs` and authorized local definitions in `local`, with a separate `initializerDigest`. Its non-bearer `sessionBinding` identifies the retained session that produced it; Echo verifies that binding against the separately supplied credential. A client establishes one replica with `await hsonLiveMap.echo.create({ now, credential: session.credential!, transport })`. HTML is optional and must explicitly select an included shared document; local documents are never chosen for hosted SSR. Unknown, private, unselected, local, and data-library HTML selections reject without identifying hidden state.

The capability is stable through resumable disconnect, reattachment, and scope updates. Every operation validates with its owning manager. Revocation, expiry, goodbye, ephemeral release, or disposal makes cutting unavailable; a concurrent lifecycle or contract change fences the result. `session.revoke()` withdraws authority. `locus.session.get(id)` obtains the same capability for a connection-created session; IDs remain protocol routing keys. `locus.session.debug()`, `onChange(...)`, and `dispose()` manage aggregate session facilities.

For application-composed SSR, the application owns the HTML shell, routing, headers, CSP, asset tags, and carrier placement. `new Response(now.html)` is valid when no browser continuation is needed. When continuation is needed, encode the whole `now` value so the text carrier preserves local definitions as well as `libs`. Local `LiveMap.cut()` SSR uses the distinct `libraries` payload family.

Echo creates missing local libraries from verified definitions in the same composed map. Existing local libraries and their state survive shared replacement and seed grant changes. Local Schema and CSS operations use local LiveMap semantics, and shared Schema and CSS remain managed.

Initial connections and reconnects establish a currently authorized cut and its ordered live successors. Locus confirms an already installed cut when session, authority, grant, registry, and applied revision qualify. Otherwise Echo installs the current shared view using the same projection as `session.now()`. Matching authorized SSR state can be confirmed without transferring a second graph body.

Connected receivers get a projected commit or an invisible progress frame for each successor. Explicit session scope changes update the grant independently of graph revision. HSON bounds pending delivery per feed. An obsolete or over-capacity feed is invalidated without rejecting otherwise valid authority mutations. Echo reestablishes current state after recoverable interruption, and an oversized current representation produces a synchronization failure.

Local `map.cut({ data?, documents?, html? })` produces selected transferable `libs` and optional coherent HTML for supported flat Documents. Locus captures scoped Part Documents for application restoration. Authorized hosted delivery of scoped Documents uses `session.now()`, including hosted SSR and continuation. A Document Library's `render()` supports scoped first paint. One-Library registries use the same constructors as larger registries.

See [authorized client projections](./authorized-client-projection.md), [SSR composition](../ssr-composition.md), and [Echo API](../echo/api-echo.md).

## Graph-content roles

`hson-graph` represents exact runtime graph content, including local identity
metadata. `hson-graph-portable` represents hosted action content: its encoder omits
generated identities, and its decoder rejects identity claims before admission.
Neither form implies a durable or cross-runtime QUID address. Their format identities
are distinct because their admission rules differ; they have no numbered generations.

Local initializer correspondence is a pre-epoch breaking contract correction: `quads` is required (an empty array declares no flat authored associations). Nonempty entries use the existing portable Document name/path codec. Optional `scopes` carries the existing separate occurrence topology and cannot coexist with nonempty flat associations. Both fields participate in the canonical initializer fingerprint and set digest. Old records lacking `quads` fail exact admission; no legacy decoder or alternate version mechanism is added. Action payload/result encodings are unchanged.
