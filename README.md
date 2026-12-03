// readme.md 28SEP2026

# Hson / hson-live v3.5

---

## H.S.O.N. - Hypertext Structured Object Notation

`Hson` is a "glue format": a notation capable of expressing both JSON and HTML fluently by modeling the tree graph structure shared by both.

By parsing to `Hson` as an intermediary step, JSON can be rendered as HTML and vice-versa. This suggests new ways of building the web, and is the core insight that powers `hson-live`.

## hson-live

`hson-live` is a full-stack TypeScript environment for creating "live" web content, built on the `Hson` notation and its capabilities. 

**This experimental project is in development. It is not a finished product. Do not use `hson-live` in production applications.**

---


## Hson - syntax

JSON and HTML are incompatible notations with similar underlying topologies. Hson expresses both by reconciling their structural differences.

JSON expresses structure through keys, values, objects and arrays:

```json
{
  "profile": {
    "name": "Ada",
    "active": true,
    "permissions": [
      "admin",
      "owner"
    ]
  }
}
```

Its equivalent can be represented in Hson:

```hson
<
  profile <
    name "Ada"
    active true
    permissions «
      "admin",
      "owner",
    »
  >
>
```

HTML expresses structure through parent and child nodes, elements, and attributes:

```html
<article class="note">
  <h1>Hello</h1>
  <p>A document represented as a graph.</p>
</article>
```

Hson represents this as:

```hson
<article class="note"
  <h1 "Hello"/>
  <p "A document represented as a graph."/>
/>
```

Both formats parse into the same HsonNode model.

Hson faithfully represents JSON objects, arrays, and typed values, including non-Finite values and -0. At admission, JSON is normalized and member key order preserved within the HSON graph. 

HTML's browser- and context-dependent parsing rules present a moving target for accurate representation. Hson requires XML compatibility, but will attempt to normalize non-compliant HTML to its structurally equivalent XML representation before admittance.

Some HTML edge cases are not supported for security or other ambiguity reasons. In particular, empty `<script>` tags are permitted when carrying only `src` attributes, but not with inline logic.

Invalid content is rejected rather than repaired. After admission and normalization, content remains structurally equivalent even across repeated round-trip transformations.

---


## hson-live - subsystems

`hson-live`'s connected subsystems create and operate on `Hson` graphs as both data and markup, uniting two formerly non-interchangeable notations in one ecosystem. 

- `hson.transform` - creates `Hson` graphs from JSON, HTML, XML, and SVG. Its transformer circuit is stable: normalized user data performs repeated round-trips across formats without drift or distortion.
- `hson.liveTree` - DOM rendering and interaction management. LiveTree projects a `Hson` document to the browser and provides an API surface for event listeners and styling. Mutations to its canonical `Hson` graph are reflected to the DOM in realtime. 
- `hson.liveMap` - a state machine that holds application data and documents in `Hson`. LiveMap controls `Hson` graph mutation, validates changes against TypeScript-compatible schema, and advances a revision as it publishes changes to subscribers.
 - `hson.liveHost` - application/runtime boundary: LiveHost provides the hosting contract, registers applications, and dispatches request and connection routes. LiveHost is responsible for HTTP/WebSocket ingress, security/resource policy, transport adaptation, and process lifecycle.
- `hson.locus` - governs one authoritative server-side LiveMap. It authorizes and orders changes, establishes current authorized cuts for Echo, and captures selected state for application-owned saves.
- `hson.echo` - submits client Actions to Locus. A replica-bearing Echo combines authorized shared state with client-owned Libraries and follows ordered live updates.

`hson-live` is flexible by design; its subsystems can be fully deployed, or composed modularly to fit various use cases.

---


## Transform

The transformation layer parses input to canonical `Hson` nodes and serializes those nodes into other representations.

```ts
import { hson } from "hson-live";

const source = {
  message: "hello",
  visible: true,
};

const node = hson.fromJson(source).toNode();

const output = hson.fromNode(node).toHson().serialize();

output === source // true
```

The transformation system handles cases that are commonly awkward at format boundaries, including:

- mixed text and element content
- JSON arrays and object member ordering
- boolean and structured attributes
- HTML void elements
- SVG and XML namespaces
- ordered document content
- canonical metadata and authored identifiers.

`hson-live`'s transformation layer provides the node graphs used by its other subsystems.

---



## LiveTree

LiveTree renders Hson as live markup in browser DOM. It queries document.body and parses its contents into a Hson graph, then replaces the DOM with an identical projection from the gra. Mutations made to the underlying Hson graph are reflected to the DOM in realtime.

```ts
const body = hson.liveTree.queryBody().graft();

const message = body
  .create.div()
  .text.set("hello")
  .css.setMany({
    padding: "1rem",
    fontWeight: "700",
  });

message.listen.onClick(() => {
  message
    .text.set("goodbye")
    .css.set.backgroundColor("pink");
});
```

LiveTree is suitable as a standalone runtime for CSR or WPA use cases. Its API provides synchronous graph-backed management of:

- element creation and structural editing
- text and attributes
- forms and datasets
- events and listener ownership
- inline and QUID-scoped CSS
- custom properties
- selectors and conditional CSS
- keyframes and animation control
- SVG
- canvas
- DOM geometry and inspection
- deterministic detach, transfer, removal, and cleanup

LiveTree tracks node references via a QUID attribute that supports graph lookup and continuity, ensuring stable identity even when relocated. QUIDs also enable locally scoped CSS without Shadow DOM or a bespoke class name system.

LiveTree's CSS remains recognizably CSS, with a few extra benefits. Properties can be created with dynamic values directly from JS data, and selector lifecycle is explicitly managed: keyframes, animation, rules, listeners, and other node-owned resources are released when their owning branch is terminally removed. 

---


## LiveMap

LiveMap is a state machine that governs and edits Hson data and document graphs. It manages observation, mutation, Schema validation, capture, and revisioned publication.

For data maps, ordinary state can be created from JSON and addressed directly:

```ts
const map = hson.liveMap.fromJson({
  count: 2,
  items: ["one", "two"],
});

map.at(["count"]).update(
  value => Number(value) + 1,
);

map.at(["items"]).array.push("three");

console.log(map.snap());
```

Document maps expose HTML-specific content and attribute operations:

```ts
const document = hson.liveMap.fromHson(
  `<main <section <p "Hello"/>/>/>`,
);

const paragraph = document.at([0, 0]);

console.log(paragraph.snap());

paragraph.attrs.set("name", "intro");
paragraph.text.set("Goodbye");
```

LiveMap paths are structural coordinates that resolve against the current map revision. Path handles support snapshots, observation, feeds, subscriptions, and mutation without exposing direct references to the graph itself. Data locations expose object and array capabilities; document locations expose structure, text, and attribute operations.

LiveMap validates changes against TypeScript-compatible HsonSchema before commit. Generated types allow state to derive TypeScript evidence from Schema.

Validated changes are applied atomically. Individual or batched mutations advance the map by one revision and publish one canonical commit.

A local LiveMap can capture and restore a snapshot or explicitly apply a compatible local commit at its base revision. Hosted synchronization starts from the current authorized cut and follows ordered live updates.

LiveMap coordinates logical path addressing with QUID registration to preserve identity continuity across structural graph changes.

An optional proxy surface provides traversal capabilities through structural property/index traversal; `map.at(...)` remains the explicit path-oriented form.

---


## LiveMap - LiveTree Integration

Bindings connect LiveTree presentation to LiveMap state.

```ts
const state = hson.liveMap.fromJson({
  count: 0,
});

const body = hson.liveTree.queryBody().graft();

const button = body
  .create.button();

const stopBinding = button.bind.text(
  state.at(["count"]),
  value => `count: ${String(value)}`,
);

button.listen.onClick(() => {
  state.at(["count"]).update(
    value => Number(value) + 1,
  );
});
```

For broader graph coordination, `hsonMirror` synchronizes a LiveTree runtime with a LiveMap document authority, turning canonical Hson document state into live, interactive, continuously synchronized web content.

---


## LiveHost

LiveHost is the hosting boundary for Hson applications. It can carry an application from server-side routing and authority through to synchronized browser state and live document updates without requiring another server framework.

LiveHost registers and hosts applications, dispatches HTTP requests and long-lived connections to exact routes, carries principal/admission context, and exposes readiness and lifecycle control.

```text
ordinary application:  request -> LiveHost -> application -> Response
hosted authority:      request/connection -> LiveHost -> application -> Locus
```

Applications remain responsible for their own routes, domain topology, authority selection, actions, authorization policy, application storage and durability, SSR, and response content. LiveHost supplies the common runtime machinery around those choices rather than defining application semantics itself.

The  **LiveHost Node runtime** provides HTTP and WebSocket ingress, Web `Request`/`Response` adaptation, origin and proxy policy, resource limits, heartbeat and backpressure handling, health reporting, graceful shutdown, and optional bounded Locus residency.


---


## Components

Hson's live subsystems are connected and mediated by three focused components: `Mirror`, `Locus`, and `Echo`.

Mirror keeps LiveMap document state and LiveTree realization in sync. 
Locus governs an authoritative server-side LiveMap. 
Echo connects remote clients to that authority. A replica-bearing Echo keeps authorized shared state and independently owned local Libraries in one client LiveMap.

These systems connect local runtime state, hosted authority, and browser realization within `hson-live`.

---


## Locus

A server-side Locus validates and orders changes to the authoritative LiveMap. An accepted operation has been installed in the running authority's memory. Changed operations advance its revision and publish to connected feeds.

A connection or reconnect qualifies current authorization. Locus can confirm a client cut that still qualifies, or Echo can install a current replacement. A connected feed follows the cut with ordered projected changes and progress for revisions with no visible effect.

Locus provides Action authorization and validation, resumable client sessions, bounded Action settlement, bootstrap and continuation, and activity and quiescence observation. Its authority is transport-independent. HTTP and WebSocket adapters connect it to the network.

Applications define domain Actions, authorization policy, event meaning, authority topology, and save policy. They own storage, durable publication, and the handling of changes made after the last completed save.

### Capture and restore

```ts
import { hsonLiveMap } from "hson-live/livemap";

const definitions = {
  notes: { json: { text: "Draft" } },
  page: { document: '<main "Notes"/>' },
};
const configuration = { logicalMapId: "notes-app" };
const locus = hsonLiveMap.locus.create(definitions, configuration);

await locus.data.must("notes").at(["text"]).set("Saved draft");

const cut = locus.cut({ data: ["notes"], documents: ["page"] });
const restored = hsonLiveMap.locus.create(definitions, {
  ...configuration,
  restore: cut,
});
```

The cut detaches selected Data and Documents at one installed revision. It preserves exact values and ordering, and includes scoped Document CSS, occurrence correspondence, and symbolic Events. Supply compatible definitions to restore into a fresh authority. Omitted Libraries take their initial state from the supplied definitions. The restored authority establishes its own runtime identities, grants, sessions, and Action receipts.

Pass the whole cut directly as `restore` during in-process creation. For storage, the application can serialize the cut with `JSON.stringify(cut)`, then parse the saved value and supply it as `restore` in a later process. See [Application saves and restoration](docs/locus/api-locus.md#application-saves-and-restoration).

---


## Echo

Echo LiveMap is the hosted client counterpart to Locus.

Echo manages attachment to Locus and submits Action requests. A replica-bearing Echo installs or confirms the current authorized cut, then follows its ordered live feed. When a replacement updates the shared projection, Echo preserves independently owned local Libraries and their evolved state in the same client map.

Action settlement is separate from graph synchronization. An eligible status lookup can retrieve a retained result, and an authorized retry with the same request can join pending execution or retrieve a retained result. Receipts are bounded by retention and the authority runtime's lifetime. A marked retry with an expired or unknown outcome fails.

Browser transports are supplied separately, allowing Echo to remain focused on hosted participation rather than network implementation.

---

Together, Locus and Echo allow one server-side Locus LiveMap to remain the canonical source of truth while remote clients maintain synchronized local replicas that reflect to the browser.

---


## Mirror

Mirror connects a LiveMap to a LiveTree runtime, keeping canonical document state and its live realization in sync.

Via reflection, changes to LiveMap state are reflected synchronously to LiveTree and projected to the DOM. LiveTree interaction creates semantic edit requests that flow back through the same state model, arriving either at a browser-based LiveMap or a server-side Locus authority.

---


## VS Code extension

The Hson VS Code extension provides syntax highlighting, diagnostics, and Schema-aware authoring support for Hson in the editor. It supports standalone `.hson` files and fenced `hson` blocks in Markdown.

Highlighting follows user-configured VS Code themes, with a small amount of Hson-specific flair. 

The Hson extension can validate Hson against HsonSchema as it is written, surfacing mistakes such as typos, invalid structure, or Schema violations before runtime. The extension can also generate TypeScript type declarations directly from HsonSchema.

Author Events directly with `Hson.event` in TypeScript. The extension recognizes Event syntax locally for highlighting, diagnostics, completion, structural indentation, and the Hson Format Document and Format Selection commands. The default `hson.formatting.formatOnSave` setting formats recognized Hson regions on explicit Save or Save All. VS Code’s `editor.formatOnSave` separately controls the configured language formatter.

Attach Events through Document Libraries or reusable Parts. Event destinations use `host:` for host Actions and `local:` for local Actions. When the editor can identify the applicable owner, Action, and argument contract, it checks required input, required fields, and definite Schema mismatches. An omitted optional Part value can omit the corresponding Event field. A supplied Data `null` remains present.

The editor leaves Action checks neutral when the registry or contract is unavailable. Local Event recognition uses source syntax, with TypeScript binding information for supported imports and contextual checks. Runtime registration and validation remain authoritative. See the [VS Code authoring guide](editors/vscode-hson/README.md#event-authoring).

---

 
## Status

hson-live is experimental and pre-stable. Public APIs are likely to change as development progresses.

Applications remain responsible for their own security policy and deployment environment.

It is currently **not** recommended to use hson-live for security-critical or public production systems.

---


## Installation and imports

Install `hson-live` and use the root package for ordinary application composition:

```sh
npm install hson-live
```

```ts
import { Hson, hson } from "hson-live";
```

Major subsystems are also available from focused entrypoints:

```ts
import { Hson, HsonData, HsonDocument } from "hson-live/hson";
import { hsonTransform } from "hson-live/transform";
import { hsonLiveMap } from "hson-live/livemap";
import { hsonLiveTree } from "hson-live/livetree";
import { hsonMirror } from "hson-live/mirror";
import { bind_locus_http, bind_locus_websocket } from "hson-live/locus";
import { encode_ssr_bootstrap, decode_ssr_bootstrap } from "hson-live/ssr";
import { start_node_application_host } from "hson-live/livehost/node";
```

Schema authoring uses the Hson entrypoint and the `hson-schema` CLI for generated TypeScript proof types and static validation:

```ts
import { Hson, type HsonSchema } from "hson-live/hson";
```

```sh
hson-schema generate --project tsconfig.json
hson-schema watch --project tsconfig.json
hson-schema check --project tsconfig.json
```

Use subsystem entrypoints when working directly with lower-level APIs. Node-specific entrypoints such as `hson-live/livehost/node` and `hson-live/locus/node` belong in Node runtimes, not browser or Worker bundles.

The built package exports are the supported integration boundary; consumers should not import from `hson-live/src`.

For development of `hson-live` itself:

```sh
npm install
npm run check
npm run build
npm run check:entrypoints
```

---


## Documentation

Current documentation includes:

- [Hson syntax](docs/hson-syntax.md) and the [Transform API](docs/transform/api-transform.md);
- the [LiveMap API](docs/livemap/api-livemap.md);
- the [LiveTree API](docs/livetree/api-livetree.md);
- Mirror and document continuation;
- the [Locus API](docs/locus/api-locus.md), [authority overview](docs/locus/overview.md), and [Echo API](docs/echo/api-echo.md);
- [SSR composition](docs/ssr-composition.md); and
- the [LiveHost / LiveHost Node runtime overview](docs/livehost/overview.md).

More specialized contracts, diagnostics, release notes, and design material live under `docs/`.

Repository: [github.com/neutralica/hson-live](https://github.com/neutralica/hson-live)

---


## License

hson-live is licensed under the PolyForm Strict License 1.0.0. Noncommercial use is permitted under its terms; redistribution, modification, derivative works, and commercial use are not licensed.

See `LICENSE` for the full terms.

---

## Statement of AI Usage

Much of this codebase is generated.

The ideas for Hson and its syntax - as well as the potential Hson represented, the macro architecture, and API/DX decisions - are entirely my own.

`hson-live` was begun in April of 2025 with the help of ChatGPT 4.1. Coding agents were not yet available in this first year of development. If this project was vibe-coded, it was not vibe-debugged: I spent a year scouring and hand-editing the codebase myself alongside applying patches suggested by models.

At that time, frontier models could not even remember the original names of functions or variables when they suggested repairs, nor did they have today's agents' holistic overview of the entire codebase. The latter limitation was particularly challenging when designing a circuit of parsers and serializers that had to work in lockstep, and the feeling of playing whack-a-mole was persistent.

Progress in this first year was hard-won. I estimate that, on average, I read each line of code 10 times in my attempts to debug the Transform and LiveTree subsystems in collaboration with these models.

In June of 2026 I began the second half of `hson-live`: the LiveMap and LiveHost subsystems. By this point coding agents had arrived, and they were indispensable in realizing the full scale of what Hson could become. Changes that would once have affected a single file or two now affected dozens or hundreds and required increasingly precise coordination. This was only possible with the wide-angle lens that agents newly brought to the table.

Hson arguably represents a somewhat novel approach to web development, and though many of its individual components (like parsers and serializers) are understood, the unique way it combined them was not present in any model's training data. Even the most capable frontier models were often incapable of seeing the full implications and opportunities that Hson unlocked. 18 months' of chat logs will show many instances where a problem was identified, or a technical solution suggested, by myself.

 Much of the current architecture was driven by my own intuition, which often proved sound. API decisions, naming, namespace organization, and the overall developer experience were decided by my own aesthetics, values, and sense of ergonomics. HSON's syntax itself, and its structural encoding of each format, was similarly informed by my own vision and my certainty in the potential.

That said, this project would not have been possible without LLMs. `hson-live` involves many highly technical domains and there was no way I, a beginning web developer with a weird idea, could have an informed opinion on e.g. network protocol design, let alone foreseen the myriad security issues or technical debt that certain solutions would eventually cause.

`hson-live`'s internals are still very much in flux and docs describing them remain generated, to keep up with the changing state of the project. These generated documents currently serve as landmarks for agents as much as anything, and are not the final versions. When the library is stable my intention is to rewrite all public documentation in my own words. For now, anything I spend time documenting will likely be out of date within a week.

My goal with `hson-live` is to create a bespoke web development platform with which I can write my own web apps by hand, and from which I can branch out and continue learning about computing and software development. As well as to be able to use JSON without being nagged about trailing commas.

Models used: ChatGPT4x, Gemini 2.5, ChatGPT 5x, ChatGPT 6x

© 2026 terminal_gothic. All rights reserved except as granted under the PolyForm Strict License 1.0.0.