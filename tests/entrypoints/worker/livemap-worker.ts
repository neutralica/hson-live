import "../public/parts-collection.js";
import { ANY_DATA, ANY_DOCUMENT, Hson } from "hson-live/hson";
import {
  hsonLiveMap,
  LiveMapDocumentIdentityProvenanceError,
  LiveMapProjectedIdentityError,
  LiveMapProjectedMutationError,
  type LiveMapSnapshot,
  type LiveMapDocumentQuadLocation,
  type LiveMapDocumentIdentityProvenanceErrorCode,
  type LiveMapDocumentInstallFailureCode,
  type LocalBehaviorResult,
  type LiveMapProjectedIdentityErrorCode,
  type LiveMapProjectedMutationErrorCode,
} from "hson-live/livemap";

const map = hsonLiveMap.create({
  state: {
    json: { ready: true, items: [1, 2] },
    schema: Hson.schema`<hson:schema:data <root <'ready' <boolean> 'items' <array <number>>>>>`,
  },
});
const pointerParts = hsonLiveMap.create({
  controls: { parts: { handle: { document: Hson.document`<button hson:part event:press event:release/>`,
    events: { press: "<hson:event on:pointer:down num:argument_x=^{pointer.clientX} {local:move(<'x' ^{argument_x}>)}>",
      release: "<hson:event on:key:up str:argument_code=^{key.code} data:argument_shift=^{key.shiftKey} {local:move(<'code' ^{argument_code} 'shift' ^{argument_shift}>)}>" } } } },
  page: { document: Hson.document`<hson-part lib:at=controls/handle/>` },
});
pointerParts.actions.define("move", (_ctx, args) => args, { args: { required: true } });
const state = map.data.must("state");
// @ts-expect-error Data Libraries do not expose document QUAD access.
state.q("member");
const quadDocument = hsonLiveMap.create({ page: { document: Hson.document`<main @:main/>` } }).doc.must("page");
quadDocument.listen.event("<hson:event on:key:down str:argument_pressed=^{key.key} {local:SHORTCUT(<'pressed' ^{argument_pressed}>)}>") satisfies string;
quadDocument.listen.on("keydown", event => { event satisfies unknown; }).off();
quadDocument.listen.window.onKeyDown(event => { event satisfies unknown; }).off();
quadDocument.listen.onCustomDetail<{ value: number }>("custom", event => { event.detail.value satisfies number; }).off();
const quad: LiveMapDocumentQuadLocation<"page"> | undefined = quadDocument.q("unknown");
if (quad !== undefined) {
  const active: boolean = quad.active;
  const child: LiveMapDocumentQuadLocation<"page"> | undefined = quad.q("child");
  child?.q("nested")?.at([0]).snap();
  quad.at([0]).q("child");
  const path: readonly number[] = quad.path();
  quad.attrs.set("title", "ready"); quad.at([0]).replace("Next"); quad.insert(0, "text");
  quad.flags.set("disabled"); quad.move(0, 1); quad.snap(); quad.delete(); quad.dispose();
  quad.listen.local.onClick("worker-behavior", null) satisfies string;
  quad.listen.host.onClick("worker-host") satisfies string;
  quad.listen.onClick(event => { event satisfies unknown; }).off();
  void active; void path;
  // @ts-expect-error QUID acquisition is not part of the returned capability.
  quad.ensureIdentity();
}
void state.snap();
const projectedAcquisitionIsPublic: "ensureIdentity" extends keyof typeof state ? true : false = false;
const capture: LiveMapSnapshot = map.capture();
void projectedAcquisitionIsPublic;
void capture.libraries;
const empty = hsonLiveMap.create();
empty.actions.define("compute", async (_ctx, args) => ({ value: args?.entries()?.[0]?.[1].scalar() ?? null }));
const execution: Promise<LocalBehaviorResult> = empty.actions.trigger("compute", { value: -0 });
void execution;
void empty.capture();
const added = empty.admit({ runtimePage: { document: Hson.document`<main/>` }, runtimeState: { json: 1 } });
void added.commit.operations;
void added.libraries.runtimePage.render();
const runtimePage = empty.doc.must("runtimePage");
if (runtimePage.mode === "document") { void runtimePage.document.root(); void runtimePage.render(); }
const scalar = hsonLiveMap.create({ value: { json: 1, schema: ANY_DATA } });
void scalar.data.must("value").at([]).asScalar();
void ANY_DOCUMENT.toHson();

const documentMap = hsonLiveMap.create({
  page: { document: `<html <head/> <body <main <button id="target" "Save"/>/>/>/>`, schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head" content "empty">, <tag "body" content <sequence [<tag "main" content <sequence [<tag "button" attrs <props <id "string">> content "string">]>>]>>]>>` as import("hson-live/hson").HsonSchemaData) },
});
const page = documentMap.doc.must("page");
if (page.mode === "document") {
  const location = page.at([0]);
  location.watch((next) => { void next; });
  const logicalPath: readonly number[] = location.path();
  void logicalPath;
  void location.rev;
  const discovered = page.at([]).id("target");
  void discovered?.snap();
  const documentAcquisitionIsPublic: "ensureIdentity" extends keyof typeof page.document ? true : false = false;
  void documentAcquisitionIsPublic;
  // @ts-expect-error Data mutation is not a document location operation.
  location.set(page.root());
  // @ts-expect-error Document locations use numeric paths.
  page.at(["content"]);
  page.render();
}
void documentMap.doc.must("page").render();

// @ts-expect-error Data locations do not provide HTML ID discovery.
state.at([]).id("target");
// @ts-expect-error Data locations do not own document content.
state.at([]).insert(0, true);

const provenanceCode: LiveMapDocumentIdentityProvenanceErrorCode = "FOREIGN_IDENTITY_EPOCH";
const installCode: LiveMapDocumentInstallFailureCode = "DUPLICATE_PRESERVED_CLAIMS";
void new LiveMapDocumentIdentityProvenanceError(provenanceCode, installCode);
const mutationCode: LiveMapProjectedMutationErrorCode = "OBJECT_RENAME_SOURCE_NOT_FOUND";
const identityCode: LiveMapProjectedIdentityErrorCode = "PROJECTED_IDENTITY_INELIGIBLE";
void new LiveMapProjectedMutationError(mutationCode, "rename", [], "proof");
void new LiveMapProjectedIdentityError(identityCode, [], "proof");

const stateCut = documentMap.cut();
void stateCut.libs;
// @ts-expect-error State-only cuts have no HTML.
void stateCut.html;
const selectedCut = documentMap.cut({ data: [], documents: ["page"], html: "page" });
const renderedName: "page" = selectedCut.document;
void renderedName;
// @ts-expect-error A document name cannot select data state.
documentMap.cut({ data: ["page"] });
// @ts-expect-error A data name cannot select document state.
map.cut({ documents: ["state"] });
// @ts-expect-error Data libraries have no document rendering capability.
state.render();

const selections = hsonLiveMap.create({
  state: { json: 1 }, page: { document: "<main/>" }, admin: { document: "<aside/>" },
});
const known = selections.cut({ data: ["state"], documents: ["page"], html: "page" });
const knownName: "page" = known.document;
void knownName;
// @ts-expect-error Known document names cannot select data, even alongside unknown names.
selections.cut({ data: ["laterState", "page"] });
// @ts-expect-error Known data names cannot select documents.
selections.cut({ documents: ["state"] });
// @ts-expect-error Known data names cannot select HTML.
selections.cut({ html: "state" });
// @ts-expect-error A literal HTML name must belong to the literal document selection.
selections.cut({ documents: ["admin"], html: "page" });
// @ts-expect-error Empty document selections cannot produce HTML.
selections.cut({ documents: [], html: "page" });
selections.admit({ later: { document: "<section/>" }, laterState: { json: 2 } });
const later = selections.cut({ data: ["laterState"], documents: ["later"], html: "later" });
const laterName: "later" = later.document;
void laterName;
declare const dynamicName: string;
const dynamic = selections.cut({ documents: [dynamicName], html: dynamicName });
const dynamicResult: string = dynamic.document;
void dynamicResult;
const dynamicDocuments: string[] = [dynamicName];
const dynamicSelection = selections.cut({ documents: dynamicDocuments, html: "page" });
const preciseHtml: "page" = dynamicSelection.document;
void preciseHtml;
declare const optionalSelection: import("hson-live/livemap").LiveMapCutOptions;
const optionalCut = selections.cut(optionalSelection);
void optionalCut.libs;
// @ts-expect-error Optional HTML does not guarantee an HTML result.
void optionalCut.html;

const optionalDefinitions: { state: { json: number }; optionalPage?: { document: string } } = { state: { json: 1 } };
const optionalReceipt = hsonLiveMap.create().admit(optionalDefinitions);
optionalReceipt.libraries.state.snap();
optionalReceipt.commit.operations;
// @ts-expect-error Worker consumers must narrow optional admitted membership.
optionalReceipt.libraries.optionalPage.render();
optionalReceipt.libraries.optionalPage?.render();
map.batch(writer => {
  const items = writer.data.must("state").at(["items"]);
  items.asArray().array.push(3);
  // @ts-expect-error Staged refinement supplies commands, not live observations.
  items.asArray().snap();
});

import { hsonLiveMap as nativeMap } from "hson-live/livemap/data";
import { documentAuthoring } from "hson-live/livemap/authoring";

const native = nativeMap.create({ initial: { json: { count: -0 } } });
native.data.initial.at(["count"]).set(1);
native.admit({ next: { json: 2 } }).libraries.next.snap();
native.admit({ page: { document: "<main/>" } }, documentAuthoring).libraries.page.render();
nativeMap.create({ page: { document: "<main/>" } }, documentAuthoring).doc.page.render();
// @ts-expect-error The native creation import requires an explicit authoring capability for Documents.
nativeMap.create({ page: { document: "<main/>" } });
