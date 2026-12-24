import json
import statistics
from pathlib import Path

root = Path(__file__).parent
metrics = root / "metrics"
sizes = (1, 10, 50, 100, 200, 383)
phases = ("admit", "scalar", "nested", "unrelated", "unchanged", "rejected")

def read_rows(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line]

def tree_size(node):
    return node["selfSize"] + sum(tree_size(child) for child in node["children"])

summary = {}
for arm in ("baseline", "candidate"):
    rows = {mode: read_rows(metrics / (f"{arm}-counts-qualified.ndjson" if arm == "candidate" and mode == "counts-exact" else f"{arm}-times-qualified.ndjson" if mode == "times" else f"{arm}-{mode}.ndjson")) for mode in (
        "counts-exact", "times")}
    result = {}
    for size in sizes:
        counted, = [r for r in rows["counts-exact"] if r["count"] == size]
        runs = [r for r in rows["times"] if r["count"] == size]
        assert len(runs) == 3
        idle, = [r for r in read_rows(metrics / f"{arm}-idle-exact.ndjson") if r["count"] == size]
        cpu_exact, = [r for r in read_rows(metrics / f"{arm}-cpu-exact.ndjson") if r["count"] == size and r["profile"] == "time"]
        entry = {key: counted[key] for key in ("input", "output")}
        for phase in phases:
            time = [r["phases"][phase]["ms"] for r in runs]
            measured = counted["phases"][phase]
            counts = measured["counters"]
            tag = root / "profilesQualified" / arm / f"mutation-{size}-{phase}"
            heap = json.loads(tag.with_suffix(".heapprofile").read_text())
            entry[phase] = {
                "medianMs": statistics.median(time),
                "samplesMs": time,
                "processCpuMs": cpu_exact["phases"][phase]["cpuMs"],
                "sampledAllocationBytes": tree_size(heap["head"]),
                "retainedHeapBytes": idle["phases"][phase]["afterGC"]["heap"],
                "peakRssBytes": idle["phases"][phase]["after"]["peakRss"],
                "partExpansions": sum(x["partOccurrences"] for x in counts["compositions"]),
                "maintainedReads": counts["references"],
                "canonicalNodesProjected": counts["counts"].get("projectedCanonicalNode", 0),
                "queryEvaluations": counts["counts"].get("evaluatedQuery", 0),
                "fieldEvaluations": counts["counts"].get("evaluatedField", 0),
                "overlayEntriesCopied": counts["counts"].get("copiedOverlayEntries", 0),
                "scopedCaptures": counts["spans"].get("capture_document_scoped_effect", {}).get("calls", 0),
                "effects": [{k: d[k] for k in ("changed", "operations", "replayOperations")} for d in counts["decisions"]],
                "observation": measured.get("observation"),
            }
        result[size] = entry
    summary[arm] = result

for size in sizes:
    left, right = (summary[arm][size] for arm in ("baseline", "candidate"))
    assert left["input"] == right["input"] and left["output"] == right["output"], size
    for phase in phases:
        assert left[phase]["observation"] == right[phase]["observation"], (size, phase)
        assert left[phase]["effects"] == right[phase]["effects"], (size, phase)

control_summary = {}
for arm in ("baseline", "candidate"):
    control_summary[arm] = json.loads((metrics / f"{arm}-controls.json").read_text())
control_summary["candidate"] = json.loads((metrics / "candidate-controls-qualified.json").read_text())
for name, left in control_summary["baseline"].items():
    right = control_summary["candidate"][name]
    assert left["events"] == right["events"], name
    assert len(left["report"]) == len(right["report"])
    for a, b in zip(left["report"], right["report"]):
        for key in ("episode", "changed", "error", "observed"):
            assert a.get(key) == b.get(key), (name, a["episode"], key)

(metrics / "canon-summary.json").write_text(json.dumps(summary, indent=2) + "\n")
(metrics / "control-summary.json").write_text(json.dumps(control_summary, indent=2) + "\n")
