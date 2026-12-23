import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

const panel = Hson.document`<hson:part:main data:rows=?{model «rows»}
  <button id="pick" type="button" event:pick "Select"/>
  <button id="result" type="button" event:result "Calculate"/>
  <input id="focus" type="text" event:focus/>
  <button id="later" type="button" event:later "Later"/>
  <output id="index" "default"/>
  <strong id="index-copy" "default"/>
  <em id="label" "fallback"/>
  <ul id="rows" <li for:row=^{rows} "^{row.label}"/>/>
/>`;

let eventDisclosure = true, pageDisclosure = true, hostCalls = 0;
export const locus = hsonLiveMap.locus.create({
  page: {
    document: '<html <head <title "Local selection"/>/> <body <hson-part lib:at=parts/panel/>/>/>',
    access: "shared",
    events: { host: "<hson:event on=\"HostConfirm\" {host:CONFIRM()}>" },
  },
  parts: { parts: { panel: { document: panel, events: {
    pick: "<hson:event on:click num:argument_index=^{click.clientX} {local:PICK(<'index' ^{argument_index}>)}>",
    result: "<hson:event on=\"Deck:Result\" obj:selection={<index ^{event.detail.rows.0.index}>} num:argument_index=^{selection.index} {local:RESULT(<'index' ^{argument_index}>)}>",
    later: "<hson:event on:key:down str:argument_index=^{key.key} {local:LATER(<'index' ^{argument_index}>)}>",
    focus: "<hson:event on:pointer:down str:argument_kind=^{pointer.pointerType} {local:FOCUS(<'kind' ^{argument_kind}>)}>",
  } } } },
  model: { access: "private", json: {
    rows: [{label: "Amber"}, {label: "Blue"}, {label: "Coral"}], privateMarker: "authority-only-marker",
  } },
}, { authorizeProjection: ({requested, localActions}) => ({
  localActions: localActions !== undefined,
  libraries: pageDisclosure ? requested.libraries : [],
  systemFeatures: eventDisclosure ? requested.systemFeatures : [],
}) });

export const application = hsonLiveHost.create({
  name: "browser-local-release", dispose: () => locus.dispose(),
  actions: { CONFIRM: { target: "host", authority: "locus", authorize: () => true, handler() { hostCalls++; } } },
});
application.bind(locus);
for (const path of ["/linked", "/stock", "/ordinary", "/unresolved", "/scalar"]) application.GET(path, locus.doc.must("page"));
application.GET("/statistics", () => Response.json({rev: locus.rev, hostCalls}));
application.POST("/change", async request => {
  const command = await request.json();
  if (command.events !== undefined) eventDisclosure = command.events;
  if (command.page !== undefined) pageDisclosure = command.page;
  if (command.addTransfer) {
    await locus.doc.must("page").listen.event("<hson:event on:clipboard:paste str:argument_text=^{clipboard:getData(\"text/plain\")} {host:CONFIRM(<'text' ^{argument_text}>)}>");
  }
  if (command.progress) {
    await locus.stage(stage => stage.data.must("model").at(["privateMarker"]).set("authority-only-marker-advanced"));
  }
  if (command.rows !== undefined) {
    await locus.stage(stage => stage.data.must("model").at(["rows"]).set(command.rows.map(label => ({label}))));
  }
  return new Response(null, {status: 204});
});

export const security = {
  origin: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-hson-witness") ?? "build", anonymous: false}}),
  authorize: () => ({ok: true}),
};
