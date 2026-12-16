# Canonical interactions

Canonical interactions store portable interaction intent in one canonical `LiveMap` system root. Activation combines the current descriptors with an active `LiveTree`, the map's local action registry, and an optional application-supplied dispatcher to derive listeners.

The current public functions are:

```ts
import {
  activate_interactions,
  add_interaction,
  enable_interactions,
  remove_interaction,
  replace_interaction,
} from "hson-live";
```

The corresponding public types are `InteractionDescriptor`, `InteractionListener`, `BrowserInteractionDescriptor`, `LocusInteractionDescriptor`, `InteractionLocalBehavior`, `InteractionLocalBehaviors`, `InteractionActionDispatcher`, `InteractionFailure`, and `InteractionActivationOptions`.

## Canonical storage and Schema

A LiveMap with an initial Document or supplied interaction state initializes the reserved, Schema-governed interaction store at construction. An empty or Data-only LiveMap can initialize it lazily when an operation needs it. `enable_interactions(map)` explicitly requests the store and is idempotent. The reserved binding occupies one of the registry's 1,024 entries and is hidden from application Library selection and public commit operations.

LiveMap owns the canonical graph. Locus governs admission, installation, sessions, and publication. The optional Locus `interactions` configuration can seed Descriptors. A runtime `locus.admit` or `map.admit` installs Documents and their generated Descriptors in one revision. Echo carries authority Descriptors only for authorized subject Documents and only with the `interactions` feature. A featureless Echo map still owns its local store. Its projected registry digest and authority fingerprint cover only the authorized authority state. Local initializers contain root, Schema, CSS, definition identity, and any canonical `interactionAdds`; the fingerprint covers those contributions. First installation admits them atomically, while existing client Library and Event state retains precedence.

The 4 MiB exact-value bound applies to the whole prospective interaction root at transition preparation. Each encoded Descriptor delta also has its own exact-value bound. The 16 MiB hosted transition limit applies to the encoded transition envelope, including its Library roots and Descriptor delta. Connected publication uses the actual before and after interaction roots.

A server-side Locus cut includes the fixed interaction binding and the accepted Descriptors for selected Documents. Restoration validates the Descriptors with the saved Document state and supplied definitions. It preserves their order, IDs, subjects and exact Data and installs the result in a fresh authority.

The reserved slot and registry use the same structural Schema, including Document subjects, ordered `eventArgs` and `eventOutcomes`. Its definition digest is `1758478751b058d1a8d342b1cc2dbc008a847ff6cd4eaf32744b981b558fad69`. Qualified detached captures from supported previous schemas lift to the current registry. A capture from the previous ordered Schema preserves its exact interaction root. Admission and recovery also enforce exact subject alternatives and the cross-field rules below.

```hson
<hson:schema:data <object <'descriptors' <array <union [<object <
          'id' <string>
          'subject' <object <
            'library' <string>
            'path' optional <array <number int min="0">>
            'kind' optional <exact "document">
          >>
          'listener' <object <
            'event' <string>
            'target' <union [<exact "element">, <exact "document">, <exact "window">, <exact "viewport">, <exact "fonts">, <exact "orientation">, <exact "textTracks">, <exact "cookieStore">, <exact "mediaDevices">, <exact "performance">, <exact "serviceWorker">, <exact "speechSynthesis">, <exact "remotePlayback">, <exact "shadowRoot">, <exact "navigation">, <exact "audioTracks">, <exact "videoTracks">]>
            'capture' <boolean>
            'once' <exact false>
            'passive' <union [<boolean>, <exact null>]>
            'missingTarget' <union [<exact "ignore">, <exact "warn">, <exact "throw">]>
            'preventDefault' <exact false>
            'stopPropagation' <exact false>
            'stopImmediatePropagation' <exact false>
          >>
          'kind' <exact "browser">
          'key' <string>
          'args' optional <any>
          'eventArgs' optional <array <array <any>>>
          'eventOutcomes' optional <array <array <any>>>
        >>, <object <
          'id' <string>
          'subject' <object <
            'library' <string>
            'path' optional <array <number int min="0">>
            'kind' optional <exact "document">
          >>
          'listener' <object <
            'event' <string>
            'target' <union [<exact "element">, <exact "document">, <exact "window">, <exact "viewport">, <exact "fonts">, <exact "orientation">, <exact "textTracks">, <exact "cookieStore">, <exact "mediaDevices">, <exact "performance">, <exact "serviceWorker">, <exact "speechSynthesis">, <exact "remotePlayback">, <exact "shadowRoot">, <exact "navigation">, <exact "audioTracks">, <exact "videoTracks">]>
            'capture' <boolean>
            'once' <exact false>
            'passive' <union [<boolean>, <exact null>]>
            'missingTarget' <union [<exact "ignore">, <exact "warn">, <exact "throw">]>
            'preventDefault' <exact false>
            'stopPropagation' <exact false>
            'stopImmediatePropagation' <exact false>
          >>
          'kind' <exact "locus">
          'key' <string>
          'payload' optional <any>
          'eventArgs' optional <array <array <any>>>
          'eventOutcomes' optional <array <array <any>>>
        >>]>>>>>
```

Unknown fields, hybrid variants, malformed listener settings, invalid document paths, and duplicate IDs fail canonical admission before publication or revision movement. Descriptor IDs are globally unique across the entire root, including shared and local partitions. `replace_interaction` and `remove_interaction` select that global ID and reject missing IDs. Lower-level transitions, portable restoration, authority snapshots, replay, and reconcile enforce the same uniqueness rule.

`subject` is required and has exactly one of two shapes: `{ library, path }` for an element, or `{ library, kind: "document" }` for the Document Library itself. Both name an existing Document Library. Document subjects forbid `path` and native `listener.target: "element"`; a missing path never implies Document ownership. Structural optional fields above are constrained by this exact semantic admission at each canonical admission boundary.

## Ownership and dispatch

Descriptor ownership comes solely from `descriptor.subject.library`:

| Subject document | Canonical owner | Transfer |
| --- | --- | --- |
| Private | Locus | Not projected to clients |
| Shared | Locus | Synchronized through Echo |
| Local | Client | Retained on the composed map |

There is one interaction system root. Its shared partition `S` contains descriptors for projected shared documents; its local partition `L` contains descriptors for local documents. Echo exposes `S + L`. Direct client authoring may change only `L`; Locus drafts may change private or shared descriptors in the authority map. Locus has no local document Library, so it rejects local subjects. A shared descriptor remains authority-owned even when `kind` is `"browser"`.

`kind` chooses execution, independently of ownership. `"browser"` resolves the action name through `map.actions`. `"locus"` calls the supplied dispatcher. Hosted Echo composition normally dispatches through `echo.action`. The bound Application authorizes custom Actions before and during Locus execution. Descriptor disclosure confers no invocation permission. Shared/browser, shared/locus, local/browser, and local/locus are all valid.

On writable, element-qualified Document `.at()` and `.q()` handles, `.listen.local.onClick(key, input?)` and `.listen.host.onClick(key, input?)` author a click Descriptor. Standalone LiveMap and Echo client-local calls return the accepted Descriptor ID synchronously. Locus-governed calls return `Promise<string>` resolving to that ID after authoritative acceptance. Local descriptors can be authored after their local document exists without a shared `interactions` grant or a server round trip. A Locus `stage` or action `ctx.stage` can commit grouped document edits and Descriptor changes atomically.

The individual Library handle also exposes `.listen`. Its owner is the Library, and its native default is Document placement. A complete `.listen.event(source)` declaration supplies its Action destination and listener flags. Local LiveMap and Echo-local receivers return a distinct canonical Descriptor ID on every call; Locus receivers return `Promise<string>` after acceptance. Element receivers support the same authored method, retaining element ownership even with a `document` or `window` flag. `LiveTree.listen.event(source)` continues to return a native `ListenerSub`. Pending fluent native options cannot be combined with authored `.event(source)`.

Document definitions can declare Events directly:

```ts
const map = hsonLiveMap.create({
  page: {
    document: "<main/>",
    events: {
      shortcut: '<hson:event on:key:down :pressed:str=^{key.key} {local:SHORTCUT}>',
    },
  },
});
const page = map.doc.must("page");
const id = page.listen.event('<hson:event on:click window {local:CLOSE}>');
```

Each named declaration creates one Document-owned Descriptor with ID `document-event/<library>/<eventName>`. Existing ID collisions reject the entire admission. No element `event:name` attachment or implicit Part scope is required. Part-local and incoming references reject with source diagnostics; literal Data and supported event-time native lookups use the existing Event parser. Explicit `window` selects the realization's Window. Part Events retain their existing attachment and lexical behavior.

Locally authored informational Document Events use the same placement and timing.
Their receiving Data declarations qualify the association and the mounted
Document owns the listener. A material-only installation cannot derive
receiving authority from its Descriptor. See [Informational Document Events](hson-declarative.md#76-informational-document-events).

The source record is construction input only. Ordinary root edits and restore do not regenerate declarations. Supported public local Library-add replay carries `interactionAdds`, so local replay, snapshots, initializers, and Locus saves preserve the accepted canonical relationships.

Inline outcomes keep their ordered local Action plans in the canonical Descriptor. Local realization resolves those Action keys in the same Action environment as other browser Actions. Explicit hosted continuation can supply local Actions through its existing interaction registration. Its authorized projection includes literal arguments and invocation lookups. An outcome that uses a captured Part binding stays within the local capture. The automatic hosted receivers continue to project and run the authorized primary Event, including client-side timing, while withholding secondary plans. The Node host reports withheld local Actions through its existing authority-side omission diagnostic.

### Authored Event arguments

Primary Events and outcomes supply outgoing arguments with `:name:type=value`. A primary declaration can introduce an immutable local with `type:local=operand`. For example, `<hson:event on:click :step:num="3" :title:str="Next" :settings:data={<speed 5>} {host:deck-advance}>` sends an ordered Data object with `step`, `title`, and `settings`. A field spelled `:input:data` has the name `input`. Its value stays nested under that name.

Use `str` for strings, `num` for finite numbers, `bool` for booleans, `arr` for arrays, `obj` for objects, and `data` for any admissible Hson Data. Array and object qualifiers assert the outer shape. Schema owns field and element constraints. Numeric literals are double-quoted finite JSON numbers and preserve signed zero. Boolean literals can use `:ready:bool="false"` or `:ready:bool={false}`; array literals use `:tags:arr={["one","two"]}`. In Parts, whole `%{incoming}` and `^{local}` references preserve the resolved value, and a quoted `str` can interpolate primitive Part values. Each attachment resolves in its own occurrence scope. An absent optional Part operand omits its field. A declaration with zero arguments supplies `undefined`. A declaration whose optional fields are all absent supplies an empty object.

| Authored selector | Native event | Event-local root |
| --- | --- | --- |
| `on:click` | `click` | `click` |
| `on:pointer:down` | `pointerdown` | `pointer` |
| `on:pointer:move` | `pointermove` | `pointer` |
| `on:pointer:up` | `pointerup` | `pointer` |
| `on:pointer:cancel` | `pointercancel` | `pointer` |
| `on:key:down` | `keydown` | `key` |
| `on:key:up` | `keyup` | `key` |
| `on:input` | `input` | `input` |
| `on:change` | `change` | `change` |
| `on:submit` | `submit` | `submit` |
| `on:formdata` | `formdata` | `formdata` |

| Event-local root | `num` or `data` | `str` or `data` | `bool` or `data` |
| --- | --- | --- | --- |
| `pointer` | `clientX`, `clientY`, `movementX`, `movementY`, `pointerId`, `button`, `buttons` | `pointerType` | `isPrimary`, `altKey`, `ctrlKey`, `metaKey`, `shiftKey` |
| `key` | `location` | `key`, `code` | `repeat`, `isComposing`, `altKey`, `ctrlKey`, `metaKey`, `shiftKey` |
| `input`, `change` | | `target.tagName`, `target.id`, `target.name`, `target.type`, `target.value` | `target.checked` |
| `submit` | | `target` and `submitter` followed by the same Element/control properties | `target.checked`, `submitter.checked` where applicable |
| `formdata` | | `target` followed by the same Element/control properties | `target.checked` where applicable |

The [native Event authoring examples](hson-declarative.md#72-native-environments) show additional families and the fields available on their native interfaces. A canonical Event can carry a qualified profile in its argument plan when a registration name identifies several contracts. The profile still uses the existing listener owner and exact native registration.

Use native lookups as whole argument values. They require the matching native Event class and a value of the expected type, including for references ending in `?`. Pointer movement values come directly from the browser. `button` reports the changed button, `buttons` carries the button-state bitmask, and `pointerId` has the lifetime defined by the browser's pointer model. Release and cancellation dispatch separately. Keyboard `key` reports the logical value and `code` identifies the physical key.

Input and change lookups accept ordinary native Events and read the browser's `Event.target` during dispatch, including any retargeting across a shadow boundary. `tagName` and `id` use the Element accessors. Inputs, textareas, selects, buttons, and outputs supply native `name`, `type`, and `value` strings. Fieldsets and objects supply `name` and `type`, forms supply `name`, and options supply `value`. `checked` requires an HTML input. A lookup that cannot read the requested native property reports an invocation failure before the Action runs.

The browser's casing, empty strings, and `false` are preserved. Numeric inputs and multiple selects still supply a string for `value`. Checkbox and radio values are independent of their checked state. File inputs supply the browser's display string.

A Document Library can delegate changes from its controls.

```ts
const page = {
  document: '<main <input name="title"/> <textarea name="notes"/>/>',
  events: {
    edit: '<hson:event on:change :name:str=^{change.target.name} :value:str=^{change.target.value} {local:EDIT}>',
  },
};
```

Each occurrence supplies the control's name and current value. The local Action still receives the Document Library as its subject. For element-owned declarations, the subject remains the owning element even when a descendant generated the event. Listener placement sets where the native listener runs. Hosted Actions receive the captured Data without browser objects.

Native submission and FormData use the same declaration and listener machinery:

```hson
<hson:event on:submit
  :formId:str=^{submit.target.id}
  :buttonName:str=^{submit.submitter.name}
  {local:HANDLE_SUBMIT}
>
<hson:event on:formdata
  :email:str=^{formdata:get("email")}
  :interests:arr=^{formdata:getAll("interest")}
  :agreed:bool=^{formdata:has("agree")}
  :formId:str=^{formdata.target.id}
  {host:SAVE_PROFILE}
>
```

`submit` denotes a native `SubmitEvent`. Native `requestSubmit()` performs constraint validation and can dispatch it; `form.submit()` bypasses the submit event. Cancellation requires an explicit `preventDefault` flag or native listener behavior. HSON never constructs FormData during submit, and `submit.formData` is unsupported. A native `submitter` can be null. Required traversal fails at a null submitter. `:name:str=^{submit.submitter.name?}` omits the field when the native SubmitEvent has no submitter. An incompatible present receiver still fails.

`formdata` denotes the native `FormDataEvent`. The defined `:` connector in `formdata:get("email")` invokes the native `FormData.get` method with the event's existing `.formData` object as its receiver. A `.` follows a supported native property relationship. Only `get`, `getAll`, and `has` are admitted, each with exactly one double-quoted literal field name using HSON's JSON string escapes. Empty names and punctuation are valid. Operations occupy the whole argument. Dynamic operands, nested references, chaining, other receivers and methods, and iterator projections are unsupported.

`get` returns the native string or null. A missing field yields null even with `:str`: that annotation describes the non-null category, and the operation plan explicitly permits the native absence result. An existing empty value remains `""`. `getAll` preserves repeated values and entry order, returning an empty array when absent. `has` returns a boolean, including false. Reads select only the requested entries. An unrelated File does not prevent reading a string field or testing presence. A selected File, including one inside a `getAll` result, fails Data projection with an unsupported-value diagnostic. Native objects never enter canonical Data or hosted transport.

Extraction, Data admission, and Action Schema admission are separate. For example, successful `get` extraction can supply `{email: null}`; an Action Schema requiring a non-null string rejects it through the existing Action admission process. Other incompatible categories are never coerced.

Methods run synchronously, in argument declaration order, at that listener's actual position in native dispatch. A local Action receives the original Event in `ctx.event` and can synchronously mutate `ctx.event.formData` with native methods. Later native listeners see those mutations according to browser ordering. HSON neither awaits Action settlement during dispatch nor owns or reverses the mutations. A hosted Action receives the captured Data only and cannot change the ongoing browser submission. Echo retries reuse the captured arguments without reading FormData again.

The browser owns event count, ordering, cancellation, propagation, and composed behavior. Native FormData construction can itself emit `formdata`; HSON reads never construct another instance or synthesize an occurrence. A Document Library listener receives only occurrences that reach its Document. Browser navigation may produce different occurrence counts across engines; each observed occurrence is captured independently without deduplication or an exactly-once submission guarantee. The receiver is specifically `FormDataEvent.formData`; no identity equivalence with the value returned by a separately authored `new FormData(form)` is assumed.

The selected family establishes its root within the Event declaration. A visible Part local or iterator alias with that name conflicts at the attachment. The same name can be used as an ordinary local outside that Event scope. Incoming `%{...}` placeholders use their usual Part bindings. `part:optional` continues to depend on composition-time references.

```hson
<hson:event on:pointer:move :x:num=^{pointer.clientX} :slide:data=^{currentSlide} :y:num=^{pointer.clientY} {host:deck-move}>
<hson:event on:key:down :pressed:str=^{key.key} :code:str=^{key.code} :repeat:data=^{key.repeat} {local:SHORTCUT}>
```

For a declaration containing a native lookup, the internal `eventArgs` field holds one ordered plan. Its entries are `[name, type, capturedValue]` for a resolved field, `[name, type]` for a capture omitted during composition, `[name, type, family, property]` for a pointer or key lookup, and `[name, type, family, "target", property]` for an input, change, submit, or formdata lookup. Submit also supports `[name, type, "submit", "submitter", property]`.

FormData operations use `[name, type, "formdata", "formData", method, literalFieldName, resultContract]`. The receiver connector and result contract are explicit: `get` requires `entry-or-null`, `getAll` requires `entries`, and `has` requires `boolean`. A native entry is a string or File; File results fail the separate Data projection step. Captured `str` values remain non-null; only the `get` operation has this nullable result contract. Admission and recovery validate the exact tuple, family, receiver, method, literal operand, result contract, qualifier, unique argument names, and presence of at least one deferred lookup. Descriptors carry the plan in place of resolved `args` or `payload`. Listener equivalence includes the full plan. Native objects are never stored in it.

Each browser dispatch uses the native Event to construct the exact ordered Data object, then applies the normal Action argument admission. A failed extraction rejects the invocation through the existing failure reporting. A hosted Action receives that Data through Echo and Locus. Echo retries retain the original arguments and request ID. Client-reported native values are application input subject to the Action Schema and authorization.

The descriptor ID identifies only the descriptor. Element subjects use the fixed application Document Library name and canonical numeric document path; Document subjects use the Library name and explicit `kind`. Runtime-local QUIDs may follow an activated element subject but are never serialized into interaction state.

An established subject that moves keeps its interaction: the owning map rewrites its path in the same transition as the document edit. Local edits rewrite only local descriptors; shared edits rewrite only shared descriptors. Deletion or identity-destroying replacement removes the descriptor in that transition, so a new subject at the old path cannot inherit it. A descriptor authored before its subject exists remains at its authored path and can activate if a subject appears there.

Document subjects bypass element path rewriting and retirement. Replacing an ordinary root element preserves their canonical intent and their compatible native registrations.

Generated QUIDs are scoped to one runtime. A runtime can map local QUIDs to and from paths for live continuity; portable interaction state uses the document Library and path. Ordinary Hson, structural JSON, and Transform HTML now omit generated QUIDs on output and reject serialized QUID claims on input. Same-runtime exact capture is separate. Hosted continuation and graph effects use portable subject correspondence and receiving-owned identity; they never import server QUIDs.

## Exact interaction data

Descriptor inputs accept supported JavaScript values or authenticated carriers. Ordinary strings are literal Data; encoded JSON/Hson requires explicit `Hson.data.fromSource()`. Browser `args` and locus `payload` are optional canonical Data fields. When input is `undefined`, the field is absent from canonical storage and transport. Explicit `null` is stored as Data. The interaction layer retains exact `HsonDataValue`; it does not materialize through ordinary JavaScript or stringify and reparse during reconciliation or dispatch. Signed zero, object member order, integer-like member order, dangerous valid names such as `__proto__`, and nested combinations therefore retain their semantics. Shared `args` and `payload` are shared canonical data: no general taint tracking redacts values an authority author places there. Private-subject descriptors are filtered from projection.

Register local actions on the operating map before activation. Each `define` adds one function for the life of that map. Invalid definitions and duplicate names throw before insertion. Executable definitions stay in memory across Document and activation disposal and are omitted from canonical state and captures.

```ts
map.actions.define("panel-set", (ctx, args) => {
  if (ctx.subjectKind !== "document") updatePanel(ctx.map, ctx.subject, args?.materialize());
}, { args: { required: true, schema: panelSchema } });

const result = await map.actions.trigger("panel-set", { open: true });
```

Direct and native invocations call `(ctx, args)`. `ctx.map` is the operating LiveMap. Element-owned native invocations retain `ctx.subject: LiveTree` and `ctx.event`. Document-owned invocations supply `ctx.subjectKind: "document"`, `ctx.subject` as the existing Document Library handle, and `ctx.event`. Narrow on `subjectKind` before using element-only methods. Direct `map.actions.trigger()` supplies only `{ map }`. Hosted Locus handlers continue to receive governed context and admitted Data, without browser events or subjects.

`args` is `HsonDataValue | undefined`. Present registered Action arguments must be a Data object. A supplied Schema validates that exact object, including required fields. `args.required` defaults to `false`. An explicit `{}` counts as present.

`trigger` starts execution immediately. The Promise resolves to `{ ok: true, result? }` with optional exact returned Data or `{ ok: false, error }` with the failure message and original cause. Functions may return Data synchronously or asynchronously.

A locus descriptor invokes only the optional generic dispatcher:

```ts
const dispose = activate_interactions({
  map,
  tree,
  document: "page",
  dispatch: async (actionKey, payload) => {
    const result = await echo.action(actionKey, payload);
    if (result.type !== "ack") throw result.error;
  },
});
```

The supplied dispatcher provides hosted transport. Locus remains the configured action authority.

## Listener realization

`InteractionListener` is the normalized portable form of current `LiveTree.listen` semantics: event, native target, capture, once, passive, missing-target policy, prevent-default, propagation stop, and immediate-propagation stop. Ordered controls and once are encoded as occurrence steps. Authored omission lowers to a required null passive field and omits the native option. Boolean fields retain explicit native true and false semantics. Related targets require their matching Event argument profile and the required target policy. Selective economical receivers require the reviewed `native-placement` capability to admit those profiles. Activation uses the shared LiveTree listener installer and lifecycle registry. Canonical intent can be composed before a browser realization exists. LiveTree callbacks can use an application-owned target and an AbortSignal lifetime through the [local listener API](livetree/api-livetree.md#native-callback-builders). These objects belong to the executable attachment.

An active Library realization also supports managed native callbacks: `page.listen.onKeyDown(handler)`, `page.listen.window.onKeyDown(handler)`, generic `.on(...)`, `.onCustom(...)`, `.onCustomDetail(...)`, and the current LiveTree convenience methods and fluent options. These return subscriptions with `.off()`. Targets come from that realization's owning Document and `defaultView`, including iframe realms. Echo-projected handles expose these callbacks without canonical `.event`, `.local`, or `.host` authoring; read and staged handles expose no runtime listener builder.

Activation observes before its initial read, then reconciles the canonical store on every relevant aggregate commit, restore boundary, and exact tree realization transition. An empty store leaves activation ready for later Descriptors. Stale or mismatched records are disposed before missing records are installed, while unaffected records remain. Fingerprints use exact canonical data encoding rather than ordinary-object normalization.

Within one selected document activation, canonical descriptor order is listener installation order. A reorder retains the longest active listener prefix already in canonical order and reattaches only active listeners that must move after it. A continuing registration keeps its pending debounce, throttle window, consumed `once` state and settlement observers through native reordering. A changed descriptor, retired subject or withdrawn authorization ends the prior registration's work under the applicable lifecycle. Separate activations remain independent, including when their `document` or `window` listeners share an EventTarget; their relative order follows activation/install timing and has no global canonical guarantee.

Each public activation captures one tree/root, an optional authoritative dispatcher, and an optional failure observer. Later mutation of the caller-owned options object has no effect. To switch trees, dispose the activation and create another one.

Each LiveMap owns one executable action registry. Activations on that map share its definitions, and the functions stay outside canonical state. Each activation installs and disposes its own native listeners. If two activations materialize the same descriptor on the same subject and event, both listeners may run.

A missing definition reports `browser-capability-resolution` with the action name. After registration, new descriptors can resolve the action. An unchanged relationship stays unresolved, even if its subject moves. A fresh activation, a retarget to a different subject, or a change to the invocation intent can resolve the registered action.

An element listener belongs to the exact current HsonNode realization. If a QUID later resolves to a fresh exact realization, the outgoing node's listener is disposed and a new listener is installed on the replacement. A Document listener belongs to its Library realization binding independently of the root element. Equivalence includes the logical Library identity and native placement; sharing a native Document does not merge owners. Listener materialization never mints a QUID or changes canonical state.

`once` means once per concrete materialization. Reordering unchanged descriptors does not reinstall a consumed listener on the same descriptor semantics and owner. Document root edits preserve consumed state in a compatible Library realization. Descriptor replacement, remove and re-add, activation disposal and reactivation, or a fresh subject realization creates a fresh materialization. Consumption is runtime-only and independent across activations.

## Failures, synchronization, and disposal

Missing subjects, unknown local keys, absent authoritative dispatchers, listener installation failures, and rejected invocation promises are isolated per descriptor. The optional failure observer receives the descriptor, a broad phase, and the underlying cause. Descriptors remain canonical; unrelated descriptors continue to function. No invocation status is added to canonical state.

Activation construction is exception-safe. Input capture and validation happen before observers or listeners are installed. If later initialization cannot complete, every observer, runtime record, and listener created by that activation attempt is rolled back before the error escapes.

Locus commits and saves carry authority interaction state. Echo applies a shared successor `S → S′` to the composed state `S + L` as `S′ + L`. Current replacement installs the authorized shared state while retaining local state. Both paths reject shared/local ID collisions before publication. Current-cut confirmation qualifies the authority partition independently of local descriptor edits. Shared feature revocation removes `S` and its listeners while keeping `L` in the composed store; regrant adds current `S` back without resetting unchanged local listeners. Shared document scope removal similarly removes its shared descriptors while local descriptors survive. Local initializer scope removal and re-add retain existing client Library and descriptor state.

An Echo-composed `map.cut()` or capture may contain both partitions because it is a snapshot of the actual client map. Installing that artifact as a standalone map does not preserve former Echo ownership provenance. Fresh activation derives runtime records from canonical state, the operating map's registered actions, and the active tree.

The activation disposer is idempotent. It stops observation and removes only listeners owned by that activation. Canonical descriptors, the `LiveTree`, Mirror, and unrelated imperative listeners remain intact. Mirror disposal or Library projection revocation releases its native Library registrations, including canonical materializations, without deleting authority-side intent.

Canonical interactions do not infer forms, routes, HTTP requests, redirects, or other no-JavaScript behavior. They also do not describe exact document mutations. Browser ingress and native server ingress may converge on the same configured domain action, but that application relationship is outside the listener descriptor.
