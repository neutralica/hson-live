# Building and packaging the VS Code extension

From the repository root, install both locked toolchains and produce a complete root distribution before building or packaging the editor.

```sh
npm ci
npm --prefix editors/vscode-hson ci
npm run build
npm run vscode:package
```

`npm run build` records the verified root generation in `.hson-build`. The editor build requires its current inputs and `dist` bytes to match that record. The editor's TypeScript plugin must resolve to a writable destination inside the checkout.

`npm run build:editor` builds the extension, Local Host runner and TypeScript plugin against that root generation. `npm run vscode:package` builds the editor and writes the local VSIX and its authority sidecar. When the editor generation already exists, `npm run vscode:package:built` verifies both generations and packages their matching outputs. `npm --prefix editors/vscode-hson run package:dry-run` verifies the inputs and lists the intended payload. `npm run vscode:status` reports on the source, archive and installed build.

Rebuild the root distribution after changing root inputs or reinstalling its dependencies. A new root generation makes older editor outputs stale. `npm run clean`, `npm run hson-schema:build`, and standalone Schema CLI and bootstrap regeneration invalidate root generation provenance. Rebuild the editor after changing its source or dependencies. A failed or interrupted generation may also need [lock recovery](../../docs/tooling-validation.txt).

The [verification instructions](../../docs/tooling-validation.txt) describe exact host preflight, ordinary and extended checks, and the evidence required for publication.
