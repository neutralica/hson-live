# C02 environment remediation

12 December 2026 · Baseline `df5a48a15fac45677819ef6aaae5fd89e2b80610` · Node 22.20.0 and npm 11.7.0 on Darwin arm64

| Surface | Observed before | Observed after |
| --- | --- | --- |
| Root install | DOMPurify 3.4.15 and ws 8.21.1 resolved from primary | Importers resolve 3.5.0 and 8.23.0. All 12 applicable entries match the lock. |
| Editor install | 15 path or version discrepancies, including three absent entries | All 340 applicable entries match the lock. The editor plugin still resolves through the intended relative link. |
| Root build | Old public hosted asset. Ordinary profile-specific member absent. | Recorded root output hashes match the clean pinned reference, including the public and ordinary members. Both P14 opt-ins were unset. |
| Editor build | Old DOMPurify sources and notices | Bundle, source map, notices and recorded payload hashes match the clean pinned reference. Five embedded DOMPurify source contents match the corresponding installed files. Absolute resolved paths differ by checkout. |
| VSIX archive | Primary archive `f42e5798…` matched the installed payload except manifest metadata | Preserved the existing primary archive pending replacement qualification. New reference archive below. |
| Installed VS Code extension | Old primary bundle `85bf49e1…` and DOMPurify 3.4.15 | Readback unchanged. Trusted and Restricted qualification remains pending. |

The lead ran `npm ci --offline --no-audit --no-fund --logs-max=0` and the editor equivalent with `--prefix editors/vscode-hson`. The primary baseline then completed `npm run build`, `npm run check:editor` and `npm run build:editor`. Both lockfile digests matched intake. No tracked file in either replacement path. Primary Git diff and index remained clean. Before/after checks matched the Deck HEAD and its two modified file digests, all four visible links, and the previously installed extension outputs. No local editor settings or app files were written.

The isolated baseline editor build produced `editors/vscode-hson/hson-language.vsix` in the managed worktree. Its SHA-256 is `ae21b1c64d29ee450d9f495e73a47edc91f1e3ad33f3b718343d685c63eb68f2`. The packager's Git label reported dirty due to programme records. Its production index and tracked worktree matched the pin at build and archive inspection. `run-pilot-installed.mjs <archive> --inspect` passed for 124 payload files and 100 standard library declarations. The locked third-party notice comparison, embedded DOMPurify sources and WASM checks agreed. The same archive still needs `--reserved` with both profiles before live replacement. The console was locked at intake. A desktop reservation request is outstanding. Retain the exact pending archive and its authority manifest. The refreshed pinned editor build in primary remains the same-byte qualification producer. Use that pinned checkout for the reserved runner and supply the retained archive by absolute path.

[Read-only inventory](environment/inventory.py) · [Before refresh](environment/before.json) · [After refresh](environment/after.json)
