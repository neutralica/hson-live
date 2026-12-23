import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

export const libraries = {
  stats: `<
    count ?{local:COUNT_WORDS(?{ draft «text» }) OR 0}
    note "visitor Data"
    lines ?{local:LINES(?{ draft «text» }) OR 0}
    progress ?{local:STEPS(?{ draft «text» }) OR 0}
  >`,
  summary: `<
    label ?{local:LABEL(<words ?{ bridge «words» } lines ?{ stats «lines» } prefix ?{ policy «prefix» OR ?{ policy «legacyPrefix» } }>) OR ?{ policy «waiting» }}
    step ?{local:STEP_LABEL(?{ stats «progress» }) OR "pending"}
    selected ?{ policy «optional» OR ?{ policy «backup» } }
  >`,
  bridge: `<words ?{ stats «count» OR 0 } origin ?{ policy «origin» OR ?{ policy «legacyOrigin» OR 1 } } snapshot ?{ stats }>`,
  caption: `<
    text ?{local:CAPTION(?{ summary «label» }) OR "waiting"}
    order ?{local:ORDER(?{ stats }) OR "waiting"}
    countOnly ?{local:COUNT_LABEL(?{ bridge «snapshot.count» }) OR "count waiting"}
    origin ?{local:ORIGIN(?{ bridge «origin» }) OR "origin waiting"}
  >`,
};

export const seed = {draft: "one two", policy: JSON.stringify({prefix: "Deck", waiting: "Counting", backup: "backup", origin: 0}, null, 2)};
export const fallback = {
  stats: {count: 0, note: "visitor Data", lines: 0, progress: 0},
  summary: {label: "Counting", step: "pending", selected: "backup"},
  bridge: {words: 0, origin: 0},
  caption: {text: "waiting", order: "waiting", origin: "origin waiting", countOnly: "count waiting"},
};

export const panel = {document: Hson.document`<hson:part:section
  <output id="draft-seed" hidden "?{seed «draft»}"/>
  <output id="policy" hidden "?{seed «policy»}"/>
  <output id="related-authority" "?{other «text»}"/>
  <textarea id="draft" event:edit "one two"/>
  <output id="label" "?{summary «label»}"/>
  <output id="step" "?{summary «step»}"/>
  <output id="selected" "?{summary «selected»}"/>
  <output id="caption" "?{caption «text»}"/>
  <output id="order" "?{caption «order»}"/>
  <output id="count-only" "?{caption «countOnly»}"/>
  <output id="origin" "?{caption «origin»}"/>
/>`, events: {edit: Hson.event`<hson:event on:input str:argument_value=^{input.target.value} {local:EDIT_DRAFT(^{argument_value})}>`}};
export const page = Hson.document`<html <head <title "Maintained writing"/>/> <body <hson-part lib:at=ui/panel/>/>/>`;

const allowed = new Set(["visitor-a", "visitor-b"]);
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared"},
  seed: {json: seed, access: "private"},
  other: {json: {text: "other"}, access: "private"},
  ...Object.fromEntries(Object.entries(fallback).map(([name, json]) => [name, {json, access: "private"}])),
  ui: {parts: {panel}},
}, {authorizeProjection({requested, connection, localActions}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions?.names.includes("COUNT_WORDS") === true && allowed.has(connection?.principalId)};
}});

export const application = hsonLiveHost.create({name: "maintained-writing", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.GET("/sessions", () => Response.json(locus.session.debug().sessions
  .filter(session => session.state === "attached").map(session => session.sessionId)));
application.GET("/authority", () => Response.json({
  rev: locus.rev, seed: locus.data.must("seed").snap([]), stats: locus.data.must("stats").snap([]),
}));
application.POST("/standing", async request => {
  const {id, granted} = await request.json();
  if (granted) allowed.add("visitor-a");
  else allowed.delete("visitor-a");
  await locus.session.get(id).update({libraries: ["page"], systemFeatures: ["interactions"]});
  return Response.json({rev: locus.rev});
});
application.POST("/authority", async request => {
  const {policy, unrelated} = await request.json();
  await locus.stage(writer => {
    if (policy !== undefined) writer.data.must("seed").at(["policy"]).set(JSON.stringify(policy, null, 2));
    if (unrelated !== undefined) writer.data.must("other").at(["text"]).set(unrelated);
  });
  return Response.json({rev: locus.rev});
});
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writing-visitor") ?? "anonymous", anonymous: false}}),
};
