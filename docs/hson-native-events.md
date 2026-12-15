# Native Events

Use an [authored selector](hson-declarative.md#72-native-environments) for a portable Event and its qualified Data reads. The bare placement flags select a native relationship of the realized subject. An [executable listener](livetree/api-livetree.md#native-callback-builders) can observe an exact application-owned target through `borrow(interfaceName, instance)`. Both surfaces keep browser dispatch and HSON subscription ownership.

## Authored placement and extraction

The [placement table](hson-declarative.md#73-ownership-is-not-event-origin) covers existing element, Document and Window registrations and each named deterministic target. Related placements require a native receiver at installation. A continuing subscription keeps its registration only while its descriptor, subject and exact receiver continue. Browser retargeting and dispatch phase govern each Event and its composed path. Only an element's open shadow root is discoverable through authored placement. Application code that already holds a closed ShadowRoot can use it as an exact borrowed target.

Event Data follows qualified paths, with native occurrence aliases scoped to synchronous evaluation. Font loading can expose length and indexed FontFace metadata. Text, audio and video track Events can expose track fields and eligible list entries. Window values can be observed through an available UIEvent view. CookieStore change can project the sizes of the changed and deleted sets. Service worker messages can project explicitly selected canonical Data under the existing Event egress rules. Navigation start can project type, navigation flags and destination scalars. PageSwap can project activation type and history entry URL, index and same-document state where available. A cross-origin navigation can yield a null activation. Safari 18.6 can supply the activation on an Event with a Document target even when the global history-entry interface is unavailable. [HTML navigation and PageSwap](https://html.spec.whatwg.org/multipage/nav-history-apis.html#the-pageswapevent-interface)

AudioTrackList, VideoTrackList, RemotePlayback, CookieStore and Navigation vary by engine and browser version. MediaDevices, CookieStore and service workers can also depend on context and policy. Permission, autoplay, user activation, native dispatch support and callback timing follow the browser.

Mouse page coordinates can use the platform's `UIEvent` getters after qualifying the occurrence as a `MouseEvent`. Motion-event components use qualified native accessors. When Firefox does not expose the component constructor, the named native accessor is resolved on the component supplied by the branded motion getter. Device permission and the availability of motion data depend on the browser.

LiveTree and maintained Documents realize HTML and SVG subjects. A MathML element cannot be grafted as a direct subject. An HTML ancestor can observe a bubbling occurrence from native MathML in application-owned DOM. Application code that already owns a MathML node can use its platform listener API.

The editor completes authored placement flags, selectors and approved references from the browser-independent catalogue. A supported completion describes a valid HSON declaration. Availability is determined on the actual native receiver when HSON installs it. Related placement in a selective receiver requires `native-placement`. Structured and alias projections use their corresponding capabilities.

## Borrowed interfaces

Use the case-sensitive interface name, the native instance, and the exact event name. Available callback typings follow the browser declarations installed in the TypeScript consumer. The registration delivers the native Event to executable code.

| Family | Interface names |
| --- | --- |
| Lifetime, CSS and environment | `AbortSignal`, `Animation`, `FontFaceSet`, `MediaQueryList`, `Performance`, `PermissionStatus`, `ScreenOrientation`, `ShadowRoot`, `VisualViewport`, `WakeLockSentinel` |
| Communication and requests | `BroadcastChannel`, `EventSource`, `FileReader`, `MessagePort`, `WebSocket`, `Worker`, `SharedWorker`, `XMLHttpRequest`, `XMLHttpRequestUpload` |
| Service workers and storage | `CookieStore`, `IDBDatabase`, `IDBOpenDBRequest`, `IDBRequest`, `IDBTransaction`, `ServiceWorker`, `ServiceWorkerContainer`, `ServiceWorkerRegistration` |
| Audio, speech and MIDI | `AudioScheduledSourceNode`, `AudioWorkletNode`, `BaseAudioContext`, `OfflineAudioContext`, `ScriptProcessorNode`, `SpeechSynthesis`, `SpeechSynthesisUtterance`, `MIDIAccess`, `MIDIInput`, `MIDIPort` |
| Media and codecs | `AudioDecoder`, `AudioEncoder`, `AudioTrackList`, `MediaDevices`, `MediaKeySession`, `MediaRecorder`, `MediaSource`, `MediaStream`, `MediaStreamTrack`, `OffscreenCanvas`, `PictureInPictureWindow`, `RemotePlayback`, `SourceBuffer`, `SourceBufferList`, `TextTrack`, `TextTrackCue`, `TextTrackList`, `VideoDecoder`, `VideoEncoder`, `VideoTrackList` |
| Navigation and application UI | `Navigation`, `NavigationHistoryEntry`, `Notification`, `PaymentRequest`, `PaymentResponse` |
| WebRTC | `RTCDTMFSender`, `RTCDataChannel`, `RTCDtlsTransport`, `RTCIceTransport`, `RTCPeerConnection`, `RTCSctpTransport` |

Where a native instance is available, it belongs to the application. For example, a worker, codec, payment request, database request or media stream continues to follow its own startup, transfer, security and shutdown rules. A portable Action argument carries explicitly selected Data. Executable handlers can use the Event's buffers, ports, sources, promises, transactions and platform handles under their browser contracts.

## Executable capabilities and design boundaries

Callbacks from observers, animation/video frame scheduling, geolocation and RemotePlayback availability use their individual registration and cancellation APIs. WebCodecs output and error callbacks, canvas and audio worklets, Promise settlement, Streams, and asynchronous clipboard and File reads stay with the producer. Navigation interception and view-transition promises, payment updates, connection negotiation, and privileged resource acquisition require executable authority. Deprecated handler aliases use the platform or existing executable custom callback surfaces.

A portable identifier for application-owned resources, optional authored placement with automatic requalification, a wire representation for native handles, and explicit transfer of acquisition or operation authority would each require a separate contract. Existing callbacks can consume the native object synchronously and construct ordinary Data for later use.
