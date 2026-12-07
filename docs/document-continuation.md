# Document continuation

Document continuation attaches hson-live to an existing browser realization of
an already-canonical document. It is continuation, not hydration: the canonical
document at revision N and the server-rendered DOM supplied by the caller must
already describe exactly the same document. Construction does not rebuild,
normalize, repair, or replace that DOM.

For a complete governed page with portable `page.css`, exact adoption verifies the
ordered marked managed-style carriers in the head, including their count and text,
against the selected Document Library. Identity-free adoption retains those Elements
without an initial write. Subject-correspondence continuation can write receiving
QUID attributes, update the corresponding managed-style text, and remove portable
HTML identity carriers while retaining compatible Elements. Text is unchanged when
the portable and receiving stylesheets match. Not every continuation path rewrites it.
Authored `<style>` nodes remain ordinary document nodes. Local `page.css` and
the continued `tree.css.global` share one semantic stylesheet; local scoped CSS
writes use the [staged Library writer](livemap/api-livemap.md#selection-and-reads). Later
commits update the same browser realization. QUID CSS remains runtime-local in
a separate later style host. Disposal stops the stylesheet observer and leaves
the document Library and caller-owned DOM in place. Hosted cuts project CSS
with the selected document, and Echo applies connected changes and current-cut CSS
through LiveMap before the adopted styles are updated. Synchronous hosted global
writes are rejected; `tree.async.css.global` uses the document authority path.

The required DOM is defined by hson-live's browser-realization contract, not by
public `.toHtml()`. The latter remains Hson transport HTML and may contain
`_hson_*` carriers. The plan and serializer remain private. Hosted HTML and
its matching projected state come from an explicit `session.now({ html })`;
`hson-live/ssr` supplies the independent state-carrier codec.

The structural names have distinct authorities: `_hson_*` names belong to
canonical Hson and its transport representation; `hson-boundary` names derived
browser-realization evidence. Server SSR emits no generated `hson:quid`
attributes. A running browser may later add local `hson:quid` metadata when a
feature requests identity. Boundary markers derive from portable structure and
parser evidence, never runtime identity.

The package root exports two orchestration functions:

```ts
import { continue_document, continue_hosted_document } from "hson-live";
```

Both require an explicit `Element`. Pass the element that realizes the one
`html` root of the selected complete page, normally `document.documentElement`.
An application `<main>` descendant cannot realize that root. Selectors, selector
strings, implicit global-document lookup, and `TreeSelector` are intentionally
not part of this API.


P11 III-B changes the Document stylesheet companion used by capture, replay,
and browser startup. Deploy the host and its browser assets from the same
build. Serve both Scout assets together under a release-specific path so a
cached asset from the previous release cannot join a new connection. Receivers
reject obsolete Document companions as a complete unit. A caller can reload
with compatible assets and request current state from the matching host.

## Local continuation

```ts
const continuation = continue_document({
  map,
  root: document.documentElement,
});

continuation.tree.attrs.set("data-ready", "yes");
continuation.dispose();
```

The local SSR bootstrap carries selected Library state and revision, without
generated server QUIDs. `install_libraries_snapshot(libs)` installs the decoded
aggregate snapshot in a fresh runtime identity context. Pass that aggregate
LiveMap as `map`. With one public document Library the selection is inferred;
with two or more, pass its public Library handle as `document`. Hidden canonical
interaction storage is not a selectable document Library. The returned `map`
is the selected document Library to which `tree` and `mirror` correspond.

After installing a local aggregate cut, select the document named by that cut
before continuation:

```ts
const cut = aggregate.cut({ documents: ["page"], html: "page" });
const installed = install_libraries_snapshot(cut.libs);
const selected = installed.map.doc.must(cut.document);
continue_document({ map: installed.map, document: selected, root });
```

Every LiveMap has canonical interaction storage from construction. An Echo map
can hold local Descriptors independently of the authority interaction grant.
Define actions on the map and pass `interactions` to activate a Document.

```ts
aggregate.actions.define("reveal", () => showPanel());
const continuation = continue_document({
  map: aggregate,
  root,
  interactions: {
    dispatch: async (actionKey, payload) => dispatchDomainAction(actionKey, payload),
    onFailure: reportInteractionFailure,
  },
});
```

Continuation uses `activate_interactions` to derive listeners from the canonical store.

## Hosted continuation

For hosted continuation, deliver the explicit `session.now({ html: "page" })`
result and its credential separately. If a text carrier is needed, decode the whole hosted `now` composition, preserving `libs`, `local`,
`initializerDigest`, and session binding together. Pass the cut,
credential, transport, and existing root Element to `continue_hosted_document`.
The document name is explicit in the HTML-bearing cut; a separate `document`
name can select among multiple projected documents.

Keep the session's local grants to independently owned Data Libraries. These
seeds can carry a Schema, and a later current cut preserves their accepted
browser edits and handles. Hosted continuation rejects a local Document or
governed Part seed at initial admission and in a subsequent grant or
replacement. Use explicit [Echo.create](echo/api-echo.md) when the client
needs those seed capabilities. Authority-projected completed Documents
continue to carry their authorized resolved styles and Event descriptors.

```ts
const continuation = await continue_hosted_document({
  now,
  credential,
  transport,
  document: selectedDocumentName,
  root: document.documentElement,
});

await continuation.tree.async.attrs.set("data-state", "accepted");
await continuation.tree.async.css.global.sel("body").setProp("color", "navy");
continuation.dispose();
continuation.echo.dispose();
```

Continuation internally reserves the exact root and prepares an unsynchronized
Echo replica and projected document before reading the application's DOM. Its
one-shot start then admits the existing DOM at the captured revision and binds
Mirror before attaching and synchronizing Echo. Abandoning the internal
preparation releases the root reservation and prepared Echo; the caller still
owns the supplied transport. The public `continue_hosted_document` call composes
these same stages without exposing the preparation controller. It
resolves only when Echo is caught up and Mirror is active at the current map
revision. A confirmed cut keeps the adopted nodes in place, and connected
moves can preserve their native identity. After a gap, current replacement can
reconstruct received occurrences. An incompatible root epoch fails closed
through existing Mirror continuity rules.

Hosted interactions activate after Echo catches up. The optional synchronous
`registerActions` callback receives the composed client LiveMap's `actions`
registry before listener installation. Hosted descriptors dispatch through that
continuation's Echo.

```ts
const continuation = await continue_hosted_document({
  now,
  credential,
  transport,
  root,
  interactions: {
    registerActions(actions) {
      actions.define("reveal", () => showPanel());
    },
    onFailure: reportInteractionFailure,
  },
});
```

The ordinary `continuation.tree.async` remains the hosted authoring interface.

Its existing pessimistic authority, completion-revision, and convergence
semantics are unchanged. `continuation.mirror` remains visible because
authority success does not imply that every later DOM realization succeeds.

## Exact admission and ownership

Before publishing any runtime links, continuation derives one immutable browser
realization plan and verifies the canonical root,
document mode, namespace and tag names, exact authored attributes,
child order, text node count and boundaries, text
values, virtual-node lowering, derived table wrappers, template content,
Hson boundary markers, owner document, and runtime identity claims.
The established existing-document Mirror admission then verifies the full
canonical graph, mappings, ownership, and revision fence again.
Canonical paths and the plan's ordered positions pair each canonical node with
its existing DOM node. Generated QUID equality across server and browser
runtimes is not part of this correspondence: structurally identical siblings
are paired by current ordered position, including when their historical DOM
subjects were swapped. The proof does not establish historical runtime
provenance.

For corresponding identity-free input, admission writes nothing anywhere in the containing
`Document`. It preserves the
actual `Element` and `Text` objects, attributes, text boundaries, focus,
selection, and browser dirty form properties on the identity-free path. That
path neither mints QUIDs nor writes `hson:quid`. Subject-styled flat/scoped hosted
continuation instead validates portable correspondence, issues receiver-local
identity, writes verified QUID metadata, switches the existing managed CSS, and
consumes portable carriers synchronously. Compatible Elements remain in place.
A pre-existing `hson:quid` in unbound SSR DOM rejects admission;
markup cannot claim browser runtime identity. Later local QUID demand may
create browser-owned DOM metadata. Mirror checks the browser graph, runtime
registry, and established local DOM QUID metadata. Arbitrary
comments, separator whitespace, malformed or wrong-plan Hson boundary markers,
and any other unplanned child are mismatches rather than tolerated decoration.

In ordinary content, adjacent non-empty canonical leaves retain separate native
`Text` objects through plan-bound `hson-boundary` comments. An empty
canonical leaf is evidence-only: its Hson boundary marker maps the canonical
leaf without pretending an empty native `Text` exists. These comments are
inert and layout-free in the supported browser contract, but remain observable
through raw `childNodes`. They are reproducible realization scaffolding, never
canonical Hson/LiveMap nodes, never transport `_hson_*` carriers, and never
QUID-bearing identity.

`textarea`, `title`, `style`, and `script` are parser-atomic.
They support zero canonical leaves or one compatible non-empty text leaf.
Explicit empty leaves, multiple leaves, textarea-leading LF, RAWTEXT CR, parser
closing sentinels, NUL, and lone surrogates reject deterministically before SSR
emission. Canonical state remains valid Hson; only browser realization is
incompatible.

SSR planning is closed under native HTML parsing: a plan may reach the internal
serializer only when parsing its emitted HTML preserves the same Elements,
namespaces, attributes, children, text boundaries, derived wrappers, template
content, and Hson boundary evidence. Void children, implied-end-tag nesting,
unstable table/select/document insertion contexts, nested parser-special
elements, and HTML tokens that escape SVG foreign content reject during
planning. This capability check does not narrow ordinary direct DOM projection;
a canonical document can remain valid and directly realizable even when no
lossless HTML-source realization exists.

Any construction failure releases provisional mappings, identity claims,
Mirror, interaction activation, and the active-root reservation. It leaves
the DOM and canonical map untouched. A root can have only one active high-level
continuation. `dispose()` is idempotent and removes continuation-owned
interactions and Mirror propagation, but does not dispose the normal
`LiveTree`, mutate the map or DOM, or remove browser-owned roots.

Hosted continuation creates and returns its managed Echo replica. Ownership of
that Echo transfers to the caller. `continuation.dispose()` releases continuation,
Mirror, and adoption resources; `continuation.echo.dispose()` separately releases
the replica, retained client credential, session attachment, and map management.

## Scoped and flat subject correspondence

Authorized hosted `session.now({ html: "page" })` carries scoped occurrence
topology, local names, and owned CSS with the realized graph. Echo verifies this
evidence before continuation; disposal, recovery, scope changes, and retirement
retain their authority and lifetime fences. Disposable SSR subject labels never
become receiving QUID claims or authored names. Authored document and occurrence
names remain separate occurrence namespaces. Hosted `continuation.map` inherits
projected Echo's recursive optional navigation, for example
`continuation.map.q("left")?.q("child")?.q("label")`. Each child remains
read-only at every depth; ordinary projected Document commands keep their
existing server-authorized pathways. A `.q()` child owns independent selection
disposal, while `.at()` aliases share their anchor's family and namespace.

Disconnect alone does not retire these selections: `active` describes selection
lifetime, separately from readiness. Connected updates can preserve surviving
occurrences through movement. Current-cut replacement can retain the composed map
epoch and local state while retiring replaced projected occurrence evidence,
including equal content. Fresh hosted reconstruction establishes fresh selection
lifetimes; old selections never revive through restored paths or names.
`continuation.dispose()` leaves its returned Echo owner alive. Separate Echo
disposal fences dependent QUAD reads, accessors, navigation and writes; selection
`dispose()` remains available for cleanup.

Public local `map.capture()`/`map.cut()` and full-authority `locus.cut()` still
reject scoped documents. Internal portable handoff facilities are not public local
continuation options. Standalone LiveTree raw admission and ordinary DOM graft
do not reconstruct authored QUAD namespaces from markup.

## Boundaries

Local continuation does not construct a session or Echo. Hosted continuation
prepares the Echo replica internally from the caller's cut, credential, and
transport before adopting the existing DOM. The local implementation is
independently tree-shakeable from hosted authority machinery.

Server-rendered HTML remains useful without JavaScript; continuation adds a live
runtime only when called. Explicit continuation requires an application-owned
bootstrap channel. Use a CSP/XSS-safe channel and keep untrusted state out of
script text. Standard Scout delivery embeds its own bootstrap through
`hson-live/ssr`. The continuation API itself performs no rendering or capture.

Runtime-document registration is silent and rollback-capable during exact
continuation. Runtime managers are notified only after the continuation object
has been returned or its hosted Promise has resolved. Their owned support DOM,
including CssManager's style host, is noncanonical infrastructure and may appear
after that publication boundary; a later manager failure does not retroactively
reject or roll back the successful continuation.

## Scout: optional declarative browser ignition

Scout and ordinary hosted continuation accept assembled Document Libraries
and ordinary Data. Keep the governed Part collections used to assemble those
Documents private, or use explicit `echo.create` when the client needs
authorized source collections. A grant that introduces a governed Part
collection cannot be installed by ordinary continuation.

Scout is an optional one-shot custom element that starts the same hosted
continuation when the browser imports `hson-live/scout`. Its import registers
`hson-scout` automatically; a page without the element does not continue
automatically. Manual `continue_hosted_document` remains available.

Standard automatic delivery uses `deliver_scout(session, now, paths)` from
`hson-live/ssr` and the side-effect entrypoint `hson-live/scout/auto`.
The library emits the hidden Scout element and module loader for that delivery.
Both delivery overloads check the capture's local seed kinds before claiming
delivery or constructing the response. Scout applies the same Data-only local
seed contract as manual hosted continuation.
Authored Events whose descriptors the session is authorized to receive activate
automatically. Locus still applies its remote Action authorization and argument
contract to each invocation. Use `render_document` or the captured HTML alone
for static delivery. The four-argument overload remains available for an
advanced caller with a governed Part that realizes the standard Scout element.
The production writer publishes a matching pair: `dist/scout-auto.js` and
`dist/scout-hosted.js`. Serve the bootstrap at `paths.module` and the companion
under the name `scout-hosted.js` in that same directory. Deploy both from the
same build, preferably under one immutable versioned directory, for example
`/releases/v3.5.0/scout-auto.js` and `/releases/v3.5.0/scout-hosted.js`.
The package includes both artifacts. There is no single-file fallback.

The independently loadable bootstrap registers Scout, configures automatic
ownership and validates eligible declarations without loading the hosted runtime.
Only an eligible connected Scout after parser readiness triggers the native
relative ESM `import("./scout-hosted.js")`. Resolution uses the bootstrap's module
URL, independently of the document's `<base>`. The standard delivery envelope
continues to require a relative base and origin-relative loader and endpoint
paths. Allow both JavaScript requests under the deployment's module/CSP policy;
serve each as JavaScript. The companion contains ignition decoding, state
admission, HTTP transport construction, and the existing hosted continuation.
It reuses the original registries, error constructors, and LiveTree implementation.

Scout reports bootstrap and continuation failures in the browser console.
Hosted Event diagnostics identify the Action and a failure stage without
printing the descriptor, argument values or underlying exception. A missing
transport acknowledgment can leave the outcome unknown. An explicit
continuation's `interactions.onFailure` callback takes precedence over its
default Event diagnostics. Remote application Action failures return a fixed
message, while local Action triggers retain their existing error detail.

A failed runtime download leaves usable SSR content and the hidden declaration
in place. Removing or moving the claimant, or receiving `pagehide` before
handoff, cancels its claim and releases its readiness/lifecycle listeners.
Native module downloads cannot be aborted; a late result cannot provision or
start an abandoned claim. No transport or root reservation is created while
the automatic runtime download is pending. After preparation, Scout and the
validated loader leave synchronously immediately before `prepared.start()`;
no import or await occurs between removal and exact adoption. Once started,
the automatic owner retains Echo suspend/resume, terminal cleanup, and disposal.

`node scripts/measure-scout-browser.mjs` measures both published artifacts and
their sum in minified, gzip (level 9), and Brotli bytes. It also reports the
bootstrap's complete static input closure, enforced by the production writer
as only `auto.js` and `scout.runtime.js`. Schema, LiveMap, Transform, Echo, Mirror,
and LiveTree are deferred. The two bundles have no shared input modules.

The advanced provider entrypoint remains `hson-live/scout`:

The application supplies ordinary hosted-continuation options through one
`ScoutProvider(payload?: string)`. The provider can be configured before or
after Scout connects and may load session material asynchronously. Scout passes
its optional text payload unchanged; an empty declaration, including empty text
nodes, supplies `undefined`. Existing zero-argument providers remain valid.
Transport configuration stays in application code, outside the element and
canonical document:

```ts
import { configure_scout } from "hson-live/scout";
import { echo } from "hson-live/livemap";

const transport = echo.transport.http({ endpoint: "/_hson" });
const continuationPromise = configure_scout(async (payload) => {
  // Application-owned helper: interpret and validate payload, or load a session.
  const { now, credential } = await loadApplicationSession(payload);
  return {
    now,
    credential,
    transport,
    root: document.documentElement,
  };
});

const continuation = await continuationPromise;
// When the application is finished:
continuation.dispose();
continuation.echo.dispose();
transport.dispose();
```

The example chooses HTTP in application code. The same provider can supply a
WebSocket or other `EchoReplicaTransport`; Scout does not inspect it. Configure
once per browser runtime. A second provider is rejected. The returned Promise
waits for Scout to complete hosted continuation, so it remains pending until a
Scout connects. It resolves to the ordinary `HostedDocumentContinuation` and
rejects on terminal provider, preparation, or start failure. If an active manual
continuation makes Scout redundant, Scout removes itself and the Promise rejects
with the root collision; the manual continuation remains active. Applications
should observe this Promise to handle failures. Continuation, Echo, and transport
disposal retain their ordinary separate ownership rules. One configuration
delivers one page ignition result; Scouts in other Documents do not start a
second unowned continuation after that result settles.

Scout accepts only text nodes containing ASCII letters `A-Z` and `a-z`, digits
`0-9`, underscore (`_`), hyphen (`-`), and equals (`=`). These characters do not
introduce HTML markup, character references, or whitespace, so literal payload
text survives HTML parsing unchanged. Multiple text nodes form one payload in
document order. Whitespace, comments, child elements, and attributes other than
the required `hidden` are rejected. Use `hidden` or `hidden="hidden"`, not
`hidden="until-found"`.

This is a restricted transport alphabet, not a base64url encoding validator.
For example, `=`, `A=B`, and `A` are accepted opaque strings. The provider owns
all decoding and application-format validation; Scout does not infer a format,
decode content, or inspect session information. A provider may choose base64url
as its own encoding, but acceptance by Scout does not establish encoding validity.

For a full-document response, the application/page envelope appends Scout
**after** its authored closing `</body>` and before `</html>`. Add no whitespace
between these pieces, because text outside Scout would remain during exact
adoption. An empty Scout remains valid:

```html
</body><hson-scout hidden></hson-scout></html>
```

An optional opaque payload uses the same placement:

```html
</body><hson-scout hidden>Az09_-</hson-scout></html>
```

Governed rendering already supplies the complete HTML/body envelope; do not wrap
its output in another page shell.
Neither the canonical document nor `cut()`, `session.now()`, or generic Hson
serialization contains Scout. The HTML parser places the after-body element
as the final body child. With JavaScript disabled, it remains hidden and inert,
but structural selectors such as `:last-child`, `:nth-child`, and `:empty` can
observe that extra child.

When the browser runtime is present, Scout waits for `DOMContentLoaded` if the
document is still parsing, so connection before all payload text has arrived
does not deliver partial content. Registration after parsing needs no readiness
wait. The one-shot listener is removed when the claim starts or is cancelled or
retired. Scout then validates its declaration, calls the provider once for that
claim, and prepares hosted continuation without adopting the DOM. It removes
itself and its entire payload synchronously and immediately starts exact DOM
adoption, with no asynchronous gap between removal and adoption. The ordinary
controller handles Mirror, Echo synchronization, interactions, and CSS binding.
A runtime import, provider, or preparation failure leaves Scout hidden in place and rejects the
configured Promise. After handoff, ordinary continuation cleanup handles start
failure. Scout keeps only a weak document-keyed consumed marker after success;
the application receives and owns the continuation result. Disposing it does
not reset Scout ignition for that Document. A disconnected pre-handoff Scout
releases its claim, and a replacement invokes the same configured provider for
its own attempt. Late results from the abandoned attempt are ignored. A
same-document move preserves the claim; moving a claimed Scout to another
Document cancels it and makes that element inert. The element has no Shadow DOM
or ongoing page lifecycle hooks after handoff. A second Scout in the same document is removed
without another provider call. If a manual continuation already owns the exact
root, Scout is redundant and removes itself; distinct manual roots retain their
normal behavior. A restored BFCache page relies on its existing continuation,
not on Scout running again.

Scout provides one-shot ignition. Ongoing synchronization, reconnects, and
continuation ownership belong to the resulting hosted continuation and Echo;
they do not depend on retaining or recreating Scout.
