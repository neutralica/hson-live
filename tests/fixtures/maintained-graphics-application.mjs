import { Hson, hsonLiveHost, hsonLiveMap, hsonTransform } from "hson-live";
import { ROUND, DETAIL, SIZED, DEFERRED, UNSIGNED } from "./maintained-graphics-handler.mjs";

const label = Hson.part`<hson:part:output num:x=%{x} data-x=^{x} "Nested X: ^{x}"/>`;
const panel = Hson.part`<hson:part:section class="panel"
  num:x=?{local:ROUND(?{move «x»}) OR 0}
  num:y=?{local:ROUND(?{move «y»}) OR 0}
  obj:detail=?{local:DETAIL(?{move «x»}) OR <active false>}
  obj:settings=?{settings}
  str:level=?{track «value» OR "0"}
  data-intensity=^{x}
  <input type="range" min="0" max="100" value=?{settings «start»} event:track={
    <hson:event on:input :value:str=^{input.target.value} ..>
  }/>
  <button disabled=^{detail.active} title="Level ^{level}" data-level=?{track «value» OR 0} "Level"/>
  <div class="readout" style="
    display: grid;
    gap: 1rem;
  " title="X: ^{x}, Y: ^{y}; ^{settings.caption}" "X: ^{x}, Y: ^{y}"/>
  <hson-part @:label lib:at=ui/label :x:num=^{x}/>
  <svg width="180" height="100" viewBox="0 0
    ?{settings «viewWidth» OR "180"} 100" event:move={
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

const scalar = Hson.part`<hson:part:output id="sized"
  event:sample={<hson:event on:click :n:num=^{click.detail}>}
  str:value=?{local:SIZED(?{sample «n»}) OR "ready"}
  str:marker=?{settings «caption»}
  data-bare=^{value} data-quoted="^{value}|^{value}|^{marker}"
  "^{value}|^{value}|^{marker}"
/>`;
const fallback = Hson.part`<hson:part:output id="fallback"
  event:sample={<hson:event on:click :n:num=^{click.detail}>}
  str:value=?{local:SIZED(?{sample «n»}) OR ?{fallbackValues «text»}}
  data-bare=^{value} data-quoted="prefix ^{value} suffix" "^{value}"
/>`;
const fixed = Hson.part`<hson:part:main data:arg=?{settings «fixed»} data:rows=?{settings «rows»}
  <hson-part @:target lib:at=ui/target :arg:data=^{arg}/>
  <i for:item=^{rows}/>
/>`;
const target = Hson.part`<hson:part:p id="continuing" data:arg=%{arg} title=^{arg.label}
  event:check={<hson:event on:click once {host:CHECK(<'check' ^{arg}>)}>}
  "?{settings «shown»}"
/>`;

const dynamic = Hson.part`<hson:part:main data:arg=?{settings «fixed»} data:rows=?{settings «rows»}
  <hson-part @:target lib:at=ui/readout :arg:data=^{arg}/> <i for:item=^{rows}/>
/>`;
const readout = Hson.part`<hson:part:section class="continuity" data:arg=%{arg}
  event:sample={<hson:event on:pointer:move :n:num=^{pointer.offsetX}>}
  event:check={<hson:event on:click once {host:CHECK(<'check' ^{arg}>)}>}
  num:n=?{sample «n» OR 0}
  str:answer=?{local:DEFERRED(?{sample «n»}) OR "waiting"}
  title=^{arg.label} data-absent=^{arg.absent?} data-sample=^{n} data-answer=^{answer}
  <span class="authority" "?{settings «shown»}"/>
  <span class="local" "^{n}/^{answer}"/>
/>`;

// The pointer supplies two native CSS variables through the Part. The inherited
// declarations handle the actual opacity and translation of the moving child.
const pointerMeter = Hson.part`<hson:part:section .pointer-meter .interactive
  num:intensity=?{local:ROUND(?{track «x»}) OR 0}
  obj:sample=?{local:DETAIL(?{track «x»}) OR <active false>}
  obj:settings=?{settings}
  event:track={<hson:event on:pointer:move :x:num=^{pointer.offsetX} :y:num=^{pointer.offsetY}>}
  --intensity=^{intensity}
  --distance=?{track «y» OR 0}
  --offset="calc(^{settings.shift} * 1px)"
  --track-color=^{settings.lang?}
  style="height: 100px; background: white"
  <div .pointer-marker/>
  <span @:structured .property-probe style=<> --probe=^{settings.probe?}/>
  <span @:opaque .property-probe style="color:red" --probe=^{settings.probe?}/>
  <span @:synthesized .property-probe --probe=^{settings.probe?}/>
  <span .event-property-probe style=<> --sample=?{track «x» OR null}/>
  <span .local-style-probe style=<> --sample=^{sample.label?}/>
  <span .local-style-probe style="" --sample=^{sample.label?}/>
  <span .local-style-probe --sample=^{sample.label?}/>
/>`;
const pointerCss = `#meters { --track-color: gray; }
.property-probe, .event-property-probe, .local-style-probe { display: none; }
.property-probe { opacity: var(--probe, .5); }
.pointer-marker {
  width: 40px; height: 40px; pointer-events: none;
  color: var(--track-color);
  background: currentColor;
  opacity: calc(.1 + var(--intensity) / 200);
  transform: translateY(calc(var(--distance) * 1px + var(--offset)));
}`;

export async function create({includeOversizedFallback = false} = {}) {
  let checks = 0;
  const locus = hsonLiveMap.locus.create({
    settings: {access: "shared", json: {start: 10, radius: 5, fill: "red", shift: 0, caption: "first", lang: "en",
      link: "#legacy", fixed: {label: "Public"}, rows: [0], shown: "Before"}},
    fallbackValues: includeOversizedFallback
      ? {json: {text: "q".repeat(540000)}}
      : {access: "shared", json: {text: "q".repeat(60000)}},
    unsignedView: {queries: {
      label: Hson.query`<hson:query ?{local:UNSIGNED(?{settings «caption»}) OR "Unsigned fallback"}>`,
    }},
    ui: {parts: {panel, label, scalar, fixed, target, fallback, dynamic, readout, pointerMeter,
      unsigned: Hson.part`<hson:part:output id="unsigned" "?{unsignedView/label}"/>`,
    }},
    page: {access: "shared", document: Hson.document`<html
      <head <style "${css}"/>/>
      <body <main <hson-part @:left lib:at=ui/panel/> <hson-part @:right lib:at=ui/panel/>/>/>
    />`},
    pointer: {access: "shared", document: Hson.document`<html
      <head <style "${pointerCss}"/>/>
      <body <main #meters <hson-part @:left lib:at=ui/pointerMeter/> <hson-part @:right lib:at=ui/pointerMeter/>/>/>
    />`},
    budget: {access: "shared", document: Hson.document`<div <hson-part lib:at=ui/scalar/> <hson-part @:fixed lib:at=ui/fixed/>/>`},
    continuity: {access: "shared", document: Hson.document`<div <hson-part @:left lib:at=ui/dynamic/> <hson-part @:right lib:at=ui/dynamic/>/>`},
    unsigned: {access: "shared", document: "<main <hson-part lib:at=ui/unsigned/>/>"},
    fallback: {access: "shared", document: Hson.document`<main <hson-part lib:at=ui/fallback/>/>`},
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
      DEFERRED: {target: "local", handler: DEFERRED, signature: {
        parameters: [{name: "n", type: "num"}], result: "str", successive: false,
      }},
      UNSIGNED: {target: "local", handler: UNSIGNED},
      CHECK: {target: "host", authority: "locus", authorize: () => true, handler() { checks++; }},
    },
  });
  application.bind(locus);
  application.GET("/", locus.doc.must("page"));
  application.GET("/pointer", locus.doc.must("pointer"));
  application.GET("/budget", locus.doc.must("budget"));
  application.GET("/unsigned", locus.doc.must("unsigned"));
  application.GET("/fallback", locus.doc.must("fallback"));
  application.GET("/continuity", locus.doc.must("continuity"));
  async function replaceLeft(name, part) {
    const path = locus.doc.must(name).q("left").path();
    await locus.stage(writer => {
      const page = writer.doc.must(name);
      page.at(path).delete();
      const replacement = hsonTransform.fromHson(`<hson-part lib:at=ui/${part}/>`).toNode().$_content[0];
      page.at(path.slice(0, -1)).asElement().insert(path.at(-1), replacement);
    });
  }
  return {application, locus, replaceContinuityLeft: () => replaceLeft("continuity", "dynamic"),
    replacePointerLeft: () => replaceLeft("pointer", "pointerMeter"), checks: () => checks, async update(patch) {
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
      const replacement = hsonTransform.fromHson("<hson-part lib:at=ui/panel/>").toNode().$_content[0];
      page.at([1, 0]).asElement().insert(0, replacement);
    });
  }};
}
