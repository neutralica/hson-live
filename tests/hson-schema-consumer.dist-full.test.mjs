import { runSchemaConsumerCase } from "./with-schema-fixture.mjs";

runSchemaConsumerCase({
  owner: import.meta.url,
  fixture: "hson-schema-mvp",
  operation: "check",
  suiteId: "schema.mvp-consumer",
  title: "built Hson Schema accepts its isolated MVP consumer project",
});
