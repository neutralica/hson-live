import { readFile } from "node:fs/promises";
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

export const initial = JSON.stringify([{id: "a", title: "First", variant: "primary", children: [{id: "shared", title: "One"}, {id: "peer", title: "Two"}]},
  {id: "b", title: "Second", variant: "secondary", children: [{id: "shared", title: "Three"}]}]);
export const note = "Authority note";
export const notePart = Hson.part`<hson:part:aside <span part:optional id="note" "?{visitor «caption»}"/>/>`;
export const panel = Hson.part`<hson:part:main
  <output id="seed" hidden "?{seed «text»}"/>
  <textarea id="editor" event:edit={<hson:event on:input str:argument_value=^{input.target.value} {local:EDIT(^{argument_value})}>}/>
  <section @:rows id="rows"/>
  <aside id="neighbor" "Neighbor"/>
  <button id="submit"
    event:submit={<hson:event on:click num:argument_x=^{click.clientX} {host:SUBMIT(<'x' ^{argument_x}>)}
      pend {local:OUTCOME(^{settlement.status} ^{args.0.x})}
      ok {local:OUTCOME(^{settlement.status} ^{args.0.x} ^{result.message})}
      fail {local:OUTCOME(^{settlement.status} ^{args.0.x})}
      unk {local:OUTCOME(^{settlement.status} ^{args.0.x})}
    >} "Submit"
  />
  <button id="preview-trigger" event:preview={<hson:event on:click {local:PREVIEW()}>} "Preview"/>
  <div id="preview" <p "Preview waiting"/>/>
/>`;
export const decoration = Hson.part`<hson:part:output str:caption=?{local:FORMAT(?{item «title»}) OR "Waiting"} str:selected=^{caption OR "Fallback"} str:display="Result ^{selected}" title=^{display} "^{display}"/>`;
export const headline = {...Hson.part`<hson:part:h3 .headline
  title="?{item «title»}" --alpha=?{item «score» OR 0} --marker="score-?{item «score» OR 0}"
  "?{item «title»} · ?{item «score» OR 0}"
  <span .visitor-style-probe hidden style=<> --probe=?{item «probe» OR null}/>
  <span .visitor-style-probe hidden style="" --probe=?{item «probe» OR null}/>
  <span .visitor-style-probe hidden --probe=?{item «probe» OR null}/>
/>`, css: {opacity: "calc(.2 + var(--alpha) / 100)"}};
export const control = Hson.part`<hson:part:button event:pick={<hson:event on:click once num:argument_x=^{click.clientX} {local:PICK(^{argument_x})}>} "Pick"/>`;
export const child = {...Hson.part`<hson:part:li str:origin=%{origin}
  event:pick={<hson:event on:click once num:argument_x=^{click.clientX} str:argument_origin=^{origin} {local:PICK(^{argument_x} ^{argument_origin})}
    ok {local:NESTED(^{args.0} ^{args.1})}
  >} "?{item «title»}"/>`, css: {color: "rgb(0, 130, 0)"}};
export const primary = {...Hson.part`<hson:part:article <hson-part lib:at=ui/headline/> <hson-part lib:at=ui/control/> <hson-part lib:at=ui/decoration/> <ul id="kids"/>/>`, css: {color: "rgb(180, 0, 0)"}};
export const secondary = {...Hson.part`<hson:part:article <hson-part lib:at=ui/headline/> <hson-part lib:at=ui/control/> <hson-part lib:at=ui/decoration/> <ul id="kids"/>/>`, css: {color: "rgb(0, 0, 180)"}};
export const page = Hson.document`<html <head <title "Visitor composition"/> <style ".visitor-style-probe { opacity: var(--probe, .5); }"/>/> <body <hson-part @:panel lib:at=ui/panel/> <hson-part lib:at=ui/notePart/>/>/>`;

const restore = await readFile(new URL("./saved-visitor-cut.json", import.meta.url), "utf8")
  .then(text => JSON.parse(text), error => { if (error.code !== "ENOENT") throw error; });
export const locus = hsonLiveMap.locus.create({
  page: {document: page, access: "shared", events: {
    namedSubmit: Hson.event`<hson:event on:key:up num:argument_x=77 {host:SUBMIT(<'x' ^{argument_x}>)}
      ok {local:OUTCOME(^{settlement.status} ^{args.0.x} ^{result.message})}
    >`,
  }},
  seed: {json: {text: initial}, access: "private"},
  visitor: {json: {caption: note}, access: "private"},
  ui: {parts: {panel, notePart, headline, control, decoration, child, primary, secondary}},
}, {restore, authorizeProjection({requested, connection, localActions}) {
  return {libraries: requested.libraries, systemFeatures: requested.systemFeatures,
    localActions: localActions?.names.includes("FORMAT") === true && connection?.principalId === "writer"};
}});

const calls = [];
export const application = hsonLiveHost.create({name: "visitor-regions", dispose: () => locus.dispose(),
  actions: {SUBMIT: {target: "host", authority: "locus", args: {required: true, schema: Hson.schema`<hson:schema:data <root <'x' <number>>>>`},
    authorize: () => true,
    async handler(_context, args) {
      const {x} = args.materialize();
      calls.push(x);
      if (x === 22) throw new Error("Known application failure.");
      return {message: "Accepted " + x};
    }}}});
application.GET("/calls", () => Response.json(calls));
application.bind(locus);
application.GET("/", locus.doc.must("page"));
application.POST("/move", async () => {
  await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(2, 3));
  return Response.json({rev: locus.rev});
});
application.GET("/cut", () => Response.json(locus.cut()));
application.GET("/revision", () => Response.json({rev: locus.rev}));
export const security = {
  origin: () => ({ok: true}), authorize: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-writer") ?? "guest", anonymous: false}}),
};
