# SSR cuts and continuation

## Local rendering

A document handle renders its own state with `map.doc.must("page").render()` and
returns `BrowserRealizationHtml` for the complete page established at admission.
It reads only that document and its CSS. [Governed admission](livemap/api-livemap.md#complete-governed-documents)
performs authored completion and browser-compatibility validation before publication;
rendering does not supply a missing page shell.

Direct rendering supports scoped Part Documents. Public local `capture()` and
`cut()` reject them. `locus.cut()` can save scoped Documents for application
restoration, and authorized `session.now()` prepares them for hosted delivery
or continuation.

For transferable flat local state, use a coherent selection:

```ts
const stateOnly = map.cut();
const dataOnly = map.cut({ documents: [] });
const documentOnly = map.cut({ data: [], documents: ["page"] });
const mixed = map.cut({ data: ["state"], documents: ["page"], html: "page" });
const encoded = encode_ssr_bootstrap(mixed.libs);
```

Omitted family selections include all application libraries in that family;
explicit empty arrays include none. Omitted HTML yields exactly `{ libs }`.
Requested HTML yields `{ libs, html, document }`; its document must already belong
to the document selection. HTML uses that cut's detached root and CSS. Unknown,
duplicate, internal, and wrong-family names are rejected.

The selected registry is self-contained, including Schemas, digests, portable
roots, CSS, and the source revision. Canonical interactions follow the selected
documents automatically, preserving enabled-empty storage without synthesizing
absent storage. `install_libraries_snapshot(libs)` reconstructs a fresh local map.
Local transfer uses `hson-ssr-bootstrap` with kind `libraries`. The `data` axis
also selects governed Parts collections; the local text encoder rejects those
collections, so exclude source collections explicitly when encoding a flat cut. Snapshot root
consumers use the aggregate 64 MiB bound, with unchanged depth and node limits.

## Hosted session current state

`locus.cut(...)` captures complete authority state for server use. `locus.session` owns retained client sessions; each returned capability represents one authorized scope. A session cut cannot include private authority state.

```ts
const session = await locus.session.create(
  { libraries: ["state", "page"] },
  { connection: { principalId: "alice" } },
);
const now = session.now({ html: "page" });
const encoded = encode_ssr_bootstrap(now);
const credential = session.credential; // deliver separately for Echo reattachment
```

Server-first creation uses ownership and authorization filtering and needs no browser transport. A resumable session retains its logical scope and capability through disconnect and reattachment. `session.update(...)` reauthorizes changes; `session.revoke()` withdraws authority. Terminal sessions and manager disposal fence subsequent operations.

`session.now()` returns `{ format, sessionBinding, libs, local, initializerDigest }`. The non-bearer `sessionBinding` ties the materialization to its retained session while the credential travels separately. Supplying `html` additionally returns `{ html, document }` and must name an included shared document library. Local document initializers are never selected as hosted output. HTML uses the captured shared root and CSS. There is no implicit selection.

Hosted `libs` is an admitted `hson-authority-projection-snapshot`; `local` is a distinct set of fingerprinted initializers. Encode the `now` composition using the SSR codec's `hosted-projection` family so text carriers retain both. Hand off the captured HTML, selected Document name, and credential separately. Local `map.cut().libs` uses the distinct `libraries` family.

For explicit hosted continuation, the application owns the response, bootstrap
carrier and transport. It can place the encoded `now` composition beside the
captured HTML, which already contains the page shell, and deliver the credential
separately. In the browser, pass the structured `now`, credential, transport and
existing root to `continue_hosted_document`. The helper prepares Echo,
initializes missing local Libraries, adopts the selected shared Document, binds
Mirror and completes sync. The transfer codec is optional for non-text carriers.

For an automatic matched bootstrap with application-owned routes, use
[`deliver_hosted_document`](document-continuation.md#explicit-hosted-ssr-delivery).
In [ordinary managed delivery](livehost/overview.md#ordinary-document-delivery),
return the Locus Document from a LiveHost Node route so the host handles the
Session, capture, module and transport. The application controls the content it
authors and the grants it issues on each path.
