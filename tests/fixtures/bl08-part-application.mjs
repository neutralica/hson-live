import { readFile } from "node:fs/promises";
import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";

export const pick = Hson.part`<button hson:part str:label=%{label}
  event:select={ <hson:event on:click str:argument_label=^{label} num:argument_x=^{click.clientX} {local:SELECT(^{argument_label} ^{argument_x})}
    pend {local:OBSERVE(^{label} ^{settlement.status})}
    ok {local:OBSERVE(^{args.0} ^{settlement.status} ^{result})}
    fail {local:OBSERVE(^{label} ^{settlement.status})}
    > }
  event:capture={<hson:event on:click num:argument_x=^{click.clientX} {local:CAPTURE(^{argument_x})}>}
  event:first={<hson:event on:click {local:PING()}>}
  event:second={<hson:event on:click {local:PING()}>}
  "^{label}"
/>`;
export const panel = {document: Hson.document`<section hson:part
  <hson-part @:left lib:at=ui/pick :label:str="Left"/>
  <hson-part @:right lib:at=ui/pick :label:str="Right"/>
  <output id="left" "?{answers «left»}"/>
  <output id="right" "?{answers «right»}"/>
  <output id="left-x" "?{answers «leftX»}"/>
  <output id="right-x" "?{answers «rightX»}"/>
  <output id="left-first" "?{answers «leftFirst»}"/>
  <output id="left-second" "?{answers «leftSecond»}"/>
  <span id="progress" "?{progress}"/>
/>`};
export const preview = Hson.part`<aside hson:part
  <button id="preview" event:preview={<hson:event on:click {local:PREVIEW()}>} "Preview"/>
  <div id="document-input" <p "seed"/>/>
  <div id="document-result" <p "Document waiting"/>/>
  <button id="predicate" event:condition={<hson:event on:click
    num:x=^{click.clientX} when={^{x} IS 7} num:argument_x=^{x} {local:CONDITION(^{argument_x})}
  >} "Condition"/>
  <output id="condition-result" "?{answers «condition»}"/>
  <button id="packet" event:packet={<hson:event on:click
    obj:argument_packet={<title "Reviewed packet" empty null count -0>} num:argument_x=^{click.clientX} {local:PACKET(^{argument_packet} ^{argument_x})}
  >} "Packet"/>
  <output id="packet-result" "?{answers «packetSummary»}"/>
  <span event:window={<hson:event on:key:down window str:argument_key=^{key.key} {local:WINDOW_KEY(^{argument_key})}>}
    event:viewport={<hson:event on:viewport:resize viewport num:argument_width=^{viewport.currentTarget.width} {local:VIEWPORT(^{argument_width})}>}/>
  <output id="standalone-result" "?{answers «standalone»}"/>
  <output id="window-result" "?{answers «windowKey»}"/>
  <output id="viewport-result" "?{answers «viewport»}"/>
/>`;
export const page = Hson.document`<html <head <title "Part results"/>/> <body <hson-part @:panel lib:at=ui/panel/> <hson-part lib:at=ui/preview/>/>/>`;
export const initial = {left: "Waiting", right: "Waiting", leftX: 0, rightX: 0, leftFirst: 0, leftSecond: 0, rightFirst: 0, rightSecond: 0, condition: 0, packetSummary: "Waiting", standalone: "Waiting", windowKey: "Waiting", viewport: 0, document: '<p "Document waiting"/>'};
const restore = await readFile(new URL("./saved-fixture-cut.json", import.meta.url), "utf8")
  .then(text => JSON.parse(text), error => { if (error.code !== "ENOENT") throw error; });
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared", events: {
    standalone: Hson.event`<hson:event on:key:up str:argument_key=^{key.key} {local:STANDALONE(^{argument_key})}>`,
  }},
  ui: {parts: {panel, pick, preview}},
  answers: {json: initial},
  progress: {json: 0},
}, {restore, authorizeProjection({requested, connection, localActions}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions?.names.includes("SELECT") === true && connection?.principalId === "writer"};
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
application.POST("/draft", async request => {
  const value = await request.text();
  await locus.stage(writer => writer.doc.must("page").at([1, 1, 1, 0, 0]).asText().replace(value));
  return Response.json({rev: locus.rev});
});
application.POST("/replace-draft", async () => {
  await locus.stage(writer => {
    const doc = writer.doc.must("page");
    const slot = doc.at([1, 1, 1]).asElement();
    doc.at([1, 1, 1, 0]).delete();
    slot.insert(0, hsonTransform.fromHson('<p "another"/>').toNode().$_content[0]);
  });
  return Response.json({rev: locus.rev});
});
application.POST("/document-fallback", async () => {
  await locus.stage(writer => writer.doc.must("page").at([1, 1, 2, 0, 0]).asText().replace("Authority fallback"));
  return Response.json({rev: locus.rev});
});
application.POST("/exchange-document-roles", async () => {
  await locus.stage(writer => writer.doc.must("page").at([1, 1]).asElement().move(1, 2));
  return Response.json({rev: locus.rev});
});
application.POST("/replace-document-role", async () => {
  await locus.stage(writer => {
    const doc = writer.doc.must("page");
    const parent = doc.at([1, 1]).asElement();
    doc.at([1, 1, 1]).delete();
    parent.insert(1, hsonTransform.fromHson('<div id="document-input" <p "another"/>/>').toNode().$_content[0]);
  });
  return Response.json({rev: locus.rev});
});
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writer") ?? "guest", anonymous: false}}),
};
