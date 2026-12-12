# C05 linked Vite identity

The isolated fixture linked the implementation checkout as `hson-live` and used the Deck installation of Vite 8.3.1. It compared a Vite SSR build and its external Node host. Both root and LiveTree subpath inside each build agreed on LiveTree identity.

- `ssr.external: ["hson-live"]` shared the root and LiveTree API objects. Each side accepted the other's compiled Schema.
- `ssr.noExternal: ["hson-live"]` inlined a second runtime. Each side admitted its own Schema and refused the other's with the existing authenticity diagnostic.

To replay, copy `entry.ts` and `witness.mjs` to a disposable directory, set `{"type":"module"}` in its package manifest and create `node_modules` links to the intended HSON checkout and actual Vite package. Run `node witness.mjs` from that directory. The two builds are emitted in that directory for cleanup. The programme changed no Deck source or package links.

[Current guidance](../../docs/livemap/multi-library.md#linked-vite-ssr)
