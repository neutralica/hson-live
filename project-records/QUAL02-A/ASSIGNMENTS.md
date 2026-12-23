# QUAL02-A proposed assignment sequence

This is a planning handoff only. Each commission needs its own explicit authorization, candidate boundary and evidence receipt. Dependencies below preserve the integrated ledger. No item changes a ledger disposition.

## 0. Restore ED-M evidence and establish the editor map

**Owner:** ED10 / editor qualification owner. **Scope:** records and fixture adjudication first; no broad editor redesign.

Recover the original ED-M01–ED-M12 witnesses, reports and evidence locations. Build a crosswalk to LANG06-A1, LANG06-A2, LANG-F1 and integrated editor tests, identifying current authored spelling, supported contract, most recent matching terminal, exact reproduction status and whether each old expectation was migrated, passed, failed or deliberately deferred. Confirm ED-M05 current resolution (111/111) and keep its baseline failure as history. Reconcile the current source-editor 117/121 and built-editor 8/12 evidence without equating fixture migration with product defect or treating missing records as pass. Include ED-M08/M11/M12 coordinate, recovery and completion references.

**Acceptance:** all twelve IDs have a source artifact, original assertion and evidence location; every current assertion is classified against adopted LANG06 syntax; exact positive or retained negative terminal is named; dependencies to `graphical.workbench`, `programme.ed10-c` and `programme.ed10-f` are explicit. If old source records cannot be recovered, record the gap per ID and leave those obligations open.

## 1. Bounded qualification and diagnostic reconciliation

**Owners:** QUAL/Schema, QUAL/LiveHost, LiveHost Session lifecycle, TK supervisor. Work can run as separate small commissions after Gate 0.

- Adjudicate `eco06.packed-schema-diagnostic` and `eco06.packed-livehost-diagnostic` from current contracts and exact packed behavior. Do not patch merely to satisfy a retired oracle. Require exact-range and neighbor controls.
- Diagnose `eco06.session-termination` at the Session lifecycle boundary, separate from Local App controller qualification.
- Reconcile `eco06.darwin-process-eperm` at the process supervisor/environment boundary. Preserve that the same EPERM occurred on baseline and candidate and that the later Local App controller pass is distinct.
- For the ED10-C portion, commission only demonstrated supported editor defects after Gate 0. Include generated-pair custody, malformed-neighbor ownership, indentation and line-leading closer columns; use current LANG06 syntax and exact native keyboard terminals.

**Acceptance:** each issue has paired/current controls, an explicit contract disposition and positive terminal for the adopted behavior; environmental/process work proves owned descendant cleanup or produces an accepted bounded environment policy; native work uses isolated profiles and never activates the foreground editor.

## 2. Maintained occurrence continuity

**Owner:** RC / LiveMap. **Ledger:** `langf.occurrence-continuity`.

Reproduce the two exact source failures and the native display failure from LANG-F on the current candidate. Trace common occurrence identity, operation publication and native realization ownership before grouping. Fix only a demonstrated shared boundary; split commissions if source operation identity and browser peer realization have distinct causes. Keep the raw-graph invalid-path oracle outside this scope.

**Acceptance:** both file-level source assertions and the one-owner native display assertion pass on supported current-authored paths; retained adjacent rows reuse expected lifetime; equal-valued nested move emits `move-content`; native text and output peers survive Event updates; no duplicate peers, false changes or revision drift; adjacent baseline controls pass.

## 3. QUAL runner and aggregate completion reliability

**Owner:** QUAL. **Ledgers:** `timing.broad-source`, `extended.gate`. **Dependency:** matching ARCH02 cut-6e disposition/terminal before the broad-source follow-up.

First make existing exact stage/aggregate terminal collection and process cleanup reliable. Then execute one bounded broad-source run using its existing 540-second limit and one complete current extended plan including the retained fail-fast tail. Reuse existing exact stage positives where the plan permits; do not start a new full certification cycle as part of this records assignment. Distinguish runner timeout from test-file failure and from absence of aggregate IPC receipt.

**Acceptance:** exact commit/tree, stage inventory and native terminals reconcile; positive aggregate terminal exists; no owned process remains; all failures are named; extended gate completion is not used as broad-source completion.

## 4. TK build provenance, archive membership and release designation

**Owner:** TK. **Ledgers:** `tk.build-provenance`, `tk.vsix-payload-membership`, then `tk.artifact-designation`.

Repair/qualify provenance and independent exhaustive membership together at the shared packaging authority boundary where justified. Preserve historical three-sidecar VSIX failure. Once positive/negative staging controls pass, obtain owner designation for one immutable npm tarball and one VSIX with digests, source/build identities and manifests.

**Acceptance:** clean build binds actual lockfiles, resolved inputs, tools, scripts, root distribution and output bytes; changed/stale/mixed/foreign/missing and interrupted outputs are refused; independent inventories catch extra, duplicate, missing and nested private entries; exact designated bytes remain immutable through subsequent qualification. No release publication is included.

## 5. Designated installed artifacts and graphical release routes

**Owner:** TK, with QUAL/ED support. **Ledgers:** `archive.installed-npm`, `archive.installed-vsix`, `graphical.workbench`, `graphical.scratchpad-restart`.

Qualify the designated npm and VSIX bytes in isolated nested installs/profiles. Run native Trusted and Restricted VS Code lanes on the pinned eligible host. Reserve a separate desktop/session only for normal-startup durable Scratchpad restart. A passing Local App controller witness does not substitute for supervisor cleanup, and an installed test bundle does not prove durable Memento.

**Acceptance:** matching archive hash before/after; independent installed inventory, notices, runtime/declaration/compiler checks, actual extension/plugin/SDK identity; Trusted/Restricted behavior; native editor route receipts; durable normal-startup restart and complete cleanup; no foreground editor/profile activity.

## 6. Periodic resource matrix and full-catalog policy

**Owner:** TK/ECO and LiveHost resource owner. **Ledgers:** `resource.periodic`, `eco06.canon-hosted-size`.

Retain the later LANG-F1 exact-profile margins (Endpoint Echo 89,977/90,000 B; strict Locus 362,132/368,640 B; SSR 65.14 MiB and 451.19 MiB against their workload ceilings). Run only the scheduled six-family relevant host/tool/browser matrix when due. First obtain product-owner policy for the hosted 383-recipe case; if required, qualify that route; if not, record explicit scope disposition. QUAL02-X owns Echo architectural necessity and must decide it separately.

**Acceptance:** each family names exact build, host, tool version, workload, ceiling, positive terminal and retained controls; no extrapolation from one Locus/Echo profile; SSR figures are tied to exact measured workload; full catalogue hosted route has explicit required/not-required owner disposition and matching evidence.

## 7. Deferred programmes: commission only on trigger

Keep `programme.lang01`, `programme.lang05-07`, `programme.arch02`, `programme.p13-observation`, `programme.eco-lang-qual`, and `lang06a2.dynamic-receiver-derived-kind` deferred. Keep `programme.ed10-d`/`programme.ed10-f` open until their stated harness and cumulative acceptance criteria can be met. Do not recommission completed LANG01-B, LANG05, LANG06-A2 or ED-M05 as umbrella work. When an authorized capability change occurs, split it into a named contract and candidate.

## Recommended ordering and dependency graph

```mermaid
flowchart TD
  A[0 Restore ED-M evidence and crosswalk] --> B[1 Bounded editor and diagnostic reconciliation]
  B --> C[2 Maintained occurrence continuity]
  A --> E[3 QUAL aggregate terminal reliability]
  C --> E
  E --> F[4 TK provenance and exhaustive archive membership]
  F --> G[5 Designate exact npm and VSIX]
  G --> H[6 Installed npm, VSIX and graphical routes]
  G --> I[7 Periodic resources and hosted-size policy]
  X[QUAL02-X Echo architecture decision] -. gates Echo-dependent work only .-> E
  X -. informs profile scope .-> I
```

The order is a recommendation, not a new programme authorization. Small diagnostic adjudications and process-supervisor investigation can proceed independently of source repairs. Do not block unrelated non-Echo qualification on QUAL02-X; do block claims about Echo-dependent scope until that owner decision exists.
