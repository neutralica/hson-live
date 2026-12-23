import { hsonLiveMap, hsonLiveTree } from "../../src/index.ts";
import { internal_livemap_aggregate_authority as authority } from "../../src/api/livemap/livemap.internal.ts";
import { read_iterator_registration_review } from "../../src/api/livemap/livemap.iterator-review.ts";
import { capture_selected_authority_projection_snapshot } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import {
  decode_locus_live_projected_envelope_internal, LOCUS_LIVE_PROJECTED_WIRE_FORMAT,
  prepare_locus_live_representation, project_prepared_locus_live_transition,
} from "../../src/api/locus/locus.live-projection.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../../src/api/locus/locus.projection.ts";
import { open_test_projected_replica, publish_test_stage } from "../helpers/authority-current.mts";

export async function exerciseDenseTextContinuity() {
  const fields = Object.fromEntries(Array.from({length: 24}, (_, index) => [`v${index}`, "before"]));
  const text = Object.keys(fields).map(name => `<span "?{source «${name}»}"/>`).join(" ");
  const map = hsonLiveMap.create({
    source: {json: {...fields, rows: ["fixed"], caption: "Keep"}},
    parts: {parts: {
      view: {document: `<article hson:part data:rows=?{source «rows»}
        <i for:item=^{rows} "^{item}"/> <input/> <button event:act "Act"/> ${text}/>`,
        css: {color: "navy"}, events: {act: "<hson:event on:click once {host:ACT()}>"}},
      separate: {document: '<aside hson:part <b part:optional "?{source «caption»}"/>/>'},
    }},
    page: {document: '<main <hson-part lib:at=parts/view/> <hson-part lib:at=parts/separate/>/>'},
  });
  const a = authority(map), registry = a.hostedRegistry();
  const request = {libraries: ["page"], systemFeatures: ["interactions"]};
  const policy = make_locus_hosted_projection_policy(registry, a.hostedPosition().authority,
    registry.libraries.filter(entry => !entry.scope).map(({name}) => ({name, ownership: name === "page" ? "shared" : "private"})),
    request, ({requested}) => requested);
  const grant = await normalize_locus_effective_projection(policy, request);
  const peer = open_test_projected_replica(capture_selected_authority_projection_snapshot(map, grant, true));
  const mount = document.createElement("div");
  document.body.append(mount);
  let calls = 0;
  const tree = hsonLiveTree.attach(peer.map.doc.must("page"), {mount, interactions: {
    async dispatch(action) { if (action !== "ACT") throw new Error("Unexpected Action"); calls++; },
  }});
  try {
    const draft = mount.querySelector("input"), button = mount.querySelector("button"), aside = mount.querySelector("aside");
    const originalTexts = Array.from(mount.querySelectorAll("span"), span => span.firstChild);
    draft.value = "visitor draft";
    draft.focus();
    button.click();
    for (const [turn, count] of [8, 9, 24, 1].entries()) {
      const before = a.systemRoot(a.interactionSystem());
      const {hosted} = publish_test_stage(map, stage => {
        const source = stage.data.must("source");
        for (const name of Object.keys(fields).slice(0, count).reverse()) source.at([name]).set(`after${turn}`);
        if (count === 24) source.at(["caption"]).set("Continues");
      }, true);
      const transfer = project_prepared_locus_live_transition(hosted, prepare_locus_live_representation(hosted),
        grant, before, a.systemRoot(a.interactionSystem()));
      if (transfer.kind !== "commit") throw new Error("The text update was withheld");
      const envelope = {format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...grant.authority, registryDigest: transfer.commit.registryDigest};
      peer.replayHosted(decode_locus_live_projected_envelope_internal(JSON.parse(JSON.stringify({...envelope, commit: transfer.commit})), envelope),
        hosted.prevRev);
      if (draft !== mount.querySelector("input") || draft.value !== "visitor draft" || document.activeElement !== draft
        || button !== mount.querySelector("button") || aside !== mount.querySelector("aside")
        || Array.from(mount.querySelectorAll("span")).some((span, index) => span.firstChild !== originalTexts[index])
        || getComputedStyle(draft.closest("article")).color !== "rgb(0, 0, 128)") {
        throw new Error(`Native resources changed on the ${count}-carrier turn`);
      }
      if (count === 24 && aside.textContent !== "Continues") throw new Error("The other region did not update");
      button.click();
    }
    if (calls !== 1) throw new Error("The consumed once registration was renewed");
    return true;
  } finally { tree.disposeAttachment(); peer.dispose(); mount.remove(); }
}

export async function exerciseReviewedReassociation() {
  const check = (value, label) => { if (!value) throw new Error(label); };
  const checkCalls = (actual, expected, label) => {
    const recorded = JSON.stringify(actual);
    check(recorded === JSON.stringify(expected), `${label}. Recorded calls ${recorded}`);
  };

  const map = hsonLiveMap.create({
    source: {json: {rows: [{id: "a"}, {id: "b"}]}},
    parts: {parts: {view: {
      document: `<main hson:part data:rows=?{source «rows»}
        <article for:item:slot=^{rows}
          <button id="button-^{item.id}" event:slot event:item event:pending "Act"/>
          <input id="draft-^{item.id}"/>
        />/>`,
      events: {
        slot: "<hson:event on:click num:argument_slot=^{slot} once {host:SLOT(<'slot' ^{argument_slot}>)}>",
        item: "<hson:event on:click str:argument_id=^{item.id} debounce=400 {host:ITEM(<'id' ^{argument_id}>)}>",
        pending: "<hson:event on=\"Pending\" num:argument_slot=^{slot} debounce=400 {host:PENDING(<'slot' ^{argument_slot}>)}>",
      },
    }}},
    page: {document: '<hson-part lib:at=parts/view/>'},
  });
  const a = authority(map);
  a.provisionIteratorRegistrations([read_iterator_registration_review("page", {
    source: "source",
    bindings: [
      {path: [0, 0], attachment: "slot", role: "slot"},
      {path: [0, 0], attachment: "item", role: "item"},
      {path: [0, 0], attachment: "pending", role: "slot"},
    ],
  })]);
  const request = {libraries: ["page", "source"], systemFeatures: ["interactions"]};
  const policy = make_locus_hosted_projection_policy(a.hostedRegistry(), a.hostedPosition().authority,
    [{name: "page", ownership: "shared"}, {name: "source", ownership: "shared"}, {name: "parts", ownership: "private"}], request, ({requested}) => requested);
  const grant = await normalize_locus_effective_projection(policy, request);
  const peer = open_test_projected_replica(capture_selected_authority_projection_snapshot(map, grant, true));
  const calls = [];
  const mount = document.createElement("div");
  document.body.append(mount);
  const tree = hsonLiveTree.attach(peer.map.doc.must("page"), {mount, interactions: {
    async dispatch(action, input) { calls.push([action, input.materialize()]); },
  }});
  try {
    const root = tree.dom.must.el(), buttonA = root.querySelector("#button-a"), buttonB = root.querySelector("#button-b");
    const draftA = root.querySelector("#draft-a"), draftB = root.querySelector("#draft-b");
    draftA.value = "draft A";
    draftB.value = "draft B";
    buttonA.click();
    buttonA.dispatchEvent(new Event("Pending"));
    const before = a.systemRoot(a.interactionSystem());
    const {hosted} = publish_test_stage(map, stage => stage.data.must("source").at(["rows"]).asArray().array.move(0, 1), true);
    const transfer = project_prepared_locus_live_transition(hosted, prepare_locus_live_representation(hosted), grant,
      before, a.systemRoot(a.interactionSystem()), undefined, a.iteratorEventSources());
    check(transfer.kind === "commit", "Missing admitted mixed association successor");
    const envelope = {format: LOCUS_LIVE_PROJECTED_WIRE_FORMAT, ...grant.authority, registryDigest: transfer.commit.registryDigest};
    peer.replayHosted(decode_locus_live_projected_envelope_internal(JSON.parse(JSON.stringify({...envelope, commit: transfer.commit})), envelope), hosted.prevRev);
    check(root.querySelector("button") === buttonB && root.querySelector("#button-a") === buttonA,
      "Item movement did not retain exact native peers");
    check(root.querySelector("input") === draftB && root.querySelector("#draft-a") === draftA
      && draftA.value === "draft A" && draftB.value === "draft B", "Native drafts did not follow their item");
    await new Promise(resolve => setTimeout(resolve, 450));
    checkCalls(calls, [["SLOT", [[{slot: 0}]]], ["ITEM", [[{id: "a"}]]]],
      "Only the continuing item can complete work from the old native arrangement");
    buttonB.click();
    buttonB.click();
    await new Promise(resolve => setTimeout(resolve, 450));
    checkCalls(calls.slice(2), [["SLOT", [[{slot: 0}]]], ["ITEM", [[{id: "b"}]]]],
      "The current slot binding must invoke once on its newly qualified physical target");
    return true;
  } finally { tree.disposeAttachment(); peer.dispose(); mount.remove(); }
}
