import { hsonLiveMap } from "../../src/api/livemap/livemap.facade.ts";
import { internal_livemap_aggregate_authority as core, type ReceivingLiveMapAuthority } from "../../src/api/livemap/livemap.internal.ts";
import { install_livemap_mixed_receiver } from "../../src/api/livemap/livemap.core.ts";
import { qualify_data_material } from "../../src/api/livemap/livemap.data-installation.ts";
import { create_locus_hosted_aggregate_internal } from "../../src/api/locus/locus.aggregate.ts";
import { make_locus_hosted_projection_policy, normalize_locus_effective_projection } from "../../src/api/locus/locus.projection.ts";
import { capture_selected_authority_projection_snapshot as capture, client_projection_installation_internal as admit } from "../../src/api/locus/locus.authority-projection-snapshot.ts";
import { prepare_locus_scoped_commit_internal as project } from "../helpers/locus-scoped-publication.mts";

const rows = (...names: (string | null)[]) => names.map(label => ({ label }));
const seed = () => ({ catalog: { json: { rows: rows("A", "B", null) } }, ui: { json: { index: 0, note: "" } } });
type Commit = ReturnType<typeof project>;

export async function selection_host() {
  const server = hsonLiveMap.create(seed()), authority = core(server);
  const policy = make_locus_hosted_projection_policy(authority.hostedRegistry(), authority.hostedPosition().authority,
    [{ name: "catalog", ownership: "shared" }, { name: "ui", ownership: "shared" }], undefined, ({ requested }) => requested);
  const grant = await normalize_locus_effective_projection(policy, { libraries: ["catalog"] });
  const none = await normalize_locus_effective_projection(policy, { libraries: [] });
  const conflict = await normalize_locus_effective_projection(policy, { libraries: ["catalog", "ui"] });
  const current = (scope = grant) => admit(capture(server, scope, true), true);
  let commit: Commit;
  const host = create_locus_hosted_aggregate_internal({ map: server, scopedDocuments: true,
    beforeInstall(transition) { commit = project(server, transition, grant); } });
  async function publish(...labels: (string | null)[]) {
    await host.stage(writer => writer.data.must("catalog").at(["rows"]).set(rows(...labels)));
    return commit;
  }
  function visitor(restricted: boolean) {
    const map = hsonLiveMap.create(seed()), full = core(map), owner = Object.freeze({});
    const binding = full.libraryBindings().find(b => b.name === "ui")!;
    const a: ReceivingLiveMapAuthority = restricted ? install_livemap_mixed_receiver(current(), [
      { name: "ui", material: qualify_data_material(full.root(binding.identity), binding.schema, "test", true) },
    ]) : full;
    if (!restricted) a.configureClientComposition(current(), true);
    a.claimManagement(owner);
    const endpoint = (name: string, path: string[]) => ({ library: a.libraryBindings().find(b => b.name === name)!.identity, path });
    const local = endpoint("ui", ["index"]), source = endpoint("catalog", ["rows"]);
    const bind = () => a.bindReceivingSelection!(owner, local, endpoint("catalog", ["rows"]), ["label"]);
    const selection = bind();
    const read = () => {
      const r = selection.read();
      return r.kind === "present" ? [r.index, r.value.scalar()] : r.kind === "invalid" ? [r.index, r.kind] : [r.kind];
    };
    const replay = (input: Commit) => a.replayClientHostedManaged(owner, input, a.clientProjection()!.revision, true);
    const restore = (scope = grant) => a.restoreClientHostedManaged(owner, current(scope), undefined, true);
    return { a, owner, local, source, read, bind, selection, replay, restore, map: restricted ? undefined : map,
      dispose: () => a.releaseManagement(owner) };
  }
  return { visitor, current, none, conflict, publish, dispose: () => host.dispose() };
}
