import {
  bind_node_locus_websocket,
} from "hson-live/locus/node";
import { hsonLiveHost, type LiveHostGovernedActionDefinition, type LiveHostApplication } from "hson-live/livehost";
import { hsonLiveMap } from "hson-live/livemap";
import { Hson } from "hson-live/hson";
import {
  start_node_application_host,
} from "hson-live/livehost/node";
// @ts-expect-error One-map socket adapters moved exclusively to the Locus Node entrypoint.
import { create_node_livehost_socket } from "hson-live/livehost/node";
// @ts-expect-error Locus socket adapters are not re-exported by the future-host Node entrypoint.
import { bind_node_locus_websocket as misplaced_locus_socket } from "hson-live/livehost/node";

declare const application: LiveHostApplication;
declare const websocket: Parameters<typeof bind_node_locus_websocket>[1];

declare const locus: object;
void bind_node_locus_websocket(locus, websocket);
void start_node_application_host({ applications: [application] });
void create_node_livehost_socket;
void misplaced_locus_socket;

const pointerLocus = hsonLiveMap.locus.create({
  controls: { parts: { handle: { document: Hson.document`<button hson:part event:move event:key/>`,
    events: { move: "<hson:event on:pointer:move num:argument_dx=^{pointer.movementX} {host:MOVE(<'dx' ^{argument_dx}>)}>",
      key: "<hson:event on:key:down str:argument_key=^{key.key} data:argument_ctrl=^{key.ctrlKey} {host:MOVE(<'key' ^{argument_key} 'ctrl' ^{argument_ctrl}>)}>" } } } },
  page: { document: Hson.document`<hson-part lib:at=controls/handle/>` },
});
const move: LiveHostGovernedActionDefinition = {
  target: "host", authority: "locus", handler(ctx, args) {
    // @ts-expect-error A hosted Action receives Data without access to the browser event.
    void ctx.event;
    return args;
  },
};
const pointerApp = hsonLiveHost.create({ name: "pointer", actions: { MOVE: move } });
pointerApp.bind(pointerLocus);

// TLS material is an explicit Node-only startup choice; the application stays unchanged.
void start_node_application_host({ applications: [application], http2: { key: "PEM key", cert: "PEM certificate" } });
void start_node_application_host({ applications: [application], http2: { key: Buffer.from("key"), cert: Buffer.from("cert") } });
// @ts-expect-error Secure HTTP/2 requires both key and certificate material.
void start_node_application_host({ applications: [application], http2: { key: "PEM key" } });
