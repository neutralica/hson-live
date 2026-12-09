# M07 pilot evidence

## Structural-JSON admission finding

The audit cites the input `{"_hson_elem":["x"],"ordinary":1,"$_meta":{"note":"ignored"}}`. The documented contract admits a single `_hson_elem` member in that envelope. The ordinary sibling has no role there, and ELEM has no metadata registry entry. The value `"x"` is independently the correct projection of a valid complete primitive carrier. [JSON representation](../../docs/hson-json.md)

On the integrated base, the built public `fromJson` rejects the malformed input both as JSON text and as an object. The built public `fromJsonValue` also rejects the native object. All report `'_hson_elem' object may not have siblings` from `parse_json`. A metadata-only malformed sibling behaves the same. Git shows the check was already introduced in `c6f52dfd4e7ca40abddc54321e5a2e7e9e31f141`, an ancestor of both the integrated base and the M07 audit checkpoint. Its parent retained the deficient projection path. Keep the historical finding and its rejection fixture. The guide's present-tense claim needs a focused documentation correction. The pilot leaves the parser unchanged.

## Accepted code checkpoint and baseline

Independent source review passed `cdf706083bb5dcce125861635d108ab8d8e31e07`, tree `885e4376486f10714c7200e617fff0e9a84a7807`. It checked the four approved witness groups, the exact-build path and fault outcomes. The review repairs bind the supervisor and its operative helpers to the candidate, resolve public declarations using NodeNext and curated markers, fence the authority queue before counting revoked execution, and emit separate installed and inspection scopes. The npm result is emitted after cleanup. Implementation checkpoint `a8fe5600beddb85a336a957e33bbed0531909c2e` is its parent. The audit checkpoint remains `129c2dddda80197b83bfc6407d46935d32503e71`.

The integrated baseline is `29ffb75c4ef1a9dd1eaf7193b88bf3a696a021ad` with tree `337c2b0ffcee65ee4d2e81b6cf77c7f3612dad83`. Its retained old-policy receipt `2026-12-09T01-40-40.461Z-MzVEM0` passed 73/73 and removed its checkout. Elapsed time was 43m41.962s. The log records 21 VS Code main-process starts. That receipt remains at `.git/validation-reports/` under its original policy.

## Ordinary operational evidence

| Trial | Exact result | Elapsed | Chrome main starts | Stock tsserver starts | VS Code starts |
| --- | --- | ---: | ---: | ---: | ---: |
| Locked before start | `attempt-KhGeFv`, four groups and seven named results passed | 57.173s | 2 | 1 | 0 |

The normal unlocked owner-use trial is pending. AppKit observation of a locked console confirms locked operation only.

The locked run used macOS arm64, Darwin 24.6.0, Node 22.20.0, npm 11.7.0, TypeScript 5.9.3, esbuild 0.28.2 and Chrome 158.0.8127.108. Both locked dependency installs used a disposable copy of the available npm cache. The root build took 33.171s.

IORegistry measured the active console as already locked before the command and still locked after. All 229 quarter-second AppKit samples, including startup, reported the locked console with `com.apple.loginwindow` foremost. No app activation notification arrived. The existing owner Code and Chrome main process IDs were identical before and after. The two headless main hosts reported PIDs 82851 and 82894 and stock tsserver reported 82934. The recorded child groups exited cleanly, all three host PIDs were absent after exit and the disposable checkout was removed. Browser input was sent to the private Chrome target via DevTools. No system input was sent.

The local exact receipts and run log are under `.git/m07-integration/<candidate>/<attempt>/`. The eligibility check accepted the reviewed SHA after this run and refused a different ref. Separate artifact failures left this result eligible under the proposed policy. The legacy promotion entrypoint does not consult these results.

## Exact distribution inputs and results

Both archives were built in a separate checkout of the reviewed SHA. npm qualification used a nested install with the locked runtime dependencies and TypeScript peer. The installed consumer compiled positive and intentional negative Schema/Action paths using the shipped CLI. A real browser activated the installed host, and a subsequent authority update reached its DOM. The served JS bytes matched the archive member and its URL digest. The private consumer was removed.

| Input | SHA-256 | Observation |
| --- | --- | --- |
| npm archive | `52b9f7a187b02f5ed1e624a6cebb20468d56eb3e8034584d1821e5f95302bada` | 3,200,922 bytes, 2,753 files. Installed qualification passed in 6.52s after packing, with one Chrome main start (PID 89114) and zero Code starts. |
| Served npm module | `1d5bd626f9f74dda916b7d1a967a8d083e9e2f605dd0f7e81938f5ec100e138a` | Exact packed, independently installed, served and URL digest checks passed. |
| VSIX archive | `26256bf3aa4bf97f83abb0aa4cdd0b95258cb18470156202a609d606b994095d` | Static archive inspection passed in 2.28s, with 124 payload files and 100 TS standard library declarations. It matched the reviewed builds' plugin and module bytes, the WASM, and the required notices. Static inspection launched zero workbenches. The two installed profiles are pending an explicit desktop reservation. |

| Separate distribution control | Rejected by |
| --- | --- |
| npm SAX notice deleted from archive `48762e5bdcc29db5c8267425daf6eab649e1a20af46b316add8b221cb922543b` | npm qualification, missing `licenses/federicocarboni-saxe.txt` |
| npm hosted module changed in archive `3cb8e35b00dea418d2af8085b525a997b273ec20ab7df8fc57aa4618c3740a72` | npm qualification, shipped module differs from reviewed build |
| VSIX plugin module changed in archive `28fad9536bd63f49402c95fc7a9c4964a5f36ff500cd59ddfc77673af1518775` | VSIX archive inspection, shipped plugin differs from the reviewed build |
| VSIX notice deleted from archive `acac99ced4890ee2df5d2669cee1a568a1b5fc5b49561d5ceaecb959c7b77ec4` | VSIX archive inspection, missing `extension/dist/THIRD-PARTY-NOTICES.txt` |

## Ordinary negative controls

All controls ran against the reviewed candidate in disposable repositories. The first four used the same private scope as a verified eligible pass. The first subsequent failed attempt superseded that pass. Every control returned ineligible and removed its prepared checkout.

| Control | Observed refusal |
| --- | --- |
| Wrong canonical scalar | `attempt-oa2Wii` received a deliberately wrong observed scalar, failed the fixed public expectation and became the latest attempt. |
| Revoked Action handler | `attempt-SdZiFa` actually revoked the admitted Session, drained the queue and injected a handler call alongside the denied response. The independent zero-call assertion failed. |
| Missing browser completion | `attempt-K5gjSa` discarded the actual Window/Worker callback. The browser witness timed out and the attempt failed. |
| Interrupted browser | `attempt-uB45EJ` killed the private Chrome host before it could report and failed the required browser result. |
| Changed candidate | `attempt-6fhQRm` executed all four required result groups while a private target ref moved to integrated main. The final identity comparison rejected the attempt and the eligibility check refused the moved target and the resulting failed receipt. |

The first moved-ref invocation also entered the CLI because the harness passed its program path as the evaluated process's first argument. The corrected invocation removed that ambiguity, and only the corrected observation supplies evidence for this control.

## Footprint

Baseline ordinary certification required 73 scheduled steps, desktop reservation, two package artifacts and 21 Code starts. The baseline administrative census measures 1,836 physical lines, including 73 manifest commands. The pilot runs six preparation commands and seven named witnesses, groups them into four required results, uses one disposable checkout, and produces zero release archives on that path. Its new exact-commit wrapper and shared Chrome driver total 284 physical lines at the reviewed checkpoint. npm and VSIX qualification are separate calls, with 93 lines in the npm qualifier and 126 in the installed VSIX launcher, plus fixtures. Pilot implementation, including focused fixtures and modified harness paths, adds 1,326 lines and removes 10 when the three project records are excluded.

The old 1,836-line scope and 73 commands remain active during coexistence. The proposed first cut removes 416 lines of standalone resume code/control tests and the 172-line legacy mandatory schedule before considering embedded call sites, duplicate requirements and bridges. The final post-cutover source footprint remains a measurement for that assignment. Most focused behavioral fixtures stay available and are outside this administrative count.

## Limitations

The native failure fixture rejects the first real attachment HTTP operation with a controlled 403 before the binding accepts it. It uses the same DOM for the valid retry and verifies prior markup, dirty value, node identity and active continuation. Richer post-adoption rollback, stylesheet, reconnect and malformed graph faults remain focused checks. The pilot leaves renderer pixels, activation and restart outside ordinary certification. The browser trials cover Chromium on this Mac. Advertised minimum host versions, alternate engines and transports, and peak-resource behavior require separate sampling. Moving their witnesses can delay regression detection.

The legacy schedule at the reviewed candidate still produces the same 73 entries and requirements as integrated main. The pilot's eligibility check is advisory pending a serialized Git promotion transaction and owner-approved cutover.

The exact VSIX archive is retained for the pending graphical qualification, along with the small ordinary and distribution receipts. It is 20,503,905 bytes in the project Git evidence directory at `.git/m07-integration/cdf706083bb5dcce125861635d108ab8d8e31e07/qualification/hson-language.vsix`. The producer, installed npm consumer, fault copies, control checkouts, browser profiles and working logs are disposable. The archive can be removed after the identified installed run is recorded.

## Evidence after the cutover decision

The owner accepted the locked-console pilot. The normal unlocked-use trial
remains unverified and is deferred. The two-profile installed VSIX trial is
still outstanding. Its archive, implementation and existing installed
verification capabilities remain available. The static VSIX receipt keeps
its archive-inspection scope.

On cutover, the retained 73-phase baseline receipt verified successfully
under the certifier extracted from its original commit. The new verifier
refused to use it as current eligibility. Independent review caught an
obsolete corpus read and a stale-pass risk during receipt initialization.
The cutover removes the obsolete read and invalidates the previous
latest pointer under the attempt lock before writing any new result.

The active certifier writes new evidence in the Git common directory under
`integration-reports/<commit>/<attempt>/`. The exact cutover result,
checkout cleanup, process starts and second-step promotion verification are
recorded there. The pilot receipt and the earlier 73-phase archive still
carry their original policies.
