import json
import sys
import tarfile
import zipfile
from collections import defaultdict
from pathlib import Path

root = Path(sys.argv[1])
summaries = {}
inputs = {}

def add(groups, key, raw, compressed=None):
    group = groups[key]
    group["files"] += 1
    group["raw"] += raw
    if compressed is not None:
        group["compressed"] = group.get("compressed", 0) + compressed

def npm_kind(path):
    if path.startswith("dist/_tests/"):
        return "dist test support"
    if path.endswith(".map"):
        return "declaration maps" if path.endswith(".d.ts.map") else "JS maps"
    if path.startswith("dist/"):
        if path.endswith(".d.ts"):
            return "dist declarations"
        if path.endswith((".js", ".mjs", ".cjs")):
            return "dist stock browser bundles" if path.startswith("dist/hosted-document") else "dist executable modules"
        return "dist metadata"
    if path.startswith("src/"):
        return "packaged source"
    if path.startswith("scripts/"):
        return "packaged tooling"
    if path in {"README.md", "LICENSE"} or path.startswith("licenses/"):
        return "documentation and licenses"
    return "package metadata"

def vsix_kind(path):
    if path.endswith(".map"):
        return "source maps"
    if path.endswith(".d.ts"):
        return "TypeScript library declarations"
    if path.endswith((".js", ".cjs", ".wasm")):
        return "executable code and WASM"
    if path.endswith((".md", ".txt")):
        return "documentation and notices"
    if path.startswith(("extension/themes/", "extension/palettes/", "extension/syntaxes/", "extension/images/")):
        return "presentation assets"
    return "package and editor metadata"

for name in ["a", "b", "r5"]:
    directory = root / name
    data = json.loads((directory / "browser.json").read_text())
    inputs[name] = {p: bundle.pop("inputs") for p, bundle in data["bundles"].items()}
    package = json.loads((directory / "npm-pack.json").read_text())[0]
    archive = directory / package["filename"]
    npm_groups = defaultdict(lambda: {"files": 0, "raw": 0})
    dist = 0
    with tarfile.open(archive) as reader:
        for item in reader:
            if not item.isfile():
                continue
            path = item.name.removeprefix("package/")
            add(npm_groups, npm_kind(path), item.size)
            if path.startswith("dist/"):
                dist += item.size
    unpacked = sum(group["raw"] for group in npm_groups.values())
    assert unpacked == package["unpackedSize"]
    assert archive.stat().st_size == package["size"]
    data["npm"] = {"archive": package["size"], "unpacked": unpacked, "dist": dist,
                   "files": package["entryCount"], "groups": dict(npm_groups)}
    vsix = directory / "editor.vsix"
    vsix_groups = defaultdict(lambda: {"files": 0, "raw": 0})
    with zipfile.ZipFile(vsix) as reader:
        for item in reader.infolist():
            if not item.is_dir():
                add(vsix_groups, vsix_kind(item.filename), item.file_size, item.compress_size)
    data["vsix"] = {"archive": vsix.stat().st_size, "unpacked": sum(g["raw"] for g in vsix_groups.values()),
                    "zipOverhead": vsix.stat().st_size - sum(g["compressed"] for g in vsix_groups.values()),
                    "groups": dict(vsix_groups)}
    summaries[name] = data

assert len({x["fixture"]["normalizedPlanDigest"] for x in summaries.values()}) == 1
assert len({x["bundles"]["closed"]["sha256"] for x in summaries.values()}) == 1
assert len({x["bundles"]["browser-local"]["normalizedSha256"] for x in summaries.values()}) == 1
contributions = {}
for profile in inputs["a"]:
    paths = set().union(*(row[profile] for row in inputs.values()))
    contributions[profile] = {
        path: [inputs[name][profile].get(path, 0) for name in summaries]
        for path in sorted(paths)
        if len({inputs[name][profile].get(path, 0) for name in summaries}) > 1
    }
print(json.dumps({"checkpoints": summaries, "changedBrowserInputBytes": contributions}, indent=2))
