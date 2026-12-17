import { add_interaction, replace_interaction, remove_interaction, type BrowserInteractionDescriptor, type HsonDataValue, type HsonSchema, type InteractionActionDispatcher, type InteractionDescriptor, type LocusInteractionDescriptor } from "hson-live";
import { hsonLiveMap, type LiveMap, type LiveMapStagedWriter } from "hson-live/livemap";
import type { Locus, LocusActionContext } from "hson-live/locus";
import type { Echo, EchoLocalDocumentLibrary, EchoProjectedDocumentLibrary } from "hson-live/echo";
import type { ListenerSub } from "hson-live/livetree";

declare const descriptor: InteractionDescriptor;
declare const map: LiveMap;
declare const locus: Locus;
declare const endpoint: Echo;
declare const replica: Echo<LiveMap>;
declare const action: LocusActionContext;
declare const writer: LiveMapStagedWriter<LiveMap, void>;
declare const listener: InteractionDescriptor["listener"];

const intent = { id: "no-input", subject: { library: "page", path: [0] }, key: "panel-reset", listener };
const browser: BrowserInteractionDescriptor = { ...intent, kind: "browser" };
const host: LocusInteractionDescriptor = { ...intent, kind: "locus" };
add_interaction(map, browser);
add_interaction(map, host);
add_interaction(map, { ...browser, args: undefined });
add_interaction(map, { ...host, payload: null });
// @ts-expect-error A browser Descriptor cannot supply a hosted payload.
add_interaction(map, { ...browser, payload: null });
// @ts-expect-error A locus Descriptor cannot supply browser args.
add_interaction(map, { ...host, args: null });
const dispatch: InteractionActionDispatcher = async (_key, payload) => { payload satisfies HsonDataValue | undefined; };
void dispatch("panel-reset");

for (const helper of [add_interaction, replace_interaction]) {
  helper(map, descriptor);
  helper(writer, descriptor);
  helper(action.stage, descriptor);
  map.batch(draft => helper(draft, descriptor));
  locus.stage(draft => helper(draft, descriptor));
  // @ts-expect-error Arbitrary objects have no supported mutation capability.
  helper({}, descriptor);
  // @ts-expect-error Public Locus facades are not stage writers.
  helper(locus, descriptor);
  // @ts-expect-error Endpoint Echo has no direct mutation capability.
  helper(endpoint, descriptor);
  // @ts-expect-error Replica Echo does not expose its subordinate map.
  helper(replica, descriptor);
}
remove_interaction(map, "id");
remove_interaction(writer, "id");
remove_interaction(action.stage, "id");
map.batch(draft => remove_interaction(draft, "id"));
locus.stage(draft => remove_interaction(draft, "id"));
// @ts-expect-error Arbitrary objects are unsupported.
remove_interaction({}, "id");
// @ts-expect-error A Locus facade is unsupported.
remove_interaction(locus, "id");
// @ts-expect-error An endpoint Echo facade is unsupported.
remove_interaction(endpoint, "id");
// @ts-expect-error A replica Echo facade is unsupported.
remove_interaction(replica, "id");

// Retain specialized inventories, not just broad declared capabilities.
const concrete = hsonLiveMap.create({ page: { document: "<main/>" }, state: { json: { count: 0 } } });
// @ts-expect-error Direct Events belong to Document Libraries.
hsonLiveMap.create({ state: { json: {}, events: { click: "<hson:event on:click {local:run()}>" } } });
// @ts-expect-error Named Document Event definitions are authored strings.
hsonLiveMap.create({ page: { document: "<main/>", events: { click: 3 } } });
const governed = hsonLiveMap.locus.create({ page: { document: "<main/>" } });
add_interaction(concrete, descriptor);
concrete.batch(draft => { add_interaction(draft, descriptor); replace_interaction(draft, descriptor); remove_interaction(draft, "id"); });
governed.stage(draft => { add_interaction(draft, descriptor); replace_interaction(draft, descriptor); remove_interaction(draft, "id"); });
// @ts-expect-error Specialized Locus facades are also unsupported.
add_interaction(governed, descriptor);

declare const localDocument: EchoLocalDocumentLibrary;
declare const projectedDocument: EchoProjectedDocumentLibrary;
const pathElement = concrete.doc.must("page").at([1, 0]).asElement()!;
const pathId: string = pathElement.listen.local.onClick("panel-toggle", -0);
const quadId: string = concrete.doc.must("page").q("panel")!.listen.host.onClick("deck-advance", null);
const governedPathId: Promise<string> = governed.doc.must("page").at([1, 0]).asElement()!.listen.host.onClick("deck-advance", {});
const governedQuadId: Promise<string> = governed.doc.must("page").q("panel")!.listen.local.onClick("panel-toggle", []);
const localPathId: string = localDocument.at([1, 0]).asElement()!.listen.local.onClick("panel-toggle", true);
const localQuadId: string = localDocument.q("panel")!.listen.host.onClick("deck-advance", null);
void [pathId, quadId, governedPathId, governedQuadId, localPathId, localQuadId];
pathElement.listen.local.onClick("panel-toggle") satisfies string;
governed.doc.must("page").q("panel")!.listen.host.onClick("deck-advance") satisfies Promise<string>;
localDocument.q("panel")!.listen.host.onClick("deck-advance") satisfies string;
// @ts-expect-error Canonical authoring returns the Descriptor ID.
pathId.off();
// @ts-expect-error Path locations have no QUAD scope lookup.
pathElement.q("panel");
// @ts-expect-error A text refinement exposes no element listener.
concrete.doc.must("page").at([1, 0]).asText()!.listen;
// @ts-expect-error An Echo-local text refinement exposes no element listener.
localDocument.at([1, 0]).asText()!.listen;
// @ts-expect-error A Locus text refinement exposes no element listener.
governed.doc.must("page").at([1, 0]).asText()!.listen;
const native = (event: MouseEvent) => { void event.clientX; };
const pathSub: ListenerSub = pathElement.listen.onClick(native);
const quadSub: ListenerSub = concrete.doc.must("page").q("panel")!.listen.once().onClick(native);
const localSub: ListenerSub = localDocument.at([1, 0]).asElement()!.listen.onClick(native);
const projectedElement = projectedDocument.at([1, 0]).asElement()!;
const projectedQuad = projectedDocument.q("panel")!;
const projectedSub: ListenerSub = projectedElement.listen.document.capture().onClick(native);
const projectedQuadSub: ListenerSub = projectedQuad.at([0]).listen.onClick(event => { event satisfies MouseEvent; });
for (const sub of [pathSub, quadSub, localSub, projectedSub, projectedQuadSub]) sub.off();
// @ts-expect-error Native click expects the LiveTree mouse callback signature.
pathElement.listen.onClick((event: KeyboardEvent) => {});
// @ts-expect-error Native click expects a callback.
pathElement.listen.onClick("panel-toggle");
// @ts-expect-error A projected element has no local Descriptor write surface.
projectedElement.listen.local;
// @ts-expect-error A projected QUAD has no host Descriptor write surface.
projectedQuad.listen.host;
// @ts-expect-error A projected QUAD stays read-only.
projectedQuad.attrs.set("title", "blocked");
// @ts-expect-error A projected text refinement exposes no native listener.
projectedDocument.at([1, 0]).asText()!.listen;
// @ts-expect-error Action-context element reads have no write authority.
action.doc.must("page").at([1, 0]).asElement()!.listen;
// @ts-expect-error Action-context QUADs stay read-only.
action.doc.must("page").q("panel")!.listen;
// @ts-expect-error A staged writer has no selected listener authoring.
writer.doc.must("page").at([1, 0]).asElement().listen;

type PageGraph = Readonly<{
  $_tag: "_hson_root";
  $_content: readonly [Readonly<{ $_tag: "main"; $_content: readonly [] }>];
}>;
declare const pageSchema: HsonSchema<PageGraph, "document">;
declare const preciseEcho: EchoLocalDocumentLibrary<PageGraph, typeof pageSchema>;
const preciseDefinition = { page: { document: "<main/>", schema: pageSchema } };
const preciseStandalone = hsonLiveMap.create(preciseDefinition).doc.must("page").at([]);
const preciseLocus = hsonLiveMap.locus.create(preciseDefinition).doc.must("page").at([]);
const preciseLocal = preciseEcho.at([]);

preciseStandalone.listen.local.onClick("toggle", null) satisfies string;
preciseLocus.listen.host.onClick("advance", null) satisfies Promise<string>;
preciseLocal.listen.local.onClick("toggle", null) satisfies string;
preciseStandalone.asElement()!.listen.local.onClick("toggle", null) satisfies string;
preciseLocus.asElement()!.listen.host.onClick("advance", null) satisfies Promise<string>;
preciseLocal.asElement()!.listen.local.onClick("toggle", null) satisfies string;
// @ts-expect-error A text refinement of an element coordinate exposes no listener.
preciseStandalone.asText()!.listen;
// @ts-expect-error A precise Locus text refinement exposes no listener.
preciseLocus.asText()!.listen;
// @ts-expect-error A precise Echo-local text refinement exposes no listener.
preciseLocal.asText()!.listen;
// @ts-expect-error A presence check preserves the text refinement.
preciseStandalone.asText()!.present()!.listen;
// @ts-expect-error A presence check preserves the text refinement.
preciseLocus.asText()!.present()!.listen;
// @ts-expect-error A presence check preserves the text refinement.
preciseLocal.asText()!.present()!.listen;

const eventSource = "<hson:event on:key:down str:argument_pressed=^{key.key} {local:KEY(<'pressed' ^{argument_pressed}>)}>";
concrete.doc.must("page").listen.event(eventSource) satisfies string;
pathElement.listen.event(eventSource) satisfies string;
governed.doc.must("page").listen.event(eventSource) satisfies Promise<string>;
governed.doc.must("page").at([1, 0]).asElement()!.listen.event(eventSource) satisfies Promise<string>;
localDocument.listen.event(eventSource) satisfies string;
localDocument.at([1, 0]).asElement()!.listen.event(eventSource) satisfies string;
for (const nativeListener of [concrete.doc.must("page").listen, localDocument.listen, projectedDocument.listen, pathElement.listen]) {
  nativeListener.on("keydown", event => { event satisfies KeyboardEvent; }).off();
  nativeListener.onCustom<KeyboardEvent>("custom", event => { event.key satisfies string; }).off();
  nativeListener.onCustomDetail<{ value: number }>("custom-detail", event => { event.detail.value satisfies number; }).off();
  nativeListener.window.capture().once().onPointerDown(event => { event satisfies PointerEvent; }).off();
  nativeListener.onKeyDown(event => { event.key satisfies string; }).off();
  nativeListener.onAnimationEnd(event => { event.animationName satisfies string; }).off();
  nativeListener.onPaste(event => { event satisfies ClipboardEvent; }).off();
}
// @ts-expect-error Document Library subjects cannot select native element placement.
concrete.doc.must("page").listen.element;
// @ts-expect-error Projected Library listening confers no canonical write authority.
projectedDocument.listen.event(eventSource);
// @ts-expect-error Projected element listening confers no canonical write authority.
projectedElement.listen.event(eventSource);
// @ts-expect-error Read handles have no runtime listener capability.
action.doc.must("page").listen;
// @ts-expect-error Staged Library handles have no runtime listener capability.
writer.doc.must("page").listen;
map.actions.define("subject", ctx => {
  if (ctx.subjectKind === "document") ctx.subject.listen.event(eventSource) satisfies string;
  else ctx.subject?.dom.el();
});
