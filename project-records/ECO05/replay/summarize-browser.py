import json
import statistics
from pathlib import Path

metrics=Path(__file__).parent / "metrics"
arms=("baseline","candidate")
witnesses=("deck","deck-instrument","0","192","500","1000","visitor")
def rows(path, prefix):
    return [json.loads(line.split(prefix,1)[1]) for line in path.read_text().splitlines() if prefix in line]
samples={}
episodes={}
wire={}
resources={}
for arm in arms:
    samples[arm]={}
    for witness in witnesses:
        path=metrics / (f"{arm}-visitor.log" if witness=="visitor" else f"{arm}-deck-{witness}.log")
        item,=rows(path,"ECO04_VISITOR " if witness=="visitor" else "ECO02_BROWSER ")
        for result in item["results"]:
            result["meanMs"]=statistics.mean(result["samples"])
            result["p95Ms"]=sorted(result["samples"])[(95*len(result["samples"])+99)//100-1]
            result["allocationBytesPerOperation"]=result["allocation"]/result["n"]
        samples[arm][witness]=item
    episodes[arm]=rows(metrics / f"{arm}-visitor.log","ECO05_VISITOR ")
    wire[arm],=rows(metrics / f"{arm}-wire.log","ECO04_WIRE ")
    resources[arm]=[json.loads((metrics / f"{arm}-moderate-{i}.log").read_text()) for i in range(1,4)]
    for value in resources[arm]:
        value["growthMiB"]=value["maxRssMiB"]-value["baselineRssMiB"]

assert len(episodes["baseline"]) == len(episodes["candidate"]) == 6
for a,b in zip(episodes["baseline"],episodes["candidate"]):
    assert {k:v for k,v in a.items() if k!="counters"}=={k:v for k,v in b.items() if k!="counters"}
    for key in ("nativeAllocations","listenerAdds","listenerRemoves"):
        assert a["counters"][key]==b["counters"][key],(a["name"],key)
for witness in witnesses:
    a,b=(samples[arm][witness] for arm in arms)
    assert a.get("partsDigest")==b.get("partsDigest"),witness
    for previous,candidate in zip(a["results"],b["results"]):
        for key in ("kind","n","native","count","output"):
            assert previous.get(key)==candidate.get(key),(witness,key)
        for key in ("nativeAllocations","listenerAdds","listenerRemoves","nativePlacements","nativeCharacterWrites"):
            assert previous["counters"].get(key)==candidate["counters"].get(key),(witness,key)
assert all(value["growthMiB"]<190 for arm in arms for value in resources[arm])
for name,obj in (("browser-summary",samples),("visitor-episodes",episodes),("wire",wire),("ssr",resources)):
    (metrics / (name+".json")).write_text(json.dumps(obj, indent=2)+"\n")
