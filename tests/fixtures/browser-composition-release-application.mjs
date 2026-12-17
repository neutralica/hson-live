import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

export const rows = JSON.stringify([{label: "Amber", rank: 0}, {label: "Blue", rank: 1}], null, 2);
export const panel = JSON.stringify({first: 0, caption: "Initial panel"}, null, 2);
export const selected = {label: "Amber", rank: 0};
export const copySource = '<label ?{presentation/selection «label»} selected ?{presentation/selection} stable "independent">';
export const parts = {
  headline: {document: Hson.document`<h1 id="headline" hson:part str:label=%{label} "^{label}"/>`},
  details: {document: Hson.document`<aside hson:part obj:record=%{record}
    <hson-part at=parts/detail :value:obj=^{record}/>
  />`},
  detail: {document: Hson.document`<output id="detail" hson:part obj:value=%{value} "^{value.label}"/>`},
  controls: {
    document: Hson.document`<main hson:part
      <output id="rows" "?{seed «rows»}"/>
      <output id="panel-data" "?{seed «panel»}"/>
      <p id="footer" "?{seed «footer»}"/>
      <span id="optional" part:optional event:optional "?{presentation/panel «caption»}"/>
      <button id="once" event:once "Independent once"/>
      <input id="retained" value="initial"/>
      <button id="read" event:read "Read"/>
      <button id="write" event:write "Write"/>
      <button id="hold" event:hold "Hold"/>
      <svg viewBox="0 0 20 4" <rect id="ruler" height="4"/>/>
    />`,
    css: {color: "navy"},
    events: {
      optional: Hson.event`<hson:event on:click once {local:OPTIONAL()}>`,
      once: Hson.event`<hson:event on:click once {local:ONCE()}>`,
      read: Hson.event`<hson:event on:click {local:READ()}>`,
      write: Hson.event`<hson:event on="Sample:Local" obj:argument_value=^{event.detail} {local:WRITE(<'value' ^{argument_value}>)}>`,
      hold: Hson.event`<hson:event on:click {local:HOLD()}>`,
    },
  },
};
export const documentSource = Hson.document`<html <head <title "Composition"/>/>
  <body
    <hson-part at=parts/headline :label:str=?{mirror «label»}/>
    <hson-part at=parts/details :record:obj=?{mirror}/>
    <hson-part at=parts/controls/>
  />
/>`;
const mirror = {label: selected.label, selected, stable: "independent"};
export const locus = hsonLiveMap.locus.create({
  page: {document: documentSource, access: "shared"},
  seed: {access: "private", json: {rows, panel, footer: "Initial footer", privateMarker: "composition-private-unprojected"}},
  mirror: {access: "private", json: mirror},
  presentation: {queries: {panel: Hson.query`<hson:query ?{mirrorPanel}>`}},
  mirrorPanel: {access: "private", json: {first: 0, caption: "Initial panel"}},
  parts: {parts},
}, {authorizeProjection: ({requested, localActions}) => ({libraries: requested.libraries, systemFeatures: requested.systemFeatures, localActions: localActions !== undefined})});

export const application = hsonLiveHost.create({name: "browser-composition-release", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/composition", locus.doc.must("page"));
application.POST("/change", async request => {
  const input = await request.json();
  await locus.stage(writer => {
    for (const key of ["rows", "panel", "footer"]) {
      if (Object.hasOwn(input, key)) writer.data.must("seed").at([key]).set(input[key]);
    }
  });
  return new Response(null, {status: 204});
});
export const security = {
  origin: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-hson-witness") ?? "build", anonymous: false}}),
  authorize: () => ({ok: true}),
};
