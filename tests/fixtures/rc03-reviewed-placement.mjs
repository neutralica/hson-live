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

export async function exerciseReviewedReassociation() {
  const check = (value, label) => { if (!value) throw new Error(label); };
  const map = hsonLiveMap.create({
    source: {json: {rows: [{id: "a"}, {id: "b"}]}},
    parts: {parts: {view: {
      document: `<main hson:part data:rows=?{source «rows»}
        <article for:item:slot=^{rows}
          <button id="button-^{item.id}" event:slot event:item event:pending "Act"/>
          <input id="draft-^{item.id}"/>
        />/>`,
      events: {
        slot: '<hson:event on:click :slot:num=^{slot} once {host:SLOT}>',
        item: '<hson:event on:click :id:str=^{item.id} debounce="400" {host:ITEM}>',
        pending: '<hson:event on="Pending" :slot:num=^{slot} debounce="400" {host:PENDING}>',
      },
    }}},
    page: {document: '<hson-part at=parts/view/>'},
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
    check(JSON.stringify(calls) === JSON.stringify([["SLOT", {slot: 0}], ["ITEM", {id: "a"}]]),
      "Only the continuing item can complete work from the old native arrangement");
    buttonB.click();
    buttonB.click();
    await new Promise(resolve => setTimeout(resolve, 450));
    check(JSON.stringify(calls.slice(2)) === JSON.stringify([["SLOT", {slot: 0}], ["ITEM", {id: "b"}]]),
      "The current slot binding must invoke once on its newly qualified physical target");
    return true;
  } finally { tree.disposeAttachment(); peer.dispose(); mount.remove(); }
}
