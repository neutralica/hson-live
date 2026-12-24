import collections
import json
import math
import statistics
import sys
from pathlib import Path

source = Path(sys.argv[1])
browser, authority = [], []
for line in source.read_text().splitlines():
    if line.startswith("ECO02_BROWSER "):
        browser.append(json.loads(line.split(" ", 1)[1]))
    elif line.startswith("ECO02_AUTHORITY "):
        authority.append(json.loads(line.split(" ", 1)[1]))

def average(values):
    return statistics.mean(values) if values else None

def p95(values):
    return sorted(values)[math.ceil(len(values) * 0.95) - 1] if values else None

def moments(values):
    return {"n": len(values), "mean": average(values), "p95": p95(values)}

def row(text, **data):
    return {"kind": text, **data}

summary = {"browser": [], "authority": [], "delivery": []}
for arm in ("baseline", "candidate"):
    for width in ("deck", "deck-instrument", "0", "192", "500", "1000"):
        observations = [r for r in browser if r["arm"] == arm and r["witness"] == width]
        if observations:
            assert len({r["partsDigest"] for r in observations}) == 1
            summary["delivery"].append({"arm": arm, "width": width, "partsDigest": observations[0]["partsDigest"],
                "linked": [statistics.median(r["linked"][i] for r in observations) for i in range(3)],
                "linkedSamples": [r["linked"] for r in observations], "linkedDigests": sorted({r["linkedDigest"] for r in observations}),
                "stock": observations[0]["stock"], "html": [r["html"] for r in observations]})
        for kind in ("changing", "equal", "blocked"):
            rows = [result for r in observations for result in r["results"] if result["kind"] == kind]
            if not rows:
                continue
            count = sum(r["n"] for r in rows)
            counters = collections.Counter()
            native = collections.Counter()
            for r in rows:
                counters.update(r["counters"])
                native.update(r["native"])
            alloc = [r for r in rows if "allocation" in r]
            warmups = 1 if kind == "blocked" else 12
            summary["browser"].append(row(kind, arm=arm, width=width, passes=len(rows),
                count=count, synchronous=moments([v for r in rows for v in r["samples"]]),
                throughMicrotasks=moments([v for r in rows for v in r["settledSamples"]]),
                passesMs=[average(r["settledSamples"]) for r in rows],
                allocationPerEvent=average([r["allocation"] / (r["n"] + warmups) for r in alloc]),
                gcPer100={k: average([r["gc"][k] * 100 / (r["n"] + warmups) for r in alloc]) for k in ["minor", "major", "ms"]},
                countersPerEvent={k: v / count for k, v in counters.items()},
                nativePerEvent={k: v / count for k, v in native.items()}))
    for width in (0, 192, 500, 1000):
        for profile in ("compact", "exact"):
            cohorts = [r for armResults in authority if armResults["arm"] == arm
                for r in armResults["results"] if r["width"] == width and r["profile"] == profile]
            for kind in ("changing", "maintained", "equal", "hidden"):
                rows = [r for cohort in cohorts for r in cohort[kind]]
                if not rows:
                    continue
                counter_keys = ("exactRootBytes", "fullRootAccounting", "fullRootAccountingBytes",
                    "incrementalRootAccounting", "graphOperations", "resourceReconciliations", "completeChecks", "schemaChecks")
                summary["authority"].append(row(kind, arm=arm, width=width, profile=profile, passes=len(cohorts),
                    stage=moments([r["stageMs"] for r in rows]),
                    publish=moments([r["publishMs"] for r in rows if "publishMs" in r]),
                    receive=moments([r["receiveMs"] for r in rows if "receiveMs" in r]),
                    countersPerEvent={k: average([r["metrics"].get(k) for r in rows
                        if k in r.get("metrics", {})]) for k in counter_keys},
                    wire=[average([r["wire"][i] for r in rows if "wire" in r]) for i in range(3)],
                    roots=sorted({r["root"] for r in rows if "root" in r})))

for ar in summary["authority"]:
    if ar["arm"] != "baseline":
        continue
    cr = next((r for r in summary["authority"] if r["arm"] == "candidate" and all(
        r[k] == ar[k] for k in ("kind", "profile", "width"))), None)
    if cr and len(cr["roots"]) == len(ar["roots"]):
        assert cr["roots"] == ar["roots"], (ar, cr)
for br in summary["delivery"]:
    if br["arm"] == "baseline":
        cr = next((r for r in summary["delivery"] if r["arm"] == "candidate" and r["width"] == br["width"]), None)
        if cr:
            assert cr["partsDigest"] == br["partsDigest"], (br, cr)
Path(sys.argv[2]).write_text(json.dumps(summary, indent=2) + "\n")
