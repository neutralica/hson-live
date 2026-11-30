# Deck browser verification

## Isolated input

Deck HEAD was `d933339c3294090b695becb8cf74688385dbfceb`. The test used the actual working source including its owner-authored uncommitted Form test. The owner’s package link, source and index remained untouched. Deck’s application was built with its installed Vite 8.3.1 and served by `start_node_application_host` on an ephemeral loopback port. Chrome 158.0.8127.38 ran with a disposable browser profile. Each installed library was extracted from its own `npm pack --ignore-scripts` result.

| hson-live 3.5.0 package | npm pack integrity |
| --- | --- |
| Baseline | `sha512-BmZUadfpa/J1M0DimfO40Mm+YmtCPVfRSieEypipD2nWgrVzGWhSRX9en2O26CBfJjBHV4nEFJ1I9DPRYVbUvg==` |
| Candidate | `sha512-k8St5+T+JtzyZGlVKJ7e69symqc1CsPAHhCekzSyGHitcFKynkZ1ugX+6U6yhVOC13cko6uuKV6u/AnIOIqBlA==` |

The candidate package was built from the production source in the final Scout checkpoint. Project records and tests are excluded from npm packaging. The npm tarballs and the browser profiles were disposable verification inputs.

| Served asset | Baseline bytes | Candidate bytes | Candidate SHA-256 |
| --- | ---: | ---: | --- |
| `/assets/scout-auto.js` | 4,414 | 4,975 | `40892aa11c99e7e258f7b611c7b7e5f482a427a92dda750889b2d06fbca70044` |
| `/assets/scout-hosted.js` | 1,492,256 | 1,494,106 | `0df96aa90c3e21fe176a7f5640af7a456443b128c2c5971e370a88ec33299bf4` |

The harness compared each asset's served bytes with those installed from the package. The production asset measurement rebuilt and verified the pair byte-for-byte. Candidate sizes total 453,126 gzip and 352,362 Brotli bytes.

## Observations

1. On the baseline, GET /form-test returned the intended SSR. Both Scout assets loaded, `/_hson` handled a session attachment, `/_hson/sync` opened and the bootstrap disappeared from the adopted DOM. DevTools `Input.insertText` caused an `isTrusted` input event on the original input. The browser sent zero Action requests.
2. With the Stage 2 packed library and its three-argument delivery, the isolated Deck removed its Scout Part completely. The same native input yielded one successful, executed FORM_INPUT acknowledgment while the original handler still only updated its Pulse diagnostics.
3. With the candidate, the browser received the same native input and set the original text input to `Scout verified`. One Action request named FORM_INPUT received `ack`, `ok: true`, `delivery: executed`. Its governed mutation changed the output to `Received text (14 characters)` through continuation. A fresh /form-test response reflected the same authoritative output. The original input element and native checkbox toggle both survived. No handler return value or direct invocation was used as evidence.
4. The Vite build passed in both cases. Deck’s standalone typecheck produced the same pre-existing four diagnostics with both packages: a Data Schema mode constraint error, an obsolete slide `.array` access and two resulting implicit-any errors. The patch introduces no new Deck diagnostics.

The library browser suite separately verifies that an active Scout survives persisted lifecycle suspend/resume with one reattachment and one Action for the next native input. Nonpersisted pagehide removed its listener while leaving native input behavior intact. Chrome refused true BFCache restoration of the credential-bearing no-store response and took the tested history reload path. The persisted lifecycle signals were tested in the same native document.

## Application changes

The patch in `deck-form.patch.base64` applies to the source snapshot below. It removes one Scout Part, its entry in the Part collection and one argument from each of Deck's two hosted delivery calls. Nine setup lines including one blank separator were removed. The demonstration adds one visible output and a governed handler update. Across the three files the combined patch adds eight lines and removes eleven.

Deck still makes two per-route operations before delivery (session creation and the Document capture); delivery is the third operation. It chooses the projection and invocation policy, supplies the HTTP endpoint and module path, and registers its two matched asset routes and authority binding. The browser listener requires no application operation. The Session, authorization, asset routes and normal native form code remain application-owned.

From Deck, verify the original file hashes below, then run the check. Apply separately after the owner decides how to integrate. The encoding preserves the exact whitespace of the owner-authored lines removed by the patch.

```sh
base64 -D < /Users/philliphanson/.codex/worktrees/hson-scout-repair/hson-live/project-records/scout-repair/deck-form.patch.base64 \
  | git apply --check --unidiff-zero
```

| Original Deck file | SHA-256 |
| --- | --- |
| `src/app.ts` | `b237d0342318ac9a847c1ae7be6e367656a32ef21b1d0e22f325373fb95664fd` |
| `src/markup/parts.ts` | `d40f7b218630a6ed484af0c80cc1a4c7f4cc811709ba0e47a6026bdbd6144081` |
| `src/markup/form-test.ts` | `063784cd68ba8edfd5c3017611e3dc4ac79e9181ef21673aca209331e08f719b` |
