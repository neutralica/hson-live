import {Hson, hsonLiveHost, hsonLiveMap} from "hson-live";

export const copySource = '<title ?{presentation/title} result ?{presentation/whole}>';
export const parts = {
  headline: {document: Hson.document`<h1 id="headline" hson:part str:label=%{label} "^{label}"/>`},
  detail: {document: Hson.document`<output id="detail" hson:part str:label=%{label} "^{label}"/>`},
  controls: {
    document: Hson.document`<main hson:part
      <output id="operand" "?{seed «operand»}"/>
      <output id="fallback" "?{seed «fallback»}"/>
      <p id="footer" "?{seed «footer»}"/>
      <span id="optional" part:optional "?{presentation/seedOptional}"/>
      <button id="compute" event:compute "Computation grant"/>
      <button id="assign" event:assign "Assign a return"/>
      <button id="read" event:read "Read maintained information"/>
      <span id="viewport" event:viewport/>
    />`,
    events: {
      compute: Hson.event`<hson:event on:click {local:COMPUTE()}>`,
      assign: Hson.event`<hson:event on:click num:argument_code=^{click.clientX} {local:ASSIGN(<'code' ^{argument_code}>)}>`,
      read: Hson.event`<hson:event on:click {local:READ()}>`,
      viewport: Hson.event`<hson:event on:viewport:resize viewport num:argument_width=^{viewport.currentTarget.width} {local:VIEW(<'width' ^{argument_width}>)}>`,
    },
  },
};

export const documentSource = Hson.document`<html <head <title "Executable publication"/>/>
  <body
    <hson-part at=parts/headline :label:str=?{mirror «title»}/>
    <hson-part at=parts/detail :label:str=?{presentation/title}/>
    <hson-part at=parts/controls/>
  />
/>`;
export const seed = {
  operand: JSON.stringify({optional: "Available", fallback: "Fallback"}, null, 2),
  fallback: "Fallback",
  footer: "Initial footer",
  optional: "Available",
  withheld: "BL04_PRIVATE_AUTHORITY_MATERIAL",
};
let discloseEvents = true;
const standingRecipients = new Set(["standing-b"]);
export const locus = hsonLiveMap.locus.create({
  page: {document: documentSource, access: "shared"},
  seed: {access: "private", json: seed},
  mirror: {access: "private", json: {title: seed.fallback}},
  presentation: {queries: {
    title: Hson.query`<hson:query ?{seed «fallback»}>`,
    seedOptional: Hson.query`<hson:query ?{seed «optional»}>`,
  }},
  parts: {parts},
}, {authorizeProjection({requested, connection, localActions}) {
  const grants = {libraries: requested.libraries, systemFeatures: discloseEvents ? requested.systemFeatures : []};
  if (!localActions?.names.includes("COMPUTE")) return grants;
  if (localActions.route !== "/standing") return {...grants, localActions: true};
  if (standingRecipients.has(connection?.principalId)) return {...grants, localActions: true};
  // Ambient prototype values must not supply an explicit recipient grant.
  return Object.assign(Object.create({localActions: true}), grants);
}});

export const application = hsonLiveHost.create({name: "bl04-hosted-witness", dispose: () => locus.dispose()});
application.bind(locus);
for (const path of ["/return", "/current", "/producer", "/standing", "/stock"]) application.GET(path, locus.doc.must("page"));
application.GET("/statistics", () => Response.json({rev: locus.rev}));
application.GET("/standing-sessions", () => Response.json(locus.session.debug().sessions
  .filter(session => session.state === "attached").map(session => session.sessionId)));
application.POST("/change", async request => {
  const input = await request.json();
  if (Object.hasOwn(input, "events")) discloseEvents = input.events;
  if (Object.hasOwn(input, "standing")) {
    const {visitor, allow, sessionId} = input.standing;
    if (allow) standingRecipients.add(visitor);
    else standingRecipients.delete(visitor);
    await locus.session.get(sessionId).update({libraries: ["page"]});
  }
  const changed = ["operand", "footer"].filter(name => Object.hasOwn(input, name));
  if (changed.length) await locus.stage(writer => {
    for (const name of changed) writer.data.must("seed").at([name]).set(input[name]);
  });
  return Response.json({rev: locus.rev});
});

export const security = {
  origin: () => ({ok: true}),
  authenticate: request => ({ok: true, value: {id: request.headers.get("x-hson-witness") ?? "build", anonymous: false}}),
  authorize: () => ({ok: true}),
};
