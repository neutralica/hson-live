# C07 value oracles and native graft coverage

## Restored value oracles

- Dataset batches now inspect writes on the exact admitted native peer. The test verifies the current bound alias through its stable subject identity across accepted replacement and checks revisions, publication and untouched reads.
- The Node form tests verify accepted attributes and intentionally injected realization failure. A real browser verifies clean and dirty current values independently of `defaultValue` and `defaultChecked`. It exercises both write routes, reset and exact peer identity. Chrome 159 passed 37 cases and 929 assertions.
- Document interpolation still checks authoring and injection boundaries. Its retained literal is verified through accepted graph equivalence and actual Part insertion. Ordinary Hson channels retain their byte oracles.
- String Part parameters test both bare and wholly quoted references for supported primitives, including the exact `-0` spelling. Both reject structural input. The incompatible partial numeric interpolation control remains.
- The four focused Node files passed. Their groups comprise 11 dataset, 16 form, 24 interpolation, and 22 Part cases each in Node and Worker.

```sh
node --import=tsx --test --test-concurrency=1 tests/livetree-dataset-batch.test.mts tests/livetree-form-properties.test.mts tests/hson-interpolation-boundaries.full.test.mts tests/part-optional-parameters.full.test.mts
npm run test:livetree-form-properties-browser
```

## Graft cases

The inherited browser fixture completed 114 cases. Two controlled runs returned the identical 73 failure names. One overlaid the five ordinary native source files from the integration pin. The other used the C04a files with subject-bounded rollback. Those runs kept the remaining test and source inputs constant.

The inherited 72-case matrix placed a standalone grafted root under a raw Element outside its qualified graph custody. It expected an outer attachment to reach a late native write and custom callbacks. Actual transfer refuses the parked source before that write. Its `replaceChildren` fault also misses precise compound insertion of a retained peer. On C04a the managed or alias teardown additionally attempted native retirement across an independently mapped branch, masking the primary fixture assertion in 64 cases. The separate inherited wrapper case used the same unqualified source placement. The paired messages and exact overlaid file fingerprints are retained in [C07-GRAFT-COMPARISON.json](./C07-GRAFT-COMPARISON.json).

The fixture keeps the 41 passing cases, including provisional graft acquisition and nested mutation guards. It adds direct checks for two parked-source refusals, an independently mapped retirement refusal, authorized retry after explicit detach, and four actual insertion faults under detached-root and detached-fragment custody. The fault occurs after native `insertBefore` writes the incoming element. The checks cover exact native peers, original text and sibling positions, graph and identity restoration, the overlap guard, independent completion, native callback error reporting, listener retention, guard release and exact final disposal. The focused source-bundled Chrome run completed 47 cases with zero failures. The ordinary extended browser suite uses the same fixture alongside independent Transform and native lifecycle coverage.

Use the small local comparison runner from the project root. `inherited` loads the old fixture from the integration pin while retaining the current runtime. `pinned-native` also overlays the five pinned ordinary native files. Those modes report observations for the chosen checkout, which may differ from the earlier intermediate fingerprints.

```sh
node project-records/hson-c02-c07/graft-browser-probe.mjs current
node project-records/hson-c02-c07/graft-browser-probe.mjs inherited
node project-records/hson-c02-c07/graft-browser-probe.mjs pinned-native
```
