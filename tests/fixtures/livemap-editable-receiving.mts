import { hsonLiveMap } from "../../src/api/livemap/livemap.facade.ts";
import { internal_livemap_aggregate_authority as core } from "../../src/api/livemap/livemap.internal.ts";
import { create_locus_hosted_aggregate_internal } from "../../src/api/locus/locus.aggregate.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot as capture, client_projection_installation_internal as admit } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import { acquire_echo_map_management_internal } from "../../src/internal/echo-map-capability.ts";
import { prepare_locus_scoped_commit_internal as project } from "../helpers/locus-scoped-publication.mts";
import { compose_client_projection_internal, local_initializers } from "../helpers/client-projection.mts";
import { open_test_managed_replica } from "../helpers/authority-current.mts";

type Commit = ReturnType<typeof project>;

export async function editable_data_host() {
  const rows = (...labels: (string | null)[]) => labels.map(label => ({ label }));
  const ui = { json: { index: 0, note: "" } };
  const server = hsonLiveMap.create({ catalog: { json: { rows: rows("A", "B", null) } }, ui });
  const authority = core(server);
  const policy = make_locus_hosted_projection_policy(authority.hostedRegistry(), authority.hostedPosition().authority,
    [{ name: "catalog", ownership: "shared" }, { name: "ui", ownership: "shared" }], undefined, ({ requested }) => requested);
  const grant = await normalize_locus_effective_projection(policy, { libraries: ["catalog"] });
  const conflict = await normalize_locus_effective_projection(policy, { libraries: ["catalog", "ui"] });
  const snapshot = (scope = grant) => capture(server, scope, true);
  const current = (scope = grant) => admit(snapshot(scope), true);
  let commit: Commit;
  const host = create_locus_hosted_aggregate_internal({ map: server, scopedDocuments: true,
    beforeInstall(transition) { commit = project(server, transition, grant); } });
  async function publish(...labels: (string | null)[]) {
    await host.stage(writer => writer.data.must("catalog").at(["rows"]).set(rows(...labels)));
    return commit;
  }
  function visitor() {
    const map = compose_client_projection_internal(snapshot(), local_initializers({ ui }), true);
    const management = acquire_echo_map_management_internal(map);
    const replica = open_test_managed_replica(map, management);
    const a = core(map);
    const replay: (input: Commit, check?: () => void, delivery?: Parameters<typeof a.replayClientHostedManaged>[5]) => number =
      (input, check, delivery) => a.replayClientHostedManaged(management.owner, input,
        replica.clientProjection()!.revision, true, check, delivery).rev;
    const restore = (input = current()) => replica.restoreHosted(input, replica.captureRestorationFence());
    return { map, a, replica, owner: management.owner, ui: map.data.must("ui"), catalog: map.data.must("catalog"),
      replay, restore, dispose: replica.dispose };
  }
  return { server, visitor, current, conflict: () => current(conflict), publish, dispose: () => host.dispose() };
}
