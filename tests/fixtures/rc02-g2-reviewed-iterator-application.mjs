import { hsonLiveHost, hsonLiveMap } from "hson-live";

const locus = hsonLiveMap.locus.create({
  source: { access: "private", json: { rows: [
    { id: "private-amber-target", label: "Amber" }, { id: "private-blue-target", label: "Blue" },
  ], detail: {} } },
  parts: { parts: {
    slots: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item:slot=^{rows} <button event:open "Slot ^{slot}"/> <span "^{item.label}"/>/>/>',
      events: { open: "<hson:event on:click num:argument_slot=^{slot} debounce=750 once {host:OPEN(<'slot' ^{argument_slot}>)}>" },
    },
    items: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item=^{rows} <button event:open "Open"/> <span "^{item.label}"/>/>/>',
      events: { open: "<hson:event on:click str:argument_itemId=^{item.id} {host:OPEN(<'itemId' ^{argument_itemId}>)}>" },
    },
    mixed: {
      document: '<hson:part:main data:rows=?{source «rows»} <article for:item:slot=^{rows} <button event:bySlot event:byItem "Open"/> <span "^{item.label}"/>/>/>',
      events: {
        bySlot: "<hson:event on:click num:argument_slot=^{slot} once {host:OPEN(<'slot' ^{argument_slot}>)}>",
        byItem: "<hson:event on:click str:argument_itemId=^{item.id} debounce=750 {host:OPEN(<'itemId' ^{argument_itemId}>)}>",
      },
    },
    shell: {
      document: `<hson:part:main data:detail=?{source «detail»}
        <hson-part lib:at=parts/fixed/>
        <hson-part lib:at=parts/detail :title:str=^{detail.title?}/>
      />`,
      css: {color: "navy"},
    },
    fixed: {
      document: '<hson:part:section id="fixed" <button id="pin" event:pin "Pin"/> <button id="use" event:use "Use"/>/>',
      css: {color: "maroon"},
      events: {
        pin: "<hson:event on=\"Pin\" once {host:PIN()}>",
        use: "<hson:event on:click num:argument_slot=0 debounce=750 {host:OPEN(<'slot' ^{argument_slot}>)}>",
      },
    },
    detail: {
      document: '<hson:part:aside id="detail" part:optional str:title=%{title?} <p part:optional "^{title?}"/>/>',
      css: {color: "teal"},
    },
  } },
  slots: { access: "shared", document: '<html <head/> <body <hson-part lib:at=parts/slots/> <input id="draft"/>/>/>' },
  items: { access: "shared", document: '<html <head/> <body <hson-part lib:at=parts/items/> <input id="draft"/>/>/>' },
  mixed: { access: "shared", document: '<html <head/> <body <hson-part lib:at=parts/mixed/> <input id="draft"/>/>/>' },
  nested: { access: "shared", document: '<html <head/> <body <hson-part lib:at=parts/shell/> <input id="draft"/>/>/>' },
}, { authorizeProjection: ({ requested }) => requested });
const calls = [];
let pins = 0;
function target(args) {
  const request = args?.materialize();
  const rows = locus.data.must("source").at(["rows"]).snap();
  if (!request || typeof request !== "object" || Object.keys(request).length !== 1) return;
  if (Object.hasOwn(request, "slot") && Number.isSafeInteger(request.slot) && request.slot >= 0) return rows[request.slot]?.id;
  if (Object.hasOwn(request, "itemId") && typeof request.itemId === "string") return rows.find(row => row.id === request.itemId)?.id;
}
export const application = hsonLiveHost.create({
  name: "rc02-g2-reviewed-iterators", dispose: () => locus.dispose(),
  actions: { PIN: {target: "host", authority: "locus", authorize: context => context.connection?.principalId === "reviewer", handler() { pins++; }},
    OPEN: { target: "host", authority: "locus", args: { required: true },
    authorize: (context, args) => context.connection?.principalId === "reviewer" && target(args) !== undefined,
    handler(_context, args) {
      const id = target(args);
      if (id === undefined) throw new Error("Unavailable reviewed target.");
      calls.push(id);
    },
  } },
});
application.bind(locus);
application.GET("/slots", locus.doc.must("slots"));
application.GET("/items", locus.doc.must("items"));
application.GET("/mixed", locus.doc.must("mixed"));
application.GET("/nested", locus.doc.must("nested"));
application.GET("/observed", () => Response.json({ calls, pins, revision: locus.rev }));
application.POST("/change", async request => {
  const turn = await request.json();
  await locus.stage(stage => {
    const source = stage.data.must("source");
    if (turn === "capture") {
      source.at(["rows", 0, "id"]).set("private-changed-target");
      source.at(["rows", 0, "label"]).set("Changed");
    }
    if (turn === "nested-add") source.at(["detail"]).replace({title: "Optional"});
    if (turn === "nested-retire") source.at(["detail", "title"]).delete();
  });
  return new Response(null, {status: 204});
});
application.POST("/move", async () => {
  const cpuStart = process.cpuUsage();
  await locus.stage(stage => stage.data.must("source").at(["rows"]).asArray().array.move(0, 1));
  const { user, system } = process.cpuUsage(cpuStart);
  return new Response(null, { status: 204, headers: { "x-test-cpu-us": String(user + system) } });
});
export const security = {
  origin: () => ({ ok: true }),
  authenticate: request => {
    const token = request.headers.get("x-hson-witness");
    const id = token !== undefined && token === process.env.HSON_RC02_G2_REVIEWER ? "reviewer"
      : token !== undefined && token === process.env.HSON_RC02_G2_HARNESS ? "harness" : "withheld";
    return { ok: true, value: { id, anonymous: id === "withheld" } };
  },
  authorize: (request, principal) => ["/observed", "/move", "/change"].includes(request.url.pathname) && principal.id !== "harness"
    ? { ok: false, status: 403, code: "RC02_G2_HARNESS" } : { ok: true },
};
