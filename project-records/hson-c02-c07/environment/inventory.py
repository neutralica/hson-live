#!/usr/bin/env python3
"""Read-only C02 check of paired HSON checkouts and the selected installed VSIX."""
from collections import Counter
from pathlib import Path
import hashlib
import json
import os
import platform
import re
import subprocess
import sys
import zipfile

primary, reference, deck, installed = (Path(arg).resolve() for arg in sys.argv[1:])
editor_path = Path("editors/vscode-hson")
system = {"Darwin": "darwin", "Linux": "linux", "Windows": "win32"}[platform.system()]
arch = {"arm64": "arm64", "aarch64": "arm64", "x86_64": "x64", "AMD64": "x64"}[platform.machine()]
identifier = "terminal-gothic.hson-language"

def sha(content):
    return hashlib.sha256(content).hexdigest()

def file_sha(path):
    return sha(path.read_bytes()) if path.is_file() else None

def read_json(path):
    return json.loads(path.read_bytes())

def platform_matches(rules, value):
    include = {rule for rule in rules if rule and not rule.startswith("!")}
    return "!" + value not in rules and (not include or value in include)

def node_packages(modules):
    if not modules.is_dir():
        return
    for item in sorted(modules.iterdir()):
        if item.name.startswith("."):
            continue
        entries = sorted(item.iterdir()) if item.name.startswith("@") and item.is_dir() else (item,)
        for entry in entries:
            if not (entry.is_dir() or entry.is_symlink()):
                continue
            yield entry
            if not entry.is_symlink():
                yield from node_packages(entry / "node_modules")

def package(root, location, locked=None):
    manifest = location / "package.json"
    fields = read_json(manifest) if manifest.is_file() else {}
    return {
        "path": str(location.relative_to(root)),
        "name": fields.get("name"),
        "version": fields.get("version"),
        "locked": locked,
        "link": os.readlink(location) if location.is_symlink() else None,
        "real": str(location.resolve()) if location.exists() else None,
    }

def check_lock(root):
    lock = root / "package-lock.json"
    entries = read_json(lock)["packages"]
    manifest = read_json(root / "package.json")
    expected = {
        path: entry for path, entry in entries.items()
        if path.startswith("node_modules/") and platform_matches(entry.get("os", ()), system)
        and platform_matches(entry.get("cpu", ()), arch)
    }
    found = {str(entry.relative_to(root)): entry for entry in node_packages(root / "node_modules")}
    mismatch, links = [], []
    for path, entry in sorted(expected.items()):
        where = root / path
        canonical = root / entry["resolved"] if entry.get("link") else where
        version = read_json(canonical / "package.json").get("version") if entry.get("link") else entry.get("version")
        row = package(root, where, version)
        if where.is_symlink():
            links.append(row)
        if row["version"] != version or (entry.get("link") and where.resolve() != canonical.resolve()):
            mismatch.append(row)
    direct = set().union(*(manifest.get(key, {}) for key in ("dependencies", "devDependencies", "peerDependencies")))
    all_links = list(row for row in links if row["path"] in expected)
    for path, place in sorted(found.items()):
        if place.is_symlink() and path not in expected:
            all_links.append(package(root, place))
    return {
        "sha256": file_sha(lock),
        "expected": len(expected),
        "installed": len(found),
        "mismatch": mismatch,
        "unexpected": [package(root, k) for n, k in sorted(found.items()) if n not in expected],
        "direct": [package(root, root / ("node_modules/" + dep), expected.get("node_modules/" + dep, {}).get("version")) for dep in sorted(direct)],
        "links": all_links,
    }

resolver = r"""
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const [root, deck] = process.argv.slice(1);
const editor = resolve(root, 'editors/vscode-hson');
const cases = [
  [root, 'src/safety/sanitize-html.utils.ts', 'dompurify', 'import'],
  [root, 'src/api/livehost/node/livehost.node-application-host.ts', 'ws', 'import'],
  [editor, 'src/extension.ts', 'dompurify', 'require'],
  [editor, 'scripts/build.mjs', 'esbuild', 'import'],
  [editor, 'scripts/build.mjs', 'typescript', 'require'],
  [editor, 'scripts/build.mjs', 'vscode-oniguruma/release/onig.wasm', 'require'],
  [editor, 'src/highlighting.ts', 'vscode-textmate', 'require'],
  [editor, 'scripts/vscode-local-lib.mjs', '@vscode/vsce', 'import'],
  [editor, 'node_modules/@vscode/vsce/out/package.js', 'glob', 'require'],
  [editor, 'node_modules/glob/dist/commonjs/index.js', 'minimatch', 'require'],
  [editor, 'scripts/vscode-local-lib.mjs', 'minimatch', 'require'],
  [editor, 'tests/integration/run-pilot-installed.mjs', '@vscode/test-electron', 'import'],
  [editor, 'src/extension.ts', 'hson-schema-typescript-plugin/package.json', 'require'],
];
if (deck !== '-') cases.push([deck, 'src/app2.ts', 'hson-live', 'import']);
const rows = [];
for (const [base, importer, specifier, condition] of cases) {
  const input = resolve(base, importer);
  const record = { importer: input, specifier, condition };
  try {
    const url = pathToFileURL(input);
    const found = condition === 'require' ? createRequire(url).resolve(specifier)
      : fileURLToPath(import.meta.resolve(specifier, url.href));
    record.importEntry = found;
    record.realEntry = realpathSync(found);
    record.sha256 = digest(readFileSync(record.realEntry));
    const withoutScope = specifier.split('/').slice(0, specifier.startsWith('@') ? 2 : 1).join('/');
    for (let folder=dirname(record.realEntry); dirname(folder) !== folder; folder=dirname(folder)) {
      const here = resolve(folder, 'package.json');
      if (!existsSync(here)) continue;
      const data = JSON.parse(readFileSync(here, 'utf8'));
      if (data.name !== withoutScope) continue;
      record.manifest = here;
      record.version = data.version;
      break;
    }
  } catch (e) { record.error = e.code ?? e.message; }
  rows.push(record);
}
const { readThirdPartyNotices, noticeSourcePaths } = await import(pathToFileURL(resolve(editor, 'scripts/third-party-notices.mjs')));
const notices = await readThirdPartyNotices(editor);
console.log(JSON.stringify({ rows, generatedNoticeSha256: digest(notices),
  noticeSources: Object.fromEntries(noticeSourcePaths.map(path => [path, digest(readFileSync(resolve(editor, path)))])) }));
"""

def git(root, *args):
    return subprocess.check_output(["git", "-C", str(root), "--no-optional-locks", *args], text=True).strip()

def file_matches(tree, location, pattern):
    return {str(path.relative_to(tree)): file_sha(path) for path in sorted(location.glob(pattern)) if path.is_file()}

def map_dompurify(content, source_dir, checkout):
    parsed = json.loads(content)
    rows = []
    for i, source in enumerate(parsed["sources"]):
        if "/dompurify/" not in source:
            continue
        embedded = sha(parsed["sourcesContent"][i].encode())
        disk = (source_dir / source).resolve()
        current = file_sha(disk)
        rows.append({"source": source, "path": str(disk), "embeddedSha256": embedded,
                     "installedInputSha256": current, "matches": embedded == current,
                     "withinCheckout": disk.is_relative_to(checkout)})
    return rows

dist_check = (
    "dist/extension.js",
    "dist/extension.js.map",
    "dist/THIRD-PARTY-NOTICES.txt",
    "dist/onig.wasm",
    "dist/local-host-runner.cjs",
    "dist/local-host-runner.cjs.map",
    "node_modules/hson-schema-typescript-plugin/dist/index.cjs",
    "node_modules/hson-schema-typescript-plugin/dist/index.cjs.map",
)
def notice_versions(content):
    return re.findall(rb"(?m)^(dompurify|typescript|vscode-textmate|vscode-oniguruma|@federicocarboni/saxe) ([\d.]+)$", content)

def domains(contents):
    return {name.decode(): version.decode() for name, version in notice_versions(contents)}

def vsix_artifact(root):
    editor = root / editor_path
    archive = editor / "hson-language.vsix"
    with zipfile.ZipFile(archive) as packed:
        members = {
            name[len("extension/"):]: sha(packed.read(name))
            for name in packed.namelist()
            if name.startswith("extension/") and not name.endswith("/")
        }
        pack_manifest = json.loads(packed.read("extension/package.json"))
        install_manifest = read_json(installed / "package.json")
        installed_mismatch = [path for path, digest in members.items() if file_sha(installed / path) != digest]
        snapshot = {
            **{path: members.get(path) for path in dist_check},
            "archive": {"path": str(archive), "bytes": archive.stat().st_size, "sha256": file_sha(archive)},
            "manifestVersion": pack_manifest["version"],
            "payloads": len(members),
            "sourceMapDompurify": map_dompurify(packed.read("extension/dist/extension.js.map"), editor / "dist", root),
            "noticeVersions": domains(packed.read("extension/dist/THIRD-PARTY-NOTICES.txt")),
            "diskMissingOrDifferent": sorted(path for path in dist_check if members.get(path) != file_sha(editor / path)),
            "installedPayloadMissingOrDifferent": sorted(installed_mismatch),
            "installedManifestDiffKeys": sorted(k for k in pack_manifest.keys() | install_manifest.keys()
                                                if pack_manifest.get(k) != install_manifest.get(k)),
            "installedExtraFiles": sorted(str(path.relative_to(installed)) for path in installed.rglob("*")
                                          if path.is_file() and str(path.relative_to(installed)) not in members),
        }
    return snapshot

def checkout(root, is_primary=False):
    compiled = {path: file_sha(root / path) for path in (
        "dist/index.js", "dist/hson-schema.mjs", "dist/hosted-document.js", "dist/hosted-document-ordinary.js",
        "dist/hosted-document-closed.js", "dist/api/livehost/node/livehost.node-hosted-document.js",
        "dist/api/livehost/node/livehost.node-application-host.js", "dist/safety/sanitize-html.utils.js",
    )}
    editor = root / editor_path
    result = subprocess.check_output(["node", "--experimental-import-meta-resolve", "--input-type=module",
        "-e", resolver, str(root), str(deck) if is_primary else "-"], text=True)
    npm = json.loads(result)
    build_map = editor / "dist/extension.js.map"
    map_sources = map_dompurify(build_map.read_bytes(), build_map.parent, root)
    generated = (
        "dist", ".hson", "node_modules", "editors/vscode-hson/node_modules", "editors/vscode-hson/dist",
        "editors/vscode-hson/typescript-plugin/dist", "editors/vscode-hson/hson-language.vsix",
    )
    tracked = git(root, "ls-files", "--", *generated).splitlines()
    editor_build = {path: file_sha(editor / path) for path in dist_check}
    editor_build.update({
        "mapDompurify": map_sources,
        "generatedNoticeSha256": npm["generatedNoticeSha256"],
        "noticeVersions": domains((editor / "dist/THIRD-PARTY-NOTICES.txt").read_bytes()),
        "noticeInputMatch": editor_build["dist/THIRD-PARTY-NOTICES.txt"] == npm["generatedNoticeSha256"],
        "copiedWasmMatches": editor_build["dist/onig.wasm"] == file_sha(editor / "node_modules/vscode-oniguruma/release/onig.wasm"),
        "copiedLibsCompared": len(list((editor / "dist").glob("lib*.d.ts"))),
        "copiedLibDifferences": sorted(path.name for path in (editor / "dist").glob("lib*.d.ts")
            if file_sha(path) != file_sha(editor / "node_modules/typescript/lib" / path.name)),
    })
    return {
        "path": str(root), "head": git(root, "rev-parse", "HEAD"), "tree": git(root, "rev-parse", "HEAD^{tree}"),
        "trackedAtReplacementPaths": tracked, "root": check_lock(root), "editor": check_lock(editor),
        "resolvedImports": npm["rows"], "noticeInputs": npm["noticeSources"],
        "rootBuild": compiled, "editorBuild": editor_build, "archive": vsix_artifact(root),
    }

incoming = []
for dirs in sorted([primary.parent, primary.parent / "hson-archive"]):
    for child in sorted(dirs.iterdir()):
        path = child / "node_modules/hson-live"
        if not path.is_symlink():
            continue
        target = path.resolve()
        incoming.append({"path": str(path), "link": os.readlink(path), "resolved": str(target), "targetsPrimary": target == primary})

report = {
    "platform": system, "architecture": arch,
    "node": subprocess.check_output(["node", "--version"], text=True).strip(),
    "npm": subprocess.check_output(["npm", "--version"], text=True).strip(),
    "primary": checkout(primary, True), "reference": checkout(reference),
    "deck": {"root": str(deck), "head": git(deck, "rev-parse", "HEAD"), "status": git(deck, "status", "--short"),
             "inputSha256": file_matches(deck, deck / "src", "app2.ts") | file_matches(deck, deck / "src/markup", "parts.ts")},
    "incomingPackageLinks": incoming,
    "installed": {"path": str(installed), "identifier": identifier,
        "version": read_json(installed / "package.json")["version"],
        **{path: file_sha(installed / path) for path in dist_check}},
}
print(json.dumps(report, indent=2))
