import { hsonLiveMap } from "hson-live/livemap/data";
import { documentAuthoring } from "hson-live/livemap/authoring";
import { hsonLiveTree } from "hson-live/livetree";

export function run() {
  const map = hsonLiveMap.create({
    pos: { hson: "<x 0 y 0>" },
    view: { hson: '<name "Pointer" x ?{pos «x»} y ?{pos «y»} visible true>' },
    ui: { parts: { xy: { document: '<hson:part:output "?{view «x»},?{view «y»}"/>' } } },
    page: {
      document: "<hson-part lib:at=ui/xy/>",
      events: { move: "<hson:event on:pointer:move window passive num:argument_x=^{pointer.clientX} num:argument_y=^{pointer.clientY} {local:TRACK(<'x' ^{argument_x} 'y' ^{argument_y}>)}>" },
    },
  }, documentAuthoring);
  let calls = 0;
  map.actions.define("TRACK", (_, args) => {
    calls++;
    map.data.pos.at([]).set(args);
  });
  const tree = hsonLiveTree.attach(map.doc.page, { mount: document.body, interactions: {} });
  const output = document.querySelector("output");
  const text = output.firstChild;
  const initial = text.data;
  const send = (x, y) => window.dispatchEvent(new PointerEvent("pointermove", { clientX: x, clientY: y }));
  try {
    send(10.5, 20.25);
    send(19, 21);
    send(19, 21);
    const stable = document.querySelector("output") === output && output.firstChild === text;
    const rendered = output.textContent;
    tree.disposeAttachment();
    send(100, 200);
    return { initial, rendered, stable, calls, rev: map.rev, data: map.data.view.snap(),
      detached: !output.isConnected, requests: performance.getEntriesByType("resource").length };
  } finally {
    tree.disposeAttachment();
  }
}
