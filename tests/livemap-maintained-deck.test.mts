import type { DataObjectInput } from "../src/core/data-value.types.ts";
import { internal_document_subject_logical_path } from "../src/api/livemap/livemap.document.logical.ts";
import { resolve_document_scoped_quad } from "../src/api/livemap/livemap.document.scoped-quad.ts";
import { validate_document_path as path, document_path_is_prefix, resolve_document_path } from "../src/api/livemap/livemap.document.path.ts";
import { assert_correspondence, assert_affected_owners, observe_consequences } from "./helpers/receiving-consequence.mts";
import { capture_current_test_snapshot, open_test_ordinary_receiver, publish_test_stage, publish_test_writes } from "./helpers/authority-current.mts";
import { make_livemap_client_composition_from_portable_aggregate_internal } from "../src/api/livemap/livemap.libraries.ts";
import type { DocumentGraphOp } from "../src/api/livemap/livemap.document.lineage.ts";
import type { LiveMapAggregateCommit } from "../src/api/livemap/livemap.library.ts";
import assert from "node:assert/strict";
import { make_livemap_staged_writer } from "../src/api/livemap/livemap.staged.ts";
import { test } from "node:test";
import { bind_locus_http, Hson, hsonLiveMap, hsonTransform } from "../src/index.ts";
import type { Locus } from "../src/types/locus.types.ts";
import type { LocusProjectionAuthorizer } from "../src/types/locus.projection.types.ts";
import type { LiveMapCommit } from "../src/types/livemap.types.ts";
import { decode_hosted_root, decode_portable_aggregate_commit, make_portable_aggregate_commit, PORTABLE_AGGREGATE_COMMIT_FORMAT } from "../src/api/livemap/livemap.hosted.ts";
import { decode_livemap_replay_payload } from "../src/api/livemap/livemap.transport.ts";
import { INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME } from "../src/internal/interaction-storage.ts";
import { decode_document_scoped_operation } from "../src/api/livemap/livemap.document.scoped-effects.ts";
import { parse_authored_document_library } from "../src/api/livemap/livemap.document.quad-authoring.ts";
import { is_Node } from "../src/core/node-guards.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { echo_map_internal, locus_map_internal } from "../src/internal/governor-maps.ts";
import { action_event_arguments } from "../src/internal/action-args.ts";
import { fixed_event_application, read_event_argument_plan } from "../src/internal/event-argument-plan.ts";
import type { OrderedProjectedValue } from "../src/core/ordered-projected-value.ts";
import { interaction_descriptors_from_root } from "../src/internal/interaction-partitions.ts";
import { ordered_projected_value_at } from "../src/core/ordered-projected-value-mutation.ts";
import { projected_value_from_hson_node } from "../src/core/projected-value-graph.ts";
import { deck } from "./fixtures/hson-queries-deck.mts";
function selectedValue(descriptor: OrderedProjectedValue | undefined) {
  assert.ok(descriptor);
  const plan = ordered_projected_value_at(descriptor, ["eventArgs"]);
  assert.ok(plan);
  return action_event_arguments(fixed_event_application(read_event_argument_plan("click", plan))?.data)
    ?.entries()?.find(([name]) => name === "value")?.[1].scalar();
}

async function receiver(locus: Locus, libraries = ["page"], withInteractions = false) {
  const session = await locus.session.create({
    libraries, ...(withInteractions ? { systemFeatures: ["interactions"] as const } : {}),
  });
  const frames: string[] = [];
  const binding = bind_locus_http(locus, { endpoint: "/h1" });
  const transport = hsonLiveMap.echo.transport.http({ endpoint: "http://deck.test/h1", async fetch(input, init) {
    const response = await binding.handle(new Request(input, init), {});
    if (response.body === null) return response;
    if (!response.headers.get("content-type")?.includes("ndjson")) {
      frames.push(await response.clone().text());
      return response;
    }
    let pending = "";
    const decoder = new TextDecoder();
    const body = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        pending += decoder.decode(chunk, { stream: true });
        const lines = pending.split("\n");
        pending = lines.pop()!;
        frames.push(...lines.filter(Boolean));
        controller.enqueue(chunk);
      },
    }));
    return new Response(body, { status: response.status, headers: response.headers });
  } });
  const echo = await hsonLiveMap.echo.create({ now: structuredClone(session.now()), credential: session.credential!, transport });
  return { echo, session, frames, dispose() { echo.dispose(); transport.dispose(); binding.dispose(); } };
}

async function until(condition: () => boolean, message: string) {
  for (let retry = 0; retry < 300; retry++) {
    if (condition()) return;
    await new Promise(resolve => setTimeout(resolve, 5));
  }
  assert.fail(message);
}

async function caught(echo: Awaited<ReturnType<typeof receiver>>["echo"], locus: Locus) {
  await until(() => echo.sync.status === "caught_up" && echo.sync.appliedRev === locus.rev, "Deck receiver did not catch up.");
}

const privateMaterial = /PRIVATE_(?:DECK|SLIDE)|deckData|deckState|presentation\/activeSlide|hson:query|hson-part|slide:data|\?\{|for::ix|ix IS current/;

function blockCount(html: string) {
  const first = html.match(/<div[^>]+class="column"[^>]*>(.*?)<\/div>/s);
  assert.ok(first);
  return first[1]!.match(/<(?:h1|p|pre)(?:\s|>)/g)?.length ?? 0;
}

function effects(frames: readonly string[]) {
  return frames.flatMap(raw => {
    const message = JSON.parse(raw);
    if (message.type !== "commit") return [];
    return message.commit.commit.operations.map((operation: { domain: string; effect?: { graph: string } }) => {
      assert.equal(operation.domain, "document");
      assert.ok(operation.effect);
      return { ...operation.effect, operation: decode_document_scoped_operation(operation.effect.graph) };
    });
  });
}

const deckWithPrivateNote = { ...deck, privateNote: { access: "private", json: { memo: "initial" } } } as const;
const authorizeDeckProjection: LocusProjectionAuthorizer = ({ requested }) => ({ libraries: requested.libraries });

test("unused staged Deck locations preserve a private write and its recipient progress", async () => {
  const outcomes = [];
  for (const access of ["none", "select", "element", "other refinements"] as const) {
    const locus = hsonLiveMap.locus.create(deckWithPrivateNote, { authorizeProjection: authorizeDeckProjection });
    const client = await receiver(locus);
    try {
      await caught(client.echo, locus);
      const start = client.frames.length;
      const page = locus.doc.must("page"), note = locus.data.must("privateNote");
      const initialPage = page.root();
      const initialReplica = client.echo.doc.must("page").root();
      const commits: LiveMapCommit[] = [];
      const stop = locus.commits.observe(commit => commits.push(commit));
      try {
        assert.equal(locus.rev, 0);
        assert.equal(note.snap(["memo"]), "initial");
        await locus.stage(writer => {
          if (access === "select") writer.doc.must("page").at([1, 0]);
          if (access === "element") writer.doc.must("page").at([1, 0]).asElement();
          if (access === "other refinements") {
            const document = writer.doc.must("page");
            document.at([0, 0, 0]).asText();
            writer.data.must("deckData").at(["slides"]).asArray();
            writer.data.must("deckState").at([]).asObject();
            assert.ok(writer.parts.must("components").slide);
          }
          writer.data.must("privateNote").at(["memo"]).set("new");
        });
        await caught(client.echo, locus);
      } finally { stop(); }
      assert.equal(locus.rev, 1);
      assert.equal(note.snap(["memo"]), "new");
      assert.deepEqual(page.root(), initialPage);
      assert.deepEqual(client.echo.doc.must("page").root(), initialReplica);
      assert.equal(client.echo.data("privateNote"), undefined);
      const frames = client.frames.slice(start);
      const [message] = frames.map(raw => JSON.parse(raw));
      assert.equal(frames.length, 1);
      assert.equal(message.type, "progress");
      assert.deepEqual(Object.keys(message.progress).sort(), ["incarnationId", "logicalMapId", "prevRev", "registryDigest", "rev"]);
      assert.deepEqual([message.progress.prevRev, message.progress.rev], [0, 1]);
      assert.equal(message.projectionSequence, 0);
      assert.doesNotMatch(frames[0]!, /privateNote|"memo"|"initial"|"new"/);
      assert.equal(commits.length, 1);
      assert.deepEqual(commits[0]!.operations.map(entry => entry.library), ["privateNote"]);
      outcomes.push({ revision: locus.rev, note: note.snap(), commits });
    } finally { client.dispose(); locus.dispose(); }
  }
  for (const outcome of outcomes.slice(1)) assert.deepEqual(outcome, outcomes[0]);
});

test("staged Deck shape assertions preserve qualified edits, atomic rejection and scope lifetime", async () => {
  const locus = hsonLiveMap.locus.create(deckWithPrivateNote, { authorizeProjection: authorizeDeckProjection });
  const client = await receiver(locus);
  try {
    await caught(client.echo, locus);
    const page = locus.doc.must("page"), replica = client.echo.doc.must("page");
    const note = locus.data.must("privateNote"), state = locus.data.must("deckState");
    const map = locus_map_internal(locus), aggregate = internal_livemap_aggregate_authority(map);
    assert.throws(() => aggregate.captureSelectedLibraries(["page"], false), /Scoped document capture requires Echo or a Locus cut/);
    assert.throws(() => map.batch(writer => writer.doc.must("page").at([1, 0]).asElement().attrs.set("title", "bypass")), /managed/);

    let start = client.frames.length;
    await page.at([1, 0]).asElement()!.attrs.set("title", "governed");
    await caught(client.echo, locus);
    assert.equal(replica.at([1, 0]).asElement()!.attrs.get("title"), "governed");
    assert.deepEqual(effects(client.frames.slice(start)).map(effect => effect.operation.op), ["set-attr"]);

    start = client.frames.length;
    const marker = hsonTransform.fromHson('<meta name="cr01"/>').toNode().$_content[0];
    assert.ok(is_Node(marker));
    assert.equal(page.at([0, 1]).kind(), "missing");
    await locus.stage(writer => {
      writer.data.must("privateNote").at(["memo"]).set("mixed-private");
      writer.data.must("deckState").at(["currentSlide"]).set(1);
      const head = writer.doc.must("page").at([0]).asElement();
      head.insert(1, marker);
      head.at([1]).asElement().attrs.set("content", "mixed");
    });
    await caught(client.echo, locus);
    assert.deepEqual([locus.rev, note.snap(["memo"]), state.snap(["currentSlide"])], [2, "mixed-private", 1]);
    assert.equal(page.at([0, 1]).asElement()!.attrs.get("content"), "mixed");
    assert.equal(replica.at([0, 1]).asElement()!.attrs.get("content"), "mixed");
    assert.match(replica.hson(), /Hypercontent Structured Object Notation/);
    const mixed = client.frames.slice(start), changes = effects(mixed);
    assert.deepEqual(mixed.map(raw => JSON.parse(raw).type), ["commit"]);
    assert.deepEqual(changes.map(effect => [effect.ordinal, effect.operation.op]), [[0, "insert-content"], [1, "set-attr"], [2, "replace-content"]]);
    assert.equal(changes[0].after, changes[1].before);
    assert.equal(changes[1].after, changes[2].before);
    assert.doesNotMatch(mixed[0]!, /privateNote|mixed-private|deckState/);
    const projected = JSON.parse(mixed[0]!).commit.commit;
    const receiving = internal_livemap_aggregate_authority(echo_map_internal(client.echo));
    const registry = receiving.hostedRegistry();
    const bindings = new Map(receiving.libraryBindings().map(binding => [binding.name, binding]));
    assert.throws(() => decode_portable_aggregate_commit({ ...projected, format: PORTABLE_AGGREGATE_COMMIT_FORMAT },
      { digest: projected.registryDigest }, bindings), /Hosted client operation contains missing or unexpected fields/);

    let expired: () => void = () => assert.fail("stage did not run");
    const snapshot = () => ({ rev: locus.rev, note: note.snap(), state: state.snap(), page: page.root(), replica: replica.root(), frames: client.frames.length });
    const before = snapshot();
    await locus.stage(writer => {
      const location = writer.doc.must("page").at([1, 0]).asElement();
      expired = () => location.attrs.set("title", "expired");
    });
    await assert.rejects(locus.stage(writer => {
      writer.doc.must("page").at([]).asRoot();
    }), /Document location is not root/);
    await assert.rejects(locus.stage(writer => {
      writer.data.must("privateNote").at(["memo"]).set("rejected");
      expired();
    }), /Expired staged authoring scope/);
    await assert.rejects(locus.stage(writer => {
      writer.data.must("privateNote").at(["memo"]).set("rejected");
      writer.doc.must("page").at([1, 0]).asElement().attrs.set("title", "rejected");
      writer.doc.must("page").at([1, 0, 99]).asElement();
    }), /Document location is not element/);
    await assert.rejects(locus.stage(writer => {
      writer.data.must("privateNote").at(["memo"]).set("rejected");
      writer.doc.must("page").at([1, 0]).asElement().attrs.setMany({ "$_quid": "forged" });
    }), /unprotected names/);
    assert.deepEqual(snapshot(), before);
  } finally { client.dispose(); locus.dispose(); }
});

test("unused scoped assertions do not enable scoped preparation for a flat root replacement", async () => {
  const locus = hsonLiveMap.locus.create({ ...deckWithPrivateNote, flat: { access: "shared", document: "<main/>" } });
  try {
    const root = hsonTransform.fromHson("<aside/>").toNode();
    const initial = locus.doc.must("flat").root();
    for (const obtainLocation of [false, true]) {
      await assert.rejects(locus.stage(writer => {
        if (obtainLocation) writer.doc.must("page").at([1, 0]).asElement();
        writer.doc.must("flat").graph({ domain: "graph", op: "replace-root", mode: "document", root });
      }), /unsupported graph operation "replace-root"/);
      assert.equal(locus.rev, 0);
      assert.deepEqual(locus.doc.must("flat").root(), initial);
    }
  } finally { locus.dispose(); }
});

test("Deck maintains actual slide structure and publishes only completed scoped effects", async () => {
  const locus = hsonLiveMap.locus.create(deck, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const client = await receiver(locus);
  const authority = internal_livemap_aggregate_authority(echo_map_internal(client.echo));
  const consequences = observe_consequences(authority);
  let commit: LiveMapAggregateCommit | undefined;
  const off = authority.observe(value => { commit = value; });
  const identity = authority.libraryBindings().find(binding => binding.name === "page")!.identity;
  try {
    const page = client.echo.doc.must("page");
    const html = () => client.session.now({ html: "page" }).html;
    const current = page.q("current"), outside = page.q("navigation");
    assert.ok(current && outside);
    const navigationIdentity = () => {
      const scopes = authority.documentScopes(identity);
      assert.ok(scopes);
      const selected = resolve_document_scoped_quad(scopes, null, "navigation");
      assert.ok(selected);
      const coordinate = authority.documentOverlay(identity).pathForQuid(selected.binding.quid);
      assert.ok(coordinate);
      const navigation = page.q("navigation");
      assert.ok(navigation);
      assert.deepEqual(navigation.path(), internal_document_subject_logical_path(authority.root(identity), "document", coordinate));
      return selected.binding.quid;
    };
    const stableId = navigationIdentity();
    assert.equal(blockCount(html()), 2);
    assert.match(html(), /view == state/);
    assert.match(page.css.snapshot(), /color:navy/);
    assert.match(page.css.snapshot(), /margin:7px/);

    for (const [index, count] of [[1, 4], [2, 1], [3, 2], [2, 1]] as const) {
      const start = client.frames.length, before = authority.root(identity), overlay = authority.documentOverlay(identity);
      const countBefore = consequences.count;
      consequences.inspect(value => {
        assert.equal(value.documents.length, 1);
        assert.equal(value.delivery?.before.digest, value.delivery?.after.digest);
        assert.ok(value.delivery?.before.digest);
        assert.equal(value.delivery?.before.sequence, 0);
        const document = value.documents[0]!;
        assert.equal(document.before?.overlay, overlay);
        assert.equal(document.after?.root, authority.root(identity));
        const [step] = document.graph;
        assert.equal(document.graph.length, 1);
        assert.ok(step?.effect?.kind === "replace");
        assert.equal(step.effect.index, 0);
        const removed = path([...step.effect.parent, 0]);
        assert_correspondence(document, coordinate => document_path_is_prefix(removed, coordinate) ? undefined : coordinate);
        assert.ok(commit);
        assert_affected_owners(authority, document, commit, before, [path([0, 0, 1, 0, 0])]);
      });
      await locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(index));
      await caught(client.echo, locus);
      assert.equal(consequences.count, countBefore + 1);
      consequences.expired();
      assert.equal(blockCount(html()), count);
      assert.equal(navigationIdentity(), stableId);
      assert.equal(outside.active, true);
      assert.equal(current.active, false);
      assert.equal(html().match(/class="column"/g)?.length, index === 3 ? 2 : 1);
      assert.equal(html().includes("<code"), index === 3);
      assert.equal((page.css.snapshot().match(/color:navy/g) ?? []).length, index === 1 ? 2 : index === 3 ? 1 : 0);
      assert.match(page.css.snapshot(), /margin:7px/);
      const changes = effects(client.frames.slice(start));
      assert.equal(changes.length, 1);
      assert.equal(changes[0].operation.op, "replace-content");
      assert.ok(changes[0].retired.length > 0 && changes[0].created.length > 0);
      assert.doesNotMatch(JSON.stringify(changes), privateMaterial);
    }

    const before = html(), rev = locus.rev, kept = page.q("current")!;
    await assert.rejects(locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(99)));
    await assert.rejects(locus.stage(writer => writer.data.must("deckData").at(["slides", 2, "column1", 0, "kind"]).set("missingPart")));
    assert.equal(locus.rev, rev);
    assert.equal(html(), before);
    assert.equal(locus.data.must("deckState").snap(["currentSlide"]), 2);
    assert.equal(locus.data.must("deckData").snap(["slides", 2, "column1", 0, "kind"]), "paragraph");

    const noDifference = client.frames.length, countBefore = consequences.count;
    consequences.inspect(value => {
      assert.equal(value.kind, "progress");
      assert.deepEqual(value.documents, []);
      assert.equal(value.events, undefined);
      assert.equal(value.before.mapRevision, value.after.mapRevision);
    });
    await locus.stage(writer => writer.data.must("deckData").at(["slides", 2, "id"]).set("PRIVATE_SLIDE_UPDATED"));
    await caught(client.echo, locus);
    assert.equal(kept.active, true);
    assert.equal(effects(client.frames.slice(noDifference)).length, 0);
    assert.equal(consequences.count, countBefore + 1);
    consequences.inspect(() => {});
    await locus.stage(writer => writer.data.must("deckData").at(["slides", 2, "column1", 0, "content"]).set("Updated in place"));
    await caught(client.echo, locus);
    assert.match(html(), /Updated in place/);
    assert.equal(outside.active, true);
    assert.doesNotMatch(JSON.stringify(client.session.now({ html: "page" })), privateMaterial);
    assert.doesNotMatch(client.frames.join("\n"), privateMaterial);

    const beforeMove = authority.root(identity), countBeforeMove = consequences.count;
    consequences.inspect(value => {
      const document = value.documents[0]!, effect = document.graph[0]?.effect;
      assert.equal(document.graph.length, 1); assert.ok(effect?.kind === "move");
      assert.deepEqual([effect.from, effect.to], [1, 0]);
      assert_correspondence(document, coordinate => {
        const index = coordinate[effect.parent.length];
        return !document_path_is_prefix(effect.parent, coordinate) || index === undefined || index > 1
          ? coordinate : path([...effect.parent, 1 - index, ...coordinate.slice(effect.parent.length + 1)]);
      });
      assert.ok(commit);
      assert_affected_owners(authority, document, commit, beforeMove, [path([0, 0, 1, 0, 0])]);
    });
    await locus.stage(writer => writer.doc.must("page").at([1, 0]).asElement().move(1, 0));
    await caught(client.echo, locus);
    assert.equal(consequences.count, countBeforeMove + 1);
  } finally { off(); consequences.stop(); client.dispose(); locus.dispose(); }
});

test("the elementary counter consequence accounts for its unquidded Text replacement", async () => {
  const locus = hsonLiveMap.locus.create({
    tally: { access: "private", json: 0 },
    controls: { access: "private", parts: { counter: {
      document: Hson.document`<main hson:part <output id="count" "?{tally}"/> <button id="inc" event:increment "Increment"/>/>`,
      events: { increment: Hson.event`<hson:event on:click {host:INCREMENT()}>` },
    } } },
    page: { access: "shared", document: Hson.document`<html <head <title "Counter"/>/> <body <hson-part lib:at=controls/counter/>/>/>` },
  }, { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }) });
  const client = await receiver(locus, ["page"], true);
  const authority = internal_livemap_aggregate_authority(echo_map_internal(client.echo));
  const consequences = observe_consequences(authority);
  const identity = authority.libraryBindings().find(binding => binding.name === "page")!.identity;
  const before = authority.root(identity);
  let commit: LiveMapAggregateCommit | undefined;
  const off = authority.observe(value => { commit = value; });
  try {
    consequences.inspect(value => {
      assert.equal(value.kind, "update"); assert.equal(value.documents.length, 1);
      assert.equal(value.events, undefined);
      const document = value.documents[0]!, step = document.graph[0]!;
      assert.ok(document.before && document.after && step.effect?.kind === "replace");
      assert.equal(document.graph.length, 1);
      const slot = path([...step.effect.parent, step.effect.index]);
      assert.equal(document.before.overlay.quidAtPath(slot), undefined);
      assert.equal(document.after.overlay.quidAtPath(slot), undefined);
      const oldText = step.owners?.[0]?.before.edges[step.effect.index];
      const newText = step.owners?.[0]?.after.edges[step.effect.index];
      assert.ok(is_Node(oldText) && is_Node(newText));
      assert.deepEqual(oldText.$_content, ["0"]);
      assert.deepEqual(newText.$_content, ["1"]);
      assert_correspondence(document, coordinate => document_path_is_prefix(slot, coordinate) ? undefined : coordinate);
      assert.ok(commit);
      const output = path([0, 0, 1, 0, 0, 0, 0]);
      const resolved = resolve_document_path(before, "document", output);
      assert.ok(is_Node(resolved) && resolved.$_tag === "output" && resolved.$_attrs?.id === "count");
      assert_affected_owners(authority, document, commit, before, [output]);
    });
    await locus.stage(writer => writer.data.must("tally").at([]).set(1));
    await caught(client.echo, locus);
    assert.equal(consequences.count, 1);
    consequences.expired();
    assert.match(client.echo.doc.must("page").hson(), /id="count" "1"/);
  } finally { off(); consequences.stop(); client.dispose(); locus.dispose(); }
});

test("flat receive covers exact scalar and attribute changes in one accepted candidate", () => {
  const source = hsonLiveMap.create({ page: { document: '<main "before"/>' } });
  const owner = internal_livemap_aggregate_authority(source), identity = owner.libraryBindings()[0]!.identity;
  const receiverMap = make_livemap_client_composition_from_portable_aggregate_internal(capture_current_test_snapshot(owner));
  const authority = internal_livemap_aggregate_authority(receiverMap), receiver = open_test_ordinary_receiver(receiverMap);
  const consequences = observe_consequences(authority);
  const main = path([0, 0, 1, 0, 0]), carrier = path([...main, 0, 0]), slot = path([...carrier, 0]);
  try {
    const { hosted } = publish_test_writes(owner, [
      { target: owner.target(identity, main), kind: "graph",
        operation: { domain: "graph", op: "set-attr", target: { kind: "path", path: main }, name: "title", value: "received" } },
      { target: owner.target(identity, carrier), kind: "graph",
        operation: { domain: "graph", op: "replace-content", target: { kind: "path", path: carrier }, index: 0, replacement: "after" } },
    ]);
    const wire = make_portable_aggregate_commit(hosted)!;
    assert.ok(wire);
    consequences.inspect(value => {
      assert.equal(value.documents.length, 1);
      const document = value.documents[0]!;
      const [attrs, scalar] = document.graph;
      assert.deepEqual(document.graph.map(step => step.index), [0, 1]);
      assert.equal(attrs?.attrs?.before?.title, undefined);
      assert.equal(attrs?.attrs?.after?.title, "received");
      assert.deepEqual(scalar?.owners?.map(change => change.before.path), [carrier, main]);
      assert.deepEqual(scalar?.owners?.[0]?.before.edges, ["before"]);
      assert.deepEqual(scalar?.owners?.[0]?.after.edges, ["after"]);
      assert_correspondence(document, coordinate => document_path_is_prefix(slot, coordinate) ? undefined : coordinate);
    });
    receiver.replay(wire);
    assert.equal(consequences.count, 1);
    consequences.expired();
  } finally { consequences.stop(); receiver.dispose(); }
});

test("admitted replacement lineage carries a retained occurrence across a replaced owner", () => {
  const source = hsonLiveMap.create({ page: { document: '<main <section <b "keep"/>/>/>' } });
  const owner = internal_livemap_aggregate_authority(source), identity = owner.libraryBindings()[0]!.identity;
  const receiverMap = make_livemap_client_composition_from_portable_aggregate_internal(capture_current_test_snapshot(owner));
  const authority = internal_livemap_aggregate_authority(receiverMap), receiver = open_test_ordinary_receiver(receiverMap);
  const consequences = observe_consequences(authority);
  const parent = path([0, 0, 1, 0, 0, 0]), oldOwner = path([...parent, 0]);
  const from = path([...oldOwner, 0, 0]), to = path([...oldOwner, 0, 1]);
  try {
    const authored = parse_authored_document_library('<article <i/> <b "keep"/>/>').root.$_content[0];
    assert.ok(is_Node(authored));
    const operation: DocumentGraphOp = { domain: "graph", op: "replace-content",
      target: { kind: "path", path: parent }, index: 0, replacement: authored,
      lineage: [{ source: path([0, 0]), destination: path([0, 1]) }] };
    const { hosted } = publish_test_writes(owner, [{ target: owner.target(identity, parent), kind: "graph", operation }]);
    const wire = make_portable_aggregate_commit(hosted)!;
    assert.ok(wire);
    consequences.inspect(value => {
      const [document] = value.documents;
      assert.ok(document?.before && document.after);
      assert.equal(document.before.overlay.quidAtPath(from), undefined);
      assert.equal(document.after.overlay.quidAtPath(to), undefined);
      assert.deepEqual(document.graph[0]?.owners?.map(pair => [pair.before.path, pair.after.path]),
        [[parent, parent], [path(parent.slice(0, -1)), path(parent.slice(0, -1))], [from, to]]);
      assert_correspondence(document, coordinate => {
        if (coordinate.length === from.length && document_path_is_prefix(from, coordinate)) return to;
        return document_path_is_prefix(oldOwner, coordinate) ? undefined : coordinate;
      });
    });
    receiver.replay(wire);
    assert.equal(consequences.count, 1); consequences.expired();
  } finally { consequences.stop(); receiver.dispose(); }
});

test("the first hosted insertion contains the final slide of the same candidate", async () => {
  const locus = hsonLiveMap.locus.create({ ...deck, page: { access: "shared", document: '<html <head/> <body <main/>/>/>' } },
    { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }) });
  const client = await receiver(locus);
  try {
    const node = parse_authored_document_library('<hson-part lib:at=components/slide :slide:data=?{presentation/activeSlide}/>').root.$_content[0];
    assert.ok(is_Node(node));
    await locus.stage(writer => {
      writer.doc.must("page").at([1, 0]).asElement().insert(0, node);
      writer.data.must("deckState").at(["currentSlide"]).set(1);
    });
    await caught(client.echo, locus);
    const changes = effects(client.frames);
    assert.equal(changes.length, 1);
    const operation = changes[0].operation;
    assert.equal(operation.op, "insert-content");
    assert.match(JSON.stringify(operation.content), /Hypercontent Structured Object Notation/);
    assert.doesNotMatch(JSON.stringify(operation), /Pip Hanson|view == state/);
    assert.doesNotMatch(JSON.stringify(changes), privateMaterial);
    assert.equal(blockCount(client.session.now({ html: "page" }).html), 4);
  } finally { client.dispose(); locus.dispose(); }
});

test("a forwarding Part stays mounted and an optional nested Part can appear and disappear", () => {
  const map = hsonLiveMap.create({
    input: { json: { slide: {} } },
    parts: { parts: {
      shell: { document: Hson.document`<main hson:part data:slide=?{input «slide»}
        <header @:banner "Stable"/>
        <hson-part @:slide lib:at=parts/slide :slide:data=^{slide}/>
      />` },
      slide: { document: Hson.document`<section hson:part data:slide=%{slide}
        <hson-part lib:at=parts/title :slide:data=^{slide}/>
      />` },
      title: { document: Hson.document`<h2 hson:part part:optional data:slide=%{slide} "^{slide.title?}"/>` },
    } },
    page: { document: Hson.document`<hson-part lib:at=parts/shell @:shell/>` },
  });
  const page = map.doc.must("page"), shell = page.q("shell"), banner = shell?.q("banner");
  assert.ok(shell && banner);
  assert.doesNotMatch(page.hson(), /<h2/);
  map.data.must("input").at(["slide"]).replace({ title: "Present" });
  assert.match(page.hson(), /<h2 "Present"/);
  assert.equal(shell.active && banner.active, true);
  map.data.must("input").at(["slide", "title"]).delete();
  assert.doesNotMatch(page.hson(), /<h2/);
  assert.equal(shell.active && banner.active, true);
});

test("anchored optional Part presence tracks Event-only demand through Data, Queries and omitted forwarding", async () => {
  for (const route of ["direct", "queries", "optional-data", "optional-number"] as const) {
    const source = route === "queries" ? "?{metrics/current}" : "?{state «info»}";
    const typed = route === "optional-number";
    const argument = typed ? ":count:num=^{info.count?}"
      : route === "optional-data" ? ":info:data=^{info.detail?}" : ":info:data=^{info}";
    const receiving = typed ? "num:count=%{count?}" : route === "optional-data" ? "data:info=%{info?}" : "data:info=%{info}";
    const eventValue = typed ? "^{count?}" : "^{info.count?}";
    const definitions = (info: DataObjectInput) => ({
      state: { json: { info } },
      metrics: { queries: {
        base: Hson.query`<hson:query ?{state «info»}>`,
        current: Hson.query`<hson:query ?{metrics/base}>`,
      } },
      views: { parts: {
        shell: { document: '<main hson:part <header @:banner "Stable"/> <hson-part @:layout lib:at=views/layout/>/>' },
        layout: { document: `<section hson:part data:info=${source} <hson-part @:toolbar lib:at=views/toolbar ${argument}/>/>` },
        toolbar: { document: `<aside hson:part part:optional ${receiving} <button @:save event:save "Save"/>/>`,
          events: { save: `<hson:event on:click num:value=${eventValue} {host:SAVE(<'value' ^{value?}>)}>` }, css: { color: "green" } },
      } },
      page: { document: '<hson-part @:shell lib:at=views/shell/>' },
    });
    const map = hsonLiveMap.create(definitions({}));
    const authority = internal_livemap_aggregate_authority(map);
    const page = map.doc.must("page");
    const shell = page.q("shell");
    const banner = shell?.q("banner");
    assert.ok(shell && banner);
    const descriptors = () => {
      const root = authority.systemRoot(authority.interactionSystem());
      assert.ok(root);
      return interaction_descriptors_from_root(projected_value_from_hson_node(root));
    };
    const retainProducer = () => {
      if (route !== "queries") return;
      for (const [name, message] of [
        ["metrics/base", /missing Query/],
        ["metrics/current", /Unknown maintained reference root/],
      ] as const) {
        const lifetime = authority.queryLifetime(name);
        assert.ok(lifetime);
        const before = map.rev;
        assert.throws(() => authority.prepareRetirement({ libraries: [], queries: [{ name, lifetime }] }), message);
        assert.equal(map.rev, before);
      }
    };
    const assertAbsent = () => {
      assert.doesNotMatch(page.hson(), /<(aside|button)/);
      assert.equal(page.css.snapshot(), "");
      assert.deepEqual(descriptors(), []);
      assert.equal(shell.active && banner.active, true);
      retainProducer();
    };
    assertAbsent();

    const value: DataObjectInput = route === "optional-data" ? { detail: { count: 0 } } : { count: 0 };
    map.data.must("state").at(["info"]).replace(value);
    const fresh = hsonLiveMap.create(definitions(value));
    assert.equal(page.hson(), fresh.doc.must("page").hson());
    assert.match(page.hson(), /<button "Save"/);
    assert.match(page.css.snapshot(), /color:green/);
    const events = descriptors();
    assert.equal(events.length, 1);
    assert.equal(ordered_projected_value_at(events[0], ["key"]), "SAVE");
    assert.equal(selectedValue(events[0]), 0);
    retainProducer();

    const button = shell.q("layout")?.q("toolbar")?.q("save");
    assert.equal(button?.active, true);
    if (route === "optional-data") map.data.must("state").at(["info", "detail"]).delete();
    else map.data.must("state").at(["info", "count"]).delete();
    assert.equal(button?.active, false);
    assertAbsent();

    if (route === "queries") {
      const trusted = definitions({});
      const locus = hsonLiveMap.locus.create(trusted);
      const cuts = { data: ["state"], documents: ["page"] } as const;
      try {
        const absentCut = JSON.parse(JSON.stringify(locus.cut(cuts)));
        await locus.data.must("state").at(["info"]).replace(value);
        const presentCut = JSON.parse(JSON.stringify(locus.cut(cuts)));
        for (const [restore, present] of [[absentCut, false], [presentCut, true]] as const) {
          const reopened = hsonLiveMap.locus.create(trusted, { restore });
          try {
            assert.equal(reopened.doc.must("page").hson().includes("<button"), present);
            if (present) await reopened.data.must("state").at(["info", "count"]).delete();
            else await reopened.data.must("state").at(["info"]).replace(value);
            assert.equal(reopened.doc.must("page").hson().includes("<button"), !present);
          } finally { reopened.dispose(); }
        }
      } finally { locus.dispose(); }
    }
  }
});

test("an unchanged region graph still maintains exact signed-zero Event arguments", () => {
  const map = hsonLiveMap.create({
    input: { json: { number: -0 } },
    parts: { parts: {
      button: { document: Hson.document`<button hson:part num:n=?{input «number»} event:inspect "Stable label"/>`,
        events: { inspect: Hson.event`<hson:event on:click num:argument_value=^{n} {local:INSPECT(<'value' ^{argument_value}>)}>` } },
    } },
    page: { document: Hson.document`<hson-part lib:at=parts/button/>` },
  });
  const read = () => {
    const authority = internal_livemap_aggregate_authority(map);
    const root = authority.systemRoot(authority.interactionSystem());
    const args = interaction_descriptors_from_root(projected_value_from_hson_node(root!));
    assert.equal(args.length, 1);
    return selectedValue(args[0]);
  };
  assert.equal(read(), -0);
  map.data.must("input").at(["number"]).set(0);
  assert.equal(read(), 0);
});

test("a different selected Part never leaves the previous definition's maintained text behind", () => {
  const map = hsonLiveMap.create({
    state: { json: { kind: "left", left: "same", right: "same" } },
    parts: { parts: {
      choose: { document: Hson.document`<div hson:part str:kind=?{state «kind»}
        <hson-part @:body lib:at=^{kind}/>
      />` },
      left: { document: Hson.document`<p hson:part "?{state «left»}"/>` },
      right: { document: Hson.document`<p hson:part "?{state «right»}"/>` },
    } },
    page: { document: Hson.document`<main <hson-part @:chooser lib:at=parts/choose/>/>` },
  });
  const page = map.doc.must("page"), state = map.data.must("state");
  const first = page.q("chooser")?.q("body");
  assert.ok(first);
  state.at(["kind"]).set("right");
  assert.equal(first.active, false);
  const successor = page.q("chooser")?.q("body");
  assert.ok(successor);
  state.at(["left"]).set("Unselected");
  assert.equal(successor.active, true);
  assert.doesNotMatch(page.hson(), /Unselected/);
  state.at(["right"]).set("Selected");
  assert.match(page.hson(), /Selected/);
});

test("optional authored navigation admits absence and rejects incompatible container shape", () => {
  const map = hsonLiveMap.create({
    state: { json: { detail: { title: "Visible" } } },
    parts: { parts: {
      slide: { document: Hson.document`<section hson:part <h2 part:optional "?{state «detail.title»}"/>/>` },
    } },
    page: { document: Hson.document`<hson-part lib:at=parts/slide/>` },
  });
  const state = map.data.must("state"), page = map.doc.must("page");
  assert.throws(() => state.at(["detail"]).set("incompatible"), /canonical container/);
  assert.equal(map.rev, 0);
  assert.match(page.hson(), /Visible/);
  state.at(["detail", "title"]).delete();
  assert.doesNotMatch(page.hson(), /<h2/);
  state.at(["detail"]).replace({ title: null });
  assert.match(page.hson(), /<h2 "null"/);
});

test("decoded prior and next Event material respects current Document grants", async () => {
  const locus = hsonLiveMap.locus.create({ ...deck, other: { access: "shared", json: { visible: true } } },
    { authorizeProjection: ({ requested }) => ({ libraries: requested.libraries, systemFeatures: requested.systemFeatures }) });
  const visible = await receiver(locus, ["page"], true);
  const unselected = await receiver(locus, ["other"], true);
  try {
    const cut = visible.session.now({ html: "page" });
    const content = cut.libs.libraries.map(library => decode_hosted_root(library.root));
    assert.doesNotMatch(JSON.stringify([cut.html, content]), privateMaterial);
    const initial = visible.echo.doc.must("page").q("current")!;
    await locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(1));
    await Promise.all([caught(visible.echo, locus), caught(unselected.echo, locus)]);
    await locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(2));
    await Promise.all([caught(visible.echo, locus), caught(unselected.echo, locus)]);
    const decoded = visible.frames.flatMap(raw => {
      const message = JSON.parse(raw);
      if (message.type !== "commit") return [];
      return message.commit.commit.operations.flatMap((op: { library: string; payload: string }) =>
        op.library === INTERACTION_RESERVED_LIBRARY_TRANSPORT_NAME ? decode_livemap_replay_payload(op.payload) : []);
    });
    assert.equal(decoded.length, 2);
    const blockEvents = (value: unknown) => (JSON.stringify(value).match(/READ_BLOCK/g) ?? []).length;
    assert.deepEqual(decoded.map(operation => [blockEvents(operation.prev), blockEvents(operation.next)]), [[1, 2], [2, 0]]);
    assert.doesNotMatch(JSON.stringify(decoded), privateMaterial);
    assert.equal(initial.active, false);
    assert.doesNotMatch(unselected.frames.join("\n"), /READ_BLOCK|Pip Hanson|H\.S\.O\.N|color:navy|margin:7px|PRIVATE_/);

    const retired = visible.echo.doc.must("page").q("current")!;
    await visible.session.update({ libraries: ["other"], systemFeatures: ["interactions"] });
    await until(() => !retired.active, "Narrowed Deck grant retained the old slide occurrence.");
    assert.throws(() => visible.echo.doc.must("page"));
    const afterNarrowing = visible.frames.length;
    await locus.stage(writer => writer.data.must("deckState").at(["currentSlide"]).set(3));
    await caught(visible.echo, locus);
    assert.doesNotMatch(visible.frames.slice(afterNarrowing).join("\n"), /READ_BLOCK|HTML &lt;|HTML <=>|color:navy|margin:7px|PRIVATE_/);
  } finally { visible.dispose(); unselected.dispose(); locus.dispose(); }
});

test("bounded private construction failure rolls back source and region", () => {
  const map = hsonLiveMap.create({
    state: { json: { items: Array.from({ length: 120 }, () => 0), copy: "short" } },
    parts: { parts: {
      pieces: { document: Hson.document`<section hson:part
        data:items=?{state «items»}
        str:copy=?{state «copy»}
        <p for::index=^{items} "^{index} ^{copy}"/>
      />` },
    } },
    page: { document: Hson.document`<hson-part lib:at=parts/pieces/>` },
  });
  const page = map.doc.must("page"), state = map.data.must("state");
  const before = page.hson();
  assert.throws(() => state.at(["copy"]).set("x".repeat(50_000)), /composition character limit/i);
  assert.equal(map.rev, 0);
  assert.equal(state.snap(["copy"]), "short");
  assert.equal(page.hson(), before);
});

test("adjacent and nested iterators follow transparent Query and forwarding origins through compound changes", () => {
  const row = { label: "equal", items: [{ label: "equal" }, { label: "equal" }] };
  const map = hsonLiveMap.create({
    source: { json: { left: [row, row], right: [row, row], show: {} } },
    first: { queries: { input: Hson.query`<hson:query ?{source}>` } },
    second: { queries: { left: Hson.query`<hson:query data:record=?{first/input} ^{record.left}>` } },
    parts: { parts: {
      shell: { document: `<main hson:part
        data:left=?{second/left} data:right=?{first/input «right»}
        <header @:header "Before"/>
        <hson-part @:rows lib:at=parts/rows :left:data=^{left} :right:data=^{right}/>
        <aside part:optional @:detail "?{source «show.label»}"/>
        <footer @:footer "After"/>
      />`, css: { color: "navy" } },
      rows: { document: `<section hson:part data:left=%{left} data:right=%{right}
        <article for:item=^{left} <input/> <span "^{item.label}"/> <p for:inner=^{item.items} "^{inner.label}"/>/>
        <article for:item=^{right} <input/> <span "^{item.label}"/>/>
      />` },
    } },
    page: { document: '<hson-part @:shell lib:at=parts/shell/>' },
  });
  const a = internal_livemap_aggregate_authority(map);
  const document = a.libraryBindings().find(binding => binding.name === "page")!.identity;
  const shell = map.doc.must("page").q("shell")!, header = shell.q("header")!, footer = shell.q("footer")!;
  const layout = () => {
    const overlay = a.documentOverlay(document)!;
    const scopes = new Map(a.documentScopes(document)!.occurrences.map(scope => [scope.rootQuid, scope.lifetime]));
    return (coordinate: number[]) => scopes.get(overlay.quidAtPath(path(coordinate))!);
  };
  const rowsScope = a.documentScopes(document)!.occurrences[1]!;
  const section = a.documentOverlay(document)!.pathForQuid(rowsScope.rootQuid)!;
  const outer = [...section, 0];
  const before = layout(), css = map.doc.must("page").css.snapshot();
  const aRow = before([...outer, 0]), bRow = before([...outer, 1]);
  const cRow = before([...outer, 2]), dRow = before([...outer, 3]);
  const aFirst = before([...outer, 0, 0, 2]), aSecond = before([...outer, 0, 0, 3]);
  assert.ok(aRow && bRow && cRow && dRow && aFirst && aSecond);
  const stage = (update: (writer: ReturnType<typeof make_livemap_staged_writer>["writer"]) => void) => {
    const input = make_livemap_staged_writer(a);
    update(input.writer);
    input.close();
    a.accept(a.prepare(input.writes()));
  };
  stage(writer => {
    const data = writer.data.must("source");
    data.at(["left"]).asArray().array.move(0, 1);
    data.at(["left", 1, "items"]).asArray().array.move(0, 1);
    data.at(["left", 0, "label"]).set("Changed left");
    data.at(["left", 1, "items", 0, "label"]).set("Changed inner");
    data.at(["right", 0]).replace(row);
    data.at(["right"]).asArray().array.move(1, 0);
    data.at(["show"]).replace({ label: "Visible" });
  });
  const after = layout();
  assert.equal(after([...outer, 0]), bRow);
  assert.equal(after([...outer, 1]), aRow);
  assert.equal(after([...outer, 2]), dRow);
  assert.notEqual(after([...outer, 3]), cRow);
  assert.equal(after([...outer, 1, 0, 2]), aSecond);
  assert.equal(after([...outer, 1, 0, 3]), aFirst);
  assert.ok(shell.active && header.active && footer.active);
  const detail = shell.q("detail")!;
  assert.ok(detail.active);
  assert.match(map.doc.must("page").hson(), /Changed inner/);
  stage(writer => writer.data.must("source").at(["show", "label"]).delete());
  assert.equal(detail.active, false);
  stage(writer => writer.data.must("source").at(["show"]).replace({ label: "Visible" }));
  assert.ok(shell.q("detail")?.active);
  assert.equal(detail.active, false);
  assert.ok(shell.active && header.active && footer.active);
  assert.match(css, /color:navy/);
  assert.equal(map.doc.must("page").css.snapshot(), css);
});


test("a changing hosted list with no continuing rows replaces its nonempty carrier atomically", () => {
  const map = hsonLiveMap.create({
    source: { json: { rows: [{ text: "Old one" }, { text: "Old two" }] } },
    parts: { parts: { shell: { document: `<main hson:part data:rows=?{source «rows»}
      <ul @:list <li for:row=^{rows} "^{row.text}"/>/>
      <input @:draft/>
    />` } } },
    page: { document: '<hson-part @:shell lib:at=parts/shell/>' },
  });
  const document = map.doc.must("page"), shell = document.q("shell")!;
  const list = shell.q("list")!, draft = shell.q("draft")!;
  const { commit } = publish_test_stage(map, w => {
    w.data.must("source").at(["rows"]).replace([{ text: "New" }]);
  }, true);
  assert.ok(shell.active && list.active && draft.active);
  assert.match(document.hson(), /New/);
  assert.doesNotMatch(document.hson(), /Old/);
  assert.deepEqual(commit.operations.flatMap(({ operation }) => "op" in operation && operation.domain === "graph"
    ? [operation.op] : []), ["replace-content"]);
});

test("nested maintained styles follow their exact owner through insertion, relocation and retirement", () => {
  const map = hsonLiveMap.create({
    source: {json: {title: "First", optional: {}, label: "Independent"}},
    parts: {parts: {
      shell: {document: `<main hson:part
        data:optional=?{source «optional»}
        <header @:header "Heading"/>
        <aside @:label "?{source «label»}"/>
        <hson-part @:early lib:at=parts/optional :title:str=^{optional.title?}/>
        <hson-part @:fixed lib:at=parts/fixed :title:str=?{source «title»}/>
      />`, css: {color: "navy"}},
      fixed: {document: '<section hson:part str:title=%{title} <span "^{title}"/>/>', css: {color: "maroon"}},
      optional: {document: '<section hson:part part:optional str:title=%{title?} <span part:optional "^{title?}"/>/>', css: {color: "teal"}},
    }},
    page: {document: '<hson-part @:shell lib:at=parts/shell/>', stylesheet: "/* independent sheet */"},
  });
  const source = map.data.must("source"), page = map.doc.must("page");
  const shell = page.q("shell")!, fixed = shell.q("fixed")!;
  const original = page.css.snapshot();
  source.at(["title"]).set("Second");
  assert.ok(shell.active && fixed.active);
  assert.equal(page.css.snapshot(), original);
  assert.match(page.hson(), /Second/);

  // Inserting an earlier style would reverse the required authored cascade
  // if simply appended. The closed replacement must provide the full order.
  source.at(["optional"]).replace({title: "Earlier"});
  assert.equal(shell.active, false);
  const successor = page.q("shell")!, earlier = successor.q("early")!, later = successor.q("fixed")!;
  const both = page.css.snapshot();
  assert.ok(both.indexOf("teal") > -1 && both.indexOf("teal") < both.indexOf("maroon"));
  source.at(["optional", "title"]).delete();
  assert.ok(successor.active && later.active);
  assert.equal(earlier.active, false);
  assert.doesNotMatch(page.css.snapshot(), /teal/);
  assert.match(page.css.snapshot(), /maroon/);
  assert.match(page.css.snapshot(), /independent sheet/);
});
