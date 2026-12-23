import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

export const stats = `<
  count   ?{local:COUNT_WORDS(?{draft «text»}) OR 0}
  lines   ?{local:LINES(?{draft «text»}) OR 0}
  summary ?{local:LABEL(?{stats «count»} ?{stats «lines»}) OR "Counting"}
>`;
export const parts = {
  panel: {document: Hson.document`<hson:part:main
    <output id="draft-seed" hidden "?{seed «draft»}"/>
    <textarea id="draft" aria-label="Draft" event:edit "one two"/>
    <hson-part lib:at=ui/heading :title=?{view/title}/>
    <hson-part lib:at=ui/status/>
    <hson-part lib:at=ui/badge/>
  />`, events: {edit: Hson.event`<hson:event on:input str:argument_value=^{input.target.value} {local:EDIT_DRAFT(^{argument_value})}>`}},
  heading: {document: Hson.document`<hson:part:h1 id="title" str:t=%{title} "^{t}"/>`},
  status: {document: Hson.document`<hson:part:output "Words " <span id="words" "?{stats «count»}"/>/>`},
  badge: {document: Hson.document`<hson:part:small "Total " <span id="total" "?{stats «count»}"/>/>`},
};
export const page = Hson.document`<html <head <title "Writing"/>/> <body <hson-part lib:at=ui/panel/>/>/>`;
export const queries = {view: {title: "<hson:query ?{stats «summary»}>"}};
export const initial = {count: 0, lines: 0, summary: "Counting"};
export const seed = {draft: "one two"};
const allowed = new Set(["writer-a", "writer-b"]);
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared"},
  seed: {json: seed},
  stats: {json: initial},
  view: {queries: queries.view},
  ui: {parts},
}, {authorizeProjection({requested, connection, localActions}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions?.names.includes("COUNT_WORDS") === true && allowed.has(connection?.principalId)};
}});

export const application = hsonLiveHost.create({name: "writing", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.GET("/sessions", () => Response.json(locus.session.debug().sessions
  .filter(session => session.state === "attached").map(session => session.sessionId)));
application.POST("/standing", async request => {
  const {id, granted} = await request.json();
  if (granted) allowed.add("writer-a");
  else allowed.delete("writer-a");
  await locus.session.get(id).update({libraries: ["page"], systemFeatures: ["interactions"]});
  return Response.json({rev: locus.rev});
});
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writing-visitor") ?? "anonymous", anonymous: false}}),
};
