import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { create_ordinary_locus_registry, register_ordinary_selection } from "../../dist/api/livehost/livehost.document-selection.js";
import { register_ordinary_access } from "../../dist/api/livehost/livehost.facade.js";
import { action_document } from "../../dist/internal/action-document.js";
import { application_hosting } from "../../dist/internal/application-admission.js";
import { deck } from "./hson-queries-deck.mts";

const counterPart = Hson.document`<hson:part:main @:counter num:n=%{amount}
  <output id="count" "^{n}"/>
  <button type="button" id="inc" event:increment "Increment"/>
/>`;
const increment = Hson.event`<hson:event on:click {host:INCREMENT()}>`;
const documentBody = '<body <hson-part lib:at=parts/control :amount:num=?{state «value»}/>/>';
const counter = '<html <head/> ' + documentBody + '/>';
const badBase = '<html <head <base href="https://foreign.invalid/"/>/> ' + documentBody + '/>';
const empty = Hson.schema`<hson:schema:data <root <>>>`;
const reader = { read: true, discloseEvents: false };
const writer = { read: true, discloseEvents: true, execute: ["INCREMENT"] };
const ok = value => ({ ok: true, value });

export async function until(predicate, description = "expected state") {
  for (let attempt = 0; attempt < 400; attempt++) {
    if (predicate()) return;
    await delay(10);
  }
  assert.fail(description);
}

export async function runDynamicFixture(options = {}) {
  const deckLocus = hsonLiveMap.locus.create(deck);
  const created = [], disposals = [], runs = [], grants = [], events = [];
  const recipients = new Map([["writer", writer], ["observer", reader]]);
  const value = locus => locus.data.state.snap(["value"]);
  let registry;
  const app = hsonLiveHost.create({ name: "ordinary-finite-witness",
    dispose: () => registry.dispose(),
    actions: {
      INCREMENT: {
        target: "host", authority: "locus", args: { schema: empty },
        authorize: context => action_document(context)?.name === "counter",
        async handler(context) {
          assert.equal(action_document(context)?.name, "counter");
          runs.push(context.origin);
          const next = context.data.state.snap(["value"]) + 1;
          await options.beforeIncrement?.(context);
          context.stage.data.state.at(["value"]).set(next);
          return { value: next };
        },
      },
      NEXT_SLIDE: {
        target: "host", authority: "locus",
        authorize: context => action_document(context)?.name === "page",
        handler(context) {
          assert.equal(action_document(context)?.name, "page");
          context.stage.data.deckState.at(["currentSlide"]).set(context.data.deckState.snap(["currentSlide"]) + 1);
        },
      },
    },
  });
  app.bind(deckLocus);
  registry = create_ordinary_locus_registry(app, {
    maxLoci: options.maxLoci ?? 3,
    async create(key) {
      await options.beforeCreate?.(key);
      if (key === "borrow-fixed") return deckLocus;
      if (key === "factory-failure") {
        const locus = hsonLiveMap.locus.create({});
        try {
          await locus.admit({
            state: { access: "private", json: { value: 0 } },
            counter: { access: "shared", document: "invalid document root" },
          });
        } finally {
          assert.equal(locus.rev, 0);
          assert.throws(() => locus.data.must("state"));
          locus.dispose();
        }
        throw new Error("The invalid admission unexpectedly succeeded.");
      }
      const timers = [];
      const locus = hsonLiveMap.locus.create({}, {
        logicalMapId: "counter",
        sessions: {
          graceMs: 250,
          credential: () => "the-same-configured-test-credential",
          schedule(delayMs, invoke) {
            const timer = { delayMs, invoke, cancelled: false };
            timers.push(timer);
            return () => { timer.cancelled = true; };
          },
        },
      });
      try {
        await locus.admit({
          state: { access: "private", json: { value: 0, secret: "P13_M6_PRIVATE_COUNTER" } },
          parts: { access: "private", parts: { control: { document: counterPart, events: { increment } } } },
          counter: { access: "shared", document: key === "bad-base" ? badBase : counter },
        });
        created.push({ key, locus, timers, handle: locus.doc.must("counter") });
        return locus;
      } catch (error) { locus.dispose(); throw error; }
    },
  }, { event: event => events.push(event), beforeDispose(locus) {
    disposals.push({ locus, value: value(locus), activity: locus.activity.snapshot(), receipts: locus.actionRequests.debug() });
    options.beforeDispose?.(locus);
  } });

  function dynamic(path, key) {
    const route = app.GET(path, () => assert.fail("ordinary selection did not dispatch"));
    register_ordinary_selection(app, route, {
      registry, key,
      document: locus => created.find(instance => instance.locus === locus).key === "foreign"
        ? deckLocus.doc.must("page") : locus.doc.must("counter"),
    });
    register_ordinary_access(route, { eventActions: ["INCREMENT"], async decide(document, id) {
      grants.push({ document, id, acquisitions: registry.diagnostics().acquisitionCount });
      await options.beforeRead?.(id);
      return recipients.get(id) ?? { read: false };
    } });
  }
  dynamic("/counter", request => new URL(request.url).searchParams.has("declined") ? undefined : randomUUID());
  dynamic("/shared", () => "shared");
  dynamic("/other", () => "shared");
  dynamic("/fault", request => new URL(request.url).searchParams.get("mode") ?? undefined);
  const page = deckLocus.doc.must("page");
  register_ordinary_access(app.GET("/deck", page), {
    eventActions: ["NEXT_SLIDE"],
    decide: (_name, id) => id === "presenter" ? { read: true, discloseEvents: true, execute: ["NEXT_SLIDE"] }
      : id === "audience" ? reader : { read: false },
  });
  let routePolicy;
  const host = await start_node_application_host({
    host: "127.0.0.1", port: 0, http2: options.http2, applications: [app],
    security: new Map([[app.name, {
      origin: () => ok(),
      authenticate(request) {
        const id = request.headers.get("x-witness-role");
        return ok(typeof id === "string" && id !== "" ? { id, anonymous: false } : { anonymous: true });
      },
      authorize: (...input) => routePolicy?.(...input) ?? ok(),
    }]]),
  });
  return {
    app, registry, deckLocus, created, disposals, runs, grants, events, value,
    url: host.httpUrl,
    advanceDeck: () => application_hosting(app).invokeOnDocument(page, "NEXT_SLIDE"),
    authorize(callback) { routePolicy = callback; },
    async dispose() { try { await host.dispose(); } finally { deckLocus.dispose(); } },
  };
}

export function assertRetired(instance) {
  assert.equal(instance.locus.activity.snapshot().state, "disposed");
  assert.equal(instance.locus.session.debug().activeSessionCount, 0);
  assert.throws(() => instance.handle.render(), /[Dd]isposed/);
}
