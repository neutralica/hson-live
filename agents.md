# agents.md

This repository contains the hson-live library.
Agents must preserve API stability and runtime identity.

## 0. README ownership

`README.md` is human-owned.

Agents must never:

- edit `README.md`;
- reformat `README.md`;
- regenerate `README.md`;
- stage changes to `README.md`;
- include `README.md` in documentation sweeps or API-update passes.

If implementation changes make `README.md` stale, report that fact at the end of the task and leave the file untouched.

If `README.md` already has working-tree changes, treat them as user-owned and do not alter them.

## 1. Public API stability

- Do NOT remove or rename public exports without explicit instruction.
- Getter-based APIs (e.g. LiveTree.id, LiveTree.classlist) are intentional.
- Avoid breaking changes unless the task explicitly targets a major version.

## 2. Prototype and identity rules

- LiveTree methods and getters MUST live on the prototype.
- Do NOT convert instance methods to closures or arrow properties.
- Avoid patterns that duplicate class definitions across build outputs.
- Generated QUIDs are runtime-scoped. They may preserve identity while a runtime lives, and LiveMap may map them to and from paths inside that runtime. They are not durable application addresses, network addresses, or persistence identities. Portable and system references and operations use paths unless a separately designed authored portable identity exists.
- Process-restart persistence must not preserve generated QUID values, identity epochs, or issued ledgers.
- Ordinary portable Transform serialization omits generated QUIDs. Every public portable admission surface, including Hson, JSON, Binary, HTML, and node/graph constructors, rejects generated QUID claims before establishing a new runtime context. A `toNode()` result may contain local identity for inspection but is not a portable identity source. Same-runtime exact identity capture is a separate internal runtime facility.

### Canonical nodes and structural JSON

- Use Hson's Transform or construction APIs to obtain canonical nodes. Keep `fromNode()` exact. Do not add accommodations for arbitrary hand-authored graphs.
- For a claim about serializer output, start with supported source, run Transform and inspect the emitted value in context. A hand-built expected graph can specify an independent test oracle, and a malformed input can test rejection. Neither establishes what a producer emits.
- Distinguish ordinary JSON data, structural JSON interchange and graph storage. The `_hson_` structural names and `$_` operator namespace have defined roles. Qualify metadata by registered key, value and placement before treating any field as meaningful.
- Preserve primitive equivalence across HTML and JSON. Lower a complete primitive carrier according to its source contract. Retain the relationship under a named element or object member. Evaluate acceptance of prohibited fields separately from that canonicalization. See the [JSON representation](docs/hson-json.md) and [canonical node contract](docs/contracts/hson-node-representation.md).

## 3. Build and distribution

- Ensure compiled outputs match source semantics.
- Avoid multiple entrypoints exporting divergent LiveTree definitions.
- Be cautious when adding new subpath exports (e.g. /types).

## 4. TypeScript design rules

- Prefer external type guards over method-attached predicates.
- Avoid `as` assertions when a type annotation or narrowing is possible.
- Public types should align with runtime behavior (no phantom APIs).

## 5. Error handling

- LiveTree methods should not throw in normal usage.
- Failure should be representable via return values or explicit helpers.
- Do not introduce Outcome semantics here unless explicitly requested.

## 6. Scope discipline

- This is a core library, not a demo.
- Do not add UI, logging, or app-level glue.
- Do not import Intrastructure unless explicitly directed.

## 7. Validation and push policy

- Use `npm run check` for ordinary working-tree checks after installing the root and editor lockfiles. Use `npm run check:certify -- <sha>` and its `--verify-promotion` mode for exact local integration eligibility. Keep the four-part ordinary gate separate from extended checks.
- `npm run check:extended` runs broader unattended checks in the current checkout. Use the tracked pre-push hook for owner-authorized updates to a remote `main`. It must verify the exact outgoing commit's ordinary receipt and run extended checks from that commit in a disposable checkout.
- Read [hook activation and qualification policy](docs/tooling-validation.txt) before a push. Preserve the gate and its positive completion checks. Remote pushes require owner authorization.
- Keep graphical VS Code checks, qualification of exact npm and VSIX archives, compatibility sampling, and controlled performance and resource measurements on their separate relevant-change, periodic and publication schedules.


## Repository hygiene and assignment records

Agents are responsible for the disposition of all files they create during an assignment, including reports, investigation records, test evidence and temporary artifacts.

- Record the initial tracked and untracked repository state.
- Preserve pre-existing files and concurrent work.
- Retain worthwhile assignment records in an appropriate tracked location or designated private archive.
- Remove disposable artifacts once they have served their purpose.
- Do not leave completed assignment records accumulating as untracked files under `project-records/`.
- Where certification requires an exact production commit, retain subsequent records in a separate records-only commit or verified archive. Do not invalidate certification merely to incorporate documentation.
- Before returning a completed assignment, inspect the final repository state and account for every file introduced by that assignment.

Do not indiscriminately stage, delete, ignore or archive files belonging to other assignments.

An assignment is not operationally complete until its own files have been appropriately retained or removed, and any intentionally outstanding files have been explicitly accounted for.