import assert from "node:assert/strict";
import { Hson, hsonLiveHost, hsonLiveMap } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { register_ordinary_access } from "../../dist/api/livehost/livehost.facade.js";
import { internal_livemap_aggregate_authority } from "../../dist/api/livemap/livemap.internal.js";
import { locus_retirement_internal } from "../../dist/api/locus/locus.retirement.internal.js";
import { action_document } from "../../dist/internal/action-document.js";
import { locus_map_internal } from "../../dist/internal/governor-maps.js";
import { deck } from "./hson-queries-deck.mts";

export const active = "presentation/activeSlide";
export const peerActive = "peerSlides/activeSlide";
const sources = new Map([["page", "deckState"], ["peer", "peerState"]]);
const peer = Hson.document`<html <head <title "Peer"/>/> <body <main @:page id="peer"
  <hson-part @:current lib:at=components/slide :slide:data=?{peerSlides/activeSlide}/>
  <hson-part @:navigation lib:at=components/navigation/>
/>/>/>`;
const peerQuery = Hson.query`<hson:query
  data:slides=?{deckData «slides»}
  num:current=?{peerState «currentSlide»}
  <pick for::ix=^{slides} where={^{ix} IS ^{current}}>
>`;

export function retirementFixture(options = {}) {
  const locus = hsonLiveMap.locus.create({
    ...deck, peer: { access: "shared", document: peer },
    peerState: { json: { currentSlide: 0 } },
    peerSlides: { queries: { activeSlide: peerQuery } },
  }, {
    authorizeProjection: ({ requested }) => options.authorizeProjection?.(requested) ?? requested,
    local: [{ name: "localDraft", initializer: { json: { draft: "client-only" } } }],
  });
  const map = locus_map_internal(locus);
  const aggregate = internal_livemap_aggregate_authority(map);
  const port = locus_retirement_internal(locus);
  const binding = name => {
    const found = aggregate.libraryBindings().find(entry => entry.name === name);
    assert.ok(found, name);
    return found;
  };
  const query = name => {
    const lifetime = aggregate.queryLifetime(name);
    assert.ok(lifetime, name);
    return { name, lifetime };
  };
  const select = (libraries = [], queries = []) => ({ libraries: libraries.map(binding), queries: queries.map(query) });

  const runs = [];
  const app = hsonLiveHost.create({
    name: "ordinary-retirement-witness",
    actions: {
      NEXT_SLIDE: {
        target: "host", authority: "locus",
        authorize(context) {
          const name = action_document(context)?.name;
          return sources.has(name) && (options.authorizeAction?.(name) ?? true);
        },
        async handler(context) {
          const name = action_document(context)?.name;
          const source = sources.get(name);
          assert.ok(source);
          runs.push(name);
          await options.beforeAction?.(name);
          context.stage.data.must(source).at(["currentSlide"]).set(context.data.must(source).snap(["currentSlide"]) + 1);
        },
      },
    },
  });
  app.bind(locus);
  const access = { eventActions: ["NEXT_SLIDE"], decide: () => ({ read: true, discloseEvents: true, execute: ["NEXT_SLIDE"] }) };
  const routes = new Map();
  for (const name of sources.keys()) {
    routes.set(name, app.GET("/" + name, () => locus.doc.must(name)));
    register_ordinary_access(routes.get(name), access);
  }
  return { locus, map, aggregate, port, binding, query, select, app, runs,
    async listen() {
      const ok = value => ({ ok: true, value });
      const host = await start_node_application_host({ host: "127.0.0.1", port: 0, applications: [app],
        security: new Map([[app.name, { origin: () => ok(), authorize: () => ok(),
          authenticate: () => ok({ id: "retirement-writer", anonymous: false }) }]]),
      });
      return { url: host.httpUrl, dispose: () => host.dispose() };
    },
    async dispose() { try { await app.dispose(); } finally { locus.dispose(); } },
  };
}
