import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { Hson, add_interaction } from "../../src/index.ts";
import { schemaOffer } from "../../src/api/locus/closed/schema-authority.js";
import { admitRules, DOCUMENT_DEFINITION } from "../../src/api/livemap/closed/schema-rules.js";
import { qualify_closed_deployment_pins } from "../../src/api/locus/closed/deployment-pins.ts";
import { build_hosted_bootstrap } from "../../scripts/hosted-bootstrap-build.mjs";
import { advance, click, poll, setup, withChrome } from "../hson-p14-m7/driver.mjs";
import { hash, host } from "../hson-p14-m7/host.mjs";
import { counter } from "../../audit-reports/p14-a-ordinary-recipient/counter.mjs";

const schema = {
  matched: Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">,<tag "body" content <sequence [<tag "main">,<tag "aside" content "string">]>>]>>'),
  unfamiliar: Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html">'),
  misassociated: Hson.schema.fromHson('<schema "hson:schema" type "document" tag "html" content <sequence [<tag "head">,<tag "body">]>>'),
};
const matched = schemaOffer(schema.matched).pin;
const unfamiliar = schemaOffer(schema.unfamiliar).pin;
const misassociated = schemaOffer(schema.misassociated).pin;
assert.equal(new Set([matched.definition, unfamiliar.definition, misassociated.definition]).size, 3);
assert.notEqual(misassociated.rules, unfamiliar.rules);
const pins = [
  { document: "page", definition: DOCUMENT_DEFINITION, rules: admitRules(0, DOCUMENT_DEFINITION).rules },
  { document: "page", ...matched },
  { document: "unrelated", ...unfamiliar },
  { document: "page", definition: misassociated.definition, rules: unfamiliar.rules },
];
assert.deepEqual(qualify_closed_deployment_pins(pins), pins);
assert.throws(() => qualify_closed_deployment_pins([...pins, pins[0]]), /Duplicate/);

if (process.argv[2] === "provision") {
  await writeFile(process.argv[3], JSON.stringify(pins, null, 2) + "\n");
} else {
  const ledger = JSON.parse(await readFile(process.env.P14_ASSET_LEDGER, "utf8"));
  const built = await build_hosted_bootstrap("closed", pins);
  const [output] = Object.values(built.metafile.outputs);
  assert.equal(hash(built.outputFiles[0].contents), ledger.canonical.sha256);
  const included = Object.entries(output.inputs).filter(([, data]) => data.bytesInOutput > 0).map(([name]) => name);
  assert(!included.some(name => /(?:schema-authority|compatibility-decoder|\/schema\/hson-schema|tokenize-hson|compile-canonical-schema)\.js$/.test(name)));
  async function scripts(c, expected) {
    const replies = c.events.get("Network.responseReceived").filter(record => record.type === "Script");
    assert.equal(replies.length, expected.length);
    const seen = [];
    for (const [i, reply] of replies.entries()) {
      const { body, base64Encoded } = await c.command("Network.getResponseBody", { requestId: reply.requestId });
      const digest = hash(Buffer.from(body, base64Encoded ? "base64" : "utf8"));
      assert.equal(digest, ledger[expected[i]].sha256);
      assert(reply.response.url.endsWith("bootstrap-" + digest + ".js"));
      seen.push(digest);
    }
    return seen;
  }
  const results = [];
  for (const variant of ["default", "builtin", "matched", "unfamiliar", "misassociated", "promotion"]) {
    const isMatched = ["builtin", "matched", "promotion"].includes(variant);
    const promotes = variant === "promotion";
    const definitions = counter(Hson, ["matched", "promotion"].includes(variant) ? 1 : 0);
    if (variant in schema) definitions.page.schema = schema[variant];
    if (promotes) definitions.page.schema = schema.matched;
    const additional = { id: "promote", kind: "locus", key: "READ_BLOCK",
      subject: { kind: "document", library: "page" },
      listener: { event: "promotion-proof", target: "document", missingTarget: "throw", once: false,
        capture: false, passive: false, preventDefault: false, stopPropagation: false, stopImmediatePropagation: false },
      payload: Hson.data.from("界".repeat(1200)) };
    const app = await host(variant, variant === "default" ? "control" : "canonical", undefined, {
      definitions, ...(promotes && { maxWireBytes: 4096, afterAction: stage => add_interaction(stage, additional) }),
    });
    try {
      const browser = await withChrome(async c => {
        await setup(c);
        await advance(c, app.url, isMatched ? "canonical" : "control");
        const initial = await scripts(c, [isMatched ? "canonical" : "control"]);
        if (!isMatched) assert.equal(await c.evaluate("typeof globalThis.__p14"), "undefined");
        await click(c, "#inc");
        await poll(c, 'document.querySelector("#count").textContent === "1"', "Qualified deployment Action");
        assert.deepEqual(app.calls, [1]);
        if (promotes) await poll(c, '__p14.phase === "ready" && __p14.realizedRev === 1', "Custom deployment promotion");
        const after = await scripts(c, promotes ? ["canonical", "compatibility"] : [isMatched ? "canonical" : "control"]);
        const profiles = app.records.filter(row => row.type === "recovery-plan").map(row => row.profile ?? "ordinary");
        if (promotes) {
          assert.deepEqual(profiles, ["compact", "exact"]);
          assert.equal(app.locus.session.debug().reattachmentCount, 0);
        }
        results.push({ variant, initial, after, profiles, calls: app.calls });
      });
      results.at(-1).browser = browser.version;
    } finally { await app.close(); }
  }
  await writeFile(process.argv[3], JSON.stringify({ pins, matchedCompiledAuthoringModules: 0, results }, null, 2) + "\n");
}
