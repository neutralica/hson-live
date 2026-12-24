from pathlib import Path
import sys

root = Path(sys.argv[1])
tests = root / "tests"
source = (tests / "bl-visitor-regions.dist.test.mjs").read_text()
marker = '      await browser.evaluate(\x60visitorPreview('
declarations = r'''      const sampleEpisode = async () => browser.evaluate(`
        (() => {
          const rows = [...document.querySelectorAll("#rows article")];
          const nested = [...document.querySelectorAll("#rows li")];
          return { metrics: __p14.metrics, position: __p14.realizedRev, errors: __p14.errors.length,
            rows: rows.map(row => [original.indexOf(row), row.querySelector("h3")?.textContent,
              row.querySelector("output")?.textContent, getComputedStyle(row).color]),
            nested: nested.map(node => [deepPeers.indexOf(node), node.textContent, getComputedStyle(node).color]),
            preview: document.querySelector("#preview")?.textContent,
            note: document.querySelector("#note")?.textContent ?? null,
            mutations: globalThis.economyObserver.takeRecords().concat(globalThis.economyRecords)
              .map(record => [record.type, record.attributeName, record.addedNodes.length, record.removedNodes.length]) };
        })()
      `);
      let beforeEpisode;
      const beginEpisode = async () => {
        await browser.evaluate(`{
          globalThis.economyObserver?.disconnect();
          globalThis.economyRecords = [];
          globalThis.economyObserver = new MutationObserver(records => economyRecords.push(...records));
          economyObserver.observe(document.body, {attributes:true, subtree:true, childList:true, characterData:true});
        }`);
        beforeEpisode = await sampleEpisode();
      };
      const endEpisode = async name => {
        const result = await sampleEpisode();
        const counters = Object.fromEntries(Object.entries(result.metrics).map(([key, value]) =>
          [key, value - (beforeEpisode.metrics[key] ?? 0)]));
        delete result.metrics;
        console.log("ECO05_VISITOR " + JSON.stringify({name, ...result, counters}));
      };
      await beginEpisode();
'''
assert source.count(marker) == 1
source = source.replace(marker, declarations + marker)
locations = {
    '        "one-shot Document material accepts onto its independent receiving role");': ('preview', False),
    '      await setItems([b, a, {id: "c", variant: "secondary", title: "Third"}]);': ('row-movement', True),
    '        "new occurrence and verified move");': ('row-movement', False),
    '      await browser.evaluate(\'visitorJobs[0].finish("Obsolete");': ('settlement', True),
    ' pending result follows the same visitor occurrence': ('settlement', False),
    '      const moved = await (await fetch': ('authority-movement', True),
    ' "authority holder move");': ('authority-movement', False),
    '      await setItems([b]);': ('retirement', True),
    ' "visitor occurrence retired");': ('retirement', False),
    '      await setItems([b, a]);': ('reinsertion', True),
    '        "reinserted key establishes a fresh occurrence");': ('reinsertion', False),
}
lines = []
seen = set()
for line in source.splitlines(keepends=True):
    hits = [key for key in locations if key in line]
    if not hits:
        lines.append(line)
        continue
    assert len(hits) == 1 and hits[0] not in seen, hits
    key = hits[0]
    seen.add(key)
    name, start = locations[key]
    if start:
        lines.append("      await beginEpisode();\n")
    lines.append(line)
    if not start:
        lines.append(f'      await endEpisode("{name}");\n')
# The settlement hook anchors on the existing native assertion.
assert len(seen) == len(locations) - 1 and ' pending result follows the same visitor occurrence' not in seen, seen
source = "".join(lines)
marker = ' "pending result follows the same visitor occurrence");\n'
assert source.count(marker) == 1
source = source.replace(marker, marker + '      await endEpisode("settlement");\n')
include = Path(__file__).with_name("visitor-measure.inc").read_text()
marker = "      for (const [probe, opacity] of"
assert source.count(marker) == 1
(tests / ".eco05-visitor-episodes.mjs").write_text(source.replace(marker, include + marker))
