import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";

export const pick = Hson.part`<button hson:part str:label=%{label}
  event:select={ <hson:event on:click :label:str=^{label} {local:SELECT}> }
  event:capture={<hson:event on:click :x:num=^{click.clientX} {local:CAPTURE}>}
  "^{label}"
/>`;
export const panel = {document: Hson.document`<section hson:part
  <hson-part at=ui/pick :label:str="Left"/>
  <hson-part at=ui/pick :label:str="Right"/>
  <output id="left" "?{answers «left»}"/>
  <output id="right" "?{answers «right»}"/>
  <output id="left-x" "?{answers «leftX»}"/>
  <output id="right-x" "?{answers «rightX»}"/>
  <span id="progress" "?{progress}"/>
/>`};
export const page = Hson.document`<html <head <title "Part results"/>/> <body <hson-part at=ui/panel/>/>/>`;
export const initial = {left: "Waiting", right: "Waiting", leftX: 0, rightX: 0};
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared"},
  ui: {parts: {panel, pick}},
  answers: {json: initial},
  progress: {json: 0},
}, {authorizeProjection({requested, connection, standingExecutable}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    standingExecutable: standingExecutable?.name === "answers" && connection?.principalId === "writer"};
}});
export const application = hsonLiveHost.create({name: "part-results", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.POST("/progress", async () => {
  await locus.stage(writer => writer.data.must("progress").at([]).set(1));
  return Response.json({rev: locus.rev});
});
application.POST("/move", async () => {
  await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(0, 1));
  return Response.json({rev: locus.rev});
});
application.POST("/replace", async () => {
  await locus.stage(writer => {
    const doc = writer.doc.must("page");
    const parent = doc.at([1, 0]).asElement();
    doc.at([1, 0, 1]).delete();
    parent.insert(1, hsonTransform.fromHson('<button "Left"/>').toNode().$_content[0]);
  });
  return Response.json({rev: locus.rev});
});
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writer") ?? "guest", anonymous: false}}),
};
