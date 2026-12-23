import { readFile } from "node:fs/promises";
import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";

export const row = Hson.part`<article hson:part str:label=%{label}
  str:result=?{local:FORMAT(^{label} ?{seed «policy.prefix» OR ?{seed «policy.backup»}}) OR "waiting"}
  str:derived=?{local:FINISH(^{result}) OR "pending"}
  <hson-part lib:at=ui/output :value:str=^{result}/>
  <span "^{derived}"/>
  <small "Status: ^{derived}! Again ^{derived}."/>
/>`;
export const output = Hson.part`<output hson:part str:value=%{value} "^{value}"/>`;
export const policy = Hson.part`<output hson:part id="policy" hidden "?{seed «serialized»}"/>`;
export const page = Hson.document`<html <head <title "Standing Parts"/>/>
  <body <main <hson-part @:first lib:at=ui/row :label:str="private first"/>
    <hson-part @:second lib:at=ui/row :label:str="private second"/>
  /> <hson-part lib:at=ui/policy/>/>
/>`;

const restore = await readFile(new URL("./saved-cut.json", import.meta.url), "utf8")
  .then(text => JSON.parse(text), cause => { if (cause.code !== "ENOENT") throw cause; });
export const policySeed = JSON.stringify({policy: {prefix: ""}}, null, 2);
const approved = new Set(["writer"]);
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared", events: {notice: '<hson:event on="PartNotice" {host:NOTICE()}>'}},
  ui: {parts: {row, output, policy}},
  seed: {json: {policy: {prefix: ""}, serialized: policySeed}, access: "private"},
}, {restore, authorizeProjection({requested, connection, localActions}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions?.names.includes("FORMAT") === true && approved.has(connection?.principalId)};
}});
let notices = 0;
export const application = hsonLiveHost.create({name: "standing-parts", dispose: () => locus.dispose(),
  actions: {NOTICE: {target: "host", authority: "locus", authorize: () => true, handler() { notices++; }}},
});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.GET("/withheld", locus.doc.must("page"));
application.GET("/notices", () => Response.json(notices));
application.GET("/sessions", () => Response.json(locus.session.debug().sessions
  .filter(session => session.state === "attached").map(session => session.sessionId)));
application.POST("/rights", async request => {
  const {id, grant, disclose = true} = await request.json();
  if (grant) approved.add("late-writer");
  else approved.delete("late-writer");
  await locus.session.get(id).update({libraries: ["page"], systemFeatures: disclose ? ["interactions"] : []});
  return Response.json({rev: locus.rev});
});
application.POST("/policy", async request => {
  const input = await request.json();
  const policy = typeof input === "object" ? input : {prefix: input};
  await locus.stage(writer => {
    const seed = writer.data.must("seed");
    seed.at(["policy"]).replace(policy);
    seed.at(["serialized"]).set(JSON.stringify({policy}, null, 2));
  });
  return Response.json({rev: locus.rev});
});
application.POST("/move", async () => {
  await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(0, 1));
  return Response.json({rev: locus.rev});
});
application.POST("/replace", async () => {
  await locus.stage(writer => {
    const document = writer.doc.must("page");
    document.at([1, 0, 1]).delete();
    document.at([1, 0]).asElement().insert(1,
      hsonTransform.fromHson('<article <output "waiting"/> <span "pending"/> <small "Status: pending! Again pending."/>/>').toNode().$_content[0]);
  });
  return Response.json({rev: locus.rev});
});
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writer") ?? "guest", anonymous: false}}),
};
