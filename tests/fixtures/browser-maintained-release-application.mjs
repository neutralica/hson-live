import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

export const title = "view == state";
export const rows = `[
  {
    "label": "Intro",
    "value": -0
  },
  {
    "label": "HSON",
    "value": null
  },
  {
    "label": "Finish",
    "value": false
  }
]`;
export const parts = {
  title: {document: Hson.document`<h1 id="deck-title" hson:part str:caption=%{title} "^{caption}"/>`},
  slide: {
    document: Hson.document`<main @:shell id="deck" hson:part
      <hson-part at=parts/title :title:str=?{presentation/display}/>
      <output id="authority-title" "?{slides «title»}"/>
      <output id="authority-rows" "?{slides «rows»}"/>
      <span id="footer" "?{slides «footer»}"/>
      <button id="write" event:write "Local sample"/>
      <button id="read" event:read "Read derived"/>
      <div id="pointer" event:point "Pointer rate"/>
      <svg viewBox="0 0 20 4" <rect id="ruler" height="4"/>/>
      <p @:tone id="tone" "Local style"/>
    />`,
    css: {color: "var(--tone, navy)"},
    events: {
      write: Hson.event`<hson:event on="Deck:Local" data:argument_frame=^{event.detail.frame} {local:WRITE(<'frame' ^{argument_frame}>)}>`,
      point: Hson.event`<hson:event on:pointer:move num:argument_x=^{pointer.clientX} {local:POINT(<'x' ^{argument_x}>)}>`,
      read: Hson.event`<hson:event on:click {local:READ()}>`,
    },
  },
};
export const documentSource = Hson.document`<html <head <title "Deck"/>/> <body <hson-part at=parts/slide/>/>/>`;
let disclosure = true, page = true;
export const locus = hsonLiveMap.locus.create({
  deck: {document: documentSource, access: "shared"},
  slides: {access: "private", json: {title, rows, footer: "Deck footer", privateMarker: "authority-only-never-ship"}},
  presentation: {queries: {display: Hson.query`<hson:query ?{slides «title»}>`}},
  parts: {parts},
}, {authorizeProjection: ({requested, localActions}) => ({
  localActions: localActions !== undefined,
  libraries: page ? requested.libraries : [],
  systemFeatures: disclosure ? requested.systemFeatures : [],
})});

export const application = hsonLiveHost.create({name: "browser-maintained-release", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/deck", locus.doc.must("deck"));
application.GET("/statistics", () => Response.json({rev: locus.rev, title: locus.data.must("slides").snap(["title"])}));
application.POST("/change", async request => {
  const input = await request.json();
  if (input.events !== undefined) disclosure = input.events;
  if (input.page !== undefined) page = input.page;
  if (input.footer !== undefined) await locus.stage(writer => writer.data.must("slides").at(["footer"]).set(input.footer));
  if (input.rows !== undefined) await locus.stage(writer => writer.data.must("slides").at(["rows"]).set(input.rows));
  if (input.role !== undefined) await locus.stage(writer => {
    writer.doc.must("deck").graph({domain: "graph", op: "set-attr",
      target: {kind: "path", path: input.path}, name: "id", value: input.role});
  });
  if (input.title !== undefined) await locus.stage(writer => writer.data.must("slides").at(["title"]).set(input.title));
  return new Response(null, {status: 204});
});

export const security = {
  origin: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-hson-witness") ?? "build", anonymous: false}}),
  authorize: () => ({ok: true}),
};
