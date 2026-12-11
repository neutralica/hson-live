import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { chromeIsolationArgs } from "../../scripts/validation-host-flags.mjs";

const chrome = process.env.HSON_CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const version = spawnSync(chrome, ["--version"], { encoding: "utf8" });
assert.ifError(version.error);
assert.equal(version.status, 0, version.stderr);

const source = `
import { hsonLiveMap, hsonLiveTree } from "./src/index.ts";
import { internal_livemap_aggregate_authority } from "./src/api/livemap/livemap.internal.ts";

try {
  const map = hsonLiveMap.create({ page: { document: "<main/>" } });
  const page = map.doc.must("page");
  let once = 0;
  let persistent = 0;
  map.actions.define("ONCE", () => { once++; });
  map.actions.define("PERSISTENT", () => { persistent++; });
  page.listen.event("<hson:event on:click document once local:ONCE <> >");
  page.listen.event("<hson:event on:click document local:PERSISTENT <> >");

  const authority = internal_livemap_aggregate_authority(map);
  const system = authority.systemState("@hson/canonical-interactions");
  if (system === undefined) throw new Error("Missing canonical Event system.");
  const eventsBefore = JSON.stringify(authority.systemRoot(system));

  const doc = new DOMParser().parseFromString(page.render(), "text/html");
  const root = doc.documentElement;
  const tree = hsonLiveTree.attach(page, { adopt: root, interactions: {} });
  const emit = () => doc.dispatchEvent(new MouseEvent("click"));
  try {
    emit();
    const first = { once, persistent, revision: tree.realization.realizedRevision };
    emit();
    const second = { once, persistent };

    const next = hsonLiveMap.create({ page: { document: "<article/>" } }).doc.must("page").root();
    map.batch(stage => stage.doc.must("page").graph({
      domain: "graph", op: "replace-root", mode: "document", root: next,
    }));
    const preDispatch = {
      acceptedRevision: map.rev,
      realizedRevision: tree.realization.realizedRevision,
      status: tree.realization.status,
      sameRoot: tree.currentRoot()?.dom.el() === root && root === doc.documentElement,
      sameDocument: tree.currentRoot()?.dom.el().ownerDocument === doc,
      sameDescriptors: JSON.stringify(authority.systemRoot(system)) === eventsBefore,
      article: doc.querySelector("article") !== null,
    };
    emit();
    const after = { once, persistent };
    document.querySelector("pre").textContent = JSON.stringify({ first, second, preDispatch, after });
  } finally {
    tree.disposeAttachment();
  }
} catch (cause) {
  document.querySelector("pre").textContent = JSON.stringify({ error: String(cause) });
}
`;

const work = await mkdtemp(join(tmpdir(), "hson-document-once-"));
try {
  const checkout = fileURLToPath(new URL("../../", import.meta.url));
  const bundle = await build({
    stdin: { contents: source, resolveDir: checkout },
    bundle: true, platform: "browser", write: false,
  });
  const page = join(work, "index.html");
  await writeFile(page, '<!doctype html><meta charset="utf-8"><pre></pre><script src="probe.js"></script>');
  await writeFile(join(work, "probe.js"), bundle.outputFiles[0].text);
  const result = spawnSync(chrome, [
    "--headless=new", ...chromeIsolationArgs, "--disable-gpu", "--no-first-run",
    `--user-data-dir=${join(work, "profile")}`, "--dump-dom", pathToFileURL(page).href,
  ], { encoding: "utf8", timeout: 20_000 });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const record = result.stdout.match(/<pre>(.*?)<\/pre>/s);
  assert.ok(record?.[1], "Chrome did not report a result.");
  const observed = JSON.parse(record[1]);
  console.log(version.stdout.trim());
  console.log(JSON.stringify(observed, null, 2));
  assert.equal(observed.error, undefined);
  assert.deepEqual(observed.first, { once: 1, persistent: 1, revision: 2 });
  assert.deepEqual(observed.second, { once: 1, persistent: 2 });
  assert.deepEqual(observed.preDispatch, {
    acceptedRevision: 3, realizedRevision: 3, status: "active",
    sameRoot: true, sameDocument: true, sameDescriptors: true, article: true,
  });
  assert.deepEqual(observed.after, { once: 1, persistent: 3 });
} finally {
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
}
