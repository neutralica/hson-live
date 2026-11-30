import { document_html } from "./helpers/document-library.mts";
import assert from "node:assert/strict";
import { hsonLiveMap, type LiveMapDynamicLibrary } from "../src/index.ts";
import { install_libraries_snapshot } from "../src/api/livemap/index.ts";
import { decode_portable_document_stylesheet, render_portable_document_stylesheet } from "../src/internal/css/portable-document-stylesheet.ts";
import { repository_typescript_worker } from "./helpers/repository-typescript-worker.mts";
import { test } from "node:test";

await test("Document CSS state, transitions, capture, replay and rendering in Node and Worker", async () => {
  const document = '<html <head <title "CSS"/> <style "body{font-size:12px;}"/>/> <body <main id="home-screen" "Hello"/>/>/>';
  const map = hsonLiveMap.fromLibraries({ page: { document }, data: { json: { count: 1 } } });
  const page = map.doc.must("page");
  const data = map.data.must("data");
  if (false) {
    const transitionReturn: void = page.css.stylesheet("body { margin: 0; }");
    void transitionReturn;
    // @ts-expect-error Data Libraries have no stylesheet capability.
    data.css;
    // @ts-expect-error Document locations have no stylesheet capability.
    page.at([]).css;
    // @ts-expect-error Document-wide CSS has no redundant global child.
    page.css.global;
  }
  const dynamic: LiveMapDynamicLibrary = map.doc.must("page" as string);
  if (dynamic.mode === "document") {
    assert.equal(dynamic.css.snapshot(), "");
    dynamic.css.clearAll();
  }
  assert.throws(() => Reflect.get(map.data.must("data" as string), "css"), /data Library; document CSS is unavailable/);
  assert.equal("css" in page.at([]), false);
  assert.equal("global" in page.css, false);
  assert.equal(page.css.snapshot(), "");
  assert.deepEqual(map.capture().libraries.find((item) => item.name === "page")?.css,
    { rules: [], properties: [], keyframes: [], order: [] });
  assert.equal("css" in (map.capture().libraries.find((item) => item.name === "data") ?? {}), false);
  assert.doesNotMatch(document_html(map.doc.must("page")), /data-hson-managed-document-css/);
  assert.throws(() => hsonLiveMap.fromLibraries({ data: { json: 1, stylesheet: {} } } as never), /Initial CSS requires a document/);
  assert.equal(hsonLiveMap.fromLibraries({ page: { document, stylesheet: {} } }).doc.must("page").css.snapshot(), "");

  const empty = map.capture();
  const installedEmpty = install_libraries_snapshot(empty).map.doc.must("page");
  assert.equal(installedEmpty.mode, "document");
  if (installedEmpty.mode === "document") assert.equal(installedEmpty.css.snapshot(), "");
  const rootBefore = page.root();
  const commits: Array<ReturnType<typeof map.replay>> = [];
  map.commits.observe((commit) => { if (commit.operations.some((entry) => "domain" in entry.operation && entry.operation.domain === "css")) commits.push(commit); });
  let revision = map.rev;
  page.css.sel("body").set.margin("0");
  assert.equal(map.rev, ++revision);
  page.css.sel("body").set.margin("0");
  assert.equal(map.rev, revision);
  page.css.sel("#home-screen").set.display("grid");
  assert.equal(map.rev, ++revision);
  const beforeBatch = map.rev;
  page.css.sel("body").setMany({ color: "purple", backgroundColor: "white" });
  assert.equal(map.rev, beforeBatch + 1);
  revision = map.rev;
  const beforeReject = page.css.snapshot();
  assert.throws(() => page.css.sel("body").setMany({ margin: "1px", color: { broken: true } } as never));
  assert.equal(map.rev, revision);
  assert.equal(page.css.snapshot(), beforeReject);
  assert.equal(commits.length, revision);
  assert.deepEqual(page.root(), rootBefore);

  page.css.media({ maxWidth: 600 }).supports("(display: grid)").sel("body").set.color("red");
  page.css.layer("components").rule("panel", "main").set.padding("1rem");
  page.css.var.set("accent", "rebeccapurple");
  page.css.atProperty.register(["--phase", "<number>", "0"]);
  page.css.keyframes.set({ name: "fade", steps: { from: { opacity: "0" }, to: { opacity: "1" } } });
  const styled = map.capture();
  const css = page.css.snapshot();
  const installedStyled = install_libraries_snapshot(styled).map.doc.must("page");
  assert.equal(installedStyled.mode, "document");
  if (installedStyled.mode === "document") assert.equal(installedStyled.css.snapshot(), css);
  assert.match(css, /@property --phase/);
  assert.match(css, /@keyframes fade/);
  assert.match(css, /@media \(max-width: 600px\)/);
  assert.match(css, /@supports \(display: grid\)/);
  assert.equal(render_portable_document_stylesheet(decode_portable_document_stylesheet(
    styled.libraries.find((item) => item.name === "page")?.css)), css);
  const html = document_html(map.doc.must("page"));
  assert.equal((html.match(/data-hson-managed-document-css/g) ?? []).length, 1);
  assert.ok(html.indexOf("<title>CSS</title>") < html.indexOf('<style>body{font-size:12px;}</style>'));
  assert.ok(html.indexOf('<style>body{font-size:12px;}</style>') < html.indexOf("data-hson-managed-document-css"));
  assert.ok(html.indexOf("data-hson-managed-document-css") < html.indexOf("<body>"));
  assert.match(html, /body\{[^}]*margin:0;/);
  const cut = map.cut({ html: "page" });
  assert.equal(cut.html, html);
  assert.equal(cut.libs.revision, styled.revision);
  assert.deepEqual(cut.libs.libraries.find((item) => item.name === "page")?.css,
    styled.libraries.find((item) => item.name === "page")?.css);

  map.restore(empty);
  assert.equal(page.css.snapshot(), "");
  assert.equal(cut.html, html);
  assert.deepEqual(cut.libs.libraries.find((item) => item.name === "page")?.css,
    styled.libraries.find((item) => item.name === "page")?.css);
  map.restore(styled);
  assert.equal(page.css.snapshot(), css);
  assert.equal(document_html(map.doc.must("page")), html);
  const fresh = hsonLiveMap.fromLibraries({ page: { document }, data: { json: { count: 1 } } });
  for (const commit of commits) fresh.replay(commit);
  assert.deepEqual(fresh.capture(), styled);
  assert.equal(document_html(fresh.doc.must("page")), html);
  const firstCssOperation = commits[0]?.operations[0]?.operation;
  assert.ok(firstCssOperation && Object.isFrozen(firstCssOperation));
  if (firstCssOperation && "domain" in firstCssOperation && firstCssOperation.domain === "css" && firstCssOperation.kind === "rule") {
    assert.ok(Object.isFrozen(firstCssOperation.scopes));
    if (firstCssOperation.rule !== undefined) {
      assert.ok(Object.isFrozen(firstCssOperation.rule));
      assert.ok(Object.isFrozen(firstCssOperation.rule.declarations));
    }
  }
  const replayRev = fresh.rev;
  assert.throws(() => fresh.replay({ kind: "map", changed: true, prevRev: replayRev, rev: replayRev + 1,
    operations: [{ library: "page", operation: { domain: "css", kind: "rule", ruleKey: "missing", scopes: [] } }] } as never),
    /semantic stylesheet change/);
  assert.throws(() => fresh.replay({ kind: "map", changed: true, prevRev: replayRev, rev: replayRev + 1,
    operations: [{ library: "page", operation: { domain: "css", kind: "clear-all", extra: true } }] } as never),
    /Invalid document CSS operation fields/);
  assert.equal(fresh.rev, replayRev);
  assert.deepEqual(fresh.capture(), styled);

  const orderMap = hsonLiveMap.fromLibraries({ page: { document: "<html <head/> <body/>/>" } });
  const order = orderMap.doc.must("page").css;
  order.rule("a", ".a").set.color("red");
  order.rule("b", ".b").set.color("blue");
  order.rule("a", ".a").set.backgroundColor("black");
  assert.ok(order.snapshot().indexOf(".a{") < order.snapshot().indexOf(".b{"));
  order.rule("a", ".a").drop();
  order.rule("a", ".a").set.color("red");
  assert.ok(order.snapshot().indexOf(".b{") < order.snapshot().indexOf(".a{"));
  order.clearAll();
  assert.equal(order.snapshot(), "");

  const completed = hsonLiveMap.fromLibraries({ page: { document: "<main/>" } });
  completed.doc.must("page").css.sel("main").set.color("red");
  assert.match(document_html(completed.doc.must("page")), /^<!doctype html><html><head><style/);
  const dangerous = hsonLiveMap.fromLibraries({ page: { document: "<html <head/> <body/>/>" } });
  const beforeDangerous = dangerous.capture();
  assert.throws(() => dangerous.doc.must("page").css.sel("body").set.content('"</style><script>"'), /closing sentinel/);
  assert.deepEqual(dangerous.capture(), beforeDangerous);

  const addMap = hsonLiveMap.create();
  addMap.addLibraries({ page: { document: "<html <head/> <body/>/>" } });
  const added = addMap.doc.must("page");
  assert.equal(added.mode, "document");
  if (added.mode === "document") assert.equal(added.css.snapshot(), "");
  const addedCommits: Array<ReturnType<typeof addMap.addLibraries>["commit"]> = [];
  addMap.commits.observe((commit) => { addedCommits.push(commit); });
  addMap.doc.must("page").css.stylesheet("body { margin: 0; }");
  assert.equal(addMap.rev, 2);
  assert.equal(addedCommits.length, 1);
  assert.equal(addedCommits[0]?.operations.some((entry) =>
    "domain" in entry.operation && entry.operation.domain === "css"), true);
  assert.match(document_html(addMap.doc.must("page")), /body \{ margin: 0; \}/);
  const worker = await new Promise<Readonly<{ capture: ReturnType<typeof map.capture>; css: string; html: string }>>((resolve, reject) => {
    const instance = repository_typescript_worker(new URL("./fixtures/livemap-document-css.worker.mts", import.meta.url));
    instance.once("message", resolve);
    instance.once("error", reject);
    instance.once("exit", (code) => { if (code !== 0) reject(new Error(`Document CSS Worker exited with ${code}.`)); });
  });
  const workerMap = hsonLiveMap.fromLibraries({ page: { document: "<html <head/> <body/>/>" } });
  workerMap.doc.must("page").css.sel("body").set.margin("0");
  workerMap.doc.must("page").css.atProperty.register(["--phase", "<number>", "0"]);
  workerMap.doc.must("page").css.keyframes.set({ name: "fade", steps: { from: { opacity: "0" }, to: { opacity: "1" } } });
  workerMap.doc.must("page").css.stylesheet(".worker { color: var(--accent, blue); } @media (min-width: 1px) { .worker { display: grid; } }");
  assert.deepEqual(worker.capture, workerMap.capture());
  assert.equal(worker.css, workerMap.doc.must("page").css.snapshot());
  assert.equal(worker.html, document_html(workerMap.doc.must("page")));
  console.log("LiveMap document CSS state, transitions, capture, replay, and rendering acceptance passed.");
});
