import { hsonLiveHost, hsonLiveMap } from "hson-live";

const locus = hsonLiveMap.locus.create({
  source: { access: "private", json: { rows: [
    { id: "private-amber-target", label: "Amber" }, { id: "private-blue-target", label: "Blue" },
  ] } },
  parts: { parts: {
    slots: {
      document: '<main hson:part data:rows=?{source «rows»} <article for:item:slot=^{rows} <button event:open "Slot ^{slot}"/> <span "^{item.label}"/>/>/>',
      events: { open: '<hson:event on:click :slot:num=^{slot} debounce="750" once {host:OPEN}>' },
    },
    items: {
      document: '<main hson:part data:rows=?{source «rows»} <article for:item=^{rows} <button event:open "Open"/> <span "^{item.label}"/>/>/>',
      events: { open: '<hson:event on:click :itemId:str=^{item.id} {host:OPEN}>' },
    },
  } },
  slots: { access: "shared", document: '<html <head/> <body <hson-part at=parts/slots/> <input id="draft"/>/>/>' },
  items: { access: "shared", document: '<html <head/> <body <hson-part at=parts/items/> <input id="draft"/>/>/>' },
}, { authorizeProjection: ({ requested }) => requested });
const calls = [];
function target(args) {
  const request = args?.materialize();
  const rows = locus.data.must("source").at(["rows"]).snap();
  if (!request || typeof request !== "object" || Object.keys(request).length !== 1) return;
  if (Object.hasOwn(request, "slot") && Number.isSafeInteger(request.slot) && request.slot >= 0) return rows[request.slot]?.id;
  if (Object.hasOwn(request, "itemId") && typeof request.itemId === "string") return rows.find(row => row.id === request.itemId)?.id;
}
export const application = hsonLiveHost.create({
  name: "rc02-g2-reviewed-iterators", dispose: () => locus.dispose(),
  actions: { OPEN: { target: "locus", args: { required: true },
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
application.GET("/observed", () => Response.json({ calls, revision: locus.rev }));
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
  authorize: (request, principal) => ["/observed", "/move"].includes(request.url.pathname) && principal.id !== "harness"
    ? { ok: false, status: 403, code: "RC02_G2_HARNESS" } : { ok: true },
};
