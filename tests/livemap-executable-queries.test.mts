import assert from "node:assert/strict";
import { test } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { Hson, hsonLiveMap, hsonLiveTree } from "../src/index.ts";
import { register_live_map_authoring } from "../src/api/livemap/livemap.authoring-capability.ts";
import { document_authoring } from "../src/api/livemap/livemap.document.authoring.ts";
import { executable_query_control } from "../src/api/livemap/livemap.executable-queries.ts";
import { install_fake_document } from "./helpers/fake-document.mts";

async function until(ready: () => boolean) {
  for (let turn = 0; turn < 64 && !ready(); turn++) await tick();
  assert.ok(ready(), "Expected the scheduled Query answer to become current.");
}

test("successive executable Query answers realize two ordinary Documents at one authoritative revision", async () => {
  const starts: unknown[] = [], errors: unknown[] = [];
  const finishAlpha = Promise.withResolvers<void>(), alphaResumed = Promise.withResolvers<void>();
  const nextDeckAnswer = Promise.withResolvers<void>(), finishDeck = Promise.withResolvers<void>();
  const authority = register_live_map_authoring({
    ...document_authoring,
    executableReceiving: {
      resolve: key => key === "WRITE" ? {
        signature: {parameters: [{name: "title", type: "str"}], result: "str", successive: true},
        async *invoke(title) {
          starts.push(title);
          if (title === "Alpha") {
            yield "A";
            await finishAlpha.promise;
            alphaResumed.resolve();
            yield "Al";
          } else {
            yield "D";
            await nextDeckAnswer.promise;
            yield "De";
            await finishDeck.promise;
            yield 42; // A rejected yield must leave the last valid answer installed.
          }
        },
      } : undefined,
      report: (_, error) => errors.push(error),
    },
  });
  const definitions = {
    input: {json: {title: "Alpha"}},
    view: {queries: {
      title: Hson.query`<hson:query ?{local:WRITE(?{input «title»}) OR ?{input «title»}}>`,
      mirror: Hson.query`<hson:query ?{view/title}>`,
    }},
    ui: {parts: {
      heading: Hson.part`<h1 hson:part "?{view/title}"/>`,
      caption: Hson.part`<p hson:part "?{view/mirror}"/>`,
    }},
    page: {document: Hson.document`<main <hson-part lib:at=ui/heading/>/>`},
    copy: {document: Hson.document`<aside <hson-part lib:at=ui/caption/>/>`},
  } as const;
  assert.throws(() => hsonLiveMap.create(definitions), /authorized editable LiveMap/);
  const map = hsonLiveMap.create(definitions, authority);
  const control = executable_query_control(map)!;
  const page = map.doc.must("page"), copy = map.doc.must("copy");
  install_fake_document();
  const left = hsonLiveTree.attach(page), right = hsonLiveTree.attach(copy);
  let commits = 0, documentCommits = 0;
  const stop = map.commits.observe(() => commits++);
  const stopPage = page.commits.observe(() => documentCommits++);
  function assertAnswer(text: string) {
    assert.equal(map.queries.read("view/title")?.scalar(), text);
    assert.equal(map.queries.read("view/mirror")?.scalar(), text);
    assert.ok(page.render().includes(`<h1>${text}</h1>`));
    assert.ok(copy.render().includes(`<p>${text}</p>`));
    assert.match(JSON.stringify(left.currentRoot()?.node), new RegExp(JSON.stringify(text)));
    assert.match(JSON.stringify(right.currentRoot()?.node), new RegExp(JSON.stringify(text)));
    assert.equal(left.realization?.status, "active");
    assert.equal(right.realization?.status, "active");
    assert.equal(left.realization?.realizedRevision, map.rev);
    assert.equal(right.realization?.realizedRevision, map.rev);
  }

  try {
    assertAnswer("Alpha");
    assert.deepEqual(starts, []);
    const initial = map.capture();
    await until(() => map.queries.read("view/title")?.scalar() === "A");
    assertAnswer("A");
    const retained = map.queries.read("view/title")!;
    assert.deepEqual(map.capture(), initial);
    assert.equal(map.rev, 0);
    assert.equal(commits, 0);
    assert.equal(documentCommits, 0);

    map.data.must("input").at(["title"]).set("Deck");
    assertAnswer("A");
    assert.match(page.snap(), /Deck/);
    assert.equal(map.rev, 1);
    const edited = map.capture();
    await until(() => map.queries.read("view/title")?.scalar() === "D");
    assertAnswer("D");
    finishAlpha.resolve();
    await alphaResumed.promise;
    await tick();
    assertAnswer("D");
    nextDeckAnswer.resolve();
    await until(() => map.queries.read("view/title")?.scalar() === "De");
    assertAnswer("De");
    finishDeck.resolve();
    await until(() => errors.length === 1);
    assert.match(String(errors[0]), /invalid value/);
    assertAnswer("De");
    assert.equal(retained.scalar(), "A");
    assert.deepEqual(starts, ["Alpha", "Deck"]);
    assert.deepEqual(map.data.must("input").snap(), {title: "Deck"});
    assert.deepEqual(map.capture(), edited);
    assert.equal(commits, 1);
    assert.equal(documentCommits, 1);

    control.dispose();
    assertAnswer("Deck");
    assert.equal(map.rev, 1);
    assert.deepEqual(map.capture(), edited);
    assert.equal(commits, 1);
    map.data.must("input").at(["title"]).set("Stopped");
    await tick();
    assertAnswer("Stopped");
    assert.deepEqual(starts, ["Alpha", "Deck"]);
  } finally {
    stop();
    stopPage();
    finishAlpha.resolve();
    nextDeckAnswer.resolve();
    finishDeck.resolve();
    control.dispose();
    right.disposeAttachment();
    left.disposeAttachment();
  }
});

test("a dependent executable Query uses accepted answers and loses publication rights on disposal", async () => {
  const starts: unknown[] = [];
  const successor = Promise.withResolvers<void>(), finish = Promise.withResolvers<void>();
  const late = Promise.withResolvers<void>();
  const authority = register_live_map_authoring({
    ...document_authoring,
    executableReceiving: {
      resolve: key => {
        const parameter = {name: "text", type: "str"} as const;
        if (key === "WRITE") return {
          signature: {parameters: [parameter], result: "str", successive: true},
          async *invoke(title) {
            if (typeof title !== "string") throw new TypeError("Expected a title");
            yield title.slice(0, 1);
            await successor.promise;
            yield title;
          },
        };
        if (key === "LABEL") return {
          signature: {parameters: [parameter], result: "str", successive: false},
          async invoke(text) {
            starts.push(text);
            if (text === "Deck") { await finish.promise; late.resolve(); }
            return `[${text}]`;
          },
        };
      },
    },
  });
  const libraries = {
    input: {json: {title: "Deck"}},
    view: {queries: {
      title: Hson.query`<hson:query ?{local:WRITE(?{input «title»}) OR "Waiting"}>`,
      transparent: Hson.query`<hson:query ?{view/title}>`,
      label: Hson.query`<hson:query ?{local:LABEL(?{view/transparent})}>`,
    }},
    ui: {parts: {heading: Hson.part`<h1 hson:part "?{view/label OR 0}"/>`}},
    page: {document: Hson.document`<hson-part lib:at=ui/heading/>`},
  } as const;
  const map = hsonLiveMap.create(libraries, authority);
  const control = executable_query_control(map)!;
  const label = () => map.queries.read("view/label")?.scalar();
  const capture = map.capture();
  try {
    assert.equal(label(), undefined);
    assert.deepEqual(starts, []);
    await until(() => label() === "[D]");
    assert.match(map.doc.must("page").render(), /\[D\]/);
    successor.resolve();
    await until(() => starts.length === 2);
    assert.deepEqual(starts, ["D", "Deck"]);
    assert.equal(label(), "[D]");
    control.dispose();
    assert.equal(map.queries.read("view/transparent")?.scalar(), "Waiting");
    assert.equal(label(), undefined);
    finish.resolve();
    await late.promise;
    await tick();
    assert.equal(label(), undefined);
    assert.equal(map.rev, 0);
    assert.deepEqual(map.capture(), capture);
  } finally {
    successor.resolve();
    finish.resolve();
    control.dispose();
  }
  const missing = register_live_map_authoring({ ...document_authoring, executableReceiving: {resolve: () => undefined} });
  assert.throws(() => hsonLiveMap.create(libraries, missing), /Unlinked executable WRITE/);
});

test("editable executable Queries retain exact Data answers and project their members", async () => {
  const authority = register_live_map_authoring({
    ...document_authoring,
    executableReceiving: {
      resolve: key => key === "PACKET" ? {
        signature: {
          parameters: [{name: "x", type: "num"}],
          result: {object: [{name: "x", type: "num"}, {name: "values", type: {array: "num"}}]},
          successive: false,
        },
        invoke: x => ({x, values: [x, 0]}),
      } : key === "RESET" ? {
        signature: {parameters: [{name: "x", type: "num"}], result: {union: ["num", "null"]}, successive: false},
        invoke: () => null,
      } : key === "FLAG" ? {
        signature: {parameters: [], result: "bool", successive: false},
        invoke: () => false,
      } : key === "PAIR" ? {
        signature: {parameters: [], result: {array: "num"}, successive: false},
        invoke: () => [0, 1],
      } : undefined,
    },
  });
  const map = hsonLiveMap.create({
    view: {queries: {
      packet: Hson.query`<hson:query ?{local:PACKET(-0)}>`,
      member: Hson.query`<hson:query ?{view/packet «values.0»}>`,
      reset: Hson.query`<hson:query ?{local:RESET(?{view/member})}>`,
      flag: Hson.query`<hson:query ?{local:FLAG()}>`,
      pair: Hson.query`<hson:query ?{local:PAIR()}>`,
    }},
    ui: {parts: {readout: Hson.part`<output hson:part "?{view/member OR 0} / ?{view/reset OR 0}"/>`}},
    page: {document: Hson.document`<main <hson-part lib:at=ui/readout/>/>`},
  }, authority);
  const control = executable_query_control(map)!;
  try {
    const initial = map.capture();
    for (const key of ["packet", "member", "reset", "flag", "pair"]) {
      assert.equal(map.queries.read(`view/${key}`), undefined);
    }
    await until(() => map.queries.read("view/reset")?.scalar() === null);
    assert.deepEqual(map.queries.read("view/packet")?.materialize(), {x: -0, values: [-0, 0]});
    assert.equal(map.queries.read("view/flag")?.scalar(), false);
    assert.deepEqual(map.queries.read("view/pair")?.materialize(), [0, 1]);
    assert.match(map.doc.must("page").render(), /<output>-0 \/ null<\/output>/);
    assert.deepEqual(map.capture(), initial);
    assert.equal(map.rev, 0);
    control.dispose();
    assert.match(map.doc.must("page").render(), /<output>0 \/ 0<\/output>/);
  } finally {
    control.dispose();
  }
});
