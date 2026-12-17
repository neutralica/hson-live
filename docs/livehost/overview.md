# LiveHost architecture and runtime boundary

This is the current architectural reference for LiveMap, Locus, applications,
LiveHost, and the LiveHost Node runtime.

## Ownership and cardinality

| Layer | Owns | Cardinality |
|---|---|---|
| LiveMap | Canonical graph state, revision, mutation, schema enforcement, capture/apply/replay, paths, and graph equality | May exist without a Locus |
| Locus | Private/shared authority state, local initializers, Session admission, authoritative Action execution, staging, installation, publication and request settlement | One authority registry. A Locus has at most one owning Application relationship. |
| Echo | Semantic hosted client endpoint and request/session lifecycle, optionally managing one composed projected LiveMap | Endpoint-only or one authority-projected registry replica |
| LiveTree attachment | Native placement, correspondence, listeners and CSS for a selected Document | One realization |
| Application | Captured custom Action definitions and argument contracts, operation policy, Locus bindings, routes, owned resources and domain workflows | Zero or more Loci |
| LiveHost | Runtime-neutral Application authoring, hosting and lifecycle contracts | Application runtime subsystem |
| LiveHostRuntime | Bound application registration, dispatch, and lifecycle | Zero or more applications |
| LiveHost Node | HTTP and WebSocket ingress, Web Request/Response adaptation, origin and proxy policy, limits, heartbeat/backpressure, `/healthz`, and network/process shutdown | One concrete runtime implementation of `LiveHostRuntime` |

LiveMap is state, with Locus and Echo as its authoritative and replica governors.
LiveTree directly attaches a selected Document and realizes its state in the browser.
An Application is an entity within LiveHost and owns domain meaning and topology.
The TypeScript `LiveHost` handle represents an authored Application. LiveHost Node
hosts Applications in a `LiveHostRuntime`.

For hosted documents, the client path is
`LiveTree async authoring → Echo → Locus → authoritative Library registry`.
Echo installs the authorized cut and later changes, and LiveTree realizes them in the DOM. LiveHost routes and
hosts the application/Locus; it does not own Echo.

## Zero-Locus and optional-Locus applications

A LiveHost application does not require a Locus:

```text
request -> LiveHost -> application -> Response
```

No empty authority list, dummy connection callback, registry, or Locus
configuration is required.

When an application uses authoritative state, composition remains
application-owned:

```text
request or connection
  -> LiveHost
  -> application
  -> application interprets its domain selector or key
  -> application acquires or selects a Locus
  -> Locus
```

LiveHost routes exact request and connection paths to applications. It does not
interpret `?locus=` as a universal topology system. A query parameter remains
visible on the Web `Request`; the application decides whether it is a room,
document, report, tenant, or other domain selector.

## Public packages

```ts
import { hsonLiveMap } from "hson-live/livemap";
import { bind_node_locus_websocket } from "hson-live/locus/node";
import { hsonLiveHost, create_livehost_locus_registry } from "hson-live/livehost";
import { start_node_application_host } from "hson-live/livehost/node";
```

- `hson-live/locus` is the platform-neutral registry authority API.
- `hson-live/locus/node` contains the concrete Node WebSocket binder for session-projected Locus.
- `hson-live/livehost` contains platform-neutral application contracts,
  pre-bind authoring helpers, and the bounded registry service.
- `hson-live/livehost/node` is the concrete Node application-host runtime and
  security boundary.

`hsonLiveHost.create()` authors a `LiveHost` component; it does not bind a network runtime.
Node is currently the concrete runtime implementation. The four package
surfaces do not provide historical one-map LiveHost aliases.

## Node host custody

The caller owns the supplied Applications through Node configuration preflight.
The Node host accepts the full Application list before registration and
transport setup. After acceptance, the host disposes each distinct Application
once if startup fails or when the running host shuts down. TLS server setup
occurs after acceptance. Application disposal releases its bindings and owned
resources according to its own lifecycle. Borrowed Loci remain with their owners.

Pass an optional `AbortSignal` as `signal` to cancel startup. An already aborted
signal leaves custody with the caller. Cancellation after acceptance waits for
rollback. After startup resolves, call the returned host's `dispose()` method.

## Application authoring

The raw application and request descriptor remain first-class:

```ts
import { hsonLiveHost, type LiveHostApplication } from "hson-live/livehost";

const application: LiveHostApplication = {
  name: "deck",
  requests: [
    { method: "POST", path: "/save", handle: async (request) =>
      new Response(await request.text(), { status: 201 }) },
  ],
  dispose() {},
};
```

Created hosts also construct request descriptors. A single path and handler
returns one descriptor; grouped tuples return an ordered plain array:

```ts
const host = hsonLiveHost.create({ name: "deck" });
const page = host.GET("/", home.render);
const pages = host.GET(
  ["/", home.render],
  ["/slides/1", slide01.render],
);

const declarative: LiveHostApplication = {
  name: "deck",
  requests: pages,
  dispose() {},
};
```

`POST`, `PUT`, and `DELETE` have the same forms. A method call adds its route
to that host. Pass a Document to serve it, or pass its marked `render` callable
to publish fresh HTML on each request. A handler can select a Document after
authorization, synchronously or asynchronously. A handler can also return any
ordinary Web `Response`, including a redirect or a streaming body.

For progressive authoring, `create` makes a new application with an empty
request array and a no-op disposer when omitted:

```ts
const host = hsonLiveHost.create({ name: "deck" });
host.GET("/", home.render);
host.POST("/save", async (request) =>
  new Response(await request.text(), { status: 201 }));
host.GET(["/slides/1", slide01.render], ["/slides/2", slide02.render]);
host.add({ method: "OPTIONS", path: "/custom", handle: () => new Response() });

const authoredApplication: LiveHostApplication = host;
```

`host.add` accepts one or several ordinary raw request descriptors, including
custom methods. `create(rawApplication)` copies the input request array while
retaining its descriptor objects, then appends later routes in call order. It
preserves supplied connection, readiness, and disposal behavior. All forms
compose into the same raw LiveHost application model.

Complete progressive construction before passing the application to a runtime.
The current Node host scans its routes once at startup; later additions to the
authoring array do not update live dispatch. Existing startup registration
remains responsible for names, paths, and duplicate-route validation.

## Requests and responses

A `LiveHostRequestRoute` matches one exact method and path. Its handler receives
the original Web `Request`, including its query, plus a
`LiveHostApplicationContext`, and returns a Web `Response`. Response bodies may
stream.

The LiveHost Node runtime converts Node ingress to a Web `Request` and streams
the Web `Response` incrementally. It preserves response-header semantics,
including repeated `Set-Cookie`, and owns physical body errors, disconnects,
and backpressure. Those Node mechanics are not generic LiveHost API.

## Ordinary Document delivery

```ts
app.GET("/", locus.doc.must("home"));
app.GET("/print", locus.doc.must("home").render);
app.GET("/workspace", (_request, ctx) =>
  locus.doc.must(pageFor(ctx.principal)));
```

LiveHost authenticates requests and applies route policy before selection. For
an authoritative Document, its issuing Locus must authorize graph disclosure.
For example, this Locus option grants a reader the pages returned by application
policy and permits delivery of their Event descriptors.

```ts
const locus = hsonLiveMap.locus.create(definitions, {
  authorizeProjection: ({ connection }) => ({
    libraries: readablePages(connection?.principalId),
    systemFeatures: ["interactions"],
  }),
});
```

The browser receives one selected Document, its realization material and its
authorized Events. The Locus applies that delivery scope to updates and recovery.
Host-directed Events can invoke named Actions. Ordinary delivery omits complete
`local:` Event registrations, including their listener flags and arguments.
The Node host emits `LIVEHOST_LOCAL_ACTION_OMITTED` through its existing logger,
or writes a warning to server stderr by default. Diagnostics name the Document
and Action, omit argument values, and suppress repetitions per route. A link or form with an
omitted listener keeps its native behavior. Each authored Event has one destination.
To run application-defined browser Actions, keep explicit hosted continuation
and register those Actions through `interactions.registerActions`.
Direct graph writes require an affirmative `writableDocuments` grant. An
Application can separately authorize a named Action to mutate the Locus. Bind
the Application's Action catalog with `app.bind(locus)` when using those Actions.

The Node host arranges the Session, HTML, matched module and authenticated
finite-operation and synchronization endpoints. The module URL identifies the
installed package bytes by SHA-256 and supports immutable public caching. Module
requests pass the Application's origin and authentication checks. Its response
contains only the distributed JavaScript. The credential-bearing HTML uses
private, no-store caching.

Each transport request checks the issuing page's method, path and original query
under the current principal. Streamed graph records also require current page
access. Resource and Action policy receive the trusted principal ID and an
attachment summary containing the Application name and anonymous status.
LiveHost route policy receives the full authenticated principal.

A standalone LiveMap Document serves HTML. Passing `.render` deliberately publishes HTML
under the route's access policy, including on subsequent requests after an edit.
Provide native links and form handlers for operations that should work without
JavaScript. A native handler and a hosted Action can call the same domain logic.
Credential-bearing pages use `Referrer-Policy: no-referrer`. In Chrome a native
form POST from such a page can carry `Origin: null`. Apply the application's
normal form authentication and CSRF policy to that route.

To migrate an ordinary page from `deliver_hosted_document`, return its Document
directly and remove its per-request Session and capture code. Remove the module
file read, asset route and transport registrations dedicated to that page.
Keep any independently used explicit Echo transport and continuation setup.
The [SSR delivery and continuation guide](../document-continuation.md#delivery-and-continuation)
compares the paths and identifies the Session, response and client setup each owns.

## Long-lived connections

`LiveHostConnection` is a deliberately small generic transport. It sends and
receives only `string | Uint8Array`, reports closure, and can close the
connection. It is not a Node WebSocket object, a Locus protocol, binary Hson,
or a general socket framework.

LiveHost Node adapts physical WebSocket transport to this interface.
Applications own connection meaning and may choose to connect one to a Locus.

For an independently exposed HTTP Echo transport, applications register ordinary `POST` request routes and call
`bind_locus_http(...).handle(request, { principalId: context.principal.id })`
after LiveHost authentication. The binder uses one continuing Web `Response`
for ordered replica synchronization or endpoint control observation, alongside
independent finite operation requests. LiveHost only writes the Web response
with normal backpressure; it does not interpret Echo or Locus messages.
An application serving no-JavaScript streamed HTML can use a different response
representation. Ordinary Document routes receive their own scoped transport
through LiveHost.

## Authentication and authorization

The layering is:

```text
LiveHost Node ingress -> establishes authentication and security evidence
LiveHost             -> carries LiveHostPrincipal in generic context
Application          -> supplies the custom Action operation policy
Locus                -> checks that policy at admission and authoritative execution entry
```

Trusted application code invokes its bound Loci through `app.actions.invokeOn`.
Remote built-in Document operations use the Session's writable-Document grant
at admission and execution entry. Authentication remains the host's responsibility.

## Bounded Locus registry

`LiveHostLocusRegistry` is an optional generic service. It provides
application-defined string-key acquisition, same-key creation coalescing,
leases, bounded residency, activity-aware eviction, idle policy, and disposal.
The application owns key meaning, creation, topology, limits, retention policy,
and whether to use the registry. A registry acquisition key is not inherently
`logicalMapId`.

`automaticSweep` controls scheduling ownership only:

- omitted or `true`: the registry schedules periodic idle sweeps;
- `false`: the registry performs no automatic scheduling, and the application
  or runtime may decide when to call `evict()`;
- `automaticSweep: false` with `sweepIntervalMs` is invalid.

Capacity, creation coalescing, leases, activity blocking, residency, explicit
eviction, and disposal are unchanged by that option.

The bounded registry is the public generic LiveHost service. Applications that store authority state choose what to save and restore it through normal Locus construction.

## Identity and bootstrap

The following identities are distinct:

- `LocusClientId`: client and action-deduplication identity;
- `LocusLogicalMapId` / `logicalMapId`: stable identity of the logical map;
- `LocusIncarnationId` / `incarnationId`: one continuous authoritative incarnation;
- `LocusSelector`: application routing/continuation selector for one Locus;
- registry acquisition key: application-defined residency key.

There is no generic `LocusId`.

Locus supplies a session-projected `AuthorityProjectionSnapshot` from one coherent authority cut. LiveHost arranges ordinary Document delivery. Explicit continuation clients can own their routes, carrier placement and delivery. Hosted SSR uses `hson-ssr-bootstrap` with `hosted-projection`; local SSR uses the distinct `libraries` payload family. The active hosted socket envelope is `hson-locus-hosted-aggregate-message`. All are QUID-free and bound to the session projection. Malformed hosted payloads are rejected. The application owns storage for selected server-side Locus state.


## Application Actions

`hsonLiveHost.create` accepts an optional keyed `actions` catalog. Compose that catalog before creation. The catalog has two destinations. Use `target: "host"` for server handlers and `target: "local"` for browser handlers. A host Action with `authority: "locus"` runs inside a bound Locus turn and can stage authoritative writes. `app.bind(locus)` lends that authority to the Application. See the [governed invocation contract](../locus/api-locus.md#application-actions).

Local App can link an authored `{local:CLICK}` Event on a direct GET Document route to a browser export registered in the same catalog.

```ts
import { clicked } from "./browser-actions.js";

const actions = { CLICK: { target: "local", handler: clicked } } as const;
```

Pass `actions` to `hsonLiveHost.create`. The project build checks the handler type and preserves the relative ESM import and named browser export in its output. Local App resolves that export and links the route after the project build. An Event handler receives an abort signal and the captured HSON Data argument, if present. The Locus projection authorizer must grant the Document, Event disclosure and permission to execute the offered local Actions independently.

```ts
authorizeProjection({ requested, localActions }) {
  return {
    libraries: requested.libraries.filter(name => name === "page"),
    systemFeatures: requested.systemFeatures,
    localActions: localActions?.route === "/" &&
      localActions.names.every(name => name === "CLICK"),
  };
}
```

The offer lists the reviewed Action names for the route as well as the Document and input Libraries. An affirmative `localActions` grant enables the offered set for that recipient. Omission denies execution.

The same registration links an executable Query used by a maintained text binding on a direct Document route. Its checked signature governs positional arguments, Data answers, and successive yields. The original string contract applies to entries without an explicit signature. The projection authorizer grants the shared input Libraries and returns `localActions: true` for executable behavior. Disclosure of the route's Events grants capture for a named actionless Event. See [Executable Queries](../hson-declarative.md#65-executable-queries) and [Informational Document Events](../hson-declarative.md#76-informational-document-events).

Host-only Actions use the same definition model and run through `app.actions.invoke(name, args?)` as ordinary typed promises. They work in a headless Application with no listener or Locus. A host-only handler receives application context and its qualified Data argument. An ordinary route can call a host-only Action explicitly under the route’s own security contract.

```ts
import { hsonLiveHost, type LiveHostActionDefinition } from "hson-live/livehost";

const status: LiveHostActionDefinition<undefined, "host", false, string> = {
  target: "host",
  handler: ({ applicationName }) => `${applicationName} ready`,
};
const app = hsonLiveHost.create({ name: "reports", actions: { status } });
const message = await app.actions.invoke("status");
```

`await app.dispose()` closes Action admission, waits for outstanding admission callbacks and admitted executions, releases Locus bindings, then frees Application-owned resources once. Concurrent disposal calls share one completion. Code running inside a tracked handler or authorization callback must finish before that completion can resolve.
