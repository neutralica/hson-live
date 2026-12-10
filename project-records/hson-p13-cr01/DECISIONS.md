# P13-CR01 Decisions

Preserve standalone staged shape assertions. They are ordered predicates and can reject on their own or check the result of an earlier write. Treat their target as affected only when a substantive command has already created a mutation candidate. The Document guard still checks every Document candidate that reaches flat capture.

The valid element and text qualifiers share one implementation. The root qualifier shares it as well, and a complete Deck Document's empty logical path selects its ordinary `html` element, so the Deck witness checks the root qualifier's failure. Data and Parts access use separate paths. The baseline permits the private write after valid Data shape assertions, Part member selection, plain Document location construction and a staged CSS rule handle selection.

## Separate terminal CSS finding

On stock Deck, the terminal call below plus the independent private memo write rejects with the scoped capture error, leaving revision 0 and memo `initial`. Selecting the rule without calling `setMany` permits the private write.

```ts
writer.doc.must("page").css.sel("body").setMany({
  "@:page": { "--p13-absent": undefined },
});
```

The lowering step resolves the authored QUAD by allocating a Document candidate. Removing the absent declaration yields no operation. The candidate then reaches flat capture without scoped evidence. The terminal command can produce an effect for a different candidate stylesheet. Deciding whether it should select scoped preparation requires ordered lowering against the current stylesheet and subject. Changing the candidate lookup alone would leave that command selecting transaction-wide scoped preparation for other writes. Refer this authoring case for a separate decision while preserving the reviewed P10 behavior for actual scoped and flat edits.

## M2 interaction

CR01 changes authority staging and preparation. M2 is establishing private consequences of accepted receiver transitions. Both edit `livemap.core.ts`. At review, their changed lines were disjoint. The CR01 correction has no source dependency on M2. Any later combined tree needs its own review and exact certification under the promotion policy.
