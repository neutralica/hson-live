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

## Attach to an established Document

```ts
import { hsonLiveTree } from "hson-live/livetree";

const page = map.doc.must("page");
const detached = hsonLiveTree.attach(page);
const mounted = hsonLiveTree.attach(otherPage, { mount: container });
const adopted = hsonLiveTree.attach(thirdPage, { adopt: document.documentElement });
```

Select one arrangement for a Document. Omit options to realize fresh native
material in the browser Document and leave it detached. Use `mount` to append
fresh material to an explicit Element. Use `adopt` to verify and retain the
exact existing Element and its native descendants. The adoption root for a
complete page is the `html` Element. Mount and adopt are mutually exclusive.
For local SSR, install the decoded snapshot with `install_libraries_snapshot`
and select the named Document from the installed map.

```ts
const tree = hsonLiveTree.attach(page, {
  adopt: root,
  interactions: { dispatch: dispatchDomainAction, onFailure: reportInteractionFailure },
});
const current = tree.currentRoot();
current?.find.must.byTag("main").attrs.set("title", "Ready");
const observed = tree.realization;
tree.disposeAttachment();
```

The attachment owner reports native status, realized revision and failure.
Descendants and aliases can operate on their qualified subjects. Only the
issued attachment owner can inspect the attachment lifecycle, reacquire the
current root or dispose the attachment. A subject retired by replacement stays
retired even when a successor uses the same native Element, path or name.
Standalone `hsonLiveTree.fromHson` creates an independently owned graph with
the same LiveTree prototype and no attachment lifecycle.

## Hosted continuation

For hosted continuation, render the page from `session.now({ html: "page" })`
and deliver the authorized composition and credential separately. The optional
SSR text codec preserves `libs`, `local`, `initializerDigest`, and the Session
binding. Send the HTML as the response and supply the selected `document` name
separately when using that codec. Pass the composition, credential, transport,
and existing root Element to `continue_hosted_document`. An unencoded
HTML-bearing capture already carries the selected name.

Keep the session's local grants to independently owned Data Libraries. These
seeds can carry a Schema, and a later current cut preserves their accepted
browser edits and handles. Hosted continuation rejects a local Document or
governed Part seed at initial admission and in a subsequent grant or
replacement. Use explicit [Echo.create](echo/api-echo.md) when the client
needs those seed capabilities. Authority-projected completed Documents
continue to carry their authorized resolved styles and Event descriptors.

```ts
const { tree, echo } = await continue_hosted_document({
  now,
  credential,
  transport,
  document: selectedDocumentName,
  root: document.documentElement,
});

await tree.currentRoot()!.async.attrs.set("data-state", "accepted");
await tree.currentRoot()!.async.css.global.sel("body").setProp("color", "navy");
tree.disposeAttachment();
echo.dispose();
```

Continuation internally reserves the exact root and prepares an unsynchronized
Echo replica before reading the application's DOM. Its
one-shot start then admits the existing DOM at the captured revision and realizes
the verified replica graph before attaching and synchronizing Echo. Abandoning the internal
preparation releases the root reservation and prepared Echo; the caller still
owns the supplied transport. The public `continue_hosted_document` call composes
these same stages without exposing the preparation controller. It
resolves only when Echo is caught up and the native realization is active at the current map
revision. A confirmed cut keeps the adopted nodes in place, and connected
moves can preserve their native identity. After a gap, current replacement can
reconstruct received occurrences. An incompatible root epoch expires its semantic occurrences.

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

Use the current subject’s `async` methods for supported governed edits. Echo
completion and the LiveTree realized revision report separate outcomes.

## Exact admission and ownership

Before publishing any runtime links, continuation derives one immutable browser
realization plan and verifies the canonical root,
document mode, namespace and tag names, exact authored attributes,
child order, text node count and boundaries, text
values, virtual-node lowering, derived table wrappers, template content,
Hson boundary markers, owner document, and runtime identity claims.
LiveTree attachment then verifies the full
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
create browser-owned DOM metadata. LiveTree checks the browser graph, runtime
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

Construction checks the selected Library and exact native ownership before
publication. Failure releases provisional mappings, native resources and the
reservation for the root. Disposal ends the attachment and retires its subject
handles. It removes a freshly mounted presentation. Normal disposal of a
qualified adopted presentation leaves the adopted material and its resulting
static stylesheet in place. A known grant withdrawal removes the admitted
output. Incomplete cleanup remains available for retry through the same owner.

Explicit hosted continuation returns the prepared Echo alongside the tree.
Dispose native ownership through the tree and the replica through Echo.

## Scoped and flat subject correspondence

Authorized hosted `session.now({ html: "page" })` carries scoped occurrence
topology, local names, and owned CSS with the realized graph. Echo verifies this
evidence before continuation; disposal, recovery, scope changes, and retirement
retain their authority and lifetime fences. Disposable SSR subject labels never
become receiving QUID claims or authored names. Authored document and occurrence
names remain separate occurrence namespaces. Use the Echo Document for recursive optional navigation, for example
`echo.doc.must("page").q("left")?.q("child")?.q("label")`. Each child remains
read-only at every depth; ordinary projected Document commands keep their
existing server-authorized pathways. A `.q()` child owns independent selection
disposal, while `.at()` aliases share their anchor's family and namespace.

Disconnect alone does not retire these selections: `active` describes selection
lifetime, separately from readiness. Connected updates can preserve surviving
occurrences through movement. Current-cut replacement can retain the composed map
epoch and local state while retiring replaced projected occurrence evidence,
including equal content. Fresh hosted reconstruction establishes fresh selection
lifetimes; old selections never revive through restored paths or names.
`tree.disposeAttachment()` leaves its returned Echo owner alive. Separate Echo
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
script text. An ordinary LiveHost Document route supplies the matching bootstrap.

Runtime-document registration is silent and rollback-capable during exact
continuation. Runtime managers are notified only after the continuation object
has been returned or its hosted Promise has resolved. Their owned support DOM,
including CssManager's style host, is noncanonical infrastructure and may appear
after that publication boundary; a later manager failure does not retroactively
reject or roll back the successful continuation.

## Delivery and continuation

| Path | Entry point | Setup ownership |
| --- | --- | --- |
| [Ordinary managed Document delivery](#ordinary-hosted-browser-delivery) | A LiveHost Node route serves or returns a Locus Document | The Node host acquires the Session, captures the page and serves both the matched browser module and its transport endpoints. |
| [Explicit hosted SSR delivery](#explicit-hosted-ssr-delivery) | `deliver_hosted_document(session, now, { endpoint, module })` | The application creates the Session and HTML-bearing capture and serves the HTTP Echo endpoint and matched module. The helper emits the credential-bearing response and automatic bootstrap. |
| [Explicit hosted continuation](#hosted-continuation) | `continue_hosted_document({ now, credential, transport, root, ... })` | The application delivers the capture and credential and invokes continuation in the browser with its own transport and existing DOM root. This path provides `interactions.registerActions` for app-local Actions. |

### Ordinary hosted browser delivery

Return the selected Locus Document from a LiveHost route. LiveHost also owns
the initial attachment lease. The browser receives the selected Document and
authorized host-directed Events. Ordinary delivery excludes `local:`
registrations during initial delivery, connected updates and recovery. LiveHost
reports these omissions through its server diagnostics. A route using the
Document's `.render` callable serves HTML. See
[ordinary Document delivery](livehost/overview.md#ordinary-document-delivery).

### Explicit hosted SSR delivery

Import `deliver_hosted_document` from `hson-live/ssr`. Supply the original
authorized HTML capture from an unattached, server-created Session and the
origin-relative paths to the HTTP Echo endpoint and the matched module.

```ts
import { deliver_hosted_document } from "hson-live/ssr";

// Inside the application request handler, with its authorized Session.
const now = session.now({ html: "page" });
return deliver_hosted_document(session, now, {
  endpoint: "/_hson",
  module: "/assets/hosted-document.js",
});
```

Serve the asset resolved by `import.meta.resolve("hson-live/hosted-document/bootstrap")`
as JavaScript at the module path. Deploy the asset and response producer from the
same package build. Delivery emits one external module script, checks relative
base eligibility and marks the credential-bearing response private and no-store.
A static response can serve the capture’s HTML directly.

The script consumes its bounded ignition and removes its script element before exact adoption.
The hosted continuation owns startup immediately and publishes readiness after
adoption, native correspondence, CSS, authorized Event activation and current-cut
synchronization. Absent JavaScript, a blocked asset or an unsuccessful startup
leaves useful static HTML. The initial Session lease releases an emitted response
that never attaches.

A mounted page keeps its last qualified native presentation through an ordinary
transport interruption. Already admitted browser-local work may continue using
its installed information and occurrence, while new hosted Actions wait for a
current Session and successful synchronization. Recovery retains the local
owner when the current authorized cut proves continuity of the Document, Event
registrations and its executable inputs. Withdrawal or replacement retires
affected work before it can publish into the new owner.

Automatic mounts space repeated recovery attempts and continue probing for
restoration. The synchronization stream also carries attachment notices.
Persisted navigation suspends the connection and restoration reconnects it.
Navigation during startup cancels the attempt. Permanent disposal removes live
ownership and preserves native nodes, input values and authorized presentation
where possible. Withdrawal of the Document removes its retired presentation.

Explicit delivery with this helper accepts assembled Documents and ordinary Data. Its Session
grant excludes governed Part source and local Document authoring seeds. An initial
capture containing unsupported material is rejected with a diagnostic. Subsequent
changes intersect the authorized grant with delivery eligibility. Explicit
`echo.create` retains support for broader authorized material.

Explicit `continue_hosted_document` remains available when an application chooses
its own root, bootstrap channel and transport. It returns the Echo and leaves
separate resource disposal to the caller. Authored Events run only when admitted
by the Session projection. Locus authorizes each remote Action separately.
