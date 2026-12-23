import assert from "node:assert/strict";
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { register_ordinary_access } from "../../dist/api/livehost/livehost.facade.js";
import { action_document } from "../../dist/internal/action-document.js";
import { application_hosting } from "../../dist/internal/application-admission.js";
import { deck } from "./hson-queries-deck.mts";

const counters = new Map([["counterLeft", "stateLeft"], ["counterRight", "stateRight"]]);
const counter = source => `<html <head/> <body
  <hson-part lib:at=counterPart/control :amount:num=?{${source} «value»}/>
/>/>`;
const empty = Hson.schema`<hson:schema:data <root <>>>`;
const writer = { read: true, discloseEvents: true, execute: ["INCREMENT"] };
const observer = { read: true, discloseEvents: false };

export async function runParticipationFixture({ authorizeIncrement, beforeIncrement } = {}) {
  const locus = hsonLiveMap.locus.create({
    ...deck,
    counterPart: { access: "private", parts: { control: {
      document: Hson.document`<main @:counter hson:part num:n=%{amount}
        <output id="count" "^{n}"/>
        <button type="button" id="inc" event:increment "Increment"/>
      />`,
      events: { increment: Hson.event`<hson:event on:click {host:INCREMENT()}>` },
    } } },
    counterLeft: { access: "shared", document: counter("stateLeft") },
    counterRight: { access: "shared", document: counter("stateRight") },
    stateLeft: { access: "private", json: { value: 10, secret: "PRIVATE_LEFT" } },
    stateRight: { access: "private", json: { value: 70, secret: "PRIVATE_RIGHT" } },
  });
  const runs = [], decisions = [], contexts = [];
  const app = hsonLiveHost.create({ name: "ordinary-participation-witness", actions: {
    INCREMENT: {
      target: "host", authority: "locus", args: { schema: empty },
      authorize(context) {
        const name = action_document(context)?.name;
        contexts.push(context);
        decisions.push({ name, epoch: context.session.epoch, sessionId: context.session.sessionId });
        return counters.has(name) && (authorizeIncrement?.(context) ?? true);
      },
      async handler(context) {
        contexts.push(context);
        const selection = action_document(context);
        const state = counters.get(selection?.name);
        assert.ok(state, "expected a trusted counter selection");
        runs.push(selection.name);
        await beforeIncrement?.(context);
        assert.equal(action_document(context), selection);
        const value = context.data.must(state).snap(["value"]) + 1;
        context.stage.data.must(state).at(["value"]).set(value);
        return { value };
      },
    },
    NEXT_SLIDE: {
      target: "host", authority: "locus",
      authorize: context => action_document(context)?.name === "page",
      handler(context) {
        assert.equal(action_document(context)?.name, "page");
        runs.push("page");
        context.stage.data.deckState.at(["currentSlide"]).set(context.data.deckState.snap(["currentSlide"]) + 1);
      },
    },
    APP: { target: "host", handler(context) {
      assert.equal(action_document(context), undefined);
      return context.applicationName;
    } },
    LOCUS: { target: "host", authority: "locus", handler(context) {
      assert.equal(action_document(context), undefined);
      context.stage.data.stateRight.at(["value"]).set(72);
    } },
  } });
  app.bind(locus);
  const documents = new Map([...counters.keys(), "page"].map(name => [name, locus.doc.must(name)]));
  const visits = ["counterLeft", "counterRight"];
  const recipients = new Map([["writer", writer], ["observer", observer]]);
  let beforeCounterDecision;
  const counterAccess = { eventActions: ["INCREMENT"], async decide(document, principal) {
    await beforeCounterDecision?.(document, principal);
    return recipients.get(principal) ?? { read: false };
  } };
  register_ordinary_access(app.GET("/counter", () => documents.get(visits.shift() ?? "counterLeft")), counterAccess);
  register_ordinary_access(app.GET("/shared", documents.get("counterLeft")), counterAccess);
  register_ordinary_access(app.GET("/deck", documents.get("page")), {
    eventActions: ["NEXT_SLIDE"],
    decide(_document, principal) {
      if (principal === "presenter") return { read: true, discloseEvents: true, execute: ["NEXT_SLIDE"] };
      return principal === "audience" ? observer : { read: false };
    },
  });
  const ok = value => ({ ok: true, value });
  let authorizeRoute;
  const host = await start_node_application_host({
    host: "127.0.0.1", port: 0, applications: [app],
    security: new Map([[app.name, { origin: () => ok(), authorize: (...input) => authorizeRoute?.(...input) ?? ok(),
      authenticate: request => ok({ id: request.headers.get("x-witness-role"), anonymous: false }),
    }]]),
  });
  return { app, locus, url: host.httpUrl, runs, decisions, contexts, recipients, documents,
    invokeOnDocument: application_hosting(app).invokeOnDocument,
    onCounterDecision(callback) { beforeCounterDecision = callback; },
    onRouteAuthorization(callback) { authorizeRoute = callback; },
    values: () => [...counters.values()].map(name => locus.data.must(name).snap(["value"])),
    async dispose() { try { await host.dispose(); } finally { locus.dispose(); } },
  };
}
