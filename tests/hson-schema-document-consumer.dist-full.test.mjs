import { runSchemaConsumerCase } from "./with-schema-fixture.mjs";

runSchemaConsumerCase({
  owner: import.meta.url,
  fixture: "hson-schema-document",
  operation: "build",
  suiteId: "schema.document-consumer",
  title: "built document schema accepts its isolated consumer project",
});
