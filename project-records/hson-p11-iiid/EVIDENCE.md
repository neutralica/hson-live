# P11 III-D evidence

The starting revision is `4e00208207cc0ec4a4391a7c137814d540b1af6c` with tree `0c849799aba62730371eb8e7f55e6928c5f44fe2`. Its exact certification receipt is `.git/validation-reports/2026-12-07T10-11-09.212Z-L2YxQh/certification.json`. The investigation's browser-only model was an experimental control.

## Reader selection

`@federicocarboni/saxe@0.8.0` supplies synchronous namespace-aware XML events in a browser-compatible ESM package. It has no runtime dependencies, carries Apache-2.0, prohibits DTDs under the selected configuration and exposes limits. The release is pinned. Its upstream remains unarchived and its last observed activity was December 2025. No advisory was reported for the exact release by the OSV query. The upstream reader accepts decoded whitespace in namespace bindings and some illegal literal UTF-16. The common HSON boundary performs those checks. The adapter handles the release's empty default namespace reset and combines reader text callbacks within one DOM-style text segment. [Upstream](https://github.com/federicocarboni/saxe) · [Qualification receipt](measurements/reader-qualification.json)

Saxes 6.0.0 demonstrated feasibility and was archived. The active parse-xml parser lacks namespace processing. sax-js does not enforce the required well-formedness in strict mode. A full XML DOM would add unnecessary DOM and serialization responsibilities. [Saxes](https://github.com/lddubeau/saxes) · [parse-xml reader](https://github.com/rgrove/parse-xml/blob/main/src/lib/Parser.ts) · [sax-js strict mode issue](https://github.com/isaacs/sax-js/issues/168)

## Scout lifecycle TODO

`src/api/scout/scout-hosted.ts` currently constructs the HTTP transport, observes pagehide and pageshow, drives reconnect and disconnect, retains the continuation, observes terminal Echo state and coordinates abort and disposal. Move ownership of those operations into the hosted runtime in the separate Scout simplification project. Leave detection, loading, ignition transfer, handoff and removal with Scout.

## Independent review

- The A/B design review required one XML framing and lexical normalization policy, direct native provenance, namespace-sensitive text and explicit Worker resolution. Both native and headless readers use one HSON converter.
- The reader review qualified exact Saxe 0.8.0 with 41 checks each in stock Node, a Node thread, Chrome and Firefox DedicatedWorkers.
- The security review passed after repairs to decoded namespace limits, template and RAWTEXT ownership, QName validation and link opener handling. In both tested engines the independent probes observed zero pre-realization network requests. Native sanitation uses DOMPurify on a private inert XML tree plus the shared decoded-tree policy. Headless uses that bounded policy. [Review receipt](measurements/independent-ingress-review.json)
- Scout's independent review passed the three delivery case groups. The final-plan observation remains bound to the original frozen capture and exact Session. The review verified existing privacy, capture currency, claim and revocation behavior, and the later-base and network-relative refusal cases.
- Integrated review passed after adding literal QName validation and separating XML element semantics from HSON object-member ownership. The independent production witness had 27 checks each in Chrome 158 and Firefox 161. The baseline Firefox SSR fixture had a timing race between identity handoff and Echo readiness. The synchronization repair retained all assertions, and both browsers passed 184/184. Firefox also passed 10,469 native parser-closure acceptances, 5,327 planning refusals and 100 targeted controls.

## Production accounting

The TypeScript diff adds 835 lines and deletes 3,390 lines, net −2,555. The root package retires `htmlparser2@10.0.0`, `domhandler@5.0.3`, `domelementtype@2.3.0`, `domutils@3.2.2`, `dom-serializer@2.0.0`, and `entities@6.0.1` and `entities@4.5.0`. Four direct declarations remain. The production/type lock closure falls from 13 records to 7 after adding the reader without transitives. The separate VS Code packaging toolchain retains its development-only `@vscode/vsce → cheerio → htmlparser2@10.1.0` dependency.

The universal HTML converter and parser-specific handlers are removed. Native fragment counting, SVG source comparison, diagnostic retries, overlapping lexical repair passes, sanitizer rediscovery and reparsing, and Scout's serialized HTML inspection are also removed. The published verification boundary is `universal-html-xml`.

## Matched packed measurements

Fresh Git archives of the baseline and production pin `36b7e06e2cdfecf92293a9d4ba24688a41e376e2` were built and packed with Node 22.20.0 and npm 11.7.0. The baseline reproduces the III-C tarball digest. The measured candidate pack SHA-256 is `048aada28aacb03eed5e9b0a1aff3eaae9159e5c376487722bda80fe131c3b61`. Later test and project record changes lie outside the packed source and build inputs.

| Gzip JavaScript bytes | Baseline | Candidate | Change |
|---|---:|---:|---:|
| Hosted receiver, initial | 320,521 | 258,450 | −62,071 |
| Hosted receiver, activated | 351,372 | 289,299 | −62,073 |
| Chrome Scout transfer | 362,111 | 300,385 | −61,726 |
| Browser Transform | 112,447 | 66,824 | −45,623 |
| Browser LiveTree authoring | 189,159 | 127,094 | −62,065 |
| Node Transform | 112,451 | 62,871 | −49,580 |
| Browser Worker Transform | 112,447 | 62,861 | −49,586 |

The fresh LiveTree baseline uses the same input on both arms. It is nine gzip bytes above the investigation's historical workload, whose exact entry source was unavailable. The Chrome Scout loader transferred 1,978 bytes in both cases. The companion transferred 298,407 bytes on the candidate. The actual transfer stayed constant through authorization, the first native Action, and the Action after reconnection.

All 18 Window-compatible exports, their deferred outputs and both prebuilt Scout assets had zero retired parser-family or headless reader inputs. The fresh pack scan found zero retired imports across 1,640 published JS and TS files. Node and Worker Transform contained the selected reader. The installed runtime checks passed on stock Node, Node worker threads, and Chrome and Firefox DedicatedWorkers. [Reproduction harness](measurements/run.sh) · [Candidate receipt](measurements/candidate-run.json)
