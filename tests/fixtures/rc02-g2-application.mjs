import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

const privateMarker = "authority-only-slot-label";
const cards = Hson.document`<hson:part:section str:item=%{item}
  <button id="item-^{item}" event:open "Open ^{item}"/>
/>`;
const slots = Hson.document`<hson:part:section data:seating=?{model «seating»}
  <button for:entry:ordinal=^{seating} id="slot-^{ordinal}" event:open event:pin event:focus event:blur "Open slot ^{ordinal}"/>
/>`;
const preview = Hson.document`<hson:part:ul id="preview" data:seating=?{model «seating»}
  <li for:entry=^{seating} "^{entry.label}"/>
/>`;
const document = Hson.document`<html
  <head <title "Review desk"/>/>
  <body <main
    <hson-part lib:at=parts/slots/>
    <div id="cards"
      <hson-part lib:at=parts/card :item:str="amber"/>
      <hson-part lib:at=parts/card :item:str="blue"/>
    />
    <hson-part lib:at=parts/preview/>
    <output id="selection" "0"/>
    <p id="version" "Review desk"/>
    <input id="draft"/>
  />/>
/>`;

let discloseEvents = true;
export const locus = hsonLiveMap.locus.create({
  page: { access: "shared", document },
  parts: { parts: {
    slots: { document: slots, events: {
      open: "<hson:event on:click num:argument_slot=^{ordinal} debounce=750 {host:OPEN(<'slot' ^{argument_slot}>)}>",
      pin: "<hson:event on=\"Review:Pin\" once {host:PIN()}>",
      focus: "<hson:event on:focus:gain {local:FOCUSED()}>",
      blur: "<hson:event on:focus:loss {local:BLURRED()}>",
    } },
    card: { document: cards, events: {
      open: "<hson:event on:click str:argument_itemId=^{item} debounce=750 {host:OPEN(<'itemId' ^{argument_itemId}>)}>",
    } },
    preview: { document: preview },
  } },
  model: { access: "private", json: {
    seating: [{ itemId: "amber", label: "Available", hidden: privateMarker + "-a" },
      { itemId: "blue", label: "Available", hidden: privateMarker + "-b" }],
    items: { amber: { allowed: true }, blue: { allowed: true } },
    noise: 0,
  } },
}, { authorizeProjection: ({ requested, connection, localActions }) => ({
  localActions: localActions?.names.includes("FOCUSED") === true,
  libraries: requested.libraries,
  systemFeatures: !discloseEvents || connection?.principalId === "withheld" ? [] : requested.systemFeatures,
}) });

const page = locus.doc.must("page");
function pathFor(id, node = page.root(), path = []) {
  if (node?.$_attrs?.id === id) return path;
  for (const [index, child] of (node?.$_content ?? []).entries()) {
    const found = pathFor(id, child, [...path, index]);
    if (found) return found;
  }
}
const itemList = { kind: "path", path: [...pathFor("cards"), 0] };
const calls = [];
let pinned = 0;

function authorizedTarget(args) {
  const request = args?.materialize();
  if (!request || typeof request !== "object" || Array.isArray(request) || Object.keys(request).length !== 1) return;
  const model = locus.data.must("model").snap();
  let itemId;
  if (Object.hasOwn(request, "slot") && Number.isSafeInteger(request.slot) && request.slot >= 0) {
    itemId = model.seating[request.slot]?.itemId;
  }
  if (Object.hasOwn(request, "itemId") && typeof request.itemId === "string") itemId = request.itemId;
  if (typeof itemId === "string" && Object.hasOwn(model.items, itemId) && model.items[itemId].allowed) return itemId;
}

export const application = hsonLiveHost.create({
  name: "rc02-g2-review-desk",
  dispose: () => locus.dispose(),
  actions: {
    OPEN: {
      target: "host", authority: "locus", args: { required: true },
      authorize(context, args) {
        return context.connection?.principalId === "reviewer" && authorizedTarget(args) !== undefined;
      },
      handler(_context, args) {
        const itemId = authorizedTarget(args);
        if (itemId === undefined) throw new Error("Review target unavailable");
        calls.push({ request: args.materialize(), itemId });
      },
    },
    PIN: { target: "host", authority: "locus", authorize: context => context.connection?.principalId === "reviewer", handler() { pinned++; } },
  },
});
application.bind(locus);
for (const route of ["/linked", "/closed", "/general", "/withheld"]) application.GET(route, page);
application.GET("/observed", () => Response.json({ calls, pinned, revision: locus.rev }));
application.POST("/advance", async request => {
  const turn = await request.json();
  if (turn === "withdraw-events") discloseEvents = false;
  if (turn === "regrant-events") discloseEvents = true;
  const cpuStart = process.cpuUsage();
  await locus.stage(stage => {
    const model = stage.data.must("model");
    const doc = stage.doc.must("page");
    if (turn === "hidden-move") model.at(["seating"]).asArray().array.move(0, 1);
    if (turn === "hidden-noise" || turn === "regrant-events") model.at(["noise"]).set(turn === "hidden-noise" ? 1 : 2);
    if (turn === "hidden-replace") {
      model.at(["seating", 0]).replace({ itemId: "blue", label: "Available", hidden: privateMarker + "-new" });
    }
    if (turn === "visible-item-move") doc.graph({ domain: "graph", op: "move-content", target: itemList, from: 0, to: 1 });
    if (turn === "deny-amber") model.at(["items", "amber", "allowed"]).set(false);
    if (turn === "remove-amber") {
      doc.graph({ domain: "graph", op: "remove-content", target: itemList, index: 1 });
      model.at(["items", "amber"]).delete();
    }
    if (turn === "visible-suffix" || turn === "visible-general") {
      doc.graph({ domain: "graph", op: "set-attr", target: { kind: "path", path: pathFor("version") },
        name: "title", value: turn === "visible-suffix" ? "published" : "ordinary live" });
    }
  });
  const cpu = process.cpuUsage(cpuStart);
  return new Response(null, { status: 204, headers: { "x-test-cpu-us": String(cpu.user + cpu.system) } });
});

export const security = {
  origin: () => ({ ok: true }),
  authenticate(request) {
    const token = request.headers.get("x-hson-witness");
    const id = token !== undefined && token === process.env.HSON_RC02_G2_REVIEWER ? "reviewer"
      : token !== undefined && token === process.env.HSON_RC02_G2_HARNESS ? "harness" : "withheld";
    return { ok: true, value: { id, anonymous: id === "withheld" } };
  },
  authorize(request, principal) {
    // The observation and mutation controls belong to the loopback harness.
    if (["/observed", "/advance"].includes(request.url.pathname) && principal.id !== "harness") {
      return { ok: false, status: 403, code: "RC02_G2_TEST_HARNESS_ONLY" };
    }
    return { ok: true };
  },
};
