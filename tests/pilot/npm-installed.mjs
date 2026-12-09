import { hsonLiveMap, hsonLiveHost } from "hson-live";
import { start_node_application_host } from "hson-live/livehost/node";
import { publicSurface } from "./public.mjs";

await publicSurface();
const locus = hsonLiveMap.locus.create({
  page: { document: '<html <head/> <body <h1 "Installed npm witness"/>/>/>', access: "shared" },
}, { authorizeProjection: ({ requested }) => requested });
const app = hsonLiveHost.create({ name: "installed-npm-witness" });
app.GET("/", locus.doc.must("page"));
const host = await start_node_application_host({ host: "127.0.0.1", port: 0, applications: [app] });
process.on("message", async message => {
  if (message === "publish") {
    await locus.stage(w => w.doc.must("page").at([]).asElement().attrs.set("data-installed", "active"));
    process.send("published");
  }
  if (message === "stop") {
    await host.dispose();
    locus.dispose();
    process.disconnect();
  }
});
process.send({ url: host.httpUrl });
