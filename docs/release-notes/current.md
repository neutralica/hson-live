
# Hson 4.0 — Release notes

### Hson 4.0 demonstrates its potential as a full-stack platform

With the latest version, Hson finally begins to deliver on the promise identified at the project's outset: a full-stack end-to-end hosted application deployment environment. Refinements to the LiveHost API enable the first glimpses of a fully server-rendered application architecture that enables distributed application state shared across clients. "Progressive enhancement as default" and a quest for the thinnest browser client possible have led to significant changes in both the browser and server architectures, with more opportunities identified for future releases.

LiveMap in particular has undergone significant change. From its starting point as the maintainer of a single Hson graph, LiveMap now accepts any number of graphs in either HTML or JSON in 'libraries', alongside their Schema or CSS, with configurable access levels. LiveMap libraries may be a JSON graph of application state data, a full HTML document for rendering, a component collection, or a set of event listener definitions.

LiveMap's core responsibility has been refocused as the Hson graph authority. Prior auxiliary responsibilities like interaction (Action) management have been moved to LiveHost, the application layer. 'Locus' and 'Echo' have been de-emphasized as distinct architectural systems and their operations streamlined for automatic deployment of Hson's internal systems without requiring participation and configuration by the author.

LiveHost remains a work in progress. Sweeping changes are planned for the LiveHost API, and the experience of authoring a hosted application in Hson will dramatically change in future releases. 

### Hson 4.0 introduces HsonLive: Schema, Parts, Events and Queries

Alongside the notation used to express JSON (HsonData) and HTML (HsonDocument), a third HSON syntax now expresses the relationships between them.

HsonLive could be loosely understood as 'JSON with metadata'. This declarative Hson notation shares structural rules with HsonData/JSON objects, but carries attributes like HsonDocument/HTML. HsonLive was not designed to represent either JSON or HTML faithfully and cannot be cleanly serialized in either format.

Among other things, HsonLive is used to establish reactive relationships between Hson graphs at runtime. Initially developed for Hson's templating system, it has evolved to solve many of the challenges of a full-stack system in a concise, declarative, portable notation.

#### Parts 
```
<hson:part:div @:column part:optional
  data:blocks=%blocks
  <hson-part
    for:each=^blocks
    lib:at=^each.kind
    :block:data=^each
/>/>
```
Hson's templating system enables flexible and composable application construction from immutable markup components. Part-specific attributes and "flags" (boolean attributes) enable recursive template composition, insertion of HsonData as document text, and argument passing. Hson's language extension provides intelligent autocomplete, type ands schema validation, and robust error-checking within a Hson tagged template string.


#### Schema 2.0
```hson
<hson:schema:data <
    def:Label <'label' <string>>
    def:Settings <'kind' <oneof «"slider", "knob"»> 'value' <number>>
    def:Control <join «^Label, ^Settings»>
    def:Slider <ref ^Control 'kind' "slider" 'value' <number min=-20 max=20>>
    def:Knob <ref ^Control 'kind' "knob" 'value' <number min=0 max=100>>

    root <array ^Slider>
>>
```

HsonSchema have evolved from a crude imperative system to a concise and legible declarative Hson syntax with reusable definitions, constraint and refinement, and support for composition and interpolation. Data and Document libraries now accept governing schema at admission. In addition to runtime validation, the Hson language extension uses a library's associated schema to check authored Hson as well, creating a chain of validation that enforces correctness across the system from the first '<'. Automatic TypeScript type generation is still a core feature of HsonSchema, allowing data structures to be defined once and avoiding duplication between types and schema.

#### Events
```hson
<hson:event on:key:down throttle=250
  str:keypress=^key.key
  str:keycode=^key.code
  bool:isShift=^key.shiftKey
  bool:isRepeat=^key.repeat
  
  {local:LOG_KEYSTROKES(
    ^keypress
    ^keycode
    ^isShift
    ^isRepeat
)}>
```
Declarative Events represent event listener selectors and options, destination Action handlers, and Native Event properties as structured Hson. Segmented selector flags such as `on:animation:end` or `on:pointer:down` capture and read native event properties including pointer, keyboard, focus, input, forms, animation, transitions, and others. Custom events are selected using  on="custom-name". HsonEvents cover Element, Document, Window, Visual Viewport, FontFaceSet, and other listener placement contexts. Native listener options including once, capture, passive, and preventDefault, allow full control over listener behavior and lifecycle.
Common developer affordances such as debounce, throttle, and conditional handling have been implemented natively within HsonEvents' syntax, reducing common sources of application boilerplate.
Events can be associated directly with a single Part or Document library at admission, or held in a general Events library and applied to multiple targets.

#### Queries
```hson
<hson:query
    data:photos=?{catalog «photos»}
    num:current=?{selection «index»}
    <pick 
      for::ix=^{photos} 
      where={ix IS current}
    >
>
```
Queries maintain live references to HsonData or HsonDocument library values, as well as to other Queries. They can be used to expose session-specific application state from private data libraries, to select members of a collection according to specified criteria, or to derive new information from existing information according to application rules. 

Typed outgoing arguments use :name:type.

Use %{...} for incoming arguments and ^{...} for lexical references. Typed locals can unpack structured information and pass selections to nested Parts. An ordinary value supplies a snapshot. A maintained argument carries its live relationship through the same bindings.
part:optional tests presence. Values such as zero, false and the empty string remain present. Iteration and dynamic Part selection allow a single definition to compose collections whose members call for different layouts.
QUADs (Quantum Unique Addresses) give authors portable names for subjects within a Document. Declare a name with @:name, follow nested scopes with chained .q() calls and use .at() for relative navigation. Each occurrence of a repeated Part has its own namespace.
A handle follows its subject through supported moves and expires when that subject retires. A later occurrence with the same name has a fresh identity. Runtime QUIDs belong to the local graph. Use authored addresses to locate subjects again after portable reconstruction.

Parts, Events, Schema, and Queries can each be held in separate libraries for general use throughout an application, or composed inline into self-contained structures that offer a first glimpse of Hson's evolving component system.
```hson

<hson:part:section
  style="padding: 2rem; border: 1px solid gray"
  event:track={<hson:event on:pointer:move
      document 
      throttle=16
      :x:num=^pointer.clientX
      :y:num=^pointer.clientY
>}
  event:mark={
    <hson:event on:click :x:num=^click.clientX
      :y:num=^click.clientY
>}
  num:distance=?{local:DISTANCE(
      ?{track «x»}
      ?{track «y»}
    ) OR 0}
  num:roundedX=?{local:ROUND(?{track «x»}) OR 0} 
  num:roundedY=?{local:ROUND(?{track «y»}) OR 0}
  <div "X: ^{roundedX}"/>
  <div "Y: ^{roundedY}"/>
  <div "Distance: {distance}"/>
  <div "last click: ?{mark «x» OR 0}, ?{mark «y» OR 0}"/>
/>
```

*a pointer-tracking component with all interaction and behavior specified inline*

<hson:event
  on:click
  :index:num=^{ix}
  {host:SELECT_PHOTO}
>
 Document or Window placement keeps the originating subject responsible for the listener's lifetime.
debounce="250" dispatches after a quiet interval. throttle="16" dispatches on the leading occurrence. Timing belongs to each attachment. Native cancellation and propagation controls still apply during the occurrence, and disposal cancels pending work.
Form Events can extract selected fields through formdata:get, formdata:getAll and formdata:has. Native aliases let an Event read related browser objects through a checked interface. Hosted Actions receive captured Data. Access to native objects such as a selected File stays with supported immediate browser-local execution.
The braced destination names a registered {local:NAME} or {host:NAME} Action. Authored outcomes can invoke local Actions at pend, ok, fail and unk, with access to the applicable arguments, result and settlement information. unk means the client could not establish the outcome of a hosted invocation.
Local outcomes require the corresponding local Actions. Explicit hosted continuation can supply those registrations. Serving a Document through an ordinary route does not by itself provision local handlers or secondary outcome plans.
Server-side rendering & progressive enhancement
An ordinary LiveHost Node route can serve an established Locus Document directly. An authorized synchronous or asynchronous request handler can also select the Document for a particular visit.

application.bind(locus)
application.GET("/", locus.doc.must("home"))
application.GET("/print", locus.doc.must("home").render)
Given the necessary access grants, the first route serves the page and arranges live continuation. The second deliberately serves static HTML. A standalone LiveMap Document can also supply HTML without acquiring remote authority.

LiveHost handles the scoped Session, initial HTML, matching browser module, transport endpoints and continuation. The ordinary browser receives the selected Document, its managed styles and permitted interactions. Unrelated Libraries, Part source and private Query inputs stay outside that delivery.
Scoped rendering includes the information needed to match server-rendered elements to their receiving subjects. Compatible adoption reuses the native elements and preserves focus, selection and unsaved form values where the browser and Document permit it.
Pages are readable and styled before JavaScript starts. Native links and forms remain usable when the application supplies the corresponding routes. A form can submit and follow a redirect with JavaScript disabled and no live Session attachment.
Applications controlling delivery can use deliver_hosted_document with an authorized Session and a snapshot containing HTML. For custom transport or browser startup, continue_hosted_document returns { tree, echo } with separate attachment and replica lifetimes.
Scout and its custom element, provider protocol and bootstrap entrypoints have been retired. A matched external module hands startup to hosted continuation, which manages suspension, restoration and disposal.
LiveMap, Locus & Echo
One graph across named Libraries
A LiveMap can begin with Data alone and acquire Documents and Parts later. Data and Documents retain their distinct structural rules while sharing a single canonical graph and revision.

Create an empty or populated map with hsonLiveMap.create(definitions?). Initial Libraries start at revision zero. Add definitions with map.admit(definitions), which returns { commit, libraries }. Under Locus authority, use await locus.admit(definitions).
Use .data, .doc and .parts to select by family, and .object and .array for collection operations. A path selects a location for reading, editing or observing. Narrow Data reads go directly to the installed graph without materializing an entire Library.
LiveMap no longer retains a second complete value for each Data Library. Successive graph states can share unchanged material. Preparation uses a separate candidate, and completed or rejected changes release their temporary working state.
Transactions, identity & observation
Local batches and staged authoritative writes apply operations in order. Each operation sees the preceding edits. Hson checks the combined result against the governing Schemas and required relationships before installing it. A failure leaves every Library, its handles and the map revision unchanged.
Queued operations capture submitted values before waiting for their turn. Subsequent edits to a caller's JavaScript object cannot silently change the queued request.
A no-op creates no revision or commit notification. Identity counts even when values are equal. Moving a row can preserve its handles and listeners, while replacing it with an equal row can retire them.
.feed() starts silent and reports accepted transitions. .watch() supplies the current value immediately, suppresses exact-equal ordinary updates and reports a successful explicit restoration even when the value is unchanged. A failing observer cannot prevent the others from receiving an accepted change.
Authority, access & synchronization
A Locus governs one LiveMap. It completes each authoritative turn in order, from the initial read through asynchronous execution and commit. LiveHost owns the Application's routes, authentication and keyed Action catalog. Applications can also run headlessly.

Libraries marked private or shared remain under Locus authority. Each Session's grants determine which shared material its recipient can receive. A local initializer establishes independently owned client state. Reading a Document, receiving its Event descriptions and invoking a remote Action are separate permissions.
Hosted Actions can declare required arguments and validate them against a Schema. A Locus-targeted handler reads governed state and stages changes. A failed delivery to one recipient cannot undo an accepted Action or prevent other recipients from receiving their updates.
Echo can synchronize Data alone, without HTML or a LiveTree attachment. It tracks the local revision (echo.rev) separately from the authority revision it has processed (echo.sync.appliedRev). A private server edit can advance the latter without changing the visible page.
Attachment and reconnection establish the current authorized snapshot, or cut, then follow ordered live changes. An exact SSR cut can be confirmed without transferring the graph twice. When access narrows, Echo withdraws affected material while preserving independently owned local state.
Matching retries on the same attachment can join a pending Action. Completed results are retained within time, count and byte limits. A marked retry for an expired or unknown request cannot start another execution. A lost reply may still leave the caller uncertain whether the operation succeeded.
Saving & restoring state
Use locus.cut() to capture selected authority state and hsonLiveMap.locus.create(definitions, { ...options, restore: cut }) to restore it. The application chooses when and where to save. Changes accepted since the last durable save can be lost on process exit.

Locus restoration supports scoped Part Documents. Public local map.capture() and map.cut() support flat Documents. Supply compatible trusted definitions to reestablish maintained relationships. Saved values alone cannot reconstruct the rules that produced them.

Data, Transform & interchange
Native values and serialized source have distinct entrypoints. Hson.data.from(value) returns an authenticated HsonDataValue. Use Hson.data.fromSource(text) to parse JSON or HSON. Library definitions use json: for native values and hson: for authored HSON. Part writers and Schema certification also accept values directly.

const text   = Hson.data.from('{"index":1}')        // A string
const parsed = Hson.data.fromSource('{"index":1}')  // An object
const native = Hson.data.from({ index: 1 })         // An object
hsonTransform.fromJsonValue accepts native JSON values, including top-level strings. Use .entries() for ordered Data inspection and .toHson() for explicit serialization. Exact Data operations preserve signed zero, primitive roots, empty collections and the order of authored object members, including numeric-looking keys.
Hson.document returns HsonAuthored source for governed admission. A qualified HsonDocument is a nonempty canonical string. Quoted interpolation produces text and supports several substitutions within one string. Bare interpolation must satisfy the receiving position's structural requirements.
Physical multiline strings support indentation-aware layout. Quoted attribute values preserve leading, trailing, repeated and whitespace-only content.
HTML and SVG ingestion uses a common XML-compatible source grammar. Browser windows use native XML parsing. Node and Workers retain synchronous parsing through Saxe. This replaces the htmlparser2 family in the library. Source must satisfy the supported grammar before sanitation, so markup that depends on a browser repairing malformed HTML can be refused.
CSS & stylesheet ownership
CssMap unifies structured styles across LiveTree, Documents and Parts. It supports nested selectors, selector composition and media rules. An empty string sets a declaration value. undefined removes the declaration.
Raw stylesheets retain their text and order. Hson preserves structured and raw contributions separately through rendering, transfer and restoration. The library has retired css-tree. Browsers interpret the CSS.
A Document owns its stylesheet contributions. Each realized Part owns its scoped styles, including when a definition is repeated or nested. Removing one occurrence releases its styles and Events while leaving surviving occurrences intact.
CSS edits can participate in the same transaction as Data and Document edits. A rejected batch leaves the previous structure, style ownership and bindings in place.
LiveTree & browser reception
hsonLiveTree.attach(page, options) realizes an established Document. Use { mount: container } for fresh material or { adopt: root } for compatible SSR. LiveTree realizes the receiving LiveMap graph directly. Retiring Mirror removed the second permanent semantic Document graph.
Hson can update a changed text node in place and carry continuing rows through supported iterator moves. In an editable list, a button can survive a move. If its captured index changes, Hson can renew that listener while leaving a neighboring once listener in its consumed state. More complex changes can still recompose the affected region.
Native placement and semantic acceptance are checked separately. LiveTree verifies actual browser elements and resource ownership, handles failed placement and supports recovery. Withdrawing a governed element can remove it even after local editing, while independently owned native content remains protected.
Configured hosted applications can give visitors their own browser-local Data, Actions and maintained results. In a test application, two visitors updated their own displays independently without sending those local changes to the server. Applications must supply the supported local behavior and its dependencies.
Delivery & performance
Ordinary Node hosting supplies the general receiver. A reviewed deployment can automatically select a smaller receiver for eligible direct routes, subject to the authorized content, supported built-in Schemas and server CPU budget. Custom Schemas and other known eligibility misses use ordinary delivery where authorized. The smaller receiver independently verifies incoming content using precompiled Schema rules. The same asset handles exact-value recovery. A verification failure stops activation or recovery.

These measurements compare individual workloads during 4.0 development. Results vary by application and build.

Workload	Earlier	After the change
Matched hosted JavaScript during the browser runtime redesign, gzip	319 kB	80 kB
Recursive node clones for one wide counter update	2,017	2
Maintained text update among 500 siblings, mean synchronous time	12.71 ms	4.27 ms
Optional region replacement among 500 siblings, mean synchronous time	14.03 ms	5.88 ms
Published update for a single title edit	63,745 bytes	1,440 bytes
The 80 kB figure predates the expanded Event language. A later build measured about 90 kB gzip for the stock economical receiver. Both figures cover JavaScript alone. In a separate test with four recipients, the smaller runtime increased server CPU time enough for that application to retain ordinary delivery.

The title edit retained all 78 measured native objects. Replacing an entire section can require more work. On the Data side, removing the full value copy roughly halved installed heap use in a large-Library test, although some whole-Library snapshots and mutations became slower.

TypeScript, VS Code & distribution
Schema analysis now uses compiler-owned .hson files and virtual editor input. Authored TypeScript stays intact. Diagnostics and navigation point back to the source, including unsaved edits. Use HsonFromSchema<S> for qualified Hson types and JsonFromSchema<S> for Data-shaped JavaScript types.
The compiler follows more references through aliases, imports and generic wrappers. Known paths retain Schema-derived information, and broad Document paths remain usable. Inline Application Actions gain contextual typing for handlers, authorization, arguments and results.
Structured CSS checking avoids repeated expansion of thousands of property types. In one test application, type-checking fell from roughly 60–66 seconds to 5–6 seconds while preserving the public CSS property vocabulary.
The separate VS Code extension adds contextual diagnostics, navigation and completion for Parts, Queries, Events and maintained paths. Structural editing covers nested delimiters, indentation, closer reuse and paired deletion. The Appearance editor, House themes and mixed Scratchpad support authoring several Hson forms together.
Local App commands manage development launch and recovery subject to Workspace Trust.
Linked Vite SSR builds need a shared Hson runtime across the application and host. Externalizing hson-live resolved a reproduced failure involving duplicate runtime instances.
Package changes include narrower imports such as hson-live/livemap/data, declarations usable by consumers without DOM ambient types, and updated DOMPurify and ws dependencies. The editor ships separately as a VSIX.
Migration notes
Maps and Libraries. Replace solo-map constructors, fromLibraries, addLibraries and .lib(...) with hsonLiveMap.create, .admit() and family selectors. Move collection operations under .object or .array. Access Locus and Echo through hsonLiveMap.locus and hsonLiveMap.echo or the named exports from hson-live/livemap.
Values and Schemas. Pass serialized text through explicit source parsing. Replace runtime HsonData calls with Hson.data.from or Hson.data.fromSource. Migrate Data Schemas to 2.0, replace SchemaType with HsonFromSchema or JsonFromSchema, and regenerate compiler evidence. Choose the contract at admission. .schema.use() only confirms a canonically equal contract.
Parts and Events. Mark Part roots with hson:part, remove kind: "document" and pass plain names to .write(). Use ^{...} for lexical lookup. Update typed outgoing arguments from name:type to :name:type. Put executable destinations in braces and remove the empty <> outcome body. Migrate or regenerate saved cuts containing obsolete Part source at the producer.
Hosted applications. Move hosted Action definitions to the Application catalog and bind the Application to its Locus. Replace manual Scout setup with ordinary Document routes. Replace Mirror and continue_document with direct attachment or explicit hosted continuation as appropriate. Remove the temporary economical delivery switches.
Observation and recovery. Replace observer .bind() and linkTo() calls with .feed(), .watch() or maintained declarations according to their purpose. Remove echo.sync.strategy and assumptions about journal replay. Store application saves explicitly and recover connected clients from the current authorized state.
Scope of 4.0
LiveHost's public authoring API remains provisional. Broader application setup and access policy, richer Document Schemas, single-source Part declarations and additional Query operations remain areas of active design.

