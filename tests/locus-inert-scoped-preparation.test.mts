import assert from "node:assert/strict";
import { test } from "node:test";
import { hsonLiveMap, hsonTransform } from "../src/index.ts";
import { deck } from "./fixtures/hson-queries-deck.mts";

test("only an effective scoped command enables automatic scoped preparation for a flat peer replacement", async () => {
  const replacement = hsonTransform.fromHson("<aside/>").toNode();
  for (const order of ["before", "after"] as const) {
    const locus = hsonLiveMap.locus.create({
      ...deck,
      privateNote: { access: "private", json: { memo: "initial" } },
      flat: { access: "shared", document: "<main/>" },
    });
    try {
      const startPage = locus.doc.must("page").hson();
      const startFlat = locus.doc.must("flat").hson();
      const startCss = locus.doc.must("page").css.snapshot();
      const publications: { rev: number; libraries: string[] }[] = [];
      const stop = locus.commits.observe(commit => publications.push({
        rev: commit.rev, libraries: commit.operations.map(operation => operation.library),
      }));
      try {
        const stage = (value: string | undefined, alias = "page") => locus.stage(writer => {
          const scopedCommand = () => {
            const selector = writer.doc.must("page").css.sel("body");
            const declarations = { "--p13-absent": value };
            if (alias === "page") selector.setMany({ "@:page": declarations });
            else selector.setMany({ "@:nonexistent": declarations });
          };
          const peer = () => writer.doc.must("flat").graph({
            domain: "graph", op: "replace-root", mode: "document", root: replacement,
          });
          if (order === "before") scopedCommand();
          peer();
          if (order === "after") scopedCommand();
        });

        await assert.rejects(stage(undefined), /unsupported graph operation "replace-root"/);
        await assert.rejects(stage(undefined, "nonexistent"), /nonexistent/);
        assert.equal(locus.rev, 0);
        assert.equal(locus.doc.must("page").hson(), startPage);
        assert.equal(locus.doc.must("flat").hson(), startFlat);
        assert.equal(locus.doc.must("page").css.snapshot(), startCss);
        assert.equal(publications.length, 0);

        await stage("red");
        assert.deepEqual(publications.map(commit => commit.libraries),
          [order === "before" ? ["page", "flat"] : ["flat", "page"]]);
        assert.match(locus.doc.must("flat").hson(), /<aside/);
        assert.deepEqual(publications.map(commit => commit.rev), [1]);
      } finally {
        stop();
      }
    } finally {
      locus.dispose();
    }
  }
});

test("an inert terminal removal still permits peer Data progress", async () => {
  const locus = hsonLiveMap.locus.create({
    ...deck, privateNote: { access: "private", json: { memo: "initial" } },
  });
  try {
    const css = locus.doc.must("page").css.snapshot();
    const publications: string[][] = [];
    const stop = locus.commits.observe(commit => publications.push(commit.operations.map(operation => operation.library)));
    await locus.stage(writer => {
      writer.doc.must("page").css.sel("body").setMany({ "@:page": { "--p13-absent": undefined } });
      writer.data.must("privateNote").at(["memo"]).set("new");
    });
    stop();
    assert.deepEqual(publications, [["privateNote"]]);
    assert.equal(locus.doc.must("page").css.snapshot(), css);
    assert.equal(locus.data.must("privateNote").at(["memo"]).snap(), "new");
  } finally {
    locus.dispose();
  }
});
