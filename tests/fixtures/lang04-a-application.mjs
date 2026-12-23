import { KIND } from "./lang04-a-handler.mjs";
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";

const track = Hson.event`<hson:event on:pointer:move :x:num=^{pointer.clientX} :y:num=^{pointer.clientY}>`;
const meter = {
  events: {track},
  document: `<section hson:part .tracking-surface event:track
    num:x=?{track «x» OR 0} num:y=?{track «y» OR 0}
    obj:p=?{track OR <x 0 y 0>}
    --x=^{x} --y=^{y} data-x=^{x}
    <p "^{x}/^{y}"/> <span "^{p.x}/^{p.y}"/>
    <svg <circle cx=^{x} cy=^{y}/>/>
    <hson-part lib:at=ui/readout :x:num=?{track «x» OR 0} :y:num=^{y} :title:str="X: ^{x}"/>
    <hson-part lib:at=ui/forward :point:obj=^{p}/>
    <hson-part lib:at=ui/forward :point:obj={<x ^{x} y ^{y}>}/>
  />`,
};
const readout = {
  events: {track: Hson.event`<hson:event on:pointer:down :x:num=^{pointer.clientX}>`},
  document: '<output hson:part event:track num:x=%{x} num:y=%{y} str:label=%{title} num:own=?{track «x» OR 0} title=^{label} "^{x}/^{y}:^{own}"/>',
};
const forward = Hson.part`<div hson:part obj:p=%{point}
  <hson-part lib:at=ui/point :point:obj=^{p}/>/>
`;
const point = Hson.part`<b hson:part obj:p=%{point} title="Y: ^{p.y}" "^{p.x}/^{p.y}"/>`;

export function create(count = 2) {
  const locus = hsonLiveMap.locus.create({
    ui: {parts: {meter, readout, forward, point}},
    page: {access: "shared", document: `<html <head/> <body <main ${'<hson-part lib:at=ui/meter/>'.repeat(count)}/>/>/>`},
  }, {authorizeProjection: ({requested, localActions}) => ({
    libraries: requested.libraries, systemFeatures: requested.systemFeatures, localActions: localActions !== undefined,
  })});
  const application = hsonLiveHost.create({name: "maintained-forwarding", dispose: () => locus.dispose()});
  application.bind(locus);
  application.GET("/pointer", locus.doc.must("page"));
  return {application, locus};
}

const single = {
  events: {track},
  document: '<article hson:part event:track str:id=%{id} num:x=?{track «x» OR 0} "^{id}:^{x}"/>',
};
const full = {
  events: {track},
  document: `<article hson:part event:track str:id=%{id}
    obj:p=?{track OR <x 0 y 0>} num:x=^{p.x}
    data-id=^{id} data-x=^{x} --x=^{x}
    <span "^{id}:^{p.x}"/>
    <svg <circle cx=^{x} cy=^{p.y}/>/>
    <hson-part lib:at=ui/forward :point:obj=^{p}/>
  />`,
};
const rows = cell => `<main hson:part arr:rows=?{source «rows»}
  <hson-part for:item=^{rows} lib:at=ui/${cell} :id:str=^{item.id}/>
/>`;

export function createRows(cell) {
  let information = true;
  const locus = hsonLiveMap.locus.create({
    source: {json: {rows: [{id:"A"}, {id:"B"}, {id:"C"}]}},
    ui: {parts: {single, full, forward, point, rows: {document: rows(cell)}}},
    page: {access: "shared", document: '<html <head/> <body <hson-part lib:at=ui/rows/>/>/>'},
  }, {authorizeProjection: ({requested, localActions, eventContinuity}) => ({
    libraries: requested.libraries, systemFeatures: requested.systemFeatures, localActions: localActions !== undefined,
    eventContinuity: eventContinuity?.document === "page", eventInformation: information,
  })});
  const application = hsonLiveHost.create({name: "maintained-rows", dispose: () => locus.dispose()});
  application.bind(locus);
  application.GET("/rows", locus.doc.must("page"));
  const change = apply => locus.stage(writer => apply(writer.data.must("source").at(["rows"])));
  return {application, locus,
    move: (from, to) => change(rows => rows.asArray().array.move(from, to)),
    remove: index => change(rows => rows.asArray().array.splice(index, 1)),
    insert: (index, id) => change(rows => rows.asArray().array.splice(index, 0, {id})),
    replace: (index, id) => change(rows => rows.at([index]).replace({id})),
    async grant(enabled) {
      information = enabled;
      const sessions = locus.session.debug().sessions.filter(session => session.state === "attached");
      for (const session of sessions) {
        await locus.session.get(session.sessionId).update({libraries: ["page"], systemFeatures: ["interactions"]});
      }
    },
  };
}

const sample = {
  events: {track: '<hson:event on="sample" :body:obj=^{event.detail.body} :n:num=^{event.detail.n}>'},
  document: `<article hson:part event:track
    obj:p=?{track «body» OR <x 0>} num:n=?{track «n» OR 0}
    num:v=?{track «body.deep.leaf» OR 99}
    data-x=^{p.x?} data-v=^{v} --n=^{n}
    <hson-part lib:at=ui/optional :n:num=^{n}/>
    <strong "^{v}/^{n}"/>
  />`,
};
const optional = Hson.part`<b hson:part num:n=%{n?} data-n=^{n?}/>`;
export function createSamples() {
  const locus = hsonLiveMap.locus.create({
    ui: {parts: {sample, optional, named: Hson.part`<main hson:part
      num:x=?{namedPage/sample «body.x» OR 0}
      str:kind=?{local:KIND(^{x}) OR "waiting"}
      <b "?{view/via OR 999}"/> <strong "?{namedPage/sample «n» OR 0}"/> <small "^{kind}"/> <em "?{view/required OR 996}"/>/>`}},
    page: {access: "shared", document: '<html <head/> <body <main <hson-part lib:at=ui/sample/> <hson-part lib:at=ui/sample/>/>/>/>'},
    namedPage: {access: "shared", document: '<html <head/> <body <hson-part lib:at=ui/named/>/>/>', events: {
      sample: '<hson:event on="sample" window :body:obj=^{event.detail.body} :n:num=^{event.detail.n} :opt:num=^{event.detail.opt?}>',
    }},
    view: {queries: {
      body: '<hson:query ?{namedPage/sample «body» OR <deep <leaf 0>>}>',
      via: '<hson:query ?{view/body «deep.leaf» OR 99}>',
      required: '<hson:query num:x=?{namedPage/sample «opt»} ^{x}>',
    }},
  }, {authorizeProjection: ({requested, localActions}) => ({
    libraries: requested.libraries, systemFeatures: requested.systemFeatures, localActions: localActions !== undefined,
  })});
  const application = hsonLiveHost.create({name: "maintained-samples", dispose: () => locus.dispose(),
    actions: {KIND: {target: "local", handler: KIND, signature: {
      parameters: [{name: "input", type: "data"}], result: "str", successive: false,
    }}}});
  application.bind(locus);
  application.GET("/samples", locus.doc.must("page"));
  application.GET("/named", locus.doc.must("namedPage"));
  return {application, locus};
}
