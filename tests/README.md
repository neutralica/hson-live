# Test project policy

`tests/tsconfig.json` strictly type-checks the maintained TypeScript acceptance
tests (`.mts` and `.ts`) together with current library source.

Executable suites are the test authority. Ordinary tests register named cases
with `node:test`. Their filename suffix selects the required build inputs and
whether they run during routine validation or only during certification.
Remaining legacy suites publish their named cases and a terminal result through
`test-events.mjs`.

- `npm run check` runs routine working-tree validation using the installed
  root and editor dependencies. It builds the required artifacts, checks the
  configured projects, and runs native regression groups and two headless
  Chrome checks.
- `node scripts/run-node-tests.mjs --files '<path-or-glob>'` runs selected test
  files from the repository root. Direct `npm run test:<name>` commands remain
  available for host routes. Prepare the build outputs each route requires.
- `npm run check:certify -- <commit-or-ref>` certifies an exact reviewed commit
  in a clean, private checkout. It installs both lockfiles and adds full-only
  coverage, the near-limit SSR memory case, and the required network, Chrome
  and VS Code routes. Use the terminal report to verify the tested commit,
  required results, and cleanup.

See [tooling validation](../docs/tooling-validation.txt) for test suffixes,
artifact preparation, host requirements, and report locations.
`tests/historical/` is archaeological evidence and is excluded from current
gates and typechecks.
Production source must not import repository-root test modules.
