import { Hson, hson, hsonLiveMap, hsonTransform as rootTransform, continue_document, continue_hosted_document, encode_ssr_bootstrap, decode_ssr_bootstrap, create_livehost_locus_registry, type Locus, type LiveMap, type LiveMapDocumentLibrary } from "hson-live";
import { hsonTransform, type TransformOutput } from "hson-live/transform";
import { bind_locus_websocket, type LocusWebSocketLike } from "hson-live/locus";
import { bind_node_locus_websocket } from "hson-live/locus/node";
import { start_node_application_host } from "hson-live/livehost/node";

declare const documentLibrary: LiveMapDocumentLibrary;
declare const element: Element;
declare const socket: LocusWebSocketLike;
const pageDefinition = { document: "<main/>", schema: Hson.schema.fromHson(`<schema "hson:schema" type "document" tag "main" content <repeat <tag "p" content "empty">>>` as Parameters<typeof Hson.schema.fromHson>[0]) };
const registry = hsonLiveMap.fromLibraries({ page: pageDefinition });
const locus = hsonLiveMap.locus.create({ "page": { ...pageDefinition, access: "shared" } });
const checked: Locus<typeof registry> = locus;
void (0 as unknown as Locus | LiveMap);
void [hson, hsonLiveMap.locus, checked, hsonLiveMap.echo.create, continue_document({ map: registry, root: element }),
  continue_hosted_document, registry.cut({ html: "page" }), encode_ssr_bootstrap, decode_ssr_bootstrap, create_livehost_locus_registry,
  bind_locus_websocket, bind_node_locus_websocket, start_node_application_host, socket];
// @ts-expect-error The one-map Locus bootstrap is retired.
import { decode_locus_bootstrap } from "hson-live/locus";
// @ts-expect-error The sessionless Locus wire codec is retired.
import { encode_locus_message } from "hson-live/locus";
// @ts-expect-error A document library cannot become a hosted Locus.
hsonLiveMap.locus.create({  }, { map: documentLibrary });
void [decode_locus_bootstrap, encode_locus_message];

const rootParts: import("hson-live").LiveMapPartCollection = { header: { kind: "document", document: "<h1 hson:part/>" } };
const rootPart: import("hson-live").LiveMapDocumentPart = rootParts.header!;
declare const rootPartsInput: import("hson-live").LiveMapPartsLibraryInput;
void [rootParts, rootPart, rootPartsInput];

const nativeJson = hsonTransform.fromJsonValue("42").toJson();
const nativeValueRoundTrip: TransformOutput = hson.fromJsonValue(nativeJson.value());
const serializedRoundTrip: TransformOutput = rootTransform.fromJson(nativeJson.serialize());
void [nativeValueRoundTrip, serializedRoundTrip, rootTransform.fromJsonValue({ text: "true" })];
// @ts-expect-error Undefined is outside native JsonValue admission.
hson.fromJsonValue(undefined);
// @ts-expect-error A nested Date is outside native JsonValue admission.
hsonTransform.fromJsonValue({ date: new Date() });
