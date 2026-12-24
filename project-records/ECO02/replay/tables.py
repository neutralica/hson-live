import json
import sys
from pathlib import Path

data = json.loads(Path(sys.argv[1]).read_text())
counts = {}
for line in Path(sys.argv[2]).read_text().splitlines():
    if line.startswith("ECO02_BROWSER "):
        row = json.loads(line.split(" ", 1)[1])
        if row["arm"] == "baseline-counted":
            counts[row["witness"]] = {r["kind"]: r for r in row["results"]}
count_authority = {}
for line in Path(sys.argv[2]).read_text().splitlines():
    if line.startswith("ECO02_AUTHORITY "):
        row = json.loads(line.split(" ", 1)[1])
        for result in row["results"]:
            count_authority[(result["width"], result["profile"])] = result

def rows_for(width, kind):
    rows = [r for r in data["browser"] if r["width"] == width and r["kind"] == kind]
    order = {r["arm"]: r for r in rows}
    return order["baseline"], order["candidate"]

def number(a, digits=2):
    return f"{a:,.{digits}f}" if a is not None else "—"

def paired(a, b, digits=2):
    return f"{number(a, digits)} → {number(b, digits)}"

def get(row, name):
    return row["countersPerEvent"].get(name, 0)

widths = ("deck", "deck-instrument", "0", "192", "500", "1000")
print("\n## Measured results\n")
print("Each main browser row contains 192 changing events per arm across three launches. Allocation and GC use the separate passes, including each batch's warmup. The baseline-counted run supplies baseline full-pass counts. Full accounting and incremental counts track root accounting or proof steps, respectively. Byte counts in the table are full exact root encodes per event, excluding scalar operand charges.\n")
print("| Witness | Synchronous mean ms | Synchronous p95 ms | Through microtasks mean ms | Full root bytes/event | Full / incremental passes | Sampled MB/event | Native qualifications/event |")
print("| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: |")
for width in widths:
    a, b = rows_for(width, "changing")
    count = counts.get(width, {}).get("changing")
    full = (count["counters"]["fullRootAccounting"] / count["n"]) if count else None
    rootbytes = (count["counters"]["fullRootAccountingBytes"] / count["n"]) if count else a["countersPerEvent"]["exactRootBytes"]
    change = paired(rootbytes, get(b, "fullRootAccountingBytes"), 0)
    print(f"| {width} | {paired(a['synchronous']['mean'], b['synchronous']['mean'])}"
          f" | {paired(a['synchronous']['p95'], b['synchronous']['p95'])}"
          f" | {paired(a['throughMicrotasks']['mean'], b['throughMicrotasks']['mean'])} | {change}"
          f" | {number(full, 0)} / 0 → {get(b, 'fullRootAccounting'):.0f} / {get(b, 'incrementalRootAccounting'):.0f}"
          f" | {paired(a['allocationPerEvent']/1e6, b['allocationPerEvent']/1e6)}"
          f" | {paired(get(a, 'nativeQualifications'), get(b, 'nativeQualifications'), 0)} |")
print("\n| Witness | Kind | Synchronous mean ms | p95 ms | Sampled kB/event | Native qualifications/event |")
print("| --- | --- | ---: | ---: | ---: | ---: |")
for width in widths:
    for kind in ("equal", "blocked"):
        a, b = rows_for(width, kind)
        print(f"| {width} | {kind} | {paired(a['synchronous']['mean'],b['synchronous']['mean'],3)}"
              f" | {paired(a['synchronous']['p95'],b['synchronous']['p95'])}"
              f" | {paired(a['allocationPerEvent']/1e3,b['allocationPerEvent']/1e3,1)}"
              f" | {paired(get(a,'nativeQualifications'),get(b,'nativeQualifications'),0)} |")
print("\n| Witness | Kind | Minor GC events/100 dispatches | Major GC events/100 dispatches | GC ms/100 dispatches |")
print("| --- | --- | ---: | ---: | ---: |")
for width in widths:
    for kind in ("changing", "equal", "blocked"):
        a, b = rows_for(width, kind)
        print(f"| {width} | {kind} | {paired(a['gcPer100']['minor'],b['gcPer100']['minor'],1)}"
              f" | {paired(a['gcPer100']['major'],b['gcPer100']['major'],1)}"
              f" | {paired(a['gcPer100']['ms'],b['gcPer100']['ms'],1)} |")
print("\nThe equal and blocked paths spent zero bytes on exact root accounting and produced zero DOM mutation records. The graph and native counts below are observations.\n")
print("| Witness | Graph operations/event | Attribute mutations/event | Character mutations/event |")
print("| --- | ---: | ---: | ---: |")
for width in widths:
    a, b = rows_for(width, "changing")
    assert a["nativePerEvent"] == b["nativePerEvent"]
    assert get(a, "graphOperations") == get(b, "graphOperations")
    print(f"| {width} | {get(b,'graphOperations'):.0f} | {b['nativePerEvent'].get('attributes',0):.0f}"
          f" | {b['nativePerEvent'].get('characterData',0):.0f} |")

print("\n### Delivery\n")
print("| Asset | Baseline raw / gzip / Brotli | Candidate raw / gzip / Brotli |")
print("| --- | ---: | ---: |")
delivery = {(r["arm"], r["width"]): r for r in data["delivery"]}
a, b = delivery["baseline", "deck"], delivery["candidate", "deck"]
fmt = lambda values: " / ".join(number(v, 0) for v in values)
for asset in a["stock"]:
    print(f"| {asset} | {fmt(a['stock'][asset])} | {fmt(b['stock'][asset])} |")
for width in ("deck", "0", "192", "500", "1000"):
    a, b = delivery["baseline", width], delivery["candidate", width]
    print(f"| {width} linked | {fmt(a['linked'])} | {fmt(b['linked'])} |")

print("\n### Authoritative transactions\n")
print("Times are per accepted transaction. An equal authority write produces no frame. A hidden change advances authority with a progress frame. The published commitment still performs the exact or compact encoding configured for the route. The root budget columns count only exact Document budget work. Full replay data includes stage and publication p95 and compressed frame sizes.\n")
print("| Profile | Passive siblings | Operation | Stage mean ms | Publish mean ms | Receiver mean ms | Receiver p95 ms | Full root bytes | Proof steps |")
print("| --- | ---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |")
for a in data["authority"]:
    if a["arm"] != "baseline":
        continue
    b = next(r for r in data["authority"] if r["arm"]=="candidate" and all(a[k]==r[k] for k in ("kind","width","profile")))
    baseline_count = count_authority.get((a["width"],a["profile"]),{}).get(a["kind"],[])
    metric = lambda r, key: r["countersPerEvent"][key]
    full_bytes = (sum(r["metrics"].get("fullRootAccountingBytes",0) for r in baseline_count if "metrics" in r)/len(baseline_count)
                  if any("metrics" in r for r in baseline_count) else None)
    print(f"| {a['profile']} | {a['width']} | {a['kind']} | {paired(a['stage']['mean'],b['stage']['mean'])}"
          f" | {paired(a['publish']['mean'],b['publish']['mean'])} | {paired(a['receive']['mean'],b['receive']['mean'])}"
          f" | {paired(a['receive']['p95'],b['receive']['p95'])} | {paired(full_bytes,metric(b,'fullRootAccountingBytes'),0)}"
          f" | {number(metric(b,'incrementalRootAccounting'),0)} |")
