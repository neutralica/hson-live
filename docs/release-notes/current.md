# Hson release notes - vX

- Hosted delivery and continuation accept independently owned local Data seeds, including Schema-governed Data. Explicit Echo.create retains local Document and governed Part initializer support.
- Hosted Echo now establishes a current authorized cut on initial connection and reconnection, then follows ordered live successors. Exact transferred SSR evidence can confirm an installed cut without a second graph body. Disconnected graph replay and `echo.sync.strategy` have been retired.
- Locus captures selected canonical state with `locus.cut()` and restores it through `locus.create(definitions, { ...configuration, restore: cut })`. Applications own storage and publication. Acceptance means installation in the live authority, and a process exit can lose changes made after the last save. Journal-based resume, checkpoints and adapters have been retired.
- Endpoint and managed Echo now join same-attachment retries of a pending Action through independently correlated finite attempts.
- Locus uses flat keyed definitions with `access` metadata and separate configuration; dynamic admission is `await locus.admit(definitions)`.
- LiveMap, Locus, Echo replicas, read contexts, and writers select `data`, `doc`, and `parts`; the former `.lib(...)` selector is removed.
- Local `admit()` returns `{ commit, libraries }`; shape commands use `.object` and `.array`.
- Part definitions require the valueless `hson:part` flag on their single root; governed realization removes it before publication. Definitions without it are invalid.
- Part members use authored `document` with optional structured `css: CssMap` and textual `stylesheet`. Protected CSS fields require whole definitions. Existing authoring records must remove `kind: "document"` before admission.
- `part.write(args?)` authors a deferred receiver-relative invocation; `Hson.document` returns `HsonAuthored`. Quoted interpolation supports prefixes, suffixes, and multiple scalar slots.
- Locus application cuts and authorized hosted SSR and continuation support scoped Part Documents. Public local LiveMap capture and cut support flat Documents.

## Earlier development notes

These entries record earlier changes. The entries above describe the current hosted synchronization and save contracts.

- Reworked Hson interpolation around grammar context: whole quoted "${value}" interpolation became string substitution, while unquoted ${value} became structural document content or exactly one HsonData value. The temporary #${...} syntax was removed.
- Tightened HsonDocument special-tag rules: <style> is empty or exactly one nonempty string leaf; <script> requires src and does not permit an inline body.
- Removed older transform transport markers such as _hson_str / _hson_elem from ordinary Hson-facing structure, keeping transport evidence reserved to the transform layer.
- Hardened the editor/compiler grammar model for incomplete Hson: added compiler-owned completion/introspection for HsonData members and Schema positions, grammar fallback behavior, interpolation-aware completion boundaries, and static HsonData-versus-HsonDocument mismatch diagnostics.
- Refactored LiveMap around a fixed named-library registry rather than a solo-map model. The old solo LiveMap/one-library architectural path was progressively retired rather than retained as a compatibility facade.
- Separated fixed application-library topology from transactional/system state and converged LiveMap on one map-global transition authority.
- Introduced the explicit `private | shared | local` ownership catalog: private/shared current state belongs to Locus, while validated local initializers remain outside authority state.
- Introduced authorized per-session projections so each hosted client receives only the libraries and capabilities granted to that session.
- Retired the historical one-map hosted Locus protocol; even one-library hosted applications now use the registry-based Locus/projection architecture.
- Made generated QUID identity runtime-local rather than durable application identity. Hosted client commits, snapshots, replay and synchronization became QUID-free; client runtimes establish their own local node identity.
- Moved hosted continuity toward portable path/replacement lineage rather than relying on exact QUID continuity across authority, persistence and replicas.
- Separated the client replica’s composed `echo.rev` from `echo.sync.appliedRev`, the contiguous authority revision Echo processed. Local state coexists with authority replay/reconcile without conflating the two clocks.
- Reworked hosted synchronization around projected commits, authority-progress events and projected reconcile, while preserving client-owned local libraries in place.
- Hardened hosted egress so private and unselected state cannot escape through bootstrap, live traffic, replay, fallback or cuts; wire-size limits are applied after per-session projection.
- Reworked hosted SSR/current-state materialization around session projections. `session.now(...)` packages coherent shared authority state, authorized local initializers and any explicitly selected shared rendered document.
- Moved local rendering to document-library render(), and added coherent selective map.cut({ data?, documents?, html? }) returning libs with optional HTML.
- Completed the registry-only LiveMap construction model, including `hsonLiveMap.create(definitions?)`, `map.admit(definitions)`, broad ANY data/document modes, and primitive Data roots.
- Added dynamic library admission as a real LiveMap topology mutation. The final public surface became map.admit(...), returning a LiveMapCommit; earlier factory/map.lib.add variants were removed.
- Extended dynamic library admission through hosted authority, persistence, checkpoint/restart, replay and projection so topology changes use the same local/hosted model rather than a local-only escape hatch.
- Tightened restore semantics so restoring prior state cannot invalidate library topology that the current LiveMap type/runtime guarantees.
- Fixed broad document path typing so unknown/broad document structure no longer collapses .at(...) and related path APIs to never, while precisely known Schema paths still reject invalid addresses.
- Added document-library-owned portable CSS state. Document roots gained .css.stylesheet(...); complete stylesheets are parsed into canonical PortableDocumentStylesheet state rather than treated as opaque DOM-side strings.
- Unified stylesheet parsing for document CSS and LiveTree global CSS through the CSS-tree parser, preserving authored order, scopes/resources, declarations, !important, keyframes/property definitions and deterministic stylesheet identity.
- Integrated document-owned CSS with LiveMap revisioning, capture/restore/replay and SSR rendering, while keeping QUID/node/runtime styling owned by LiveTree.
- Kept document CSS root-only: child document/path handles do not acquire independent portable stylesheet state, and data libraries reject document-CSS operations with explicit mode errors.
- Reworked Schema tooling so authored TypeScript is no longer rewritten to attach generated Schema evidence. Schema precision now comes from a generated .hson compiler-input project and editor/compiler virtual evidence.
- Added live Schema precision to the TypeScript/editor path for unsaved source, with diagnostics and navigation mapped back onto authored files rather than generated source.
- Made compiler projects the default Schema build model, separating ordinary runtime JavaScript output from precise generated declarations and moving generated Schema evidence to package-owned locations.
- Simplified generated Schema state to one current .hson repository instead of retaining revision history as normal operational state.
- Hard-cut legacy Schema compatibility from normal generate/watch/verify/check/build paths. Old injected wrappers, proof masks, colocated evidence, old Watch protocol forms and other legacy layouts now require explicit migration.
- Moved old .hson/revisions adoption completely behind explicit migration. Normal tooling no longer silently adopts or prunes historical generated layouts; migration performs guarded ownership/digest/symlink validation before cleanup.
- Added post-hoc map.lib(...).schema.use(...) for local LiveMaps. Attachment is tightening-only from ANY to one specific same-family Schema, is atomic, revisions/publishes once, and has portable replay/capture/restore semantics.
- Extended schema.use(...) into compiler/editor flow refinement so code after a supported direct attachment receives the same precise Schema-derived library/path typing as construction-time Schema attachment.
- Hardened Schema declaration emission and discovery around refined maps: duplicate Schema discovery now withdraws precision consistently, refined library handles can escape through declarations safely, and proof insertion respects unbraced control-flow structure.
- Unified LiveMap observer delivery so one failing observer no longer prevents delivery to the rest; observer failures are isolated and surfaced through the runtime error-reporting path.
- Removed a large body of retired library machinery, including historical solo-Locus evidence, obsolete LiveMap bridge/replay/store/feed/watch modules, predecessor Schema pipelines, stale utilities and dead fixtures.
- Data-only hosted replication remains independent of document, HTML, SSR, LiveTree, and Mirror. The current client path is `hsonLiveMap.echo.create({ now, credential, transport })`, which performs initial synchronization before resolving.
- Fixed endpoint-only Echo hosted framing. Public endpoint-only Echo now configures the same hosted aggregate wire format already used by composed Echo, allowing normal public Locus session creation replies to decode correctly.
- Added real public Echo-to-Locus socket integration coverage and malformed hosted-reply coverage so endpoint session establishment is now tested through the actual wire encoder/decoder boundary rather than only semantic/internal fixtures.
- Fixed Locus semantic no-op acceptance under active projections. Same-value and other idempotent LiveMap operations now remain successful no-ops without fabricating authority revisions, projected progress, history entries, wire events or commit notifications.
- Added hosted no-op coverage across attached, retained, empty-projection and non-resumable projection cases, including equal replacement, absent-attribute drop, private-library changes, subsequent real mutations, replay, reconcile and action completion semantics.
- Expanded the effective external integration coverage substantially through the LiveDemo migration, which exercised current public named-library, Schema, Locus, Echo, projection, synchronization, Node and Worker paths and resulted in the library fixes above rather than application-level compatibility workarounds.
- Retained authorized sessions now use `locus.session.create/get/debug/onChange/dispose` and capability `now/update/revoke`. `now()` carries shared authority state and authorized local initializers, optionally with explicitly selected shared HTML. Credentials remain separate; session HTML defaults and the hosted rendering wrapper have been removed.
- Established distinct Mirror, Echo, and Locus roles for hosted live applications, including pessimistic authoritative authoring and revision-based completion.
- Consolidated Locus lifecycle and authority APIs around creation, durable resume, persistence, and explicit client-public/server-private library admission.
- Simplified LiveMap and Locus write surfaces with path-owned mutation, atomic batching, and staged authoritative writes.
- Added object-owned SSR cut/render primitives and strengthened non-destructive LiveTree DOM graft/continuation workflows.
- Ordinary LiveHost routes serve a Locus Document directly or select it in an authorized request handler. LiveHost supplies the matched module and the Session scoped to that Document. Pass the Document’s `.render` producer for a static HTML route. Explicit delivery and continuation retain their existing entrypoints. The Scout custom element, provider API, custom Part overload and both Scout entrypoints are retired.
- Added Schema configured relational uniqueness for finite projected-key constraints.
- Expanded Schema unions to n-ary ordered unions with bounded distinguishability analysis.
- Reworked Schema admission to tolerate presentation differences while preserving semantic validity.
- Replaced source-byte Schema identity with deterministic ordered-definition Schema identity.
- Added full physical multiline Hson string support with normalized framing, dedent semantics, and readable/no-break serialization.
- Extended static Hson proof analysis through TypeScript aliases, imports, chains, and transparent generic wrappers.
- Introduced HsonFromSchema<S> and data-only JsonFromSchema<S>, retiring the ambiguous public SchemaType<S> model while retaining document graph evidence internally.
- Repaired ESM subsystem boundaries and tree-shaking, allowing lean LiveMap/Echo imports without dragging unrelated authority/compiler/runtime code into client bundles.
- Expanded VS Code Hson tooling with structural indentation, embedded delimiter-depth highlighting, and standalone .hson formatting support.
- Advanced Deck as an integration application, exercising governed data, Schema-derived types, live authority, SSR/continuation, and Hson-native rendering patterns.

## Templating & QUADs v0.1
A major push into templating patterns as a first-class operation. Developed composable markup templates, a `Collection` library type for template `Parts`, and QUADS, Quantum Unique Addresses - the authorable, portable, external analogue to QUIDs. 
- Governed Part collections: Reusable, validated document definitions with optional CSS, stored as inert data Libraries.
- Automatic Part composition: `<hson-part>` connectors expand recursively during document admission and supported mutations, without a separate templating API.
- Inline parameters: `%{name}` placeholders support type-preserving scalar initialization and partial string substitution.
- Occurrence-scoped CSS: Part styles automatically scope to each instance, including root and nested selectors, without requiring authored QUADs.
- Automatic CSS lifecycle: Instance-owned styles are installed and removed atomically with their corresponding document subjects.
- Public document `.q(name)`: Identity-following QUAD locations support ordinary document reads and edits, movement, and safe handle retirement.
- QUAD/QUID identity improvements: Sparse identity issuance, explicit receiving QUAD promotion, stronger replacement continuity, and authority-lifetime protections.
- Portable document CSS: Subject identities and styles survive capture, restoration, SSR, and browser grafting with fresh runtime identities.
- LiveTree/Mirror improvements: Existing DOM Elements retain identity and receive updated CSS identity carriers without replacement.
- Expanded validation: Additional Node, Worker, and real-Chrome acceptance coverage for composition, CSS, identity, mutation atomicity, and no-JavaScript rendering.

## Templating & Quads Part 2

- Added governed Part collections and recursive document composition. Introduced reusable document definitions, `<hson-part>` connectors, scalar placeholder substitution, nested composition, and atomic realization during document admission.

- Implemented authored QUAD addressing and scoped Part namespaces. Added semantic `@:name` declarations, connector-to-occurrence bindings, independent namespaces for repeated Parts, and sparse runtime QUID ownership.

- Added occurrence-owned CSS and scoped subject identities. Part stylesheets are scoped to their realized occurrences, with identity-aware ownership, retirement, and cleanup.

- Completed scoped document capture, reconstruction, and Echo reconciliation. Preserved authored associations, occurrence topology, CSS ownership, and distinct receiving identities across snapshots and state restoration.

- Extended durable scoped-state persistence. Added scoped checkpoint capture/restoration, durable effect tails, replay, and fresh-process authority recovery.

- Expanded scoped transaction coverage. Supported CSS-only mutations, whole-document replacement, ordered mixed graph/data/CSS operations, and atomic rejection.

- Preserved scoped topology during dynamic Library admission. Dynamically admitted Part-composed documents retain their namespaces, occurrence lifetimes, subject associations, and CSS ownership across subsequent operations and recovery.

- Corrected staged document-path addressing. Direct, batched, and Locus-staged document operations now resolve consistent logical paths against progressively updated transaction candidates.

- Preserved Echo HTML-producer semantics. Document rendering functions retain their HTML-producer metadata when exposed through Echo, including use as LiveHost request handlers.

- Expanded typed Library admission and location inference. Introduced typed admission receipts, more precise Schema-derived paths, validated location refinements, and improved public capability types.

- Unified collection operations under `.array` and `.object`. Restored shape-specific namespaces across LiveMap, Locus, and Echo; added observational array mapping and authority-safe, candidate-relative collection mutations. Removed the former flat collection-method surface.

- Completed governed document capability parity. Expanded attribute, flag, CSS, and authored-QUAD operations and observations across local Libraries, authoritative Locus, staged writers, read-only contexts, and Echo projections.

- Enabled public hosted scoped-state delivery. Authorized Echo sessions can receive scoped document Libraries, live updates, dynamically granted Libraries, ordered replay, and coherent recovery through existing HTTP and WebSocket transports.

- Preserved flat and scoped documents within shared transactions. Introduced per-document scoped preparation, retaining the distinction between never-scoped, actively scoped, and explicitly scoped-empty documents without compromising atomicity.

- Enabled coherent scoped server-side rendering. Hosted sessions can render Part-composed documents with complete scoped CSS and transferable state from one authorized snapshot, supporting native first paint without browser JavaScript.

- Added authenticated receiver-owned identity handoff. Original SSR subject labels can be validated against independently issued Echo QUIDs, with ownership, CSS correspondence, freshness, reconciliation, and transport-lifecycle fencing.

- Enabled non-destructive hosted browser continuation. Existing server-rendered flat and scoped documents can be adopted into LiveTree and Mirror without replacing compatible DOM elements, losing listeners, or duplicating identity ownership.

- Added native CSS and subject-identity handoff during continuation. Portable SSR markers and stylesheets are translated into receiving-owned identities while preserving computed styles and managed stylesheet ownership.

- Extended incremental flat-document replay with authenticated CSS correspondence. Supported subject-owned CSS across authoritative graph, attribute, flag, text, movement, replacement, and styling operations, including newly demanded receiver identities and correct retirement.

- Preserved flat transaction semantics through replay and persistence. Added complete-candidate CSS validation, order-independent graph/CSS cleanup, stable mixed-Library effect ordering, and correct no-op behavior without unnecessary revisions.

- Completed live scoped DOM synchronization. Authoritative changes propagate through Echo and Mirror to adopted document elements, preserving surviving identities, isolating repeated Part occurrences, and retiring removed subjects and their styles.

- Strengthened browser-continuation startup rollback. Added native DOM checkpoint restoration across failed adoption, recovery, and attachment, including failures during cleanup, preservation of original node references and listeners, and safe retry on the same document.

- Completed hosted continuation lifecycle integration. Established coherent reconnection, missed-revision recovery, reconciliation, projection reduction, revocation, disposal, and identity-lifetime behavior across the authoritative state, receiving runtime, and browser DOM.


## Templating & Quads Part 3

### Part definitions and structural composition
- Explicit Part declarations: Added the mandatory `hson:part` flag on the root of every governed Parts Library definition, visibly distinguishing Part source from ordinary Hson Documents.
- Structured Data inputs: Parts can receive complete HsonData values, including nested objects and arrays, through explicit `data:` receiving declarations.
- Authored Document inputs: Added corresponding `doc:` receiving declarations for supplying authored Hson Documents and deferred Part invocations.
- Local binding syntax: Introduced `^{name}` and `^{path.to.value}` for references to locally declared Part data and documents, distinct from incoming `%{name}` parameters.
- Structural Document placeholders: Added `<hson-part ^{control}/>` for inserting supplied authored Documents or Part invocations directly into a Part's structure.
- Optional composition: Added `part:optional` for conditionally realizing elements, subtrees, and nested Parts according to the presence of referenced values.
- Nested structural composition: Supports recursively composed Parts with independent occurrence identities, authored QUAD scopes, and managed stylesheet ownership.

### Part authoring ergonomics
- Prefix-free `.write()` arguments: Part invocations now accept ordinary JavaScript argument names, such as `.write({ payload, control, title })`, with their Data/Document representation determined by the receiving Part definition.
- Deferred Part invocation: `.write()` produces an authored connector rather than eagerly expanding a definition. The receiving admission process resolves and realizes the Part.
- Explicit receiving interfaces: Structured Data and Document arguments are declared at the Part root, providing unambiguous interpretation and validation.
- Presence-based optionality: Optional composition distinguishes missing values from present values such as `null`, `false`, `0`, and empty strings or collections.

## Changed

### Admission, realization, and ownership
- Part definitions now require exactly one valueless `hson:part` declaration on their authored root.
- Missing, malformed, duplicated, valued, misplaced, or incorrectly cased declarations are rejected atomically during governed Part admission, including for definitions that have not yet been invoked.
- Part-specific declaration attributes are retained in authored source but removed during governed realization, never appearing in canonical Documents, rendered HTML, SSR output, or document transport.
- Structured receiving interfaces are validated before realization, including cases where optional content would otherwise be omitted.
- Structural insertions are realized under their appropriate Part occurrence and authority, preserving local QUAD/QUID identity and CSS scoping.
- Placeholder substitutions preserve authoring boundaries rather than recursively interpreting arbitrary inserted content.

### VS Code authoring experience
- Added context-aware Part argument completion, including completion inside `.write({ ... })` calls.
- Added completion support for identifier, quoted, escaped, and hyphenated argument names.
- Added diagnostics for missing or invalid `hson:part` declarations, unsupported bindings, and invalid reference contexts.
- Expanded shared source-fact analysis for Part receiving declarations, local references, structural insertions, and contextual editor assistance.
- Improved structural editing, delimiter insertion, closing-delimiter handling, and associated command-level editing behavior.

## Improved syntax highlighting

Expanded TextMate and semantic-token support to visually distinguish:

- `hson:part` declarations and ordinary flags.
- Tags, attribute names, assignment operators, and quoted values.
- Incoming `%{}` versus local `^{}` placeholders.
- Placeholder sigils, braces, and property paths.
- Structural Document insertion syntax.
- QUAD/QUID identity punctuation and identifiers.
- Escaped property selectors and multiline attributes.

Updated existing theme integration, including the Dark 2026 theme, to provide more differentiated syntax coloring without introducing a separate highlighting system.

## Fixed and hardened

- Corrected Part argument completion in malformed or partially typed TypeScript, preventing unsafe edits to methods, accessors, and recovered shorthand members.
- Corrected TextMate scope leakage involving escaped selectors, keyword-like attribute names, and multiline attribute assignments.
- Strengthened strict validation for malformed structured inputs, structural placeholders, and Part declaration placement.
- Expanded regression coverage for optional composition, nested Parts, identity scoping, CSS ownership, admission atomicity, source retention, and realized output.
- Expanded Node, Worker, hosted, SSR, and browser acceptance coverage for the new Part authoring features.

## Runtime and bundle improvements

- Separated Part-definition validation and receiving-interface processing from the eagerly loaded placeholder parser.
- Deferred definition-processing code outside the initial Echo endpoint bundle.
- Reduced the measured initial Echo bundle from 41,098 to 40,017 gzip bytes, restoring compliance with the existing 40 KiB budget without raising the limit.
- Added a dependency-boundary regression guard that detects accidental eager inclusion of Part-definition processing independently of filename, chunk layout, or compressed size.

## Migration notes

- Local Part references now use `^{...}` in text, attributes, typed forwarding, structural Document connectors, and `for:`/`per:` sources. Replace executable `#{...}` spellings; there is no compatibility alias. Incoming `%{...}` and authored `@:name` declarations retain their meanings. Leave ordinary literal text, CSS selectors, and colors unchanged.
- Breaking authoring change: Every Part definition in a governed Parts Library must now include `hson:part` on its single root element.
- Existing maintained Part definitions and stored-source expectations were migrated; ordinary Documents and `<hson-part>` invocation connectors do not use this declaration.
- Part `.write()` callers use plain argument names; typed receiving declarations determine how values are transported.
- No compatibility path was added for unmarked Part definitions.

# Hson — Release Changelog

October 2026 · Integrated baseline `8e0101fe`

### 1. Unified structured CSS authoring

- Established `CssMap` as the single public stylesheet authoring type across LiveTree, Documents, Parts, and hosted CSS.
- Standardized declaration semantics: empty strings set values; `undefined` deletes.
- Corrected selector composition, nesting, specificity, media rules, and containment.

### 2. Opaque raw stylesheets

- Raw CSS is now preserved verbatim rather than parsed, normalized, or rewritten.
- Introduced independently owned, ordered stylesheet contributions and separate managed `<style>` carriers.
- Updated canonical storage, serialization, transport, and restoration to preserve raw and structured CSS independently.

### 3. CSS declaration validation

- Replaced `css-tree`-based declaration validation with narrower, browser-independent containment checks.
- Preserved structured-selector validation, declaration integrity, and atomic rejection of invalid inputs.
- Expanded adversarial coverage for escaped values, malformed selectors, and declaration boundaries.

### 4. TypeScript performance

- Optimized `CssMapInputCheck` to avoid repeatedly expanding thousands of CSS properties.
- Reduced measured LiveDemo type-checking from approximately 60–66 seconds to 5–6 seconds, with roughly 87% fewer instantiations.
- Preserved all 7,751 public CSS properties and strict union validation, adding 17 regression assertions.

### 5. Parts and structural composition

- Integrated governed Parts with explicit `hson:part` declarations and definition-aware `.write()`.
- Added structured `data:`/`doc:` inputs, `%{}` bindings, `^{}` scoped lookups, and structural placeholders.
- Added optional Part composition, nested forwarding, and accurate replacement/retirement semantics.

### 6. Part CSS ownership

- Unified Part styling with structured `CssMap`.
- Preserved occurrence-local CSS ownership, nested selector scoping, and specificity.
- Improved cleanup and identity handling during optional composition, removal, and replacement.

### 7. SSR and browser continuation

- Improved managed stylesheet realization across SSR and browser adoption.
- Repaired styled-root disposal and reuse, including rollback, retry, and duplicate-ownership prevention.
- Verified scoped styling, no-JavaScript first paint, and lifecycle cleanup in actual browsers.

### 8. Hosted CSS, Echo, and Locus

- Improved CSS subject correspondence, authorization, and revocation across hosted state.
- Preserved QUID/QUAD identity boundaries through publication, replay, and reconciliation.
- Corrected revision accounting and CSS ownership during nested and optional Part composition.

### 9. Canonical CSS and fixture fidelity

- Preserved structured CSS records across Locus construction, capture, and restoration.
- Corrected authority initialization ordering and removed obsolete parsed-CSS assumptions.
- Updated fixtures for exact stylesheet content, carrier ordering, encoding, and ownership.

### 10. TypeScript observability and editor tooling

- Isolated per-project compiler analysis into short-lived processes to prevent heap exhaustion.
- Verified diagnostic parity across 1,064 files and 13 projects, expanding observability acceptance to 33 checks.
- Integrated updated Part syntax highlighting and authoring support.

### 11. Testing and validation

- Reconciled CSS and Parts acceptance suites across Node, Worker, and browser environments.
- Updated fixtures, runners, and provenance checks without reducing coverage.
- Passed comprehensive validation for both the CSS convergence and combined integration commits.

### 12. Repository and development workflow

- Integrated the CSS worktree and newer Parts development into `main`.
- Removed redundant pre-push validation while retaining comprehensive precommit checks.
- Established the validated combined baseline at `8e0101fe`.

### Remaining work

- CSS safety: Revisit structured CSS `</style>` admission policy before supporting untrusted input.
- TypeScript: Address the pre-existing optional nested-union validation gap.
- Dependencies: Complete removal of the remaining `css-tree` dependency.
- LiveDemo: The new frozen Hson package is validated locally; public deployment and hosted TOWL verification remain outstanding.

# hson-live — Development Release Notes

## Data API and source admission

### Direct Data values
- Added direct admission of JavaScript Data values to Part writing and Schema certification, removing the requirement to serialize values before supplying them.
- Unified JSON and HSON Data-source parsing through a shared admission path.
- Added explicit `Hson.data.fromSource(source)` for serialized JSON or HSON Data.
- Changed `Hson.data.from(value)` to return an authenticated `HsonDataValue` rather than a serialized string.
- Made ordinary JavaScript strings literal Data values across Data Libraries, Parts, Schema, Locus, Echo, and interaction APIs.
- Preserved explicit serialization through `.toHson()`.
- Removed obsolete Data-source admission APIs and redundant serialization paths.

### Data correctness
- Preserved exact ordering of numeric-looking object members through LiveMap setters and mutation propagation.
- Preserved signed zero, primitive types, empty strings, arrays, and object structure through exact Data admission.
- Corrected reserved-name validation so restrictions apply to Data structure without unnecessarily restricting Document element names.
- Strengthened rejection of invalid, forged, or noncanonical Data inputs.
- Preserved exact Data semantics across Node and Worker execution.

**Breaking API change:** Code previously passing JSON/HSON source strings directly to value-taking APIs must use explicit source admission. A string such as `'"hello"'` is now treated as literal Data, including its quotation marks.

## Parts and Document authoring

- Updated Part `.write()` to accept exact Data values directly.
- Preserved detached Part authoring without eager composition, DOM identity creation, or publication.
- Verified that `.write()` rejects missing required scalar, Data, and Document inputs while preserving optional inputs and valid falsy values.
- Added consistent structured `CssMap` admission for Document stylesheets alongside opaque CSS strings.
- Preserved typed `data:` and `doc:` argument channels and authored Part receiving bindings.
- Improved Part occurrence and scoped Document correspondence through composition and restoration.
- Preserved Document and Part authoring distinctions through canonical admission and serialization.

## LiveMap Data architecture

### Graph authority
- Moved installed Data reads directly onto canonical HsonNode graphs.
- Removed redundant retained complete-value Data mirrors.
- Updated mutation preparation to operate on detached graph candidates.
- Preserved one canonical installed graph as the current semantic Data authority.
- Retained exact temporary values and historical snapshots only for their distinct admission, planning, and evidence responsibilities.
- Released preparation scratch and retained closures after completed or rejected transitions.

### Mutation behavior
- Corrected setter propagation to preserve exact member ordering.
- Captured submitted values before asynchronous operation queues execute, preventing subsequent caller mutations from changing submitted intent.
- Preserved ordered multi-operation batches and atomic final-candidate validation.
- Preserved identity retirement for eligible equal-content container replacement and splice operations.
- Maintained stable identity for surviving elements across supported moves.
- Improved rejection and recovery behavior for stale preparation and invalid mutations.

### Performance
- Reduced measured installed Data heap usage by approximately half in the tested large-Library scenario.
- Substantially reduced retained memory from discarded mutation preparations.
- Improved narrow graph-backed reads and avoided unnecessary full-Library materialization.
- Reduced redundant Schema reconstruction in repeated Locus transitions.
- Documented tradeoffs: some whole-Library snapshot and mutation paths became slower after graph-authority convergence, despite lower memory usage.

## Locus and Echo

### Submission and projection
- Standardized synchronous capture of submitted Data, Document, CSS, Part, and related action values.
- Reduced repeated Schema admission for authentic immutable effective projections.
- Preserved independent authorization checks rather than caching permission decisions.
- Maintained authority and management fences through preparation, installation, and publication.
- Preserved initial Echo endpoint dependency isolation while accommodating the graph-authority implementation.

### Replay integrity
- Corrected acceptance of replay operations whose submitted removal evidence did not match the actual mutation.
- Added exact comparison between submitted replay evidence and the accepted planned operation.
- Rejected unchanged interaction-system replacements and moves that previously advanced revision without changing system state.
- Preserved legitimate Data operations with identity effects even when resulting values are structurally equal.
- Improved rejection atomicity across hosted, durable, and Echo replay.
- Preserved accurate source-operation indices through Document-effect expansion and filtering.
- Corrected false error attribution caused by Echo's synthetic composition operations.
- Made final-state error attribution conservative when structural edits prevent reliable identification of a responsible operation.
- Preserved original error classes and causes through replay and durable-recovery failures.
- Expanded Node and real Worker coverage for replay, restoration, identity retirement, and recovery.

## Schema contracts and TypeScript

### Immutable Library Schemas
- Made governing Schema bindings immutable for the lifetime of an admitted Data or Document Library.
- Established omitted Schemas as actual family-top bindings rather than placeholders for later tightening.
- Preserved admission-time Schema selection.
- Allowed canonically equal `schema.use()` calls as no-ops without revision or authority changes.
- Rejected post-admission Schema tightening, loosening, or replacement.
- Prevented public restoration from bypassing governing Schema immutability.
- Updated restoration to capture and validate owned snapshot evidence consistently before installation.
- Preserved original Library records, governing Schema objects, handles, and authority on compatible restoration.
- Restored portable-only snapshot admission restrictions.

**Breaking behavior change:** Post-admission `.schema.use()` no longer changes a Library's governing contract. Applications must choose the governing Schema when constructing or admitting the Library.

### Compiler and editor
- Removed obsolete post-admission Schema-proof strengthening from the HSON Schema compiler.
- Removed the corresponding unsound public proof type.
- Preserved legitimate Schema inference during initial Library admission and certification.
- Updated generated declarations and public type tests to reflect immutable governing bindings.
- Reconciled compiler and VS Code diagnostics with the new Schema contract.
- Improved diagnostic accuracy for broad or optional values used where a certified type is required.
- Corrected declaration portability and compiler/editor observability regressions.
- Updated Schema and multi-Library documentation to reflect admission-time binding and literal Data strings.

## Document identity and restoration

- Strengthened restoration against caller-owned snapshots whose properties change between validation and installation.
- Preserved same-binding Data restoration without replacing established Library records.
- Preserved retained and reacquired handles after rejected restoration.
- Maintained identity epochs, issued-ledger protections, and stale-handle rejection.
- Preserved scoped Document correspondence through portable restoration, replay, and hosted receiving.
- Corrected portable QUAD admission to reject hosted-only snapshot representations.
- Preserved management grants and prepared transactions across rejected operations.

## Validation and compatibility

- Expanded acceptance coverage across Node and real Workers.
- Added regression coverage for exact Data values, graph mutations, replay evidence, Schema binding, restoration, and scoped Document identity.
- Improved validation of compiler-generated declarations and public package entrypoints.
- Corrected source-pin inventory metadata for changed Worker/subprocess test fixtures.
- Maintained strict Echo dependency-ownership validation.
- Increased the temporary Echo initial-endpoint gzip ceiling to 90,000 bytes while retaining size measurements and dependency checks.
- Recorded the separate outstanding authoring-bundle size limitation.


## Canonical Integrity and Replay

- Strengthened replay validation, operation provenance, and rejection atomicity. Enforced immutable governing Library Schema bindings across admission, snapshots, and restoration.

## Scoped QUAD Navigation

- Added recursive, occurrence-aware QUAD navigation through chained `.q()` selectors, supporting traversal into nested and composed Parts.
- Added contextual `.at()` resolution for selecting nodes relative to an established scope.
- Added ambiguity detection and deterministic resolution rules for selections involving repeated Part occurrences.
- Established independent scoped-handle identities and lifetimes, preserving selection context across nested traversal and structural changes.
- Extended scoped QUAD navigation across Locus and Echo, preserving authority boundaries, occurrence identity, and selection continuity through hosted composition and reconciliation.

## LiveMap Performance

- Eliminated redundant Data validation and unnecessary graph/overlay preparation in selected LiveMap operations, reducing one measured validation path from 2,145 visits to 65.

## HSON Authoring and Library Ingress

- Restored `Hson.data` tagged-template source authoring and added `Hson.data.parse` for producing authenticated HSON Data values. Established explicit `json:` and `hson:` Library ingress, distinguishing native semantic Data from authored HSON source.

## Locus Action and Interaction Correctness

- Hardened Locus action lookup with prototype-safe registry membership and reserved built-in action-name checks. Corrected staged interaction processing to preserve operation order across Document edits and Descriptor changes.
- Corrected action-result validation so invalid handler return values reject before durable commitment, preserving the distinction between action failure and post-commit delivery uncertainty.

## Declarative HSON Events

- Added adjacent `events` collections to governed Part definitions, allowing reusable interaction declarations through the reserved `<hson:event>` authoring syntax.
- Added `event:name` Document attachments, with support for `on:click`, `once`, `stopProp`, and browser-local or Locus-directed behavior references.
- Added typed `input:data` resolution from inline HSON Data and Part lexical bindings, preserving exact Data values and occurrence-specific arguments.
- Integrated authored events with canonical interaction Descriptors. Each realized attachment receives independent identity, with atomic admission, subject-path maintenance, movement, replacement, and retirement.
- Preserved executable attachment intent through controlled authored-source transformations while preventing ordinary valued attributes or mutable graph copies from acquiring that intent.

## Part Analysis and Editor Diagnostics

- Extended Part requiredness, reference validation, lexical resolution, and editor navigation to account for authored-event inputs.
- Improved analysis of opaque declarations, conditional alternatives, repeated occurrences, and Schema-validated Data paths. Scoped execution certainty to each reference's optional ancestry rather than unrelated optional structures elsewhere in the Part.

## Dynamic Library and Interaction Admission

- Extended `map.admit` and `locus.admit` to admit new Libraries and their generated interaction Descriptors atomically, including Parts introduced within the same batch.
- Made canonical interaction storage unconditional for standalone LiveMaps and Locus-backed LiveMaps, removing content-dependent provisioning and first-interaction restrictions.
- Preserved exact Descriptor identities, payloads, ordering, and final subject paths across dynamic admission, replay, and restoration.

## Durable Recovery and Echo

- Strengthened prospective interaction-root validation, durable registry integrity, checkpoint admission, covered-tail validation, and recovery of independently admitted Library topology.
- Corrected recovery ownership and publication ordering so restored Documents and Descriptors become visible together under established Locus authority.
- Hardened observer error isolation and post-restoration mutation protection.
- Extended Echo interaction projection and reconciliation to respect feature grants and Document authorization while preserving client-local Descriptors through grant, revocation, and regrant.

## Validation and Developer Tooling

- Replaced the long-running routine pre-commit gate with `check:commit`, validating staged source, builds, TypeScript contracts, inventory integrity, and selected regressions in an isolated checkout.
- Added `check:sweep` for non-certifying diagnostic execution across the full test inventory, collecting independent assertion failures where continuation is safe.
- Improved validation reporting, dependency isolation, process accounting, and source-integrity checks.
- Updated snapshot, SSR, stylesheet, Document continuation, Echo, and Worker acceptance fixtures to reflect unconditional canonical interaction storage.


# Interaction System

## Canonical interaction infrastructure

- Established canonical interaction Descriptors in LiveMap, representing listener configuration, subject ownership, Action destinations, and argument data as structured graph state.
- Integrated interactions with Locus authority, Echo transport, and LiveMap persistence, including admission, projection, replacement, removal, snapshots, and recovery.
- Established explicit interaction subjects and path-continuity rules. Canonical interaction intent persists independently of browser realization, while native registrations follow their runtime ownership and lifecycle.

## Typed Part arguments and references

- Extended Part authoring with explicit `str` and `num` arguments alongside structured Data and Document arguments.
- Established directional conventions for outgoing arguments (`name:type=value`) and typed receiving bindings (`type:local=%{incoming}`).
- Expanded composition-time reference resolution, optional arguments, local lookups, and interpolation, with corresponding diagnostics and validation.

## Registered Actions API

- Standardized registered Actions across LiveTree, LiveMap, and Locus through `.actions.define()` and `.actions.trigger()`.
- Established two-argument Action handlers receiving execution context and structured HSON Data arguments. Integrated argument contracts, requiredness, and Schema validation.
- Defined browser-local and Locus-governed execution contexts, preserving their different capabilities and authority boundaries.
- Connected Actions to canonical interaction dispatch, including event-time argument capture, local execution, hosted Echo delivery, authorization, and Locus-managed mutation and durability.
- Consolidated shared Action validation and invocation facilities while retaining the distinct execution requirements of each subsystem.

The registered Action API remains under development, with its core registration and execution contracts established.

## HsonDeclarative Events language

- Introduced **`<hson:event>` declarations** as a declarative authoring interface for connecting native browser occurrences to registered Actions.
- Added governed Part-level `events` collections and element-level `event:name` attachments. Composition resolves declarations into canonical interaction Descriptors associated with the receiving element.
- Established Event declarations containing an `on:` selector, `local:` or `host:` Action destination, named typed arguments, listener options, and a reserved outcome object.
- Added outgoing arguments using `name:type=value`, supporting literals, structured Data, composition-time references, and deferred native Event lookups.
- Introduced portable Event argument plans, preserving unresolved native lookups in canonical state until the corresponding occurrence is delivered.
- Separated composition-time capture from event-time extraction. Arguments are evaluated in declaration order and admitted as HSON Data before Action execution or hosted transport.
- Added standalone authored Event installation through LiveTree and canonical Event authoring through LiveMap, alongside Part-managed declarations.
- Extended lexical validation, source diagnostics, editor completion, and canonical persistence for the new language.

The Event language provides declarative wiring and value extraction without introducing general expressions, conditional execution, or arbitrary computation. Nonempty outcome behaviors remain reserved for future implementation.

## Native pointer and keyboard Events

- Added authored click, pointer down/move/up/cancel, and keyboard down/up selectors.
- Exposed native pointer coordinates, movement, buttons, identifiers, and modifier keys, alongside keyboard key/code, repetition, and composition properties.
- Added typed event-time extraction through contextual references such as `^{pointer.clientX}` and `^{key.key}`, using native platform accessors and validated argument plans.

## Listener configuration and lifecycle

- Added declarative `once`, `capture`, `passive`, `preventDefault`, `stopProp`, and `stopImmediateProp` flags.
- Added Document and Window listener placement while preserving the originating HSON subject as the lifecycle owner.
- Extended listener reconciliation, cleanup, consumed-`once` handling, and activation continuity across realization changes.
- Strengthened cleanup and recovery behavior for failed native registration, reentrant disposal, and continuation root replacement.

## Document Library Events and listener parity

- Made individual HSON Document Libraries first-class canonical interaction subjects, independently of element-path subjects.
- Added direct Document-level `events` declarations, creating canonical interactions without requiring element attachments.
- Added Library-level `.listen` interfaces for native callbacks and authored Events, eliminating the need to select an incidental root element.
- Expanded LiveMap's native listener vocabulary toward LiveTree parity, including general Event registration, custom events, typed convenience methods, and listener configuration.
- Preserved distinct subscription, canonical Descriptor, and governed Locus acceptance semantics. Document-owned interactions remain independent of ordinary root-element replacement.

## Native input and change Events

- Added authored `on:input` and `on:change` selectors.
- Exposed native `Event.target` properties through explicit paths, including `tagName`, `id`, `name`, `type`, `value`, and `checked`.
- Supported text inputs, checkboxes, radios, textareas, and selects while preserving native values, browser retargeting, and cross-realm behavior.
- Enabled Document-level delegated Events to capture originating control information without changing the canonical HSON subject.

## Listener implementation consolidation

- Unified the native listener convenience-method catalogue across LiveTree, selection listeners, and LiveMap Document listeners.
- Preserved each adapter's registration and ownership semantics while eliminating duplicated method-to-event mappings.
- Simplified canonical Descriptor preparation and fingerprint generation, reducing repeated conversion of already-admitted interaction data.
- Removed the obsolete type-only `attachConvenience` export.

## Native form submission and FormData

- Added authored `on:submit` and `on:formdata` selectors, preserving native validation, propagation, cancellation, and event timing.
- Introduced bounded declarative FormData operations: `formdata:get("name")`, `formdata:getAll("name")`, and `formdata:has("name")`.
- Implemented selective extraction directly from the browser-supplied FormData object, without additional construction or automatic full-collection serialization.
- Added explicit `bool` and `arr` Event argument types alongside `str`, `num`, and `data`.
- Preserved native null results, including missing `get()` values under `str`, separately from empty strings, false, empty arrays, and omitted arguments.
- Added explicit rejection of selected File values unsupported by HSON Data, while allowing extraction of unrelated fields.
- Preserved synchronous mutation of native FormData through local Actions. Hosted Actions receive captured, admitted Data without browser objects.

## Tooling, tests, and documentation

- Expanded editor diagnostics and completions for Event declarations, typed arguments, native references, FormData operations, and Action Schema compatibility.
- Added browser, Node, Worker, Locus, Echo, and recovery coverage for interaction ownership, native event semantics, argument capture, lifecycle management, and hosted execution.
- Strengthened validation of canonical interaction state, retained history, and atomic commit boundaries.
- Updated interaction, LiveTree, and Document Library documentation.
- Adjusted the authoring-package bundle-size regression budget to accommodate the expanded functionality.
- Completed full repository certification and local commits for the implemented milestones.

Separate completed work from work in progress