import assert from "node:assert/strict";
import { start_node_application_host } from "hson-live/livehost/node";
import { ordinaryApplication } from "../fixtures/livehost-ordinary-app.mjs";

export async function exerciseOrdinaryEvents({ command, evaluate, until }) {
  const { app, locus } = ordinaryApplication({ authorizeProjection: ({ requested }) => requested }, () => true);
  const diagnostics = [];
  const host = await start_node_application_host({
    applications: [app], host: "127.0.0.1", port: 0,
    log(event) { if (event.type === "hosted-document-diagnostic") diagnostics.push(event); },
  });
  async function click(id) {
    const point = await evaluate(`(() => {
      const rect = document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();
      return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    })()`);
    for (const type of ["mousePressed", "mouseReleased"]) {
      await command("Input.dispatchMouseEvent", { type, ...point, button: "left", clickCount: 1 });
    }
  }
  try {
    await command("Page.navigate", { url: host.httpUrl + "/mounted/live" });
    await until("location.pathname === '/mounted/live' && document.getElementById('confirm') && !document.querySelector('[data-hson-ignition]')",
      "ordinary Document activation");
    await locus.stage(writer => writer.doc.home.at([]).asElement().attrs.set("data-published", "yes"));
    await until("document.documentElement.dataset.published === 'yes'", "ordinary server publication");
    await click("confirm");
    await until("location.pathname === '/mounted/live' && document.documentElement.dataset.confirmed === '1'",
      "host-directed Action with omitted local listener on the Document");
    await evaluate(`document.body.addEventListener("click", event => {
      if (event.target.id === "print") sessionStorage.setItem("ordinary-print-click", JSON.stringify([event.isTrusted, event.defaultPrevented]));
    }); true`);
    await click("print");
    await until("location.pathname === '/mounted/print' && document.readyState === 'complete'", "native link after local Event omission");
    assert.equal(await evaluate("sessionStorage.getItem('ordinary-print-click')"), "[true,false]");
    assert.ok(diagnostics.some(d => d.code === "LIVEHOST_LOCAL_ACTION_OMITTED" && d.message.includes("PREVIEW_PRINT")));
  } finally {
    await host.dispose();
    locus.dispose();
  }
}
