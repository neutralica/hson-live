# ED-M05 qualification disposition reconciliation

## Result

ED-M05 closes the inherited Event-selector distribution discrepancy as a stale fixture oracle. The integrated implementation has no defect in this witness.

The historical qualification identity is `editor.ed10-f2-event-roles`, first recorded at ED10-F1. Its original failing execution is `F2.event-role-baseline`: **110/111**, with the sole failure “Event scanner roles stay exact in partial and complete UTF-16 source” at `editors/vscode-hson/tests/runtime.dist.test.ts:652`. That assertion expected `selectorName` to contain both `pointer` and `down`. The retained scanner evidence assigns `pointer` to `selectorFamily` and only `down` to `selectorName`.

## Fixture and behavioral contract

Commit `972df184ae23483d21774dee93b8771a8389878b` contains the fixture correction. It enumerates the exact `selectorDomain`, family colon, `selectorFamily`, name colon and `selectorName` spans in both complete and interrupted CRLF input. It also adds the corresponding three-span single-selector control. The same fixture continues to require complete Event admission, rejection of the interrupted Event, ordered nonoverlapping spans, exact quoted-key ownership, explicit Action application parentheses and all expected reference roots. The F2 report and verification record retain the original 110/111 failure and the corrected 111/111 result.

The correction is present in integrated main `1138a81f2be0305f2b7b8dfbbe3a1467d4d10767` (tree `621c70420c5ed634df42a3df52907ec727981a21`). The exact certification receipt `attempt-BAEnrd` passed for that commit and tree.

## Focused reproduction

Using a disposable local clone at the integrated commit, isolated root and editor lockfile installs, and fresh root, editor and test-bundle builds, the exact selection from `editors/vscode-hson` passed **111/111**:

```sh
node --test --test-concurrency=1 \
  .test-dist/runtime.dist.test.cjs .test-dist/local-host.dist.test.cjs \
  tests/grammar.test.mjs tests/themes.built.test.mjs
```

This replay changed no production source. The conflict came from the final integration handoff repeating the baseline failure as unresolved after the F2 fixture correction and passing replay had already been retained. The `F2.event-role-baseline` failure remains as historical evidence; `F2.event-role-oracle`, `F2.event-role-exact`, and this current-main replay support closure of the obligation.

## Accounting

The qualification ledger retains its **435 historical results** and adds one positive current-main reproduction (`M05.event-role-current-main`). The **111** obligations remain **89 closed, 15 open and 7 deferred**. No other ED10 or programme disposition is changed.
