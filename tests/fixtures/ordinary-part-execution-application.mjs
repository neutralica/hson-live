import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";
import { DISTANCE } from "./ordinary-part-execution-handler.mjs";

const inline = Hson.part`<hson:part:output
  event:move={
    <hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>
  }
  num:distance=?{local:DISTANCE(
    ?{move «x»}
    ?{move «y»}
  ) OR 0}
  num:forwarded=^{distance OR 9}
  str:readout="Distance: ^{distance}"
  <span "^{readout}"/>
  <hson-part @:copy lib:at=ui/readout :value:num=^{forwarded}/>
  <small "?{move «x» OR 0}"/>
/>`;
const separate = {
  document: `<hson:part:output event:move
    num:distance=?{local:DISTANCE(?{move «x»} ?{move «y»}) OR 0}
    num:forwarded=^{distance OR 9}
    str:readout="Distance: ^{distance}"
    <span "^{readout}"/>
    <hson-part @:copy lib:at=ui/readout :value:num=^{forwarded}/>
  />`,
  events: { move: Hson.event`<hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>` },
};
const literal = Hson.part`<hson:part:output
  num:distance=?{local:DISTANCE(3 4) OR 1}
  num:forwarded=^{distance OR 9}
  str:message="Result ^{distance}"
  num:downstream=?{local:DISTANCE(^{forwarded} 12) OR 0}
  <span title="^{message}" "^{message}: ^{downstream}"/>
  <small "?{view/label}"/>
/>`;
const fallback = Hson.part`<hson:part:output "?{view/distance OR 0}"/>`;
const mixed = Hson.part`<hson:part:output
  <strong "?{view/mixedDistance OR 0}"/>
  <em "?{view/mixedDependent OR 0}"/>
/>`;
const leading = Hson.part`<hson:part:section
  <hson-part @:meter lib:at=ui/inline/>
  <small "?{view/mixedOther OR 0}"/>
/>`;
const gap = Hson.part`<hson:part:output "?{view/gapDistance OR 0}"/>`;
const late = Hson.part`<hson:part:output <strong "?{view/lateDistance OR 0}"/>/>`;
const readout = Hson.part`<hson:part:b num:value=%{value} "^{value}"/>`;
const windowMove = Hson.event`<hson:event on:pointer:move window :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>`;
const page = part => ({
  access: "shared",
  document: `<html <head/> <body <main <hson-part @:left lib:at=ui/${part}/> <hson-part @:right lib:at=ui/${part}/>/>/>/>`,
});

export async function create() {
  let execution = true, information = true;
  const locus = hsonLiveMap.locus.create({
    ui: { parts: { inline, separate, literal, readout, fallback, mixed, leading, late, gap } },
    hidden: {json: {value: 0}},
    settings: {access: "shared", json: {height: 12}},
    view: {queries: {
      label: Hson.query`<hson:query num:height=?{settings «height»} str:label="Height ^{height}" ^{label}>`,
      distance: Hson.query`<hson:query ?{local:DISTANCE(?{fallbackPage/move «x»} ?{fallbackPage/move «y»}) OR ?{fallbackPage/backup «x»}}>`,
      mixedDistance: Hson.query`<hson:query ?{local:DISTANCE(?{mixedPage/move «x»} ?{mixedPage/move «y»}) OR 0}>`,
      mixedDependent: Hson.query`<hson:query ?{local:DISTANCE(?{view/mixedDistance} 0) OR 0}>`,
      mixedOther: Hson.query`<hson:query ?{local:DISTANCE(?{mixedPage/other «x»} 0) OR 0}>`,
      gapDistance: Hson.query`<hson:query ?{local:DISTANCE(?{gapPage/move «x»} ?{settings «height»}) OR 0}>`,
      lateDistance: Hson.query`<hson:query ?{local:DISTANCE(?{latePage/move «x»} ?{latePage/move «y»}) OR 0}>`,
    }},
    fallbackPage: {
      ...page("fallback"),
      events: {
        move: windowMove,
        backup: Hson.event`<hson:event on:pointer:down window :x:num=^{pointer.clientX}>`,
      },
    },
    gapPage: {...page("gap"), events: {move: windowMove}},
    inlinePage: page("inline"),
    literalPage: page("literal"),
    mixedPage: {
      access: "shared",
      document: "<html <head/> <body <main <hson-part @:first lib:at=ui/leading/> <hson-part @:second lib:at=ui/inline/> <hson-part @:named lib:at=ui/mixed/>/>/>/>",
      events: {move: windowMove, other: Hson.event`<hson:event on:pointer:down window :x:num=^{pointer.clientX}>`},
    },
    latePage: {
      access: "shared",
      document: "<html <head/> <body <main <hson-part @:named lib:at=ui/late/>/>/>/>",
      events: {move: windowMove},
    },
  }, { authorizeProjection: ({requested, localActions}) => ({
    libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: execution && localActions !== undefined, eventInformation: information,
  }) });
  await locus.admit({ separatePage: page("separate") });
  const application = hsonLiveHost.create({ name: "ordinary-part-computation", dispose: () => locus.dispose(),
    actions: { DISTANCE: { target: "local", handler: DISTANCE, signature: {
      parameters: [{name: "x", type: "num"}, {name: "y", type: "num"}], result: "num", successive: false,
    } } },
  });
  application.bind(locus);
  application.GET("/gap", locus.doc.must("gapPage"));
  application.GET("/inline", locus.doc.must("inlinePage"));
  application.GET("/separate", locus.doc.must("separatePage"));
  application.GET("/literal", locus.doc.must("literalPage"));
  application.GET("/fallback", locus.doc.must("fallbackPage"));
  application.GET("/mixed", locus.doc.must("mixedPage"));
  application.GET("/late", locus.doc.must("latePage"));
  return {application, locus, async setData(library, member, value) {
    await locus.stage(writer => writer.data.must(library).at([member]).set(value));
  }, async edit(kind) {
    await locus.stage(writer => {
      const main = writer.doc.must("inlinePage").at([1, 0]).asElement();
      if (kind === "remove" || kind === "replace") writer.doc.must("inlinePage").at([1, 0, 0]).delete();
      if (kind === "replace") main.insert(0, hsonTransform.fromHson("<hson-part lib:at=ui/inline/>").toNode().$_content[0]);
    });
  }, async removeMixedPart() {
    await locus.stage(writer => writer.doc.must("mixedPage").at([1, 0, 0]).delete());
  }, async admitLatePart() {
    const connector = hsonTransform.fromHson("<hson-part lib:at=ui/separate/>").toNode().$_content[0];
    await locus.stage(writer => writer.doc.must("latePage").at([1, 0]).asElement().insert(1, connector));
  }, async grant(next, document = "inlinePage") {
    execution = next.execution ?? execution;
    information = next.information ?? information;
    for (const session of locus.session.debug().sessions) {
      if (session.state !== "attached") continue;
      await locus.session.get(session.sessionId).update({libraries: [document], systemFeatures: ["interactions"]});
    }
  }};
}
