import assert from "node:assert/strict";
import type { LiveMapCut } from "../../src/types/livemap.types.ts";
import { bind_locus_http, hsonLiveHost, hsonLiveMap, type LocusActionContext } from "../../src/index.ts";
import { applicationSave } from "./application-save.mts";

const [mode, directory, requestId] = process.argv.slice(2);
if ((mode !== "writer" && mode !== "reader") || directory === undefined) throw new Error("Expected save fixture mode and directory.");

const store = applicationSave(directory);
const definitions = { state: { json: { value: 0 }, access: "shared" } } as const;
const options = { logicalMapId: "semantic-save-process" };
const active = mode === "reader" ? await store.read() : undefined;
const locus = hsonLiveMap.locus.create(definitions, active === undefined ? options : { ...options, restore: active.state as LiveMapCut });
let invocations = 0;
const application = hsonLiveHost.create({ name: "semantic-save-fixture", actions: {
  advance: { target: "host", authority: "locus", authorize: () => true, handler({ data, stage }: LocusActionContext) {
    invocations++;
    stage.data.must("state").at(["value"]).set(Number(data.must("state").snap(["value"])) + 1);
  } },
} });
application.bind(locus);

const binder = bind_locus_http(locus, { endpoint: "/echo" });
const transport = hsonLiveMap.echo.transport.http({ endpoint: "https://example.test/echo", fetch: async (input, init) => {
  const response = await binder.handle(new Request(String(input), init), { principalId: "same-principal" });
  if (mode === "writer" && typeof init?.body === "string" && JSON.parse(init.body).type === "action") {
    await response.arrayBuffer();
    throw new Error("The reply was lost after execution.");
  }
  return response;
} });
const echo = hsonLiveMap.echo.create({ clientId: "same-client", transport });
echo.connect();
try {
  await echo.session.create();
  if (mode === "writer") {
    assert.equal(await store.save(0, locus.cut()), true);
    await locus.data.must("state").at(["value"]).set(1);
    const olderCut = locus.cut();
    const staged = Promise.withResolvers<void>(), release = Promise.withResolvers<void>();
    const older = store.save(1, olderCut, () => { staged.resolve(); return release.promise; });
    await staged.promise;
    await locus.data.must("state").at(["value"]).set(2);
    assert.equal(await store.save(2, locus.cut()), true);
    release.resolve();
    assert.equal(await older, false, "an older publication cannot overwrite the active generation");

    const pending = echo.action("advance");
    await assert.rejects(pending);
    assert.equal((await echo.actionStatus(pending.request.requestId)).state, "succeeded");
    assert.equal(invocations, 1);
    assert.equal(locus.data.must("state").snap(["value"]), 3);
    await store.save(3, locus.cut(), () => new Promise<void>(() => {
      process.on("message", () => {});
      process.send?.({ phase: "staged", requestId: pending.request.requestId, incarnationId: locus.incarnationId });
    }));
  } else {
    assert.equal(active?.generation, 2);
    assert.equal(locus.data.must("state").snap(["value"]), 2);
    assert.equal(locus.rev, 0);
    assert.ok(requestId);
    assert.equal((await echo.actionStatus(requestId)).state, "unknown");
    const retry = await echo.retryAction({ requestId, name: "advance" });
    assert.equal(retry.type, "error");
    if (retry.type !== "error") throw new Error("Old retry unexpectedly executed.");
    assert.equal(retry.error.code, "LOCUS_ACTION_REQUEST_UNKNOWN");
    assert.equal(invocations, 0);
    assert.equal(locus.data.must("state").snap(["value"]), 2);
    process.send?.({ phase: "restored", incarnationId: locus.incarnationId });
  }
} finally {
  echo.dispose(); transport.dispose(); binder.dispose(); await application.dispose(); locus.dispose();
}
