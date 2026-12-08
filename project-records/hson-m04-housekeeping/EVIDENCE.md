# M04 evidence

The M01 `PROGRESS.md` M04 section and associated `EVIDENCE.md`, `measurements/bundles.json` and `probes/bundles.mjs` are retained at `5a0bc583` on `codex/hson-infrastructure-census`.

## Baseline inspection

The retained local VSIX has 123 `extension/` files, including its own `LICENSE.txt`. The three bundle maps identify TypeScript, VS Code TextMate, VS Code Oniguruma, the SAX fork and DOMPurify. The archive also contains the Oniguruma WASM binary and TypeScript standard library declarations. The five upstream packages have exact lock integrity in the local npm cache, including DOMPurify 3.5.0, which differs from the owner checkout's installed copy.

M01's installed browser module at the integrated base was one self-contained asset, with no positively emitted npm package inputs and SHA-256 `142db2516cf3c6ad9c0684a70a132f9c72cbbe19d6d01c8491c2bb98fca28e67`. It was 1,018,296 bytes raw, 300,793 gzip and 246,467 Brotli. Exact candidate comparison is pending.
