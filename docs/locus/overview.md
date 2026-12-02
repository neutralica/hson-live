# Locus overview

Locus owns one private/shared authority registry plus separate system state and deployment-defined local initializers. Authority topology can grow through `locus.admit(definitions)`. Construction uses `hsonLiveMap.locus.create(definitions, configuration?)`: flat keyed `data`, `document`, or `parts` definitions, with `access` defaulting to private. Select Libraries through `locus.data`, `locus.doc`, and `locus.parts`. The local initializer catalog is supplied at construction and may be granted to an already-running Echo later. A one-library authority uses the same session, authorization, socket, current-state, and live publication machinery as a larger registry.

At establishment Locus qualifies the requested composition against the catalog and authorizer. Each grant names shared Libraries and local initializers. `session.now()` captures those partitions separately. On connection and reconnection Echo confirms a qualified installed cut or installs the current authorized shared state. It then applies ordered live successors in the same map. Evolved local state remains with the client.

`session.now({ html: document })` binds HTML and shared authority state to one authority revision. Only a selected permitted shared document renders into HTML. The application may send HTML alone or place the whole `now` composition in an SSR carrier.

Echo owns shared and local libraries in one composed client state. Local roots, Schemas, CSS, and interaction descriptors are client-owned after initialization. Descriptor ownership follows the subject Library inside one canonical interaction root; `kind: "browser" | "locus"` chooses only the dispatch branch. `echo.rev` is the composed-state clock; `echo.sync.appliedRev` is the processed authority cursor. Local edits change only the former.

An accepted transition is installed in the authority. Each connected feed applies its projected effects or advances through an invisible revision. An interrupted feed can establish the current authorized cut again.

Applications can capture selected installed Data and Documents with `locus.cut()` and restore them with `locus.create(definitions, { ...configuration, restore: cut })`. The application owns storage, publication, and which accepted changes can be lost between saves. It also owns private values it includes in HTML or responses. See [Application saves and restoration](api-locus.md#application-saves-and-restoration).

For the constructor and current-composition contract see [Locus API](./api-locus.md). For policy and format details see [authorized client projection](./authorized-client-projection.md). For deployment ownership see [LiveHost](../livehost/overview.md).
