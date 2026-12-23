import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";

import { discover_hson_tagged_templates } from "../../../src/internal/embedded-hson/discover-hson-tagged-templates.js";
import { produce_document_diagnostics, type DocumentDiagnosticInput, type DocumentDiagnosticSpec } from "../src/document-diagnostics.js";
import { EventBodyCache, type ReuseEventBody } from "../src/event-body-cache.js";
import { rawRegions } from "../src/raw-regions.js";

type EventDiagnostics = readonly DocumentDiagnosticSpec[];

class CountedEventBodyCache extends EventBodyCache<EventDiagnostics> {
  computations = 0;

  override scan<R>(visit: (reuse: ReuseEventBody<EventDiagnostics>) => R): R {
    return super.scan(reuse => visit((key, compute) => reuse(key, () => {
      this.computations++;
      return compute();
    })));
  }
}

const warmups = 3;
const samples = 12;

function measure(operation: () => void): number {
  for (let index = 0; index < warmups; index++) operation();
  const timings = Array.from({ length: samples }, () => {
    const start = performance.now();
    operation();
    return performance.now() - start;
  });
  timings.sort((a, b) => a - b);
  const middle = Math.floor(timings.length / 2);
  return Number(((timings[middle - 1]! + timings[middle]!) / 2).toFixed(3));
}

const taggedFixtures = [
  { kind: "data", body: '<value "ok">', invalid: "<value +1>", code: "HSON_NUMBER_LEADING_PLUS" },
  { kind: "part", body: '<hson:part:p str:t=%{label} "^{t}"/>',
    invalid: '<p hson:part="true" str:t=%{label} "^{t}"/>', code: "HSON_PART_DECLARATION_INVALID" },
  { kind: "event", body: "<hson:event on:click :x:num=^{click.clientX}>",
    invalid: "<hson:event on:click :x:num=^{click.bad}>", code: "HSON_EVENT_REFERENCE_INVALID" },
] as const;

function codes(input: DocumentDiagnosticInput): readonly (string | undefined)[] {
  return produce_document_diagnostics(input).map(issue => issue.code);
}

function taggedDocument(total: number) {
  const fixtures = Array.from({ length: total }, (_, index) => taggedFixtures[index % taggedFixtures.length]!);
  const text = 'import { Hson } from "hson-live";\n' + fixtures.map(({ kind, body }, index) =>
    "const value" + index + " = Hson." + kind + "`" + body + "`;").join("\n");
  const input = { text, fileName: "/fixtures/current.ts", languageId: "typescript" };
  const recognize = (source: string) => {
    const discovery = discover_hson_tagged_templates(input.fileName, source);
    assert.equal(discovery.interpolated.length, 0);
    return discovery.sources.map(region => region.authoringKind);
  };
  const expected = fixtures.map(({ kind }) => kind);
  const expectCurrentRegions = (source: string) => assert.deepEqual(recognize(source), expected);
  assert.ok(expected.length > 0);
  expectCurrentRegions(text);
  assert.deepEqual(codes(input), []);

  const sentinels = taggedFixtures.map(({ kind, body, invalid, code }) => {
    const declaration = "Hson." + kind + "`";
    const broken = text.replace(declaration + body, declaration + invalid);
    assert.notEqual(broken, text, kind);
    expectCurrentRegions(broken);
    assert.deepEqual(codes({ ...input, text: broken }), [code], kind);
    const repaired = broken.replace(declaration + invalid, declaration + body);
    assert.equal(repaired, text);
    expectCurrentRegions(repaired);
    assert.deepEqual(codes({ ...input, text: repaired }), [], kind);
    return { kind, code };
  });
  const obsolete = text.replace(/Hson\.(?:data|part|event)`/g, "Hson`")
    .replace(taggedFixtures[0].body, taggedFixtures[0].invalid);
  assert.deepEqual(recognize(obsolete), []);
  assert.deepEqual(codes({ ...input, text: obsolete }), []);

  // The generated Event bodies are identical. Count actual computation of
  // literal-relative Event diagnostics per scan in a separate cache probe.
  const cache = new CountedEventBodyCache();
  assert.deepEqual(produce_document_diagnostics(input, cache), []);
  const firstScan = cache.computations;
  assert.equal(firstScan, 1);
  assert.deepEqual(produce_document_diagnostics({ ...input, text: text + "\n// unsaved edit" }, cache), []);
  const followingScan = cache.computations - firstScan;
  assert.equal(followingScan, 0);

  return {
    bytes: Buffer.byteLength(text),
    regions: expected.length,
    kinds: Object.fromEntries(taggedFixtures.map(({ kind }) => [kind, expected.filter(value => value === kind).length])),
    sentinels,
    obsoleteRegions: 0,
    eventBodyComputations: { firstScan, followingScan },
    discoveryMedianMs: measure(() => expectCurrentRegions(text)),
    diagnosticMedianMs: measure(() => assert.deepEqual(codes(input), [])),
  };
}

function standaloneData() {
  const members = Array.from({ length: 100 }, (_, index) => "member" + index + " «1,2»");
  const text = "<" + members.join("\n") + ">";
  const input = { text, fileName: "/fixtures/typical.hson", languageId: "hson", authoringMode: "data" as const };
  const recognize = (source: string) => rawRegions(source).map(({ kind, closed }) => ({ kind, closed }));
  const expected = [{ kind: "data", closed: true }];
  assert.deepEqual(recognize(text), expected);
  assert.deepEqual(codes(input), []);
  const broken = text.replace("«1,2»", "«+1,2»");
  assert.deepEqual(codes({ ...input, text: broken }), ["HSON_NUMBER_LEADING_PLUS"]);
  const repaired = broken.replace("«+1,2»", "«1,2»");
  assert.equal(repaired, text);
  assert.deepEqual(recognize(repaired), expected);
  assert.deepEqual(codes({ ...input, text: repaired }), []);
  return { bytes: Buffer.byteLength(text), regions: 1, kind: "data", members: members.length,
    sentinel: "HSON_NUMBER_LEADING_PLUS",
    discoveryMedianMs: measure(() => assert.deepEqual(recognize(text), expected)),
    diagnosticMedianMs: measure(() => assert.deepEqual(codes(input), [])) };
}

const results = {
  warmupsPerOperation: warmups,
  samplesPerOperation: samples,
  standalone: standaloneData(),
  typescript: {
    small: taggedDocument(3),
    medium: taggedDocument(40),
    large: taggedDocument(200),
  },
};
process.stdout.write(JSON.stringify(results, null, 2) + "\n");
