"""Extend the retained sequence's counting run with output fingerprints."""
from pathlib import Path
import sys

src, output = map(Path, sys.argv[1:])
output.mkdir(exist_ok=True)
harness = (src / "measure.mjs").read_text().replace(
    '"observe_document_header_names",', '"observe_document_header_names", "observe_element_header",'
)
sequence = (src / "sequence.ts").read_text()
sequence = 'import { createHash } from "node:crypto";\n' + sequence
sequence = sequence.replace("return {doc, phases};", """const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
      const output = count ? {diagnostics: diagnostics.length,
        declarations: snapshot.sources.reduce((sum, part) => sum + part.declarations.length, 0),
        references: snapshot.sources.reduce((sum, part) => sum + part.references.length, 0),
        spans: spans.length, eventSelectors: spans.filter(span => span.construct?.startsWith("event.selector")).length,
        depthMarks: depth.length,
        spansSha256: fingerprint(spans.map(({range, construct}) => [range.start, range.end, construct])),
        depthSha256: fingerprint(depth),
      } : undefined;
      return {doc, phases, output};""")
sequence = sequence.replace("const {doc, phases} = measure", "const {doc, phases, output} = measure").replace("operations, paletteOnly", "operations, output, paletteOnly")
(output / "measure.mjs").write_text(harness)
(output / "sequence.ts").write_text(sequence)
