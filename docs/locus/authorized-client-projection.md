# Authorized hosted client projection

Locus owns current authority state containing private and shared libraries, plus a deployment catalog of canonical local initializers. Local definitions are not installed in authority state, committed, checkpointed, or replayed. The session request and `authorizeProjection` decide which shared state and local initializers may be delivered. With no authorizer, all grants are empty.

```ts
const locus = hsonLiveMap.locus.create({
  page: { document: "<main/>", schema: PageSchema, access: "shared" },
  credentials: { data: { token: "secret" }, schema: CredentialsSchema },
}, {
  local: [{ name: "ui", initializer: { data: { open: false }, schema: UiSchema } }],
  authorizeProjection: () => ({ libraries: ["page"], writableDocuments: [] }),
});
```

A retained session stores one normalized effective composition, digest, and sequence. Request membership, ownership, and read authorization must all hold. A local grant authorizes seed delivery only; it never creates server write authority.

`session.update(request, context?)` reruns authorization for scope changes. Connected sessions use their current connection context; server-created sessions retain their creation context, and disconnected connection-created sessions require current trusted context. Principal continuity remains enforced. Future public libraries do not automatically enter an existing grant. `defaultProjection` is only a default request, subject to the same authorization.

`session.now()` returns `{ format, sessionBinding, libs, local, initializerDigest }`; the HTML form additionally returns `{ html, document }`. `sessionBinding` is a non-bearer retained-session provenance value verified against the separately delivered `session.credential`. `libs` remains exclusively current shared authority state. `local` contains immutable canonical QUID-free initializers with Schema, root, validated document CSS, and content fingerprints. HTML must name an in-scope shared document.

`await hsonLiveMap.echo.create({ now, credential, transport })` structurally admits both partitions, verifies the shared content and initializer evidence against the qualified session, and creates missing local libraries. Echo confirms or installs current shared state before following the live feed. Existing local state is preserved. Readiness and failures are available on `echo.sync`.

Every accepted successor of a connected cut yields a session-specific projected commit or progress event. A feed reopen renews graph authorization and, when replacement is needed, installs the current shared session view in place. A scope update can add an authorized local initializer. Echo verifies and installs it once when absent. Retaining, removing, or re-adding the name preserves an existing client-owned instance. A changed compatible seed affects new or missing instances. An incompatible mode or Schema fails admission.

Hosted commit and progress frames carry the effective session projection sequence and digest. Echo checks both before applying semantic state. Projection changes use their own sequence and leave the authority revision unchanged. Replacement advances the authority cursor to the captured position. Client `echo.rev` changes only when semantic client state changes.

Hosted continuation receives the admitted `now` composition, credential, transport, and explicit shared document being adopted. It initializes local definitions without treating them as the SSR document, adopts the shared DOM, binds Mirror, completes sync, then activates interactions. The one composed interaction root may contain synchronized shared descriptors and client-owned local descriptors. `now.local` does not seed descriptors; the client authors them after the local Library exists.

The active formats identify distinct contracts: `hson-authority-projection-snapshot` for projected state, `hson-locus-live-projected-client-commit` and `hson-locus-live-projected-client-wire` for live effects, `hson-locus-hosted-aggregate-message` for the hosted socket, and `hson-ssr-bootstrap` for projected hosted SSR. Local SSR uses the distinct `libraries` payload family. Unknown format identities and malformed payloads reject.

Durable persistence stores complete private/shared authority state without generated QUIDs. The Locus durable envelope retains ownership for runtime-added libraries; source definitions retain ownership for originals. Local initializer definitions remain deployment configuration and evolving local state remains client-owned.
