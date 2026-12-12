# C07 · N21 native host qualification

Both historical runners failed in plain Node before their native observations. The CSS chain first failed inside `css-value-semantics-cases.mts:282` and contained another three direct attachments in `livetree-css-lazy-cases.mts`. Composition 6A.5 first failed at its offline local-Document case. Both reported `LiveTree attachment requires a native Document`. The original test never reached its following Worker lane. A portable negative control now checks that this refusal leaves accepted state unchanged.

The Node and actual Worker CSS suite retains standalone identity, CSS validation and parsed selector tests. The mixed composition lane checks installed Document roots, qualified continuity, received `progress` with zero Document effects, and exact local root and overlay retention across fallback. The four retired Mirror update counters are replaced by these semantic observations and actual browser MutationRecords.

The native cases run in the existing CSS reconciliation host. Source-bundled Chrome 159.0.8154.58 demonstrated:

- Global CSS on direct and adopted local Document attachments reaches the Library stylesheet through an accepted revision with zero issued subject identities. For an adopted target the computed color changed.
- Subject CSS acquires a corresponding native QUID once. Malformed inline, subject, managed, animation, variable and Part declarations cannot change accepted state, QUID demand or native CSS. Disposal retires cached aliases, removes the runtime style and QUID, and preserves accepted Document CSS on the qualified adopted static page.
- A full reset retires cached CSS capabilities and a fresh attachment retains sparse global access.
- Projected execution and local writes reach their own native counterparts. Progress creates zero observed native mutations and retains exact nodes. A projected fallback updates the projected document while retaining the exact local native node and its offline title.

[LiveTree CSS documentation](../../docs/livetree/api-css-manager.md) now describes those observed ownership and release rules. No production behavior changed in this migration.

## Reproduction

```sh
node --import=tsx --test tests/livetree-css-lazy.test.mts tests/client-library-composition-6a5.test.mts
node scripts/run-document-css-reconciliation-browser.mjs
```

The final tracked Node command passed all three outer entries, with 25 CSS groups each in Node and Worker and five mixed composition CSS groups each in Node and Worker. The final tracked browser run passed 147 cases, including the four migrated native cases. The browser host requires headless Chrome and local loopback.
