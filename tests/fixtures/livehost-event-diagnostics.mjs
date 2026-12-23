import assert from "node:assert/strict";
import { Hson } from "hson-live/hson";
import { hsonLiveMap } from "hson-live/livemap";

const locus = hsonLiveMap.locus.create({ home: { document: "<main/>" } });
try {
  const expectEventDiagnostic = (source, index, message) => assert.rejects(
    async () => locus.doc.home.listen.event(source), error => {
      assert.equal(error.code, "HSON_EVENT_DECLARATION_INVALID");
      assert.equal(error.stage, "tokenization");
      assert.deepEqual(error.source, { index, line: 1, column: index + 1 });
      assert.match(error.message, message);
      return true;
    });
  for (const targets of ["{host:CONFIRM()} {local:PREVIEW_PRINT()}", "{local:PREVIEW_PRINT()} {host:CONFIRM()}"]) {
    const source = '<hson:event on:click ' + targets + '>';
    await expectEventDiagnostic(source, source.lastIndexOf("{"), /An Event accepts one primary executable application/);
  }
  const hostedOutcome = "<hson:event on:click {local:PREVIEW_PRINT()} ok {host:CONFIRM()}>";
  await expectEventDiagnostic(hostedOutcome, hostedOutcome.indexOf("host:"), /An Event outcome requires a local: Action/);
  assert.equal(Hson.event`<hson:event on:click {host:CONFIRM()} ok {local:PREVIEW_PRINT()}>`,
    "<hson:event on:click {host:CONFIRM()} ok {local:PREVIEW_PRINT()}>");
  assert.equal(locus.doc.home.rev, 0);
} finally {
  locus.dispose();
}
