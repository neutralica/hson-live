import { resolve } from "node:path";
import { run_command_test_case } from "./command-test-case.mjs";
import { withSchemaFixture } from "./with-schema-fixture.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "schema.mvp-consumer",
  title: "Hson Schema MVP consumer",
  category: "Tooling",
  runtime: "node",
  tags: Object.freeze(["hson-schema", "consumer", "typescript", "verification"]),
});

const repositoryRoot = resolve(import.meta.dirname, "..");
withSchemaFixture("hson-schema-mvp", project => run_command_test_case({
  suiteId: "schema.mvp-consumer",
  caseId: "built Hson Schema accepts its isolated MVP consumer project",
  title: "built Hson Schema accepts its isolated MVP consumer project",
  cwd: repositoryRoot,
  commands: ["generate", "check"].map(mode => ({
    command: process.execPath,
    args: ["--import=tsx", "scripts/hson-schema.mts", mode, "--project", project],
  })),
}));
