import assert from "node:assert/strict";
import { Hson, hsonLiveMap, hsonLiveTree } from "hson-live";
import { build, version } from "vite";
const accept = schema => hsonLiveMap.create({ item: { json: 1, schema } }).data.must("item").snap();
const schema = Hson.schema`<hson:schema:data <number>>`;
for (const [variant, ssr] of Object.entries({
  external: { external: ["hson-live"] },
  inline: { noExternal: ["hson-live"] },
})) {
  await build({ root: import.meta.dirname, configFile: false, ssr, logLevel: "error", build: { ssr: "entry.ts", outDir: variant } });
  const result = await import("./" + variant + "/entry.js");
  assert.equal(result.direct, result.hsonLiveTree);
  const sameRuntime = variant === "external";
  assert.equal(Hson === result.Hson, sameRuntime);
  assert.equal(hsonLiveTree === result.hsonLiveTree, sameRuntime);
  assert.equal(result.accept(result.schema), 1);
  assert.equal(accept(schema), 1);
  if (sameRuntime) {
    assert.equal(accept(result.schema), 1);
    assert.equal(result.accept(schema), 1);
  } else {
    assert.throws(() => accept(result.schema), /requires an HsonSchema/);
    assert.throws(() => result.accept(schema), /requires an HsonSchema/);
  }
  console.log(JSON.stringify({ version, variant, sameRuntime, bidirectionalSchemaExchange: sameRuntime }));
}
