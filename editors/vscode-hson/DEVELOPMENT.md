# Building and packaging the VS Code extension

From the repository root, install both locked toolchains and package the toolkit.

```sh
npm ci
npm --prefix editors/vscode-hson ci
npm run vscode:package
```

`npm run build` records the verified root generation in `.hson-build`. The editor build requires its current inputs and `dist` bytes to match that record. The editor's TypeScript plugin must resolve to a writable destination inside the checkout.

`npm run build:editor` builds the extension, Local Host runner and TypeScript plugin against that root generation. `npm run vscode:package` verifies and reuses a current root distribution or rebuilds it if needed. It then checks and builds the editor and verifies the local VSIX and authority sidecar. The update holds the checkout generation lock through packaging. When the editor generation already exists, `npm run vscode:package:built` verifies both generations and packages their matching outputs. `npm --prefix editors/vscode-hson run package:dry-run` verifies the inputs and lists the intended payload. `npm run vscode:status` reports verified root, generated editor, packaged editor and installed payload separately. With a version match alone, the installed generation is unknown. The CLI cannot observe the generation loaded by an extension host or TypeScript server.

Rebuild the root distribution after changing root inputs or reinstalling its dependencies. A new root generation makes older editor outputs stale. `npm run clean`, `npm run hson-schema:build`, and standalone Schema CLI and bootstrap regeneration invalidate root generation provenance. Rebuild the editor after changing its source or dependencies. A failed or interrupted generation may also need [lock recovery](../../docs/tooling-validation.txt).

## Developing with a linked consumer

Keep the application's existing `file:` dependency on the sibling HSON checkout. After changing HSON source, run `npm run build` in HSON. A working link resolves the updated `dist` for new Node processes without a dependency install. A copied, registry or tarball dependency follows its own install workflow. Keep an intentional pin in place.

From HSON, run `npm run vscode:status -- --consumer /path/to/app` to see the app's declared dependency, local package slot and Node ESM entry from that directory. A resolution inside this checkout's `dist` is checked against the current root generation. For another checkout, run the diagnostic from that checkout to verify its generation. This probe uses the default Node ESM import and does not inspect bundler aliases or a running process.

- Restart a Node or Local App process that already loaded the old library. Rebuild app output if the app bundles HSON or needs refreshed generated code. Regenerate and check the app's Schema project when Schema tooling inputs or authored Schemas change.
- For toolkit changes, `npm run vscode:package` produces a verified archive. `npm run toolkit:update` packages and installs via the selected VS Code CLI. `npm run b/t` explicitly rebuilds the root first and then runs the same update. The editor's **Hson: Update Toolkit** command asks separately for packaging and installation.
- Reload the VS Code window after installing a new toolkit when you want the editor to load it. Restart a long-lived TypeScript server if it is still using an older SDK or plugin. A linked library rebuild alone leaves installed editor files and all loaded processes in their existing state.

The [verification instructions](../../docs/tooling-validation.txt) describe exact host preflight, ordinary and extended checks, and the evidence required for publication.
