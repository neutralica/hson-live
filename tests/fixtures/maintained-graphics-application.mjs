import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";
import { ROUND, DETAIL } from "./maintained-graphics-handler.mjs";

const label = Hson.part`<output hson:part num:x=%{x} data-x=^{x} "Nested X: ^{x}"/>`;
const panel = Hson.part`<section hson:part class="panel"
  num:x=?{local:ROUND(?{move «x»}) OR 0}
  num:y=?{local:ROUND(?{move «y»}) OR 0}
  obj:detail=?{local:DETAIL(?{move «x»}) OR <active false>}
  obj:settings=?{settings}
  str:level=?{track «value» OR "0"}
  data-intensity=^{x}
  <input type="range" min="0" max="100" value=?{settings «start»} event:track={
    <hson:event on:input :value:str=^{input.target.value}>
  }/>
  <button disabled=^{detail.active} title="Level ^{level}" data-level=?{track «value» OR 0} "Level"/>
  <div class="readout" title="X: ^{x}, Y: ^{y}; ^{settings.caption}" "X: ^{x}, Y: ^{y}"/>
  <hson-part @:label at=ui/label :x:num=^{x}/>
  <svg width="180" height="100" viewBox="0 0 180 100" event:move={
    <hson:event on:pointer:move :x:num=^{pointer.offsetX} :y:num=^{pointer.offsetY}>
  }
    <rect width="180" height="100" fill="#ddd"/>
    <circle cx=^{x} cy=^{y} r=?{settings «radius»} class="dot" fill=?{settings «fill»}
      transform="translate(^{settings.shift} 0)" xml:lang=^{settings.lang?} data-detail=^{detail.label?}/>
  />
/>`;
const css = `.panel { --intensity: attr(data-intensity type(<number>), 0); }
.panel .dot { opacity: calc(0.1 + var(--intensity) / 200); pointer-events: none; }
.panel svg { display: block; }`;

export async function create() {
  const locus = hsonLiveMap.locus.create({
    settings: {access: "shared", json: {start: 10, radius: 5, fill: "red", shift: 0, caption: "first", lang: "en"}},
    ui: {parts: {panel, label}},
    page: {access: "shared", document: Hson.document`<html
      <head <style "${css}"/>/>
      <body <main <hson-part @:left at=ui/panel/> <hson-part @:right at=ui/panel/>/>/>
    />`},
  }, {authorizeProjection: ({requested, localActions}) => ({
    libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions !== undefined, eventInformation: true,
  })});
  const application = hsonLiveHost.create({
    name: "maintained-graphics", dispose: () => locus.dispose(),
    actions: {
      ROUND: {target: "local", handler: ROUND, signature: {
        parameters: [{name: "value", type: "num"}], result: "num", successive: false,
      }},
      DETAIL: {target: "local", handler: DETAIL, signature: {
        parameters: [{name: "value", type: "num"}], result: {object: [{name: "active", type: "bool"}, {name: "label", type: "str", optional: true}]}, successive: false,
      }},
    },
  });
  application.bind(locus);
  application.GET("/", locus.doc.must("page"));
  return {application, locus, async update(patch) {
    await locus.stage(writer => {
      const settings = writer.data.must("settings");
      for (const [name, value] of Object.entries(patch)) {
        if (value === undefined) settings.at([name]).delete();
        else settings.at([]).asObject().object.setKey(name, value);
      }
    });
  }, async replaceLeft() {
    await locus.stage(writer => {
      const page = writer.doc.must("page");
      page.at([1, 0, 0]).delete();
      const replacement = hsonTransform.fromHson("<hson-part at=ui/panel/>").toNode().$_content[0];
      page.at([1, 0]).asElement().insert(0, replacement);
    });
  }};
}
