import { complete_html } from "./helpers/document-library.mts";
import assert from "node:assert/strict";
import { hsonLiveMap } from "../src/index.ts";
import { internal_livemap_aggregate_authority } from "../src/api/livemap/livemap.internal.ts";
import { test } from "node:test";

await test("Document library rendering reflects changes to markup, attributes and CSS", async () => {
  const map = hsonLiveMap.create({
    page: { document: "<main/>" },
    second: { document: "<aside/>" },
    state: { json: { value: 1 } },
  });
  assert.equal(map.doc.must("page").render(), complete_html("<main></main>"));
  assert.equal(map.doc.must("second").render(), complete_html("<aside></aside>"));
  assert.equal(map.doc.must("page").render(), map.cut({ html: "page" }).html);
  assert.equal("render" in map.data.must("state"), false);
  assert.equal(map.rev, 0);

  // Instrument the owned roots only after admission, so first-use selection is measured.
  const local = hsonLiveMap.create({
    page: { document: "<main/>" },
    second: { document: "<main/>" },
    state: { json: 1 },
    largeDocument: { document: `<aside "${"x".repeat(5 * 1024 * 1024)}"/>` },
    largeData: { json: { payload: "y".repeat(5 * 1024 * 1024) } },
  });
  const authority = internal_livemap_aggregate_authority(local);
  let unrelatedReads = 0;
  const restore = authority.libraries().slice(3).map(identity => {
    // Locate the mutable registry entry through its real lookup. The selected
    // Document version is immutable, so meter reads at the owning slot.
    let state: { root: unknown } | undefined;
    const get = Map.prototype.get;
    Map.prototype.get = function (key) {
      const value = get.call(this, key);
      if (key === identity && value?.identity === identity && Object.hasOwn(value, "root")) state = value;
      return value;
    };
    try { authority.root(identity); } finally { Map.prototype.get = get; }
    assert.ok(state);
    const descriptor = Object.getOwnPropertyDescriptor(state, "root");
    assert.ok(descriptor);
    const entry = state;
    Object.defineProperty(entry, "root", {
      configurable: true,
      get() { unrelatedReads += 1; return descriptor.value; },
    });
    return () => { Object.defineProperty(entry, "root", descriptor); };
  });
  try {
    const page = local.doc.must("page");
    assert.equal(page.render(), complete_html("<main></main>"));
    assert.equal(local.doc.must("second").render(), page.render());
    assert.equal(local.doc.must("page"), page);
    assert.equal(local.data.must("state").snap(), 1);
    assert.equal(unrelatedReads, 0, "First document/data selection and rendering must not read unrelated roots.");
  } finally {
    for (const reset of restore) reset();
  }

  // Re-enter while capture clones the root, before it captures the stylesheet.
  const coherent = hsonLiveMap.create({ page: { document: '<html <head/> <body data-render="before"/>/>' } });
  const page = coherent.doc.must("page");
  page.css.sel("body").set.color("blue");
  const revision = coherent.rev;
  const commits: number[] = [];
  const stop = coherent.commits.observe(commit => commits.push(commit.rev));
  const clone = globalThis.structuredClone;
  let mutated = false;
  let invalidHtml: string | undefined;
  globalThis.structuredClone = (value, options) => {
    if (!mutated && typeof value === "object" && value !== null
      && "data-render" in value && value["data-render"] === "before") {
      mutated = true;
      globalThis.structuredClone = clone;
      page.at([]).at([1]).asElement()!.attrs.set("data-render", "after");
      page.css.sel("body").set.color("red");
    }
    return clone(value, options);
  };
  try {
    assert.throws(() => { invalidHtml = page.render(); }, {
      name: "Error",
      message: "Selected hosted authority changed during capture.",
    });
    assert.equal(invalidHtml, undefined, "An inconsistent capture must return no HTML.");
    assert.equal(mutated, true, "Mutation must occur inside the selected capture fence.");
    assert.equal(coherent.rev, revision + 2);
    assert.deepEqual(commits, [revision + 1, revision + 2], "Both independent mutations must remain committed.");
  } finally {
    globalThis.structuredClone = clone;
    stop();
  }
  const updatedHtml = page.render();
  assert.match(updatedHtml, /data-render="after"/);
  assert.match(updatedHtml, /color:red/);

  // The root payload is bounded once during capture, then again when render decodes
  // the fully detached candidate. Re-enter at that second read, beyond the source fence.
  const detached = hsonLiveMap.create({ page: { document: '<html <head/> <body data-render="before"/>/>' } });
  const detachedPage = detached.doc.must("page");
  detachedPage.css.sel("body").set.color("blue");
  const expectedHtml = detachedPage.render();
  const detachedRoot = internal_livemap_aggregate_authority(detached).captureSelectedHosted(["page"], false).libraries[0]!.root;
  const detachedRevision = detached.rev;
  const detachedCommits: number[] = [];
  const stopDetached = detached.commits.observe(commit => detachedCommits.push(commit.rev));
  const encode = TextEncoder.prototype.encode;
  let rootReads = 0;
  let detachedMutation = false;
  let detachedHtml: string | undefined;
  TextEncoder.prototype.encode = function(input) {
    if (input === detachedRoot.payload && ++rootReads === 2) {
      detachedMutation = true;
      TextEncoder.prototype.encode = encode;
      detachedPage.at([]).at([1]).asElement()!.attrs.set("data-render", "after");
      detachedPage.css.sel("body").set.color("red");
    }
    return encode.call(this, input);
  };
  try {
    detachedHtml = detachedPage.render();
    assert.equal(detachedMutation, true, "Mutation must occur during detached root decoding.");
    assert.equal(detachedHtml, expectedHtml, "A detached candidate must survive subsequent source mutations.");
    assert.match(detachedHtml, /data-render="before"/);
    assert.match(detachedHtml, /color:blue/);
    assert.equal(detached.rev, detachedRevision + 2);
    assert.deepEqual(detachedCommits, [detachedRevision + 1, detachedRevision + 2]);
  } finally {
    TextEncoder.prototype.encode = encode;
    stopDetached();
  }
  const subsequentHtml = detachedPage.render();
  assert.match(subsequentHtml, /data-render="after"/);
  assert.match(subsequentHtml, /color:red/);
  process.stdout.write("Document library rendering acceptance passed.\n");
});
