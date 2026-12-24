# HSON Events authoring reference

Verified against integrated local `main` **7dd9ecf4aa8a877ee7f1fdb9b1e480e719d3691e** (2026-12-16). This is an authoring aid, not a promise that every browser implements or can dispatch every platform Event. Sources: [selector catalogue](../src/internal/authored-event-selectors.ts), [native profiles and reads](../src/internal/native-event-profiles.ts), [structured reads](../src/internal/native-event-structured.ts), [parser](../src/internal/authored-events.ts), [placement admission](../src/internal/native-listener-placement.ts), [operations](../src/internal/event-argument-plan.ts), [public listener types](../src/types/listen.types.ts), and [inherited options](../src/types/native-listener.types.ts).

```hson
<hson:event on:key:down document
  when={^{key.code} IS "Enter"}
  :key:str=^{key.key}
  preventDefault
  {local:SUBMIT}
>
```

The selector identifies a native registration and a contextual extraction root. `:key:str` sends a selected value to the Action. Use exactly one selector and one placement flag at most; the Action is normally `{local:KEY}` or `{host:KEY}`. Action keys start with an ASCII letter or `_`, continue with ASCII letters, digits, `_` or `-`, and cannot use the reserved `_hson_` prefix. Named informational Document Events have a separate Action-free form. See [declarative Events](hson-declarative.md#7-events-as-occurrence-driven-declarations).

## Standard selector catalogue

The table enumerates **all 179 distinct standard selectors**, grouped by implementation family. Every `selector → registration` pair gives exact case-sensitive spelling. A root `R` and property `p` are used as `^{R.p}`. Property examples are **representative, not an exhaustive list**; they are admitted paths and still require the actual occurrence and receiver to provide the right native interface. For example, an Event profile may admit `target.id` while a Window or Document target cannot supply an Element ID. Some properties apply only to particular controls, event subtypes or platform versions. `type`, `bubbles`, `cancelable`, `composed`, `defaultPrevented`, `isTrusted`, `eventPhase`, and `timeStamp` are common Event fields.

Placement shows the default target first, followed by the **explicit bare placement flags accepted by the source parser**, not a guarantee the browser dispatches that Event to the chosen target. `element` means the element subject; it is not an authored flag. For a Document Library subject, an element-default profile is instead placed on its native Document. `required` means an explicit related-placement flag is necessary. Document Library-owned Events use a Document subject and cannot use element-dependent placements (`textTracks`, `remotePlayback`, `shadowRoot`, `audioTracks`, `videoTracks`). Native origin qualification and bubbling still apply; for instance, permitting `document` for a Window-origin Event does not make the browser send it there. See [origin qualification](../src/internal/native-event-profiles.ts) and [placement semantics](hson-declarative.md#73-ownership-is-not-event-origin).

| Family | Selector → native registration | Root | Default; valid explicit flags | Example properties |
| --- | --- | --- | --- | --- |
| dom | `on:dom:content:loaded` → `DOMContentLoaded` | `dom` | document; `document`, `window` | `target.readyState`, `type` |
| media | `on:media:load:abort` → `abort`<br>`on:media:can:play` → `canplay`<br>`on:media:can:play:through` → `canplaythrough`<br>`on:media:duration:change` → `durationchange`<br>`on:media:emptied` → `emptied`<br>`on:media:ended` → `ended`<br>`on:media:error` → `error`<br>`on:media:loaded:data` → `loadeddata`<br>`on:media:loaded:metadata` → `loadedmetadata`<br>`on:media:load:start` → `loadstart`<br>`on:media:pause` → `pause`<br>`on:media:play` → `play`<br>`on:media:playing` → `playing`<br>`on:media:progress` → `progress`<br>`on:media:rate:change` → `ratechange`<br>`on:media:seeked` → `seeked`<br>`on:media:seeking` → `seeking`<br>`on:media:stalled` → `stalled`<br>`on:media:suspend` → `suspend`<br>`on:media:time:update` → `timeupdate`<br>`on:media:volume:change` → `volumechange`<br>`on:media:waiting` → `waiting`<br>`on:media:waiting:for:key` → `waitingforkey` | `media` | element; `document`, `window` | `target.currentTime`, `target.paused`, `target.readyState` |
| print | `on:print:after` → `afterprint`<br>`on:print:before` → `beforeprint` | `print` | window; `document`, `window` | `type`, `isTrusted` |
| animation | `on:animation:cancel` → `animationcancel`<br>`on:animation:end` → `animationend`<br>`on:animation:iteration` → `animationiteration`<br>`on:animation:start` → `animationstart` | `animation` | element; `document`, `window` | `name`, `elapsedTime`, `pseudoElement` |
| click | `on:click:aux` → `auxclick`<br>`on:click` → `click`<br>`on:click:double` → `dblclick` | `click` | element; `document`, `window` | `clientX`, `clientY`, `target.id` |
| before-input | `on:input:before` → `beforeinput` | `input` | element; `document`, `window` | `data`, `inputType`, `target.value` |
| match | `on:match:before` → `beforematch` | `match` | element; `document`, `window` | `target.id`, `currentTarget.id` |
| toggle | `on:toggle:before` → `beforetoggle`<br>`on:toggle` → `toggle` | `toggle` | element; `document`, `window` | `oldState`, `newState`, `target.open` |
| unload | `on:unload:before` → `beforeunload` | `unload` | window; `document`, `window` | `type`, `cancelable` |
| focus | `on:focus:loss` → `blur`<br>`on:focus:gain` → `focus`<br>`on:focus:in` → `focusin`<br>`on:focus:out` → `focusout` | `focus` | element; `document`, `window` | `relatedTarget.id`, `detail` |
| cancel | `on:cancel` → `cancel` | `cancel` | element; `document`, `window` | `target.open`, `target.id`, `currentTarget.id` |
| change | `on:change` → `change` | `change` | element; `document`, `window` | `target.value`, `target.checked`, `target.name` |
| close | `on:close` → `close` | `close` | element; `document`, `window` | `target.open`, `target.id`, `currentTarget.id` |
| composition | `on:composition:end` → `compositionend`<br>`on:composition:start` → `compositionstart`<br>`on:composition:update` → `compositionupdate` | `composition` | element; `document`, `window` | `data`, `target.id`, `currentTarget.id` |
| context2d | `on:context:lost` → `contextlost`<br>`on:context:restored` → `contextrestored` | `context` | element; `document`, `window` | `target.width`, `target.id`, `currentTarget.id` |
| context | `on:context:menu` → `contextmenu` | `context` | element; `document`, `window` | `clientX`, `clientY`, `target.id` |
| clipboard | `on:clipboard:copy` → `copy`<br>`on:clipboard:cut` → `cut`<br>`on:clipboard:paste` → `paste` | `clipboard` | element; `document`, `window` | `target.id`, `currentTarget.id` |
| media-track | `on:media:cue:change` → `cuechange` | `media` | element; `document`, `window` | `target.readyState`, `target.kind`, `target.id` |
| device-motion | `on:device:motion` → `devicemotion` | `device` | window; `document`, `window` | `interval`, `acceleration.x`, `rotationRate.alpha` |
| device-orientation | `on:device:orientation` → `deviceorientation`<br>`on:device:orientation:absolute` → `deviceorientationabsolute` | `device` | window; `document`, `window` | `absolute`, `alpha`, `beta` |
| drag | `on:drag` → `drag`<br>`on:drag:end` → `dragend`<br>`on:drag:enter` → `dragenter`<br>`on:drag:leave` → `dragleave`<br>`on:drag:over` → `dragover`<br>`on:drag:start` → `dragstart`<br>`on:drag:drop` → `drop` | `drag` | element; `document`, `window` | `clientX`, `clientY`, `dataTransfer.dropEffect` |
| media-encrypted | `on:media:encrypted` → `encrypted` | `media` | element; `document`, `window` | `target.currentTime`, `target.paused`, `target.readyState` |
| media-pip | `on:media:picture:in:picture:enter` → `enterpictureinpicture`<br>`on:media:picture:in:picture:leave` → `leavepictureinpicture` | `media` | element; `document`, `window` | `target.currentTime`, `target.paused`, `target.readyState` |
| page-error | `on:page:error` → `error` | `page` | window; `document`, `window` | `message`, `filename`, `lineno` |
| resource | `on:resource:error` → `error`<br>`on:resource:load` → `load` | `resource` | element; `document`, `window` | `target.naturalWidth`, `target.id`, `currentTarget.id` |
| formdata | `on:formdata` → `formdata` | `formdata` | element; `document`, `window` | `target.name`, `type` |
| fullscreen | `on:fullscreen:change` → `fullscreenchange`<br>`on:fullscreen:error` → `fullscreenerror` | `fullscreen` | element; `document`, `window` | `target.id`, `currentTarget.id` |
| gamepad | `on:gamepad:connected` → `gamepadconnected`<br>`on:gamepad:disconnected` → `gamepaddisconnected` | `gamepad` | window; `document`, `window` | `gamepad.id`, `gamepad.index` |
| pointer | `on:pointer:capture:got` → `gotpointercapture`<br>`on:pointer:capture:lost` → `lostpointercapture`<br>`on:pointer:cancel` → `pointercancel`<br>`on:pointer:down` → `pointerdown`<br>`on:pointer:enter` → `pointerenter`<br>`on:pointer:leave` → `pointerleave`<br>`on:pointer:move` → `pointermove`<br>`on:pointer:out` → `pointerout`<br>`on:pointer:over` → `pointerover`<br>`on:pointer:raw:update` → `pointerrawupdate`<br>`on:pointer:up` → `pointerup` | `pointer` | element; `document`, `window` | `clientX`, `clientY`, `pointerId` |
| history-hash | `on:history:hash:change` → `hashchange` | `history` | window; `document`, `window` | `oldURL`, `newURL` |
| input | `on:input` → `input` | `input` | element; `document`, `window` | `data`, `inputType`, `target.value` |
| invalid | `on:invalid` → `invalid` | `invalid` | element; `document`, `window` | `target.validity.valid`, `target.id`, `currentTarget.id` |
| key | `on:key:down` → `keydown`<br>`on:key:up` → `keyup` | `key` | element; `document`, `window` | `key`, `code`, `target.id` |
| language | `on:language:change` → `languagechange` | `language` | window; `document`, `window` | `type`, `isTrusted` |
| page-load | `on:page:load` → `load` | `page` | window; `document`, `window` | `target.readyState`, `target.id`, `currentTarget.id` |
| message | `on:message` → `message`<br>`on:message:error` → `messageerror` | `message` | window; `document`, `window` | `data`, `origin`, `target.id` |
| mouse | `on:mouse:down` → `mousedown`<br>`on:mouse:enter` → `mouseenter`<br>`on:mouse:leave` → `mouseleave`<br>`on:mouse:move` → `mousemove`<br>`on:mouse:out` → `mouseout`<br>`on:mouse:over` → `mouseover`<br>`on:mouse:up` → `mouseup` | `mouse` | element; `document`, `window` | `clientX`, `clientY`, `target.id` |
| network | `on:network:offline` → `offline`<br>`on:network:online` → `online` | `network` | window; `document`, `window` | `type`, `isTrusted` |
| page | `on:page:hide` → `pagehide`<br>`on:page:show` → `pageshow` | `page` | window; `document`, `window` | `target.readyState`, `persisted`, `target.id` |
| page-reveal | `on:page:reveal` → `pagereveal` | `page` | window; `document`, `window` | `type`, `isTrusted` |
| page-swap | `on:page:swap` → `pageswap` | `page` | window; `document`, `window` | `activation.navigationType`, `activation.entry.url` |
| pointer-lock | `on:pointer:lock:change` → `pointerlockchange`<br>`on:pointer:lock:error` → `pointerlockerror` | `pointer` | document; `document`, `window` | `currentTarget.pointerLockElement.id`, `type` |
| history | `on:history:pop:state` → `popstate` | `history` | window; `document`, `window` | `hasUAVisualTransition`, `type` |
| ready | `on:ready:state:change` → `readystatechange` | `ready` | document; `document`, `window` | `target.readyState`, `target.id`, `currentTarget.id` |
| rejection | `on:rejection:handled` → `rejectionhandled`<br>`on:rejection:unhandled` → `unhandledrejection` | `rejection` | window; `document`, `window` | `type`, `isTrusted` |
| reset | `on:reset` → `reset` | `reset` | element; `document`, `window` | `target.name`, `target.id`, `currentTarget.id` |
| media-video | `on:media:resize` → `resize` | `media` | element; `document`, `window` | `target.currentTime`, `target.paused`, `target.readyState` |
| viewport | `on:viewport:resize` → `resize` | `viewport` | window; `document`, `window`, `viewport` | `currentTarget.innerWidth`, `target.id`, `currentTarget.id` |
| visual-viewport | `on:viewport:scroll` → `scroll`<br>`on:viewport:scroll:end` → `scrollend` | `viewport` | required; `viewport` | `currentTarget.width`, `target.id`, `currentTarget.id` |
| fonts | `on:fonts:loading` → `loading`<br>`on:fonts:loading:done` → `loadingdone`<br>`on:fonts:loading:error` → `loadingerror` | `fonts` | required; `fonts` | `currentTarget.status`, `target.id`, `currentTarget.id` |
| orientation | `on:orientation:change` → `change` | `orientation` | required; `orientation` | `currentTarget.angle`, `currentTarget.type`, `target.id` |
| text-tracks | `on:text:track:change` → `change`<br>`on:text:track:add` → `addtrack`<br>`on:text:track:remove` → `removetrack` | `textTracks` | required; `textTracks` | `currentTarget.length`, `target.id`, `currentTarget.id` |
| visibility | `on:page:resume` → `resume`<br>`on:visibility:change` → `visibilitychange`<br>`on:page:freeze` → `freeze` | `visibility` | document; `document`, `window` | `target.readyState`, `target.id`, `currentTarget.id` |
| scroll | `on:scroll` → `scroll`<br>`on:scroll:end` → `scrollend` | `scroll` | element; `document`, `window` | `currentTarget.innerWidth`, `target.id`, `currentTarget.id` |
| security | `on:security:policy:violation` → `securitypolicyviolation` | `security` | element; `document`, `window` | `blockedURI`, `violatedDirective`, `statusCode` |
| selection-control | `on:selection:control:select` → `select`<br>`on:selection:control:change` → `selectionchange` | `selection` | element; `document`, `window` | `target.selectionStart`, `target.selectionEnd`, `target.id` |
| selection-document | `on:selection:document:change` → `selectionchange` | `selection` | document; `document`, `window` | `target.readyState`, `target.selection.rangeCount` |
| selection-start | `on:selection:start` → `selectstart` | `selection` | element; `document`, `window` | `target.id`, `currentTarget.id` |
| slot | `on:slot:change` → `slotchange` | `slot` | element; `document`, `window` | `target.id`, `currentTarget.id` |
| storage | `on:storage` → `storage` | `storage` | window; `document`, `window` | `key`, `url`, `oldValue` |
| submit | `on:submit` → `submit` | `submit` | element; `document`, `window` | `target.name`, `submitter.id` |
| touch | `on:touch:cancel` → `touchcancel`<br>`on:touch:end` → `touchend`<br>`on:touch:move` → `touchmove`<br>`on:touch:start` → `touchstart` | `touch` | element; `document`, `window` | `touches.length`, `target.id`, `currentTarget.id` |
| transition | `on:transition:cancel` → `transitioncancel`<br>`on:transition:end` → `transitionend`<br>`on:transition:run` → `transitionrun`<br>`on:transition:start` → `transitionstart` | `transition` | element; `document`, `window` | `propertyName`, `elapsedTime`, `pseudoElement` |
| wheel | `on:wheel` → `wheel` | `wheel` | element; `document`, `window` | `clientX`, `clientY`, `deltaY` |
| install | `on:app:installed` → `appinstalled` | `install` | window; `document`, `window` | `type`, `isTrusted` |
| command | `on:command` → `command` | `command` | element; `document`, `window` | `command`, `target.id`, `currentTarget.id` |
| content-visibility | `on:visibility:content:auto:change` → `contentvisibilityautostatechange` | `visibility` | element; `document`, `window` | `skipped`, `target.id`, `currentTarget.id` |
| scroll-snap | `on:scroll:snap:change` → `scrollsnapchange`<br>`on:scroll:snap:changing` → `scrollsnapchanging` | `scroll` | element; `document`, `window` | `snapTargetBlock.id`, `snapTargetInline.id` |
| webgl | `on:webgl:context:lost` → `webglcontextlost`<br>`on:webgl:context:restored` → `webglcontextrestored`<br>`on:webgl:context:creation:error` → `webglcontextcreationerror` | `webgl` | element; `document`, `window` | `statusMessage`, `target.width`, `target.id` |
| file-cancel | `on:cancel:file` → `cancel` | `cancel` | element; `document`, `window` | `target.value`, `target.checked`, `target.name` |
| cookie-store | `on:cookie:change` → `change` | `cookie-store` | required; `cookieStore` | `changed.length`, `deleted.length` |
| media-devices | `on:media:device:change` → `devicechange` | `media-devices` | required; `mediaDevices` | `type`, `isTrusted` |
| performance | `on:performance:resource:timing:full` → `resourcetimingbufferfull` | `performance` | required; `performance` | `currentTarget.timeOrigin`, `type` |
| service-worker-container | `on:service:worker:controller:change` → `controllerchange` | `serviceWorker` | required; `serviceWorker` | `type`, `isTrusted` |
| service-worker-message | `on:service:worker:message` → `message`<br>`on:service:worker:message:error` → `messageerror` | `serviceWorker` | required; `serviceWorker` | `data`, `origin` |
| speech-synthesis | `on:speech:voices:change` → `voiceschanged` | `speech` | required; `speechSynthesis` | `currentTarget.speaking`, `currentTarget.pending`, `currentTarget.paused` |
| remote-playback | `on:media:remote:connect` → `connect`<br>`on:media:remote:connecting` → `connecting`<br>`on:media:remote:disconnect` → `disconnect` | `media` | required; `remotePlayback` | `currentTarget.state`, `type` |
| shadow-slot | `on:shadow:slot:change` → `slotchange` | `slot` | required; `shadowRoot` | `target.id`, `type` |
| navigation | `on:navigation:entry:change` → `currententrychange`<br>`on:navigation:success` → `navigatesuccess` | `navigation` | required; `navigation` | `currentTarget.canGoBack`, `currentTarget.canGoForward` |
| audio-tracks | `on:audio:track:change` → `change`<br>`on:audio:track:add` → `addtrack`<br>`on:audio:track:remove` → `removetrack` | `audioTracks` | required; `audioTracks` | `currentTarget.length`, `target.id`, `currentTarget.id` |
| video-tracks | `on:video:track:change` → `change`<br>`on:video:track:add` → `addtrack`<br>`on:video:track:remove` → `removetrack` | `videoTracks` | required; `videoTracks` | `currentTarget.length`, `target.id`, `currentTarget.id` |
| navigation-start | `on:navigation:start` → `navigate` | `navigation` | required; `navigation` | `navigationType`, `destination.url`, `destination.sameDocument` |
| navigation-error | `on:navigation:error` → `navigateerror` | `navigation` | required; `navigation` | `message`, `filename`, `currentTarget.canGoBack` |

`on:viewport:resize` is special: the default / `window` profile reads `^{viewport.currentTarget.innerWidth}` from Window; with `viewport`, it uses VisualViewport and reads `^{viewport.currentTarget.width}`. The two `on:viewport:scroll…` selectors require `viewport`. Distinct families can share a native name, such as `error`, `change`, or `selectionchange`; their origin and extraction profiles differ.

An application-defined Event uses `on="deck:ready"` and root `event`, for example `^{event.detail.id}`. The name is nonempty and exact, and platform-reserved names are rejected. CustomEvent detail and MessageEvent data must meet HSON Data admission; a plain Event cannot provide CustomEvent detail.

## Placements and controls

The complete set of authored bare placement flags is: `document`, `window`, `viewport`, `fonts`, `orientation`, `textTracks`, `cookieStore`, `mediaDevices`, `performance`, `serviceWorker`, `speechSynthesis`, `remotePlayback`, `shadowRoot`, `navigation`, `audioTracks`, and `videoTracks`. Their receivers and matching selectors are listed in the [placement table](hson-declarative.md#73-ownership-is-not-event-origin). Related targets must exist when installed; track lists and remote playback require a media subject, and `shadowRoot` requires an open shadow root. Availability can vary by engine, security context, permission and state.

| Authored control | Meaning |
| --- | --- |
| `capture` | Register for native capture phase. |
| `passive`, `active` | Set native passive option true or false. They are mutually exclusive; omission leaves the native default. |
| `once` | Consume at this ordered occurrence step. Its position relative to conditions and timing matters. |
| `preventDefault` | Attempt cancellation synchronously when reached; a passive listener or noncancelable Event cannot cancel. |
| `stopProp`, `stopImmediateProp` | Stop propagation or stop immediate propagation synchronously when reached. |
| `when={reference IS literal}` | Short-circuit unless the qualified scalar equals the literal. Conditions and controls run in source order. |
| `debounce="ms"`, `throttle="ms"` | One timing attribute; positive integer milliseconds up to 2,147,483,647. Debounce selects the latest capture after quiet; throttle takes a leading capture and suppresses arrivals during its interval. |

Place conditions, captures and native controls before timing; only `once` and the Action may follow it. Timed Actions receive captured Data, without the native Event. Releasing or replacing a registration cancels its pending work. See [controls](hson-declarative.md#74-native-controls-and-lifetime) and [timing](hson-declarative.md#75-timing-attributes).

## Native read operations

These are the complete authored **call operations**; native property and structured path reads are separate and finite. Each call has exactly one double-quoted literal string, using JSON escapes, and occupies a whole operand. No dynamic argument, extra argument, chaining or arbitrary method call is admitted. Source: [operation grammar](../src/internal/event-operation-source.ts) and [operation plans](../src/internal/event-argument-plan.ts).

| Operation | Applicable selectors / roots | Result and constraints |
| --- | --- | --- |
| `^{formdata:get("name")}` | `on:formdata` / `formdata` | First text entry, or native `null` when absent; a File cannot be projected as a whole Data result. |
| `^{formdata:getAll("name")}` | `on:formdata` / `formdata` | Ordered text array; whole-result File entries fail Data projection. |
| `^{formdata:has("name")}` | `on:formdata` / `formdata` | Boolean. |
| `^{key:getModifierState("CapsLock")}` | Roots `key`, `mouse`, `pointer`, `click`, `context` (context menu), `wheel`, `drag` | Boolean native modifier state. The literal is at most 256 characters. |
| `^{drag:getData("text/plain")}` | `on:drag:start`, `on:drag:drop` / `drag` | Readable native transfer text during dragstart or drop. |
| `^{clipboard:getData("text/plain")}` | `on:clipboard:paste` / `clipboard` | Readable native transfer text during paste. |
| `^{input:getData("text/html")}` | `on:input:before` / `input` | Readable native transfer text for paste, drop, replacement-text or yank input types. |

Transfer formats are lowercase MIME-type literals, at most 256 characters, matching the implementation's bounded syntax. Missing transfer data or format fails a required read; an available format can return `""`. FormData field names may be empty and include punctuation. FormData `get`/`getAll` additionally support **File metadata result paths** `name`, `type`, `size`, `lastModified`, for example `^{formdata:get("upload").name?}` or `^{formdata:getAll("upload").0.size}`. `?` can omit a missing qualified entry; a present text value cannot stand in for a File. These operations read the existing browser-supplied FormData and do not construct one. See [native submission and extraction](hson-declarative.md#7-events-as-occurrence-driven-declarations).

Native paths include qualified scalars, selected structured collections and admitted Data, such as `^{touch.touches.0.clientX}`, `^{event.detail.id}` and `^{navigation.destination.url}` where the corresponding profile supports them. Some structured paths internally call native readers such as `Event.composedPath()`, `InputEvent.getTargetRanges()`, `PointerEvent.getCoalescedEvents()` / `getPredictedEvents()`, and Document selection and TimeRanges readers; author the supported paths rather than those method calls. Indexed members and optional `?` are qualified, not arbitrary native object access. Native aliases can expose approved relationships during the synchronous occurrence; an optional absent relationship can be omitted, while an incompatible present receiver fails. Structured, modifier, transfer, alias, native-placement and predicate features may require their matching receiving capabilities; `alias` also requires `structured`. See [structured reads](../src/internal/native-event-structured.ts) and [capabilities](../src/internal/event-extraction-capability.ts).

## LiveTree `ListenerBuilder`

`tree.listen` provides a fluent builder. Configuration is consumed by the next registration and then reset; `ListenerSub.off(): void` removes the registration idempotently. `document`, `window`, and `element` below are **properties**, so use `.document.capture().onClick(fn)`. The default missing-target policy is `"warn"`; `strict()` also selects `"warn"` when no argument is supplied. `until` supplies an AbortSignal for the next registration. `event(source)` uses an authored declaration and may combine with `until`, but rejects other pending fluent options. The callback conveniences register the native event indicated by their names. See [implementation](../src/api/livetree/managers/listener-builder.ts) and [callback documentation](livetree/api-livetree.md#native-callback-builders).

```ts
// Inherited NativeListenerOptions<ListenerBuilder>:
document: ListenerBuilder; // choose owning Document
window: ListenerBuilder;   // choose owning Window
element: ListenerBuilder;  // choose bound element
once(): ListenerBuilder;   // native once option
passive(): ListenerBuilder; // native passive option
capture(): ListenerBuilder; // native capture option
toWindow(): ListenerBuilder;   // choose Window
toDocument(): ListenerBuilder; // choose Document
strict(policy?: MissingPolicy): ListenerBuilder; // missing target: "ignore" | "warn" | "throw"
preventDefault(): ListenerBuilder; // cancel native default
stopProp(): ListenerBuilder; // stop propagation
stopImmediateProp(): ListenerBuilder; // stop immediate propagation
stopAll(): ListenerBuilder; // enable all three controls
clearStops(): ListenerBuilder; // clear all three controls
```

These are the remaining exact public signatures. `ElemMap = HTMLElementEventMap`; `on` uses the event map for callback typing. The named convenience functions attach their corresponding native event; custom variants attach the supplied event name.

```ts
  on<K extends keyof ElemMap>(type: K, handler: (ev: ElemMap[K]) => void): ListenerSub;
  until(signal: AbortSignal): ListenerBuilder;
  borrow<K extends BorrowedNativeInterface>(interfaceName: K, instance: NoInfer<BorrowedNativeTarget<K>>): BorrowedListenerBuilder<K>;
  event(source: string): ListenerSub;
  // Form / input
  onInput(fn: (ev: Event) => void): ListenerSub;
  onChange(fn: (ev: Event) => void): ListenerSub;
  onSubmit(fn: (ev: SubmitEvent) => void): ListenerSub;
  // Mouse
  onClick(fn: (ev: MouseEvent) => void): ListenerSub;
  onDblClick(fn: (ev: MouseEvent) => void): ListenerSub;
  onContextMenu(fn: (ev: MouseEvent) => void): ListenerSub;
  onMouseMove(fn: (ev: MouseEvent) => void): ListenerSub;
  onMouseDown(fn: (ev: MouseEvent) => void): ListenerSub;
  onMouseUp(fn: (ev: MouseEvent) => void): ListenerSub;
  onMouseEnter(fn: (ev: MouseEvent) => void): ListenerSub;
  onMouseLeave(fn: (ev: MouseEvent) => void): ListenerSub;
  // Pointer (preferred modern input)
  onPointerDown(fn: (ev: PointerEvent) => void): ListenerSub;
  onPointerMove(fn: (ev: PointerEvent) => void): ListenerSub;
  onPointerUp(fn: (ev: PointerEvent) => void): ListenerSub;
  onPointerEnter(fn: (ev: PointerEvent) => void): ListenerSub;
  onPointerLeave(fn: (ev: PointerEvent) => void): ListenerSub;
  onPointerCancel(fn: (ev: PointerEvent) => void): ListenerSub;
  // Touch (optional; pointer events often cover it, but nice to have)
  onTouchStart(fn: (ev: TouchEvent) => void): ListenerSub;
  onTouchMove(fn: (ev: TouchEvent) => void): ListenerSub;
  onTouchEnd(fn: (ev: TouchEvent) => void): ListenerSub;
  onTouchCancel(fn: (ev: TouchEvent) => void): ListenerSub;
  // Wheel / scroll
  onWheel(fn: (ev: WheelEvent) => void): ListenerSub;
  onScroll(fn: (ev: Event) => void): ListenerSub;
  // Keyboard
  onKeyDown(fn: (ev: KeyboardEvent) => void): ListenerSub;
  onKeyUp(fn: (ev: KeyboardEvent) => void): ListenerSub;
  // Focus
  onFocus(fn: (ev: FocusEvent) => void): ListenerSub;
  onBlur(fn: (ev: FocusEvent) => void): ListenerSub;
  onFocusIn(fn: (ev: FocusEvent) => void): ListenerSub;
  onFocusOut(fn: (ev: FocusEvent) => void): ListenerSub;
  // Drag & drop (very commonly needed unexpectedly)
  onDragStart(fn: (ev: DragEvent) => void): ListenerSub;
  onDragOver(fn: (ev: DragEvent) => void): ListenerSub;
  onDrop(fn: (ev: DragEvent) => void): ListenerSub;
  onDragEnd(fn: (ev: DragEvent) => void): ListenerSub;
  // CSS animation lifecycle
  onAnimationStart(fn: (ev: AnimationEvent) => void): ListenerSub;
  onAnimationIteration(fn: (ev: AnimationEvent) => void): ListenerSub;
  onAnimationEnd(fn: (ev: AnimationEvent) => void): ListenerSub;
  onAnimationCancel(fn: (ev: AnimationEvent) => void): ListenerSub;
  // CSS transition lifecycle (pairs well with animation; comes up a lot)
  onTransitionStart(fn: (ev: TransitionEvent) => void): ListenerSub;
  onTransitionEnd(fn: (ev: TransitionEvent) => void): ListenerSub;
  onTransitionCancel(fn: (ev: TransitionEvent) => void): ListenerSub;
  onTransitionRun(fn: (ev: TransitionEvent) => void): ListenerSub;
  // Clipboard (surprisingly common in apps)
  onCopy(fn: (ev: ClipboardEvent) => void): ListenerSub;
  onCut(fn: (ev: ClipboardEvent) => void): ListenerSub;
  onPaste(fn: (ev: ClipboardEvent) => void): ListenerSub;
  // Custom events / escape hatches
  onCustom<E extends Event = Event>(type: string, handler: (ev: E) => void): ListenerSub;
  onCustomDetail<D>(type: string, handler: (ev: CustomEvent<D>) => void): ListenerSub;
```

`borrow` returns `BorrowedListenerBuilder<K>` for an exact application-owned instance. Its public methods are `until(signal: AbortSignal): BorrowedListenerBuilder<K>` and `on<E extends keyof BorrowedNativeEvents[K] & string>(type: E, handler: (event: BorrowedNativeEvents[K][E]) => void): ListenerSub`. It uses the case-sensitive supported interface and its declared event names; see [borrowed interfaces](hson-native-events.md#borrowed-interfaces). Browser APIs remain responsible for creating and owning those resources.

## Reconciliation with EV closure

EV closure was recorded at `53fae3cb` (the record was later removed from the working tree; retrieve it with `git show 53fae3cb:project-records/EV-final/REPORT.md`). Its production repair is `ee380a63`. The current selector vocabulary, native profiles, structured reads, placement admission, authored parser, operation grammar, public listener types and builder implementation are byte-identical to closure; the catalogue still has 179 selectors. EV's final repair qualified Safari page coordinates and Firefox motion components, corrected `onInput` to `Event`, and aligned placement completion and FormData diagnostics. Those fixes are present.

Subsequent integrated work changed the **surrounding authoring and lifecycle contract**, not this selector/operation catalogue: governed Action identifiers replaced older colon-containing keys; reviewed hosted executable releases can link authorized local outcomes; and maintained/hosted compositions can retain or renew Event bindings under expanded correspondence and authority rules. See [current declarations](hson-declarative.md#7-events-as-occurrence-driven-declarations), [hosted Part execution](hson-declarative.md#64-reviewed-hosted-part-execution), and commits `470ed7a2`, `137b36c0`, and `32bdb8f8`. This comparison does not claim every Event-adjacent file is unchanged.
