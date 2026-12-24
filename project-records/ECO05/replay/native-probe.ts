import { hsonLiveHost, hsonLiveMap } from "hson-live";
import recipes from "./src/data/all-recipes.data.hson?raw";
import { unitSchema } from "./src/schema/recipe-schema.js";
import { components } from "./src/markup/parts.js";

const count = Number(process.env.ECO05_CANON_SIZE);
const boundaries = [...recipes.matchAll(/^  >,$/gm)];
const source = count === 383 ? recipes : recipes.slice(0, boundaries[count - 1].index! + 3) + "\n»";
const locus = hsonLiveMap.locus.create({
  recipes: {hson: source, access: "shared", schema: unitSchema},
  components: {parts: components}, unrelated: {json: {value: 0}, access: "shared"},
}, {authorizeProjection: ({requested}) => requested});
await locus.admit({page: {document: locus.parts.components.frame.write(), access: "shared"}});
const page = locus.doc.must("page");
const data = locus.data.must("recipes");
export const application = hsonLiveHost.create({name: "canon-economy", dispose: () => locus.dispose()});
application.bind(locus);
application.GET("/", page);
application.POST("/write", async request => {
  const operation = new URL(request.url).searchParams.get("operation")!;
  try {
    const commit = await (operation === "unrelated"
      ? locus.data.must("unrelated").at(["value"]).set(1)
      : operation === "nested" ? data.at([0, "subs", 0, "amount"]).set(101)
      : data.at([0, "name"]).set(operation === "warmup" ? "Native warmup" : operation === "rejected" ? 42 : "ECO03 brine"));
    return Response.json({accepted:true, rev: locus.rev, document: page.rev, effects: commit?.operations?.length});
  } catch (cause) { return Response.json({accepted:false, error:String(cause), rev:locus.rev, document:page.rev}); }
});
