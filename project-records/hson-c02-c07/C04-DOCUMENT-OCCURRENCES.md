# C04/C07 · LiveMap Document occurrence ownership

Qualified canonical input may contain shared acyclic references. A fresh LiveMap Document installs each Element or Text occurrence as an independent canonical node. Exact native correspondence can then hold for every physical position. Fresh insertion and replacement operands receive the same treatment. A caller’s graph remains shared as supplied. Generic Transform snapshots continue to preserve their existing graph-storage semantics.

## Demonstration

The source comparison began with `hsonTransform.fromHson(...).toNode()` for a section containing two identical `p` elements. The control used the two independently produced canonical nodes. The changed input used the first canonical node at both positions, without changing any graph values, structural carrier or attributes.

- Public `hsonLiveMap.create` accepted the shared source and rendered two native elements. Its private installed graph held one node object at the two distinct paths. Direct browser adoption linked that canonical key to both native peers and then refused the overwritten correspondence.
- Public `page.at([1, 0]).asElement().insert(1, section)` accepted and advanced the revision. The inserted positions again shared one installed canonical object. The incoming graph itself remained private to the caller.
- Ordinary unkeyed replacement already produced separate installed positions via its QUID-removing clone. With one valid private replacement lineage entry, the aliased replacement instead recorded the same QUID on both operation positions. The separately produced control recorded it only on the selected path. Only that path had a key in the final installed overlay in either case.

Exact capture admits by value and retains sharing for companion validation. The first corrective implementation split before validating scoped companion coordinates. Extended qualification caught that a malformed shared subject could then bypass the ambiguity check and reach the allocator. The final Document owner boundary splits only after flat or scoped companion validation and before destination issuance. Explicit capture installation splits after structural validation and its identity policy check. The iterative copier runs only when a repeated node is found and retains trusted Event and Part scanner evidence on copied records. Mutation planning applies the same step to the freshly qualified operand before assigning replacement lineage. Existing retained Library nodes and predecessor path-copy behavior stay in place.

## Qualification

- The production source and Worker regression is in [document-replacement-boundary-cases.mts](../../tests/fixtures/document-replacement-boundary-cases.mts). Ten groups passed in Node and ten in an actual Worker. The three new groups cover supported Transform-produced construction and insertion, unaffected generic Transform sharing, stable existing canonical nodes across a write, trusted scanner evidence in both copies, and one keyed survival path in exact replacement evidence.
- Test TypeScript checking passed with `npm run check:tests`.
- The final source command passed all 18 outer results. It ran replacement lineage, Document composition, scoped composition, identity acquisition and maintained Deck restoration. Scoped composition passed 72 groups each in Node and Worker, including the ambiguous-subject rejection and zero allocations. An explicit unkeyed Document capture install separately retained caller input sharing, established independent owner nodes, and issued no identities.
- The first broad source run found independent fixture mismatches in iteration errors and signed-zero text. A disposable composite excluding this occurrence implementation reproduced them. The iteration fixtures now assert the specific wrong-source, nonprimitive-output and missing-path TypeErrors with the same atomicity and allocation controls. Text and attribute fixtures now distinguish `-0` from `0` through direct, optional, nested and array forwarding. Document composition passed all 106 groups each in Node and Worker.
- `npm run test:transform-trust-ingress-browser` passed the full real Chrome Window and DedicatedWorker lane. It included 12 owned native mutation and occurrence cases, 47 graft and reentrancy cases, 57 Cut 5 repair and fault-injection cases, 23 XML and namespace rejections, 22 namespace and parser-diagnostic controls, and 84 Worker shared checks. The native owned case covers successful adoption of initially shared Document input, insertion and both replacement forms, independence of sibling attribute mutation, and active realization throughout.

```sh
node --import=tsx --test tests/document-replacement-lineage.full.test.mts tests/livemap-document-composition.test.mts tests/livemap-scoped-composition.test.mts tests/livemap-document-identity-acquisition.full.test.mts tests/hson-queries-deck-restore.test.mts
npm run test:transform-trust-ingress-browser
```

| Qualified file | SHA-256 |
| --- | --- |
| `src/api/livemap/livemap.node-admission.ts` | `3b97f289d71df3e1a1b190016514388b91fcbc8da1c6ab250344f29fda788f32` |
| `src/api/livemap/livemap.document-material.ts` | `9b93b87cab2d95501ebf09bf59137ab3601cb9f5b5c498263b40462235399aa8` |
| `src/api/livemap/livemap.document.install.ts` | `461de09c2bbb79dd7b4aceb866fabad66a127d12b97f96eee274496a0d845df0` |
| `src/api/livemap/livemap.document.mutation.ts` | `72fba75f2c7dd7cc11dc31e9e312914975b494573ba354cf6809c82ed1c1c622` |
| `src/internal/materialize-owned-occurrences.ts` | `14ef00c08183bf0a5de11702a76c525ed1595ae00fe0405ce4447b82f9603849` |
| `tests/fixtures/document-replacement-boundary-cases.mts` | `73a498884f4738cc72cfd81b1517899eb0db403269d526d970b5d97e979b33df` |
| `tests/fixtures/livetree-owned-mutation-browser-cases.mts` | `19b5139d11baef1421b3893d7be245230cd2e3a0b33b462b0efb77329d315519` |
| `tests/fixtures/part-iteration-cases.mts` | `88844f108c96336274830335c5405ae37259a521aa36ee4b5b0caff059b97538` |
| `tests/fixtures/livemap-document-composition-cases.mts` | `3f56b8ef8b1cff629e5abc004314de6f9a4c6ece0c97bb04e179705c467d0386` |
