import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { register_ordinary_access } from "../../dist/api/livehost/livehost.facade.js";
import { deck } from "./hson-queries-deck.mts";

export const firstCount = 17321;
const counter = Hson.document`<html <head/> <body
  <hson-part lib:at=counterParts/control :amount:num=?{tally «displayed»}/>
/>/>`;
const increment = Hson.event`<hson:event on:click {host:INCREMENT()}>`;

export async function runOrdinaryAccessFixture({ sessions, authorizeProjection, authorizeIncrement } = {}) {
  const locus = hsonLiveMap.locus.create({
    ...deck,
    counterParts: { access: "private", parts: { control: {
      document: Hson.document`<hson:part:main @:counter num:n=%{amount}
        <output id="count" "^{n}"/>
        <button type="button" id="inc" event:increment event:privatePress "Increment"/>
      />`,
      events: {
        increment,
        privatePress: Hson.event`<hson:event on:pointer:down str:argument_secret="PRIVATE_DESCRIPTOR_VALUE" {host:PRIVATE_PRESS(<'secret' ^{argument_secret}>)}>`,
      },
    } } },
    tally: { access: "private", json: { displayed: firstCount, internal: 90976317 } },
    privateAudit: { access: "private", json: "PRIVATE_PROGRESS_INITIAL" },
    counter: { access: "shared", document: counter },
    privatePage: { access: "private", document: '<p "PRIVATE_PAGE_BODY"/>' },
    broken: { access: "shared", document: '<html <head <base href="https://outside.example/"/>/> <body/>/>' },
  }, { sessions, authorizeProjection });

  const executions = [];
  const app = hsonLiveHost.create({ name: "ordinary-access-witness", actions: {
    INCREMENT: { target: "host", authority: "locus", authorize: authorizeIncrement, handler({ data, stage }) {
      stage.data.tally.at(["displayed"]).set(data.tally.snap(["displayed"]) + 1);
      executions.push("INCREMENT");
    } },
    NEXT_SLIDE: { target: "host", authority: "locus", handler({ data, stage }) {
      stage.data.deckState.at(["currentSlide"]).set(data.deckState.snap(["currentSlide"]) + 1);
      executions.push("NEXT_SLIDE");
    } },
    UNAPPROVED: { target: "host", authority: "locus", authorize: () => true, handler() { executions.push("UNAPPROVED"); } },
  } });
  app.bind(locus);
  const writer = { read: true, discloseEvents: true, execute: ["INCREMENT"] };
  const observer = { read: true, discloseEvents: false };
  const recipients = new Map([
    ["writer", writer],
    ["observer", observer],
    ["omitted", { read: true, execute: ["INCREMENT"] }],
    ["disclosure-only", { read: true, discloseEvents: true }],
  ]);
  let onCounterDecision;
  const main = { eventActions: ["INCREMENT"], async decide(_document, principal) {
    await onCounterDecision?.(principal);
    return recipients.get(principal) ?? { read: false };
  } };
  for (const [path, name] of [["/counter", "counter"], ["/quiet", "counter"], ["/omitted", "counter"],
    ["/private", "privatePage"], ["/broken", "broken"]]) {
    register_ordinary_access(app.GET(path, locus.doc.must(name)), name === "counter" ? main
      : { eventActions: [], decide: () => ({ read: true, discloseEvents: false }) });
  }
  register_ordinary_access(app.GET("/deck", locus.doc.must("page")), {
    eventActions: ["NEXT_SLIDE"],
    decide(_document, principal) {
      if (principal === "presenter") return { read: true, discloseEvents: true, execute: ["NEXT_SLIDE"] };
      return principal === "audience" ? observer : { read: false };
    },
  });
  const diagnostics = [];
  const ok = value => ({ ok: true, value });
  const security = new Map([[app.name, { origin: () => ok(), authorize: () => ok(),
    authenticate: request => ok({ id: request.headers.get("x-witness-role") ?? "writer", anonymous: false }),
  }]]);
  const host = await start_node_application_host({
    host: "127.0.0.1", port: 0, applications: [app], security,
    log(event) { if (event.type === "hosted-document-diagnostic") diagnostics.push(event); },
  });
  return { locus, executions, recipients, diagnostics, url: host.httpUrl,
    onCounterDecision(callback) { onCounterDecision = callback; },
    async dispose() { try { await host.dispose(); } finally { locus.dispose(); } },
  };
}
