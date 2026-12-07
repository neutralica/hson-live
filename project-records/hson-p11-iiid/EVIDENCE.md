# P11 III-D evidence

The starting revision is `4e00208207cc0ec4a4391a7c137814d540b1af6c` with tree `0c849799aba62730371eb8e7f55e6928c5f44fe2`. Its exact certification receipt is `.git/validation-reports/2026-12-07T10-11-09.212Z-L2YxQh/certification.json`. The investigation's browser-only model was an experimental control.

## Reader selection

`@federicocarboni/saxe@0.8.0` supplies synchronous namespace-aware XML events in a browser-compatible ESM package. It has no runtime dependencies, carries Apache-2.0, prohibits DTDs under the selected configuration and exposes limits. The release is pinned. Its upstream remains unarchived and its last observed activity was December 2025. No advisory was reported for the exact release by the OSV query. The upstream reader accepts decoded whitespace in namespace bindings and some illegal literal UTF-16. The common HSON boundary performs those checks. The adapter handles the release's empty default namespace reset and combines reader text callbacks within one DOM-style text segment. [Upstream](https://github.com/federicocarboni/saxe) · [Qualification receipt](measurements/reader-qualification.json)

Saxes 6.0.0 demonstrated feasibility and was archived. The active parse-xml parser lacks namespace processing. sax-js does not enforce the required well-formedness in strict mode. A full XML DOM would add unnecessary DOM and serialization responsibilities. [Saxes](https://github.com/lddubeau/saxes) · [parse-xml reader](https://github.com/rgrove/parse-xml/blob/main/src/lib/Parser.ts) · [sax-js strict mode issue](https://github.com/isaacs/sax-js/issues/168)

## Scout lifecycle TODO

`src/api/scout/scout-hosted.ts` currently constructs the HTTP transport, observes pagehide and pageshow, drives reconnect and disconnect, retains the continuation, observes terminal Echo state and coordinates abort and disposal. Move ownership of those operations into the hosted runtime in the separate Scout simplification project. Leave detection, loading, ignition transfer, handoff and removal with Scout.
