# HsonDeclarative
## Language Model and Design Reference

**Reference date:** 9 December 2026. This reference covers Parts, Events and Queries v0.1.

## 1. Purpose and status

HsonDeclarative is the shared HSON authoring vocabulary for describing governed relationships: receiving values, introducing names, resolving references, passing typed arguments, and connecting declarations to the subsystem that interprets them.

Parts use these conventions to construct Documents. Events connect occurrences to registered Actions. Queries v0.1 establish named maintained selection results.

This reference distinguishes three statuses. **Implemented** describes capabilities confirmed by the implementation and commit reports in this conversation. **Design direction** describes agreed goals that are not yet a complete implemented contract. **Open** identifies choices that remain unsettled. The reference consolidates the supplied reports and earlier Parts/Event handoffs; it is not a new repository audit or a complete parser specification.

In particular, receiving bindings in Parts are implemented. General-purpose local declarations within Events, reusable binding semantics across all HsonDeclarative consumers, and reassignment are not established implementations. Examples using those future capabilities are explicitly labeled.

The name HsonDeclarative identifies this shared language model. It does not, by itself, establish an exported TypeScript type, a new canonical primitive, or one universal execution engine.

## 2. Relationship to HSON Data and Documents

Three concepts must remain distinct.

| Concept | Role |
|---|---|
| HSON Data | Admitted values in the established Data domain: supported primitives, ordered objects, and arrays. |
| HSON Document | Document structure with element and content semantics. |
| HsonDeclarative | Authored descriptions containing governed qualifiers, references, bindings, and operations that a consumer interprets or lowers. |

A declaration can contain attributes or metadata that ordinary JSON-compatible Data does not express directly. This does not enlarge the canonical Data domain to include executable functions, browser Events, DOM nodes, Files, or other native objects. This source-versus-value distinction was explicit in the earlier language handoff.

An Event declaration is not a DOM element merely because it uses angle-delimited, attribute-like syntax. Conversely, a Part’s Document template remains Document authoring even though its parameters, bindings, and composition directives use the shared declarative vocabulary. Sharing syntax does not merge Data and Document semantics.

The distinction between authored source and accepted representation is central. A consumer can interpret a declaration and produce a Document, a canonical interaction Descriptor, or another validated representation. The source syntax and resulting representation need not be identical or retain every authoring construct.

HsonDeclarative does not promise that every source declaration can round-trip unchanged through JSON or HTML. It also does not discard HSON’s structural rules. Inline Data, references, ordinary attributes, and document content remain distinct syntactic contexts.

The design objective is to connect existing HSON and platform capabilities without reproducing them as competing systems. A shared syntax is justified where meanings align; it does not require Parts, Events, Queries, and Schema to use the same evaluator or lifecycle.

A separated `..` ends an eligible declarative header with no body. The enclosing reader can continue with a sibling or the matching `>`. Flags and associations still belong to the ended declaration. Existing implicit endings remain valid. A declaration that requires a body still needs one.

~~~hson
<hson:schema:data <root <any <any> 'name' <string>>>>
<hson:schema:data <root <number int min=0 ..>>>
<hson:event on:click preventDefault ..>
~~~

Single quotes express a tag name, including names such as `'first name'` that need quoting. Within a Schema member map, `'any'` names a member and bare `any` selects the wildcard. Governed bindings and selectors keep their identifier rules. Ordinary Data and Document continue to treat literal dots as part of their existing names or values.

## 3. Shared directional syntax

The central convention distinguishes receiving or introducing a local name from supplying a named value to another construct.

| Form | Meaning | Current boundary |
|---|---|---|
| `type:local=operand` | Introduce a typed local binding. | Parts, Queries and primary Events. Parts also support receiving declarations. |
| `:name:type=operand` | Supply an outgoing named argument. | Part invocations, primary Events and Event outcomes. |
| `:name=^local` | Supply a Part argument using the established kind of a whole typed local. | The binding supplies kind evidence; the receiver still checks presence and compatibility. |
| `%{incoming}` or `%incoming` | Refer to an incoming parameter. | Requires an established incoming-argument environment. |
| `^{local}` or `^local` | Resolve a name in the applicable lexical environment. | Parts, Part-scoped Events, and supported native Event environments. |
| `^{local.member}` or `^local.member` | Follow a supported path from a resolved binding. | Data traversal or an explicitly supported native path. |
| `{<step 1>}` | Embed structured HSON as an operand. | Supported inline Data positions; not an expression block. |
| `"Label: ^{local}"` | Interpolate a supported value into text. | Supported composition-time string contexts, not arbitrary native Event interpolation. |
| `^{formdata:get("email")}` | Describe an approved operation on an established native source. | FormData, modifier state and readable transfer text. |

The direction is significant. In `str:heading=%{title}`, `heading` is a local name and `title` is the incoming parameter. In `:heading:str=...`, `heading` names the argument being supplied to a receiver.

These are not general JavaScript assignments. The governing construct determines which declaration forms are valid, what environment they affect, and when their operands are evaluated. The receiving/passing distinction and retention of the caret lookup syntax were central decisions in the Parts-to-Events convergence.

### 3.1 Contextual interpretation

A colon does not universally mean a type annotation. For example, `on:key:down`, `host:SAVE`, `event:choose`, and `str:heading` have different roles under their respective grammars.

Recognized declaration contexts must determine interpretation. Ordinary namespaced attributes must not become receiving declarations merely because they contain a colon. Likewise, `event:num` is an Event attachment named `num`, not a reversed numeric binding.

Shared conventions therefore require shared recognition rules, not a blanket split-at-colon transformation.

## 4. Placeholders, lookups, embedding, and quoting

### 4.1 Incoming placeholders

`%{name}` identifies an incoming argument supplied by the caller. It does not itself establish a local alias or provide general traversal into structured input.

A structured input is received and named before its members are accessed:

```hson
data:slide=%{incomingSlide}
```

Subsequent references use the local binding:

```hson
^{slide.title}
```

`%{slide.title}` is not the corresponding incoming-member syntax. The distinction is between selecting a parameter and traversing an admitted local value.

### 4.2 Lexical lookups

The sigil marks a lookup. At a complete standalone reference position, simple identifiers and dot-connected paths can omit braces: `^currentSlide`, `^slide.title`, and `^slide.items.0.title`. An optional suffix is supported as in `^spec.expiry?`. The admitted identifier and numeric-index rules are unchanged. Use explicit braces for quoted-key traversal, fallback expressions and native method applications. A slash does not extend a shorthand reference path.

Braces remain required for interpolation inside quoted text. `"Hello, ^name!"` and `"^filename.txt"` are literal text; `"Hello, ^{name}!"` and `"^{filename}.txt"` interpolate. Unbraced references are read only at an eligible operand boundary, not as substitutions inside a quoted string.

The environment may contain a Part receiving binding, an iterator alias, or an Event-family source. A lookup does not create that environment. For example, `^{currentSlide}` requires an existing local named `currentSlide`; its presence in an Event string alone does not provide one.

A dot segment selects a member or an index. `^{slide.items.0.title}` selects index 0 from the array. A numeric segment uses `0` or a base-ten integer without a leading zero and must be a nonnegative safe integer. A JSON double-quoted segment selects an exact object key. `^{slide."0"}` selects the string key `0`, and `^{slide."a.b"}` selects the key containing a dot. Bracket indexing is retired. Native lookups follow qualified paths and retain their platform units. The maintained-path form uses the same segment rules in `?{deckData «slides.0.title»}`.

### 4.3 Whole values and text interpolation

A whole reference can preserve the value’s admitted type:

```hson
:slide:data=^{currentSlide}
```

A mixed string deliberately produces text:

```hson
:title:str="Slide: ^{currentSlide.title}"
```

These are different operations. Text interpolation is not evidence that a typed whole-value argument should silently stringify an object, parse a number, or substitute a default.

Write a whole typed reference bare. A quoted presentation operand interpolates to text where that context admits interpolation. Both `:value:str="^{n}"` and `:value:str="Value: ^{n}"` render a numeric Part binding as text. A bare `:value:str=^{n}` requires the binding to supply a string. Quote ordinary native attributes, including numeric-looking values such as `min="0"`. Use a Unicode escape for a literal reference sigil, for example `"\u005e{n}"`.

Native Event references, native operations and occurrence locals require bare whole operands. A quoted Event string may interpolate eligible composition values at a Part attachment.

### 4.4 Structured embedding

An Event can supply an inline Data value:

```hson
:settings:data={<step 1 speed 5>}
```

The outer braces delimit embedded source; the angle-delimited content supplies the HSON Data. Bare braces do not introduce computation, a JavaScript object expression, or implicit local lookup.

A complete `%{...}` or `^{...}` reference does not need an additional pair of embedding braces.

### 4.5 JavaScript source is a separate layer

JavaScript `${...}` interpolation and HSON `%{...}` or `^{...}` references are distinct. A plain JavaScript template literal performs its substitutions before HSON receives the resulting string. HSON locals do not become JavaScript variables.

Where a HSON tagged-template API preserves substitution provenance, its parser must retain those source boundaries. Substituted text must not accidentally create a new HSON reference by joining fragments of a delimiter or name. This is an admission and source-integrity requirement, not an additional authoring syntax.

## 5. Types, exact values, and receiving contracts

HsonDeclarative qualifiers express value categories and transport intent. They are not a copy of TypeScript’s type system, and they do not replace HSON Schema.

| Qualifier | Meaning | Supported consumers |
|---|---|---|
| `str` | String, including an empty string. | Parts, Queries and Events. |
| `num` | Finite number, including signed zero. | Parts, Queries and Events. |
| `bool` | Boolean value. | Parts, Queries and Events. |
| `data` | Any admitted HSON Data value. | Parts, Queries and Events. |
| `obj` | Admitted Data with an object outer shape. | Parts, Queries and Events. |
| `arr` | Admitted Data with an array outer shape. | Parts, Queries and Events. |
| `doc` | Document content. | Parts. |

Object and array qualifiers check the outer shape. Use an applicable Schema for field types, array contents, length and other structural constraints. Explicit HSON source ingestion and JavaScript value admission converge on canonical Data. An ordinary JavaScript string stays a string, including a string that resembles HSON or JSON.

### 5.1 No implicit coercion

Whole-value references preserve their types. A numeric-looking string does not become a number merely because its destination says `num`.

Write numeric and Boolean Part sends bare, for example `:count:num=1.25e2` and `:enabled:bool=false`. Event numeric and Boolean sends and locals use the same literals. Schema numeric constraints use bare numbers, such as `<number min=0 under=360>`. Event `throttle` and `debounce` take positive whole milliseconds in decimal notation within their existing limit. Query locals and Part initializers keep their existing reference requirements.

Explicit text interpolation has its own text-producing semantics. It must remain distinguishable from typed value forwarding.

### 5.2 Native absence results

FormData introduced an intentional, operation-specific rule:

```hson
:email:str=^{formdata:get("email")}
```

When the native operation returns `null` because the entry is absent, Event extraction succeeds and preserves that null. The `str` annotation describes the intended non-null value category. It does not override the native operation’s documented absence result.

This does not make every `str` declaration nullable. Ordinary captured string arguments retain their established checks. The operation’s result contract supplies the additional information.

The receiving Action Schema remains independent. A Schema requiring a non-null string may reject the captured null at Action admission. There is no conversion to `undefined`, an omitted field, an empty string, or the string `"null"`.

### 5.3 Missing, null, and empty values

| Situation | Meaning |
|---|---|
| Event declares no arguments | Handler receives absent arguments, represented as `undefined`. |
| Event declares arguments, all omitted through supported optional references | Handler receives a present empty argument object. |
| A field contains `null` | Present Data with a null value. |
| A field contains `""`, `false`, or an empty array | Present values, not absence. |
| An operation selects an unsupported File | Extraction failure, not omission or null. |

Optional Part references include `%{name?}` and supported local paths such as `^{record.member?}`. Optionality does not make malformed traversal valid or erase a present invalid value. An optional receiving declaration can also establish absence behavior for references to that incoming parameter; use-site spelling is not the only source of optionality information.

`part:optional` is a separate, valueless structural Part flag governing conditional inclusion. It is not synonymous with nullable Data or a general optional-chaining operator.

Native null results also differ from traversal through a null receiver. A null `submitter` does not supply a `name` property. Current native-path traversal remains strict in that case; preserving the result of `FormData.get` does not silently introduce null propagation or change the meaning of the optional-reference marker.

## 6. Parts as the established binding model

Parts introduced the receiving/passing conventions now shared with Events.

A caller supplies named arguments:

```hson
<hson-part
  lib:at=components/card
  :title:str="Overview"
  :count:num=3
  :record:data=^{cardData}
/>
```

This invocation assumes an enclosing scope already supplies `cardData`.

The receiving Part declares local bindings on its definition root:

```hson
<section hson:part
  str:heading=%{title}
  num:total=%{count}
  data:record=%{record}

  <h2 "^{heading}"/>
  <p "Count: ^{total}"/>
  <p "^{record.summary}"/>
/>
```

The external parameter `title` becomes the local `heading`. The other names happen to match, but that is not required. The `hson:part` flag identifies the governed Part definition and is authoring metadata rather than an attribute to publish into the realized Document.

A Part can consume explicitly qualified arguments through existing unqualified placeholders. For example, `<hson-part lib:at=ui/card :caption:str="Hello"/>` works with `<p hson:part "%{caption}"/>`. The caller's qualifier is checked before the existing scalar receiving contract. Objects, arrays and Documents still require an appropriate declaration. `.write(...)` takes the existing JavaScript argument record and emits marked invocation arguments.

A whole typed local can provide an outgoing Part argument's kind without repeating the qualifier. For example, `arr:allSpecs=%specs` followed by `:allRecipes=^allSpecs` forwards an array to `allRecipes`. The outgoing and local names need not match. A member read such as `^slide.title` does not gain a string kind merely because `slide` is declared `data`; use an explicit outgoing qualifier or a separately typed local. A narrower established kind cannot be widened by writing a broader outgoing qualifier. Kind evidence does not establish that an optional value is present.

The canonical Part selector is unquoted `lib:at=library/member`, or `lib=library lib:at=member`; an unqualified `lib:at=member` uses its enclosing Parts Library where available. The former governed `at=` spelling and quoted coordinates are rejected. Ordinary native attributes named `at` retain their own meaning.

Typed locals accept values of their declared kind. For example, `str:title=""`, `num:count=-0`, and `bool:enabled=false` preserve the authored scalar. `str:title=^{slide.title}` requires a string value. `str:title="Title: ^{slide.title}"` formats a scalar as text. In a Part, `str:expiry=^{spec.expiry?}` preserves qualified absence through the binding and `str:expiry=^{spec.expiry OR ""}` supplies the empty string only for absence. A required consumer still checks presence. Invalid traversal and incompatible present values fail.

### 6.1 Structured content

`data` and `doc` remain distinct. Data supports member traversal and typed forwarding. Document bindings supply structural content; they are not automatically converted into Data or interpolated as generic strings.

The established structural insertion form, for a suitable Document local, is:

```hson
<hson-part ^{body}/>
```

The incoming binding would use the corresponding `doc:body=%{...}` receiving declaration. Exact accepted Document forms remain subject to the Part receiving contract.

### 6.2 Iteration and scope

Parts also establish locals through their governed iteration syntax. `for:` supplies array-item and optional index bindings; `per:` supplies object-key and value bindings. Those names are scoped to the repeated structure. Array indexes are numeric; object keys are strings.

This is an existing precedent for contextual binding creation, not a general loop statement available in Events. Queries may reuse the lexical principles without copying Part expansion semantics.

#### Maintained complete iterators

For a qualified maintained iterator, each continuing Data member carries its ordinary row with it. A move or object-member rename preserves the row and its native state. Explicit replacement and removal end the old row even when the new row renders identically. The same guarantee applies to an empty collection as it gains and loses rows. It comes from the accepted Data operations and the admitted Part scope.

This guarantee qualifies one direct, complete `for:` or `per:` site in a top-level maintained Part with a fixed invocation and one ordinary row root per member. The operand comes from a direct Data initializer and every member is an identity-bearing container. Surrounding siblings are literal, and row substitutions use required item, key or index references. The guarantee covers Data-only authority turns in the same installed composition. Nested or optional rows, dynamic Part selection, additional iteration sites and indirect operands use existing composition behavior. A fresh cut establishes a new predecessor. A failed preparation leaves the installed predecessor in place.

An editable attachment can continue these rows with fixed authored Event sites and a stylesheet scoped to the enclosing Part root. Event arguments can capture the row, key or index. A continuing registration keeps its established descriptor when the capture is equal, and a changed capture creates a fresh registration on the continuing subject. The activation applies canonical installation order and its usual rules for consumed once registrations and active callbacks. Attachment-owned CSS follows its exact subject and retires with it. Native focus, selection, scrolling and animation depend on the browser's placement behavior.

Hosted source-derived structural effects cover regions without owned Event registrations or identity-bound styles. A hosted receiver needs current grants to both the Document and the source Data Library to receive those effects. A Document-only grant receives the ordinary visible update, or revision progress when the visible material is equal.

In a managed region with the same admitted composition, authored placements, and ordered Event sites, a capture change can update the Event binding independently of the Document. The binding locator stays in place. A receiver renews the registration when its disclosed invocation changes. A filtered capture leaves the disclosed binding unchanged. Existing browser-local execution fences still apply on authority advances.

A maintained region can also publish scoped edits beneath continuing authored subjects. The authority verifies the completed composition and its scope and resource companions. In editable Documents, exact collection origins can follow Data moves through transparent Query projections and typed forwarding, including nested and adjacent uses. Optional disappearance ends the corresponding occurrence. Dynamic Part selection uses the selected definition as evidence. Managed unreviewed repetitions can retain unchanged presentation at the same authored positions, without using private source movement to choose their graph effects. The established reviewed iterator rules still govern source-item and presentation-slot registrations.

A fixed scalar readout can receive the display value from a newly selected item. Editable composition can qualify an indexed Query selection against the accepted Data effects. If those effects displace the selected item, its item-dependent occurrence retires even when its replacement renders the same value.

Within a qualified fixed-width mixed iterator, the row and its native resources follow the continuing item. A reviewed slot registration keeps its logical ordinal association and can bind to the Element that now occupies that slot. When the native target changes, its old registration ends. Continuing native work still requires the same target and exact invocation evidence, and a new dispatch requires current execution authority.


### 6.3 Composition is not automatic live derivation

Part arguments and lookups are resolved for a composition occurrence. Accepted output is a Document, not a perpetually executing copy of the source template.

An ordinary Data argument is captured at composition. A maintained reference introduces provenance that lexical lookups, typed initializers and forwarded Part arguments carry.

<a id="64-reviewed-hosted-part-execution"></a>

### 6.4 Maintained executable Part locals

A maintained executable initializer establishes a computation for each realized Part occurrence. A reviewed hosted release can link the initializer to its qualified inputs.

```hson
<article hson:part str:title=%{title}
  str:label=?{local:FORMAT(^{title}) OR "Waiting"}
  <hson-part lib:at=ui/heading :value:str=^{label}/>
/>
```

The Application links the checked definition and grants execution to the recipient. Each qualified Part occurrence owns its executable binding. Admission and input readiness activate the binding. Reading a lexical result, rendering a Part, or planning a composition performs no invocation. The accepted result can be read with ordinary lexical references and passed explicitly to another Part. Pending work follows proven occurrence continuity. Replacement, omission, withdrawal, and disposal retire its publication rights.

A reviewed visitor layout can select and order keyed Parts from admitted Data or a maintained Query. Its reviewed branches can contain child regions, nested Events, scoped stylesheet rules and scalar presentation. The verified native installation owns the realized peers and registration order. The authority Document retains its independent state and Actions. A process restart establishes fresh execution lifetimes and reopens moved authored holders through trusted scope evidence.

Ordinary Local App also links typed local executables for fixed scalar text. The Part can consume outgoing information from its own attached Event.

```hson
<output hson:part
  event:move={
    <hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>
  }
  num:distance=?{local:DISTANCE(?{move «x»} ?{move «y»}) OR 0}
  "Distance: ^{distance}"
/>
```

Register `DISTANCE` as a statically imported `target: "local"` Action with a numeric signature. The route must authorize execution and disclose the Event information before the handler can receive coordinates. A Part inserted after startup can use a typed Action already linked to that route. Two invocations of this Part each use their own packet and accepted answer. The native Event attachment owns capture. It does not create an authority Data write.

The same Part can use a named `event:move` attachment and an adjacent `events.move` definition. A maintained Event operand resolves to qualified outgoing information within the declaring occurrence. A Library and an attached Event with the same unqualified name are ambiguous. A plain typed local such as `num:x=?{move «x» OR 0}` can supply fixed scalar text, a maintained attribute, or an executable input. It can also be forwarded lexically to a child Part with a matching receiving type. Direct maintained reads in connector inputs and executable fallbacks require composition-time Data. Supply an admissible fallback for presentation before a local Event has supplied a packet.

The declared alternative supplies the display before the first accepted result. While new work is pending, the last accepted value can remain visible. A failed Part computation withdraws its answer. Withdrawal of a required source or of execution authority restores the alternative. Event information and executable permission are granted independently.

### 6.5 Executable Queries

An editable LiveMap with an authorized executable binding can establish a Query whose arguments and answers are admitted HSON Data. The executable signature governs the argument types, answer type, and whether the handler publishes one answer or a sequence.

```hson
<hson:query ?{local:WRITE(?{input «title»}) OR ?{input «title»}}>
```

Once established as `view/title`, the Query can supply ordinary maintained text in more than one Document.

```hson
<h1 hson:part "?{view/title}"/>
```

Admission and input changes schedule execution. Reading the Query returns its current answer without invoking the function. A superseded invocation loses publication rights. The last valid answer remains available while a successor is pending or fails. Before a valid answer and after executable disposal, the Query uses its declared Data fallback or the current value of its fallback reference. A Query without `OR` is absent during those periods. A consuming reference can select its own fallback, such as `?{view/distance OR 0}`. Literal and reference fallbacks must satisfy the linked answer contract.

Query reads, Document rendering and attached native views see the derived text. Authoritative Document snapshots, Data and graph revisions keep their ordinary transaction semantics. The editable integration uses the existing authorized executable resolver.

For a direct hosted Document route in Local App, register a named, statically imported `target: "local"` Action. Declare its `signature` to link typed inputs and answers. For example, this contract admits a handler that takes two numbers and returns a number or a promise of a number.

```ts
DISTANCE: {
  target: "local",
  handler: distance,
  signature: {
    parameters: [{ name: "x", type: "num" }, { name: "y", type: "num" }],
    result: "num",
    successive: false,
  },
}
```

A handler with `successive: false` can return a single array answer. Use `successive: true` to publish each yield of an iterator as an answer. An entry without an explicit signature uses the original string argument and answer contract. Query operands can select members of an admitted object or array answer. A scalar text slot formats the selected scalar.

The route's Locus projection must grant the shared Data Libraries used for its operands and grant `localActions: true` for the offered route. The receiver gets the selected authority inputs alongside the cut and later input changes. Each browser attachment owns its accepted answers and realizes updates through the Document's existing maintained text. Withdrawing execution restores the authoritative fallback.

This realization applies to existing scalar text slots. Using an evolving answer to select Parts, create or remove occurrences, or change Event and stylesheet ownership would require derived composition and corresponding resource and identity retirement rules.

## 7. Events as occurrence-driven declarations

An Event declaration names an occurrence and may include typed arguments and native listener controls. An executable Event applies a local or hosted Action with a positional argument list. Outgoing Event information is published in authored order and has its own named fields.

~~~hson
<hson:event on:input
  str:name=^{input.target.name}
  str:value=^{input.target.value}
  :name:str=^{name}
  :value:str=^{value}
  {host:FORM_INPUT(^{name} ^{value})}
  ..
  pend {local:SHOW_WAITING()}
  ok {local:SHOW_SUCCESS(^{result.message})}
  fail {local:SHOW_ERROR()}
  unk {local:SHOW_UNCERTAIN()}
>
~~~

Write outcome names bare in new source. A quoted outcome such as `'ok'` also resolves to its existing operation. Each declared outcome needs a local application, and outcomes require a primary application. `unk` requires a hosted primary. An informational Event such as `<hson:event on:click preventDefault ..>` can terminate explicitly after a native control.

Action keys use governed identifiers. Begin with an ASCII letter or underscore, then use ASCII letters, digits, underscores, or hyphens. HSON reserves the `_hson_` prefix.

Each outcome may appear once and supplies its own positional arguments. Use a contextual lookup as a whole operand or in a complete value position within a structured operand. `args` selects from the primary invocation's immutable captured arguments, `result` selects the admitted result in `ok`, and `settlement.status` gives the observed outcome name. Append `?` inside the reference to omit a missing value. A required missing value diagnoses the secondary invocation. The three names are contextual within outcome arguments. At Part attachments a visible lexical binding that conflicts with an outcome reference receives a diagnostic. Other lexical values are captured at composition. An outcome Action receives the HSON subject and no native Event.

| Outcome | Observed state |
| --- | --- |
| `pend` | Client-side waiting. A local handler returning a Promise or thenable starts waiting after the call returns. An immediate value or synchronous failure skips this phase. Hosted waiting starts when Echo begins waiting for the original request. |
| `ok` | Established success, including a successful return without a value. |
| `fail` | Established unsuccessful settlement, including a rejected invocation. |
| `unk` | The client cannot establish disposition of a hosted Action. This ends that invocation's observation, including when recovery later establishes the result. |

Overlapping invocations settle independently. Consuming `once` allows that call's outcomes to finish. Explicit release or terminal disposal closes outstanding observations. Extraction, registration, and secondary Action errors use diagnostics distinct from primary settlement.

Use local outcomes with LiveTree, with local Document and Part attachments, or with a hosted continuation that registers the secondary local Actions on its client map. Ordinary hosted delivery keeps the authorized primary and its existing native effects. Its projection omits secondary plans. A reviewed hosted executable release can link secondary local Actions for designated hosted primaries. The Application must independently authorize the primary Action and disclose the reviewed execution and Event registration to the recipient. The release qualifies each reaction against the linked handler's checked parameters. Reviewed hosted outcomes omit private lexical operands. Recovery through Action status can update the primary settlement record after an unknown outcome.

### 7.1 Definition and attachment

A Part’s `events` collection stores named Event source strings. An element’s `event:name` attaches the corresponding definition. The Event is analyzed in that attachment’s Part scope, including receiving bindings and iterator locals, even though its source string is stored separately.

Each realized attachment produces its own interaction. Reusing a definition does not imply one shared listener.

An individual Document Library can instead declare Events directly:

```ts
page: {
  document: "<main/>",
  events: {
    edits: `
      <hson:event on:change
        :name:str=^{change.target.name}
        :value:str=^{change.target.value}
        {local:HANDLE_EDIT}
      >
    `,
  },
}
```

Each entry belongs to the Document Library and has no nested Part scope or element attachment. Direct writable `.listen.event(source)` authoring similarly has no implicit Part environment.

Standalone LiveTree installation uses the same Event language with its supported local execution route. It creates a managed native subscription rather than canonical LiveMap state.

### 7.2 Native environments

Standard Events use a canonical colon-separated selector. After each colon the editor offers the next segment. For example, `on:animation:` offers `start`, `end`, `iteration` and `cancel`. The selector establishes the native extraction root.

| Selector family | Lookup examples |
|---|---|
| `on:click`, `on:click:aux`, `on:click:double` | `^{click.clientX}`, `^{click.clientY}`, `^{click.detail}` |
| `on:animation:start/end/iteration/cancel` | `^{animation.name}`, `^{animation.elapsedTime}`, `^{animation.pseudoElement}` |
| `on:transition:run/start/end/cancel` | `^{transition.propertyName}`, `^{transition.elapsedTime}`, `^{transition.pseudoElement}` |
| `on:pointer:down/move/up/cancel` | `^{pointer.clientX}`, `^{pointer.pointerId}` |
| `on:mouse:move`, `on:wheel`, `on:touch:start` | `^{mouse.clientX}`, `^{wheel.deltaMode}`, `^{touch.touches.length}` |
| `on:key:down/up`, `on:composition:update` | `^{key.key}`, `^{key.code}`, `^{composition.data}` |
| `on:focus:gain/loss/in/out` | `^{focus.target.id}`, `^{focus.currentTarget.id}`, `^{focus.relatedTarget.id}`, `^{focus.detail}` |
| `on:selection:control:change`, `on:selection:document:change` | `^{selection.target.selectionEnd}` for a text control, `^{selection.target.readyState}` for a Document |
| `on:drag:drop`, `on:clipboard:paste` | `^{drag.dataTransfer.dropEffect}`, `^{clipboard.isTrusted}` |
| `on:media:time:update`, `on:viewport:resize` | `^{media.target.currentTime}`, `^{viewport.currentTarget.innerWidth}` |
| `on:dom:content:loaded`, `on:page:show`, `on:network:offline` | `^{dom.target.readyState}`, `^{page.persisted}`, `^{network.type}` |
| `on:input`, `on:input:before` | `^{input.target.value}`, `^{input.inputType}`, `^{input.data}` |
| `on:change` | `^{change.target.checked}` |
| `on:submit` | `^{submit.target.id}`, supported submitter paths |
| `on:formdata` | `^{formdata.target.id}`, approved FormData operations |

Click coordinates are native mouse coordinates in CSS pixels. Keyboard activation can produce zero coordinates. CSS elapsed times are in seconds and pseudo-element names can be empty.

Focus gain and loss can be observed directly or during capture. Focus in and out also bubble. The browser determines `target`, `currentTarget`, and `relatedTarget` at that listener's position, including shadow-tree retargeting. The Element fields of a relationship require an actual Element. A required traversal through a null relationship fails. `:id:str=^{focus.relatedTarget.id?}` omits the field when the qualified relationship has no target. A nullable scalar such as `:value:data=^{input.data}` preserves the browser's null. An invalid interface, incompatible present value or unavailable native accessor still fails an optional lookup.

Selectors can share a registration name. Control selection and Document selection both use `selectionchange`. Media error, page script error, and resource error all use `error`. Their native occurrence profiles distinguish the target and the fields available. Required Window or Document placements use the subject's realized view or Document by default.

Write `on="deck:ready"` for an application-defined occurrence. The decoded name must be nonempty and keeps exact case, punctuation and whitespace. Quoted `animationend` and bare `on:animationend` are invalid. Use `on:animation:end`. A quoted selector context supplies the `event` root for qualified CustomEvent captures. For example, `:id:str=^{event.detail.id}` selects one field, and `:payload:obj=^{event.detail}` admits an entire object. Standard families keep their own roots. A plain Event delivered with the same registration name cannot supply CustomEvent detail.

A selected CustomEvent value must satisfy canonical Data admission. Ordinary records, null-prototype records, arrays and authenticated HSON Data values can supply Data. Own data properties can be selected without executing getters. Cycles, functions, incompatible native objects and cross-realm object prototypes fail current admission. JavaScript proxies can run traps during reflection, so applications that require trap-free capture need an explicitly admitted producer value. Extraction and typing are separate from the authorization to disclose the resulting packet.

These roots are contextually established, not globally reserved names. Within the matching Event attachment, a conflicting visible Part local or iterator alias rejects rather than silently shadowing the native source. Outside that family, the same spelling can remain an ordinary local name. Incoming placeholders remain a distinct namespace of references.

### 7.3 Ownership is not event origin

The canonical subject is explicit and required. It identifies either an element within a Document Library or the Document Library itself. It is not inferred from the browser Event’s target.

The native target identifies the occurrence’s browser-visible origin. It may be a descendant, a different control observed by delegation, or an element exposed after native retargeting.

An element-owned Event normally installs on its element. A Document Library-owned Event normally installs on its realized native Document. A bare placement flag changes the native receiver and leaves the HSON subject as the Action owner. A declaration can contain one placement flag.

| Placement | Native receiver | Compatible selectors |
|---|---|---|
| `document`, `window` | The subject’s owning Document or Window | Existing qualified Event profiles |
| `viewport` | The owning Window’s VisualViewport | `on:viewport:resize`, `on:viewport:scroll`, `on:viewport:scroll:end` |
| `fonts` | The owning Document’s FontFaceSet | `on:fonts:loading`, `on:fonts:loading:done`, `on:fonts:loading:error` |
| `orientation` | The owning screen’s ScreenOrientation | `on:orientation:change` |
| `textTracks` | The media element’s TextTrackList | `on:text:track:change`, `on:text:track:add`, `on:text:track:remove` |
| `cookieStore` | The owning Window’s CookieStore | `on:cookie:change` |
| `mediaDevices` | The owning Navigator’s MediaDevices | `on:media:device:change` |
| `performance` | The owning Window’s Performance | `on:performance:resource:timing:full` |
| `serviceWorker` | The owning Navigator’s ServiceWorkerContainer | `on:service:worker:controller:change`, `on:service:worker:message`, `on:service:worker:message:error` |
| `speechSynthesis` | The owning Window’s SpeechSynthesis | `on:speech:voices:change` |
| `remotePlayback` | The media element’s RemotePlayback | `on:media:remote:connect`, `on:media:remote:connecting`, `on:media:remote:disconnect` |
| `shadowRoot` | The element’s open ShadowRoot | `on:shadow:slot:change` |
| `navigation` | The owning Window’s Navigation | `on:navigation:start`, `on:navigation:entry:change`, `on:navigation:success`, `on:navigation:error` |
| `audioTracks` | The media element’s AudioTrackList | `on:audio:track:change`, `on:audio:track:add`, `on:audio:track:remove` |
| `videoTracks` | The media element’s VideoTrackList | `on:video:track:change`, `on:video:track:add`, `on:video:track:remove` |

Related placement requires the matching bare flag, selector, and available native receiver. Media track lists and remote playback require a realized audio or video subject. Shadow placement requires an element with an open shadow root. Runtime availability can depend on the engine, secure context, permission policy and element state. The editor offers syntax from the same selector and placement catalogue. Application-selected instances and signal lifetimes are configured through the executable [LiveTree listener API](livetree/api-livetree.md#native-callback-builders). A continuing installation depends on the same native receiver as well as the same HSON subject and descriptor. Related-target scalar reads use the family’s `currentTarget`, for example `^{fonts.currentTarget.status}`, `^{orientation.currentTarget.angle}` and `^{textTracks.currentTarget.length}`.

```hson
<hson:event on:viewport:resize viewport
  :width:num=^{viewport.currentTarget.width}
  {local:LAYOUT}
>
```

Without the bare flag, `on:viewport:resize` continues to listen for Window resize and supports `^{viewport.currentTarget.innerWidth}`.

Local Action contexts receive the applicable HSON subject. An untimed native invocation also receives its Event. A timed invocation or an outcome receives the subject and admitted Data. Document-owned local invocations identify their Library explicitly. Direct Action triggers use their existing registry context.

### 7.4 Native controls and lifetime

Listener controls include `once`, `capture`, `passive`, `active`, `preventDefault`, `stopProp` and `stopImmediateProp`. `passive` supplies the native option true. `active` supplies false. The flags are mutually exclusive. Omission delegates to the browser’s default. Use `active` in existing source that relies on explicit non-passive behavior, including applicable root-level wheel or touch listeners that call `preventDefault`. Native cancellation additionally requires a cancelable occurrence. Existing canonical Boolean values retain their native meanings.

Occurrence steps run from left to right in every declaration. The selector,
placement, `capture`, `passive` and `active` establish the native registration
before any occurrence. A local binding is available to the steps on its right.
Arguments still need explicit outgoing operands.

```hson
<hson:event on:pointer:move
  num:x=^{pointer.clientX}
  when={^{x} IS -0}
  :x:num=^{x}
  {local:UPDATE_POSITION}
>
<hson:event on:key:down document
  when={^{key.shiftKey} IS true}
  when={^{key.code} IS "KeyK"}
  once preventDefault
  {local:OPEN_SEARCH}
>
```

Each operand accepts an explicit reference or a scalar literal. Both references
in `when={^{actual} IS ^{expected}}` must read an eligible native value or
an earlier occurrence-local binding. Capture operation-specific native reads
into locals before using them in a condition. A predicate after debounce can
use captured locals and literals.

`IS` compares exact scalar values, including the distinction between `0` and
`-0`. A mismatch or qualified optional absence stops the remaining suffix.
An invalid receiver, a required missing value, or a container at either operand
reports qualification failure. Earlier publication, controls and application
remain in force.

`once` consumes the registration at the step where it appears. Before a
condition it consumes the first eligible occurrence. After a condition it
consumes the first matching occurrence even if a later capture fails.
Cancellation and propagation controls act synchronously when reached.
A passive listener’s request to prevent the default has no effect.

### 7.5 Timing attributes

Use one timing attribute after conditions, native controls, bindings and
arguments. Durations are positive whole milliseconds up to 2,147,483,647.

```hson
<hson:event on:input
  :value:str=^{input.target.value}
  debounce=250 once
  {host:SEARCH}
>
<hson:event on:pointer:move
  :x:num=^{pointer.clientX}
  :y:num=^{pointer.clientY}
  throttle=16
  {local:UPDATE_POSITION}
>
```

Both timing operators receive a complete immutable capture. Only `once` and
Action invocation can follow timing. Timed Actions receive captured arguments
without native Event access, including leading throttle invocations.

Debounce selects the latest valid capture when the quiet period elapses.
Throttle selects a leading capture and suppresses dispatches during its interval.
The synchronous prefix still runs on each eligible native arrival. A `once`
before debounce reserves the first qualifying occurrence. After debounce it
reserves the first selected dispatch. Every realized registration owns its
timing state. Replacement, release and retirement cancel its pending work.
Suppression produces no Action invocation or outcomes.

Existing declarations must move capture and native controls ahead of timing.
Put `once` after timing to retain selected-dispatch consumption. Imperative
descriptor construction lowers its existing listener options to the equivalent
ordered steps. Canonical receiving uses the registered ordered format. Known
detached snapshots are migrated on restoration, preserving exact application
Data.

### 7.6 Informational Document Events

A named Event in a local LiveMap's Document definition can supply captured
information to maintained Data. The receiving member uses the Query operator
with the Document and Event names. A named informational Event can omit its
Action even when no receiving member is authored. Each receiving member must
qualify its own relationship.

```js
import { hsonLiveMap, hsonLiveTree } from "hson-live";

const map = hsonLiveMap.create({
  pos: { hson: '<name "Pointer" x ?{page/move «x»} y ?{page/move «y»} visible true>' },
  ui: { parts: { readout: {
    document: '<output hson:part <span part:optional "x: ?{pos «x»} y: ?{pos «y»}"/>/>'
  } } },
  page: {
    document: "<hson-part lib:at=ui/readout/>",
    events: {
      move: `<hson:event on:pointer:move window passive
        :x:num=^{pointer.clientX}
        :y:num=^{pointer.clientY} throttle=16
      >`
    }
  }
});
const tree = hsonLiveTree.attach(map.doc.page, { mount: document.body, interactions: {} });
```

The receiving Data initially contains `name` and `visible`. Its Schema and
any required downstream reads must accept that initial material. When the
first selected occurrence is accepted, both coordinates materialize at their
authored positions in a single LiveMap revision. The optional Part region
appears when its inputs are available. The receiver owns the retained values.
Its maintained members reject independent edits, and detaching the Document
preserves the accepted Data.

Use the named Document Event string above in the trusted local definition.
This form receives information from a named Document Event into local Data.
[Maintained executable Part locals](#64-maintained-executable-part-locals) describes
occurrence-local Event information in ordinary Local App. Binding outcomes
have no role in an informational Event. Other readers can use the receiving
Data through the Query operator. A Query collection cannot claim the same
qualified address as a bound informational Event.

In ordinary Local App, the same named actionless declaration can supply
maintained references and Queries directly. Event disclosure authorizes the
attachment to capture and retain the latest selected packet. An executable
Query that uses the packet requires the route's separate `localActions` grant.
A new attachment starts with an absent packet. For example,
`?{page/move «x» OR 0}` reads the current coordinate in a maintained text slot,
and this Query computes a distance once the coordinates are available.

```hson
<hson:query ?{local:DISTANCE(?{page/move «x»} ?{page/move «y»}) OR 0}>
```

A Part can include several maintained references in one quoted text value.
Each reference supplies its scalar value and the surrounding text remains
part of the same text slot.

```hson
<p hson:part "X: ?{page/move «x» OR 0}, Y: ?{page/move «y» OR 0}"/>
```

The capture and its dependent answers stay in the browser. Event withdrawal,
attachment disposal, and replacement end the packet's lifetime. Choose
initial fallbacks for text that should display before the first capture.

## 8. Bounded operations without a general expression language

Forms introduced a closed operation syntax inside native references:

```hson
<hson:event
  on:formdata
  :email:str=^{formdata:get("email")}
  :interests:arr=^{formdata:getAll("interest")}
  :agreed:bool=^{formdata:has("agree")}
  {host:SAVE_PROFILE}
>
```

Dots navigate supported relationships. A colon introduces an approved operation. Parentheses contain its declared inputs.

For these operations, the `formdata` source remains the Event context. HSON follows its native `formData` relationship internally and invokes the corresponding native method. Omitting `.formData` from the authored operation is an explicit connector, not a heuristic search or a change to the root’s identity.

The admitted operations take one quoted literal string. In addition to FormData, `^{key:getModifierState("CapsLock")}` uses the native modifier-state reader, and `^{clipboard:getData("text/plain")}` reads text during paste. Use `^{drag:getData("text/plain")}` during dragstart or drop. Rich editing hosts can expose transferred text through `^{input:getData("text/html")}` in `on:input:before` for paste, drop, replacement text and yank input types. Text controls can supply the native `input.data` scalar instead. A missing transfer or MIME type fails the required read. A readable format can supply an empty string. HTML and other textual formats enter Data as strings. Declaring a payload field explicitly selects its content for the Action and its existing authorization and admission rules.

Use numeric-dot indexing for collection selection even when the platform uses a method. Examples include `^{touch.changedTouches.0.clientX}`, `^{pointer.coalescedEvents.0.pressure?}`, `^{selection.target.selection.ranges.0.startOffset?}`, `^{input.targetRanges.0.endOffset?}`, and `^{media.target.buffered.0.end?}`. Indexed form controls and options, transfer types and metadata, text tracks, and gamepad values follow the same convention. `^{click.composedPath.0.id}` uses the browser’s dispatch-visible path, and `^{storage.storageArea.length?}` reads an available native Storage relationship. Collection indices are checked before browser lookup. Engine-specific availability and receiver qualifications still apply. Only allowlisted methods and property paths are admitted.

Collection lengths include Touch lists, coalesced and predicted pointer samples, static input ranges, file-input lists and media TimeRanges. With an actual indexed control in the receiver, a form Event can select fields such as `^{reset.target.elements.0.value}`. The supported control interfaces vary by field. File inputs can supply `^{change.target.files.0.name?}` and the same indexed metadata as a transfer File. Document selection can supply `^{selection.target.selection.text}` and `^{selection.target.selection.ranges.0.text?}` with the behavior of native Selection and Range string conversion. `on:page:swap` can project `page.activation.navigationType` and available `entry` or `from` values such as `page.activation.entry.url`. A qualified absent relationship can be omitted. A present nullable URL requires Data and keeps null. Safari can provide these history entries through `pageswap` even when the global `NavigationHistoryEntry` constructor is unavailable. HSON qualifies the native activation and reads only its approved entry getters. Other engines can omit the Event or the activation. See the [HTML PageSwap contract](https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-pageswapevent-interface) and the [native Event reference](hson-native-events.md).

Font completion provides a bounded indexed `fonts.fontfaces` collection of approved metadata. Track add and remove occurrences supply the native `track` relationship and eligible track fields. Track-list change can read `currentTarget.length` and indexed entries such as `textTracks.currentTarget.0.label`. UI Event families can read approved Window scalars through an available `view`. For example, `^{click.view.innerWidth?}` omits a null view and preserves the native window's width when present.

`get` selects the first value or native null; `getAll` selects an ordered array; `has` produces a Boolean. Only selected admissible results become HSON Data. Unselected File entries do not prevent reading unrelated text. Use `^{formdata:get("upload").name?}` for metadata on the first entry or `^{formdata:getAll("upload").0.size}` for metadata at an ordered index. File result paths qualify `name`, `type`, `size` and `lastModified`. Optional paths omit a missing entry. A present text entry fails a File metadata lookup. Whole-result lookups admit text, ordered text arrays and the native null from `get`.

These reads use the existing browser-supplied FormData. They do not construct another instance or trigger another formdata occurrence. Implicit `submit.formData`, automatic `formdata.data` snapshots, and declarative constructor syntax were not implemented.

An immediate local Action with the native Event can use normal browser APIs during dispatch, including synchronous FormData mutation or obtaining an available File from the Event. Subsequent asynchronous acquisition belongs to application code. For example, that code can read the selected File as text or bytes and explicitly admit a supported representation. System clipboard reads depend on the browser's secure-context, permission and activation rules. Timed dispatch can supply the captured Data after the native Event has expired. Hosted Actions receive the explicitly captured or submitted Data. The bounded configured browser-local context exposes its reviewed operations and signal.

The boundary is functional: an Event may describe an admitted read operation needed to construct arguments, but it is not a general computation environment. HsonExp remains a separate proposed facility.

## 9. Evaluation phases and lowered representations

A reference’s spelling does not determine its evaluation time by itself. Its bound source and consuming construct do.

| Source or construct | Evaluation point | Result |
|---|---|---|
| Part incoming/local reference | Composition of a particular occurrence. | Bound value or realized Document content. |
| Part-derived value in an attached Event | Composition of that attachment. | Captured argument value. |
| Native Event path or operation | Delivery of the native occurrence. | Captured admissible value. |
| Registered Action | After argument construction and required admission. | Application behavior and permitted result. |
| Query binding | Typed locals and `for:` aliases in a Query. | One evaluation or candidate scope. |

Canonical Event Descriptors retain an argument plan where values cannot yet be resolved. The plan records ordered captures, omissions, deferred native paths, or admitted operation descriptions. It contains portable intent, not a native Event, DOM handle, FormData object, or executable closure.

At dispatch, HSON evaluates the plan in argument order and constructs exact ordered HSON Data before invoking the destination. A Part capture remains that capture; it is not reread as a live query on every occurrence. Native values are captured for that invocation; later changes do not rewrite the captured arguments. Hosted retries reuse the captured request rather than sampling the browser again.

Canonical state must admit, serialize, project, and restore the same meaning. Native installation is a separate runtime step. Standalone LiveTree may install a declaration without canonical persistence, but should retain the same applicable argument semantics.

This separation is the general model available to future consumers: authored source is interpreted into an appropriate validated representation, and runtime work occurs at explicitly defined phases. It does not require every consumer to use Event Descriptors.

## 10. Action contracts and authority

Actions are registered JavaScript implementations, not authored HSON functions. Local definitions use `tree.actions` or `map.actions`. Hosted definitions belong to the LiveHost Application’s keyed Action catalog.

Registered handlers receive `(context, args)`. The current argument interface uses an exact `HsonDataValue | undefined` carrier; conceptual examples of named fields must not be mistaken for a guarantee that the handler receives a freely destructurable JavaScript object.

Present registered Action arguments use an object carrier containing the named fields. The registry’s `args` contract can impose requiredness and a Schema. Returned Data has its own established domain; the object-only argument rule does not restrict every result to an object.

Event extraction, Data admission, Action Schema validation, and authorization remain distinct responsibilities. A source qualifier supplies information; it does not authorize an operation or eliminate receiving validation. Client-provided browser values remain subject to Locus’s established admission and authorization rules.

An execution context can provide native capabilities locally or governed reads and staged writes under Locus. These are not interchangeable with arbitrary references captured from application scope. Sharing declarative argument conventions does not collapse transaction, durability, or browser-lifetime boundaries.

The earlier special single-input Event model is superseded. `input:data=...` now names an ordinary argument called `input`; it is not a privileged whole-payload channel. The former handler-facing third message parameter is not part of the current two-parameter contract.

## 11. Local binding and reuse

An Event can name admitted Data once and explicitly forward selected values.

```hson
<hson:event
  on="deck:selection"
  obj:selection=^{event.detail}
  arr:slides=^{selection.slides}
  obj:slide=^{slides.0}
  str:title=^{slide.title}
  :title:str=^{title}
  :id:str=^{slide.id}
  {local:SELECT_SLIDE}
  ok :title:str=^{args.title} {local:ANNOUNCE}
>
```

Locals are immutable and introduced in source order. A later whole reference can traverse an earlier binding. An outgoing argument can reuse the local name. Duplicate local declarations, forward references and collisions with the active native or Part lexical root fail qualification. Event-local names end with the primary occurrence. Outcome declarations use their own contextual roots, including `args` for explicitly forwarded primary values.

Lexical-only Event locals reduce during composition. Only their selected outgoing fields enter receiving descriptors. A native-dependent local captures admitted Data during the occurrence. Native relationships can supply qualified values for construction. Typed Data locals can bind the values extracted from a native relationship. Use a qualified native alias for an occurrence-local relationship.

A suffix `?` omits an absent Data member or collection item and a specifically qualified absent native relationship. Present null, empty strings and empty containers retain their values. Incompatible containers, wrong native interfaces and incompatible present values still fail. FormData `get` retains its operation-specific null behavior.

### 11.1 Structured construction

Place a reference in a complete HSON Data value position inside braces. The surrounding `obj`, `arr` or `data` qualifier governs the completed value.

```hson
<hson:event on:pointer:move
  obj:position={<x ^{pointer.clientX} y ^{pointer.clientY} units "css-px">}
  :sample:obj={<position ^{position} flags «true, null»>}
  {local:TRACK}
>
```

A braced literal can initialize a typed Data local in a Part, Event, or declared Query. The same braced construction can supply a structured argument to a Part connector, or combine incoming scalar values and Part locals in an attached Event. This connector assumes `slide` is an earlier Part Data local.

```hson
<hson-part lib:at=deck/card :card:obj={<id ^{slide.id} tags «"featured", ^{slide.tag}»>}/>
```

References retain their existing contexts and qualification rules. To use maintained Data in construction, first bind the maintained reference as a typed Part local. Native paths and bounded operations in primary Event constructions run during dispatch. A quoted string remains a literal. A reference supplies one admitted Data value, including an entire object or array. Source object member names, their order, and array indices determine the result. Schema checks apply to the completed arguments.

An absent qualified optional reference under an object member omits that member. The containing object remains present, even when empty. A direct array item must resolve because its index is part of the authored shape. Place optional fields in an object at that index when needed. Present null is a value. A missing required reference or an incompatible receiver prevents constructing the complete argument packet. Outcomes can construct Data from their captured invocation and settlement. For example, an `ok` outcome can use `:receipt:obj={<id ^{args.id} detail ^{result.detail?} status ^{settlement.status}>}`. `result` is available only in `ok`. The completed projection is admitted for the outcome Action and receives no native Event.

### 11.2 Native aliases

A primary Event can name a qualified native relationship once for use during its occurrence.

```hson
<hson:event on:touch:move
  native:contact=^{touch.changedTouches.0?}
  :point:obj={<x ^{contact.clientX?} y ^{contact.clientY?}>}
  {local:TRACK}
>
```

The selector and the entire native relationship path establish the interface. The browser receiver is checked when the declaration is evaluated, before any member reads. The alias is immutable, can be used after its introduction and supplies only qualified member values. It cannot itself supply an argument, Data binding or outcome operand. A required introduction fails if the relationship is absent. When the introduction is optional, a dependent lookup must also be optional to omit its value. A wrong receiver remains an extraction error.

Qualified native aliases include indexed Touch and pointer samples, options, input files, indexed form Elements, input ranges, Document Selection and Range, media TimeRanges, FontFaceSet load results, track-list occurrences, and available PageSwap relationships. A proven common interface supplies only its approved fields. For example, an indexed form Element alias can select its id or tag name, and the direct indexed form-control path can still select the value of an eligible control. Aliases can also name family-qualified `target`, `currentTarget`, `relatedTarget`, `submitter` and indexed composed-path entries. The occurrence supplies the browser-retargeted receiver. Composed paths respect the listener’s dispatch view, including closed shadow boundaries. Common Node members such as `nodeName` require a Node. Element fields such as `id` and applicable family-specific paths require their approved native interfaces. A Window or other EventTarget may satisfy the common relationship without satisfying a particular member read.

A native alias lives only while the synchronous argument plan runs. An informational Event, a scheduled invocation and a hosted invocation can receive the constructed Data through their existing contracts.

## 12. Maintained references and Queries v0.1

A maintained reference uses `?{deckState}` for a Data Library or `?{presentation/activeSlide}` for a Query collection member. In a receiving Data definition, a qualified address can also select an informational Document Event as described in §7.6. An optional guillemet path selects within the addressed root. For example, `?{deckData «slides.0.title»}` traverses an object member, an array index and another object member. An unquoted numeric segment addresses an array. Quote the key to select a numerical property of an object. A JSON double-quoted segment addresses an exact object key, including a key containing dots or slashes. An incompatible container rejects evaluation. Absence and an admitted null are distinct.

A Part can consume Data directly in a governed argument, typed local or quoted text. The following Part unpacks a maintained object into a typed local. A later evaluation must still satisfy the `str` assertion.

```hson
<section hson:part
  data:slide=?{presentation/activeSlide}
  str:title=^{slide.title}
  <h2 "^{title}"/>
/>
```

The bare Query content in `<hson:query ?{deckData «slides.0»}>` returns the whole selected value. The selection operation can compare an array candidate, its index or a lexical member path with another reference or scalar literal.

```ts
const activeSlide = Hson.query`
<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{deckState «currentSlide»}
  <pick for::ix=^{slides} where={^{ix} IS ^{current}}>
>
`;
map.admit({ presentation: { queries: { activeSlide } } });
```

The Query and its nested `pick` close with `>`. Document Parts and Part invocations close with `/>`. The `pick` result is the first matching array member in canonical order. No match rejects the candidate. Both operands must resolve to present scalars.
Use explicit references such as `^{ix}` or `^{r.RID}` for bindings and use
bare finite numbers, Booleans, null or double-quoted strings for literal values.
`^{true}` reads a binding named `true`. Bare `true` is the Boolean literal.
String literals are exact values. Their contents do not expand references.

```hson
<hson:query
  arr:rows=?{recipes}
  str:wanted=?{selection «RID»}
  <pick for:r=^{rows} where={^{r.RID} IS ^{wanted}}>
>
```

Use `where={^{r.category} IS "prep"}` to select by a literal. Paths distinguish
an object key such as `^{r."0"}` from an array index such as `^{r.0}`.
Missing paths, incompatible receivers and containers in the comparison reject
the candidate. When migrating existing Query source, enclose each former bare
binding in `^{...}`. A pair of bare Boolean or null keywords that would both
bind under the former grammar requires explicit spelling to avoid a silent
change in meaning.

The same Query collection shape can be supplied at LiveMap creation. `map.queries.read("presentation/activeSlide")` returns an immutable snapshot of the accepted result. Each Query owns a private canonical result. The authority evaluates maintained relationships against the pending candidate and accepts their required Document consequences in the same transition. Readers receive the completed Document through the existing delivery machinery.

A receiving Data object can select fields or whole values from a named Query.
This example shows a downstream Query reading the receiving Data in turn.

```js
import { Hson, hsonLiveMap } from "hson-live";

const map = hsonLiveMap.create({
  card: { hson: '<title ?{presentation/activeSlide «title»} id ?{presentation/activeSlide «id»}>' },
  presentation: { queries: {
    activeSlide: Hson.query`<hson:query ?{deck «slide»}>`,
    summary: Hson.query`<hson:query ?{card}>`,
  } },
  deck: { hson: '<slide <title "Opening" id 1>>' },
  ui: { parts: { title: {
    document: '<h2 hson:part "?{presentation/summary «title»}"/>',
  } } },
  page: { document: "<hson-part lib:at=ui/title/>" },
});
```

Forward references resolve within the same admission. The receiving Library
owns its maintained members and protects them from independent edits. A read
of the whole object depends on all of its maintained members. A read of a
single member can use an ordinary sibling in its own receiving Library.
Dependency cycles and missing required values reject the candidate.

An occurrence-driven Data object exists before its first accepted sample. A
Query may read that whole object, including its ordinary members and any
absent coordinates. An object-valued receiving member can copy the result
and an optional Part can display a coordinate once it exists. A required
selection of a missing coordinate fails at admission or restore.

A structural Part region can recreate its internal occurrences while surrounding page resources keep their identities. Optional descendants can appear or disappear within an enclosing rooted Part. An optional maintained root that can disappear requires such an enclosing Part.

The same Part remains responsible for all its output when several maintained
strings change together. The authority can replace a bounded set of existing,
nonempty string carriers outside iteration. This includes repeated uses of a
value and uses within nested invocations. Each eligible use must occupy its
own sole text slot. The slots remain protected from independent writes.

The authority evaluates the complete region and checks that the proposed
edits together explain the result, including the continuing invocation,
bindings, styles and Event arguments. A qualified attachment can then update
the existing native Text objects. This optimization covers sets of existing
scalar members. Dense changes, selection changes, uncertain correspondence
and other effects can still require whole-region replacement. Equal content
alone gives no guarantee that a draft or other local state will follow a
collection item.

### 12.1 Maintained HTML and SVG attributes

Inside a Part, an ordinary attribute can read one bare maintained operand
or compose quoted text from literal pieces and several references. A lexical
reference retains the source of its maintained binding. For example, given an
occurrence Event named `move` and an authoritative `display` Data Library:

```hson
<svg hson:part event:move
  num:x=?{move «x» OR 0}
  num:y=?{move «y» OR 0}
  obj:display=?{display}
  viewBox="0 0 400 240"
  <circle cx=^{x} cy=^{y} r=?{display «radius»}
    transform="translate(^{x} ^{y})" xml:lang=^{display.lang?}/>
  <text "X: ^{x}, Y: ^{y}"/>
/>
```

The same positions accept results from typed local executable bindings.
Plain typed Event-backed locals read their own occurrence's outgoing fields
and follow the fixed scalar rules in [§6.4](#64-reviewed-hosted-part-execution).
A whole bare operand uses native attribute intent. Strings and finite
numbers supply text, including the `-0` spelling. A Boolean true supplies
a HSON flag, with its same-name canonical form. False and null omit the
attribute. A quoted value always converts present scalars to text, so
`aria-pressed="^{pressed}"` can yield the text `false`. A qualified optional
lexical path can omit the attribute when it is absent. A missing required
read or a present nonscalar value fails qualification. A Query `OR` fallback
selects the first present value and retains false and null.

In a governed presentation, an embedded operand owns its quotes. A string fallback and a number fallback render the same digits in this example and keep their own types when read as values.

~~~hson
<section hson:part
  --accent="?{red «color» OR "blue"}"
  style="
    display: grid;
    gap: 1rem;
    background: var(--accent);
  "
  <code "rgb(?{red «value» OR "128"})"/>
/>
~~~

Unconstrained alternatives can have different types. Typed receivers and Schema destinations check the selected value. Physical whitespace in quoted attributes follows the [Hson string rules](hson-syntax.md).

The receiver edits existing native attributes, using the SVG namespace rules
also used for initial materialization. These edits follow native content
attribute semantics. For instance, an input's maintained `value` updates
its default value, while user editing can keep the control's current value.
Use the applicable LiveTree form-property API for an explicit property write.
[HTML input contract](https://html.spec.whatwg.org/multipage/input.html#the-input-element)

Static rendering uses the admitted authority values and authored fallbacks.
Ordinary hosted delivery can add visitor-local information and keep each
Part occurrence's independent lifetime. An attribute established by a Part
is protected from independent writes while its authored receiver continues.
Use `part:optional` for structural presence. The same Part can also keep its
element present while an optional attribute disappears and returns.

Inline handler attributes, maintained `style` values and references in raw
stylesheet text are outside these positions. A static stylesheet can consume
maintained presentation attributes through native selectors, or use typed
`attr()` in browsers that support it in property values.

### 12.2 Element header shorthand and CSS custom properties

A header can declare one literal `#id` and any number of literal `.class`
terms. Separate the terms with Hson trivia. Each name uses the bare Hson
identifier spelling, including its original case. Class terms join in authored
order, with one space between terms. The result is an ordinary `id` or `class`
attribute. A second ID or an explicit attribute of the same kind conflicts with
the shorthand. Explicit attributes still accept their existing quoted values.
Individual class terms are literal.

A header name starting with `--` introduces a CSS custom property association.
Write the literal CSS name with its exact case and assign a double-quoted value,
one bare Part reference, or a maintained choice. Quoted values use the same
composition and escapes as maintained attributes. A bare numeric or Boolean
result supplies CSS text, including `false`. A bare null or a missing optional
result withdraws that declaration. The browser then resolves the value from
the cascade, inheritance, registration or a consumer's `var()` fallback.

```hson
<section hson:part #meter .panel .interactive
  num:intensity=?{track «x» OR 0}
  event:track={<hson:event on:pointer:move :x:num=^{pointer.offsetX} :y:num=^{pointer.offsetY}>}
  --intensity=^{intensity}
  --distance="?{track «y» OR 0}px"
  <div .marker/>
/>
```

```css
.panel .marker {
  pointer-events: none;
  opacity: calc(0.1 + var(--intensity, 0) / 200);
  transform: translateY(var(--distance, 0px));
}
```

Property associations contribute declarations to the element's inline style.
They can share that attribute with distinct inline declarations. Structured
style remains editable and continues to omit empty values authored inside the
style bag. Association values must satisfy the native attribute text contract.
An admitted empty or whitespace-only association supplies a present, empty CSS
value. An authored style attribute stays present when its last maintained
declaration withdraws, even if a sibling edit changed its representation. A
style attribute synthesized for associations disappears when the last one
withdraws and no sibling content remains. Hson rejects
a duplicate property name, including a matching CSS escape in explicit inline
style. Opaque inline CSS must have a closed declaration boundary when combined
with property associations. The association value also passes the existing CSS
declaration containment check. `CssMap` rules and stylesheet declarations
participate in the native cascade. Each maintained declaration keeps its slot
for the life of its Part occurrence, including while its value is absent.


## 13. Implications for HsonExp

**Status: proposed separate capability.**

HsonExp would provide explicit value computation: arithmetic, comparisons, and other approved deterministic operations. It is distinct from naming a value, traversing its supported structure, or wiring an Event to an Action.

Events and Queries may eventually consume Expression results. That does not require either construct to absorb the Expression language or acquire general JavaScript execution.

The colon-and-parentheses operation form provides a possible visual precedent, not a commitment that every receiver accepts arbitrary calls. FormData operations are currently a finite browser capability; their existence does not establish an Expression evaluator.

Expression design still needs its own operand, result, null, error, determinism, and type rules. A pure Expression should not gain mutation authority, perform hidden acquisition, or require a canonical commit after every intermediate calculation. Publishing an accepted result remains a responsibility of the surrounding system.

The intended relationship is compositional: local bindings name values; Expressions compute values; Queries organize derivation; Events construct invocations; Actions perform permitted application behavior.

## 14. Implications for Schema authoring

**Status: possible adaptation, not implemented by the Event milestones.**

Existing HSON Schema is already expressed through its established Data-oriented representation and validator. HsonDeclarative could supply a more concise authored form using qualifiers, attributes, and structured declarations, then lower it to that representation.

The proposed benefit is authoring convenience, not a second validation language with competing authority. Equivalent concise and canonical forms should reach the same existing Schema admission and evaluation machinery.

Schema-specific meaning must remain explicit. Requiredness, optionality, nullability, array-versus-tuple constraints, exact values, and object membership are validation concepts. They should not be inferred solely from the visual resemblance of a Schema declaration to a Part receiver or Event argument.

A future Schema authoring form may use shared binding or reference infrastructure where justified. It does not thereby acquire runtime browser lookups, Action destinations, or Event-time evaluation.

The broader source category and its public type name remain separable questions. HsonDeclarative names the shared authoring model; it need not be the name of every enriched Data carrier used to implement it.

## 15. Tooling and extension requirements

The editor is a consumer of the same language contracts, not a separate interpretation of them. Parsing, source ranges, known bindings, qualifier evidence, supported native operations, and receiving contracts should remain aligned with runtime admission.

Static analysis must distinguish proof from uncertainty. An array-valued source can potentially satisfy a tuple Schema; the editor cannot reject it merely because the Schema’s internal kind is `tuple`. Conversely, a known literal or a proven omission can establish an actual mismatch. Runtime admission still validates the value that is supplied.

Future consumers should preserve this division. Shared syntax should lead to reusable recognition and evidence machinery, while consumer-specific scope, timing, authority, and errors remain explicit. A common implementation is useful where contracts genuinely match, not merely where functions look similar.

An extension is incomplete until its authored meaning survives its relevant admission, lowering, execution, and persistence paths. This does not mean every declaration must be persisted. It means a persisted plan must not change meaning on restoration, and a runtime-only capability must not masquerade as portable Data.

## 16. Migration and remaining boundaries

Use `:name:type=value` wherever a Part invocation or Event passes a named argument. Keep `type:name=value` for local declarations and `type:name=%{incoming}` for receiving bindings. Ordinary Document attributes, Query result content and Query references retain their own syntax. Legacy unqualified Part call fields now require an explicit qualifier. Use `.0` in place of `[0]`, and `."a.b"` in place of `["a.b"]`. At a maintained numerical object key, change `«0»` to `«"0"»`.

Stored Part source is compared exactly during restoration. Regenerate cuts containing superseded source from migrated producer definitions. Keep existing application Data and its own migration process. Portable interaction plans that already contain canonical scalar paths or FormData operations retain their representation.

Remaining language work covers nested projection, transient native aliases and operations requiring resource authority. Additional EventTarget relationships, conditional dispatch, lifetime controls and other occurrence semantics remain separate. Browser support for an interface varies by platform and operation. Capturing admitted Data leaves subsequent Action Schema qualification and disclosure authorization in effect.
