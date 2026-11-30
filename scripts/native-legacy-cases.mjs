import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainThread } from "node:worker_threads";

// The runner imports this in each isolated Node test file. The emitter's caller
// must be that file. An imported helper, a Worker or another process cannot
// supply the selected file's result.
if (isMainThread && process.env.NODE_TEST_CONTEXT === "child-v8" && process.argv[1]) {
  const { test } = await import("node:test");
  const entrypoint = realpathSync(process.argv[1]);
  process[Symbol.for("hson.native-legacy-cases")] = (owner, suiteId) => {
    if (!owner || realpathSync(fileURLToPath(owner)) !== entrypoint) return undefined;
    const result = Promise.withResolvers();
    void test(suiteId, async context => {
      let completed = false;
      for (const { title, status, diagnostic } of await result.promise) {
        await context.test(title, { skip: status === "skip" || status === "unsupported" ? status : false }, () => {
          if (status !== "pass") throw new Error(diagnostic ?? status);
          completed = true;
        });
      }
      if (completed) context.diagnostic("hson legacy completion " + entrypoint);
    });
    return result.resolve;
  };
}
