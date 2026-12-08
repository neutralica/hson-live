import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveHost } from "../src/api/livehost/index.js";
import { start_node_application_host, type NodeApplicationHost, type NodeApplicationSecurity } from "../src/api/livehost/node/index.js";

for (const boundary of ["application", "shutdown", "dispatch-log", "handler-getter"] as const) {
  await test(`HTTP request admission closes during ${boundary}`, async () => {
    const pending = Promise.withResolvers<void>();
    const decision = Promise.withResolvers<void>();
    const resourcesReleased = Promise.withResolvers<void>();
    let invoked = 0;
    let host!: NodeApplicationHost;
    const application = hsonLiveHost.create({ name: "pending", dispose: resourcesReleased.resolve });
    application.add({ method: "GET", path: "/", get handle() {
      if (boundary === "handler-getter") void application.dispose();
      return () => { invoked++; return new Response("admitted"); };
    } });
    const security: NodeApplicationSecurity = {
      origin: () => ({ ok: true, value: undefined }),
      authenticate: () => ({ ok: true, value: { anonymous: true } }),
      async authorize() {
        pending.resolve();
        await decision.promise;
        return { ok: true, value: undefined };
      },
    };
    host = await start_node_application_host({ applications: [application], port: 0,
      security: new Map([[application.name, security]]), log(event) {
        if (event.type === "http-dispatch" && boundary === "dispatch-log") void host.dispose();
      } });
    try {
      const request = fetch(host.httpUrl);
      await pending.promise;
      if (boundary === "application") await application.dispose();
      if (boundary === "shutdown") { void host.dispose(); await resourcesReleased.promise; }
      decision.resolve();
      const response = await request;
      assert.equal(invoked, 0);
      assert.equal(response.status, 503);
    } finally { decision.resolve(); await host.dispose(); }
  });
}

await test("an HTTP handler already admitted may settle after Application disposal", async () => {
  const entered = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  const application = hsonLiveHost.create({ name: "admitted" });
  application.GET("/", async () => { entered.resolve(); await finish.promise; return new Response("settled"); });
  const host = await start_node_application_host({ applications: [application], port: 0 });
  try {
    const request = fetch(host.httpUrl);
    await entered.promise;
    await application.dispose();
    finish.resolve();
    assert.equal(await (await request).text(), "settled");
  } finally { finish.resolve(); await host.dispose(); }
});
