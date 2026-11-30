import { resolve } from "node:path";
import { run_command_test_case } from "./command-test-case.mjs";
import { withSchemaFixture } from "./with-schema-fixture.mjs";

export const HSON_LIVE_TEST_METADATA = Object.freeze({
  id: "schema.document-consumer",
  title: "Hson Schema document consumer",
  category: "Tooling",
  runtime: "node",
  tags: Object.freeze(["hson-schema", "document", "consumer", "typescript"]),
});

const repositoryRoot = resolve(import.meta.dirname, "..");
withSchemaFixture("hson-schema-document", project => run_command_test_case({
  suiteId: "schema.document-consumer",
  caseId: "built document schema accepts its isolated consumer project",
  title: "built document schema accepts its isolated consumer project",
  cwd: repositoryRoot,
  commands: ["generate", "build"].map(mode => ({
    command: process.execPath,
    args: ["--import=tsx", "scripts/hson-schema.mts", mode, "--project", project],
  })),
}));
