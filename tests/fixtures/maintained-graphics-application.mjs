import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";
import { ROUND, DETAIL, SIZED } from "./maintained-graphics-handler.mjs";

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
    <use href="#plain" XLINK:HREF=^{settings.link?}/>
    <circle cx=^{x} cy=^{y} r=?{settings «radius»} class="dot" fill=?{settings «fill»}
      transform="translate(^{settings.shift} 0)" xml:lang=^{settings.lang?} data-detail=^{detail.label?}/>
  />
/>`;
const css = `.panel { --intensity: attr(data-intensity type(<number>), 0); }
.panel .dot { opacity: calc(0.1 + var(--intensity) / 200); pointer-events: none; }
.panel svg { display: block; }`;

const scalar = Hson.part`<output id="sized" hson:part
  event:sample={<hson:event on:click :n:num=^{click.detail}>}
  str:value=?{local:SIZED(?{sample «n»}) OR "ready"}
  str:marker=?{settings «caption»}
  data-bare=^{value} data-quoted="^{value}|^{value}|^{marker}"
  "^{value}|^{value}|^{marker}"
/>`;
const fallback = Hson.part`<output id="fallback" hson:part
  event:sample={<hson:event on:click :n:num=^{click.detail}>}
  str:value=?{local:SIZED(?{sample «n»}) OR ?{fallbackValues «text»}}
  data-bare=^{value} data-quoted="prefix ^{value} suffix" "^{value}"
/>`;
const fixed = Hson.part`<main hson:part data:arg=?{settings «fixed»} data:rows=?{settings «rows»}
  <hson-part @:target at=ui/target :arg:data=^{arg}/>
  <i for:item=^{rows}/>
/>`;
const target = Hson.part`<p id="continuing" hson:part data:arg=%{arg} title=^{arg.label}
  event:check={<hson:event on:click once {host:CHECK(<'check' ^{arg}>)}>}
  "?{settings «shown»}"
/>`;

export async function create() {
  let checks = 0;
  const locus = hsonLiveMap.locus.create({
    settings: {access: "shared", json: {start: 10, radius: 5, fill: "red", shift: 0, caption: "first", lang: "en",
      link: "#legacy", fixed: {label: "Public"}, rows: [0], shown: "Before"}},
    fallbackValues: {json: {text: "q".repeat(540000)}},
    ui: {parts: {panel, label, scalar, fixed, target, fallback}},
    page: {access: "shared", document: Hson.document`<html
      <head <style "${css}"/>/>
      <body <main <hson-part @:left at=ui/panel/> <hson-part @:right at=ui/panel/>/>/>
    />`},
    budget: {access: "shared", document: Hson.document`<div <hson-part at=ui/scalar/> <hson-part @:fixed at=ui/fixed/>/>`},
    fallback: {access: "shared", document: Hson.document`<main <hson-part at=ui/fallback/>/>`},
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
      SIZED: {target: "local", handler: SIZED, signature: {
        parameters: [{name: "sample", type: "num"}], result: "str", successive: false,
      }},
      CHECK: {target: "host", authority: "locus", authorize: () => true, handler() { checks++; }},
    },
  });
  application.bind(locus);
  application.GET("/", locus.doc.must("page"));
  application.GET("/budget", locus.doc.must("budget"));
  application.GET("/fallback", locus.doc.must("fallback"));
  return {application, locus, checks: () => checks, async update(patch) {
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
