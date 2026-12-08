import { globSync, realpathSync, statSync } from "node:fs";
import { basename, matchesGlob, relative, resolve } from "node:path";
import { run } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(import.meta.dirname, "..");
const testPattern = "tests/*.test.{mts,mjs}";

const qualifier = /\.(standalone|fixtures(?:-full)?|editor-dist(?:-full)?|dist(?:-full|-slow)?|packed(?:-full)?|resource(?:-full)?|full)\.test\.m[jt]s$/;

// Keep the existing file paths used by focused commands and corpus references.
const resourceFamilies = new Map([
  ["echo-http-retry.test.mts", "resource"],
  ["ssr-bootstrap-codec-memory.test.mts", "resource"],
  ["hson-schema-composition-recursion.full.test.mts", "resource-full"],
  ["hson-serializer.full.test.mts", "resource-full"],
  ["json-ingress.full.test.mts", "resource-full"],
  ["ssr-bootstrap-codec-memory-near-limit.full.test.mts", "resource-full"],
]);

export function discoverNodeTests(family, cwd = root, paths = globSync(testPattern, { cwd })) {
  return paths.filter(file => matchesGlob(file, testPattern)
    && (resourceFamilies.get(basename(file)) ?? qualifier.exec(basename(file))?.[1] ?? "source") === family).sort();
}

function selectedFiles(patterns) {
  // Keep an exact missing path and an unmatched required glob visible even if
  // other arguments find passing tests.
  return patterns.flatMap(pattern => {
    const files = globSync(pattern);
    return files.length ? files : [pattern];
  });
}

function eventPath(file) {
  if (!file) return undefined;
  // Node may report Darwin's physical path for a file discovered through /var.
  try { return realpathSync(file); }
  catch { return resolve(file); }
}

export async function runNodeTests(paths, { typescript = true, timeout, argv } = {}) {
  const files = new Set();
  const missing = new Set();
  for (const path of paths) {
    const file = resolve(path);
    try {
      if (statSync(file).isFile()) files.add(realpathSync(file));
      else missing.add(file);
    } catch (error) {
      if (!["ENOENT", "ENOTDIR"].includes(error.code)) throw error;
      missing.add(file);
    }
  }
  for (const file of missing) console.error("INCOMPLETE " + relative(process.cwd(), file) + " (missing required test file)");
  const summaries = new Map();
  if (!files.size) {
    if (!missing.size) console.error("Required Node test selection is empty");
    return { status: "incomplete", files: missing.size, passed: 0 };
  }
  const bridge = new URL("./native-legacy-cases.mjs", import.meta.url);
  const bridgeFile = realpathSync(fileURLToPath(bridge));
  const execArgv = [...(typescript ? ["--import=tsx"] : []), "--import=" + bridge];
  let complete;
  let activeFile;
  let leaf;
  let legacy;
  let plan;
  for await (const { type, data } of run({ files: [...files], concurrency: 1, execArgv, timeout, argv })) {
    if (type === "test:dequeue" && data.nesting === 0 && data.name === data.file && data.line === 1 && data.column === 1) {
      // With one file process at a time, this is the runner's next file boundary.
      activeFile = eventPath(data.file);
      leaf = legacy = false;
      plan = undefined;
    }
    if (type === "test:stdout") process.stdout.write(data.message);
    if (type === "test:stderr") process.stderr.write(data.message);
    if (type === "test:plan" && data.file && data.count > 0) plan = data;
    if (type === "test:fail") {
      console.error(data.name, data.details?.error ?? "");
      plan = undefined;
    }
    if (type === "test:pass") {
      const file = eventPath(data.file);
      const parent = plan && plan.file === data.file && plan.line === data.line && plan.column === data.column
        && plan.nesting === data.nesting + 1;
      if (data.details?.type === "test" && file !== bridgeFile && data.name !== data.file && !data.skip && !data.todo) {
        if (file && file === activeFile && !parent) leaf = true;
        console.log("  " + data.name);
      }
      plan = undefined;
    }
    if (type === "test:diagnostic") {
      if (activeFile && data.message === "hson legacy completion " + activeFile && eventPath(data.file) === bridgeFile) legacy = true;
      else if (data.level === "warn" || data.file) console.error(data.message);
    }
    if (type !== "test:summary") continue;
    if (data.file) {
      const file = eventPath(data.file);
      if (file === activeFile && files.has(file)) {
        summaries.set(file, summaries.has(file) ? null : { ...data, owned: leaf || legacy });
      }
    } else {
      complete = complete === undefined && data.success;
    }
  }

  let passed = 0;
  const problems = new Set(missing.size ? ["incomplete"] : []);
  for (const file of files) {
    const summary = summaries.get(file);
    const counts = summary?.counts;
    const status = !counts || !counts.tests ? "incomplete"
      : counts.cancelled ? "incomplete"
      : counts.failed || !summary.success ? "failed"
      : counts.skipped || counts.todo ? "skipped"
      : counts.passed && summary.owned ? "passed" : "incomplete";
    const label = relative(process.cwd(), file);
    if (status === "passed") {
      passed++;
      console.log(`PASS ${label} (${counts.passed} native results)`);
    } else {
      problems.add(status);
      console.error(`${status.toUpperCase()} ${label}`, counts ?? "No native test summary",
        ...(counts?.passed && status === "incomplete" && !summary.owned ? ["No completed test owned by the selected file"] : []));
    }
  }
  const status = ["failed", "incomplete", "skipped"].find(value => problems.has(value))
    ?? (complete && summaries.size === files.size ? "passed" : "incomplete");
  return { status, files: files.size + missing.size, passed };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [option, ...paths] = process.argv.slice(2);
  if (!option || option.startsWith("--") && option !== "--files" && option !== "--list" && option !== "--host-file" && option !== "--editor") {
    console.error("Usage: run-node-tests.mjs <family> | --files <path or glob>... | --list <family>");
    process.exitCode = 1;
  } else if (option === "--list") {
    for (const file of discoverNodeTests(paths[0])) console.log(file);
  } else {
    const [format, file, ...argv] = option === "--host-file" ? paths : [];
    const editorUnit = option === "--editor";
    let files;
    if (editorUnit) {
      const { editorNodeFiles } = await import("../editors/vscode-hson/scripts/build-tests.mjs");
      process.chdir(resolve(root, "editors/vscode-hson"));
      files = editorNodeFiles(paths[0]);
    } else {
      files = option === "--files" ? selectedFiles(paths)
        : option === "--host-file" ? [file]
        : discoverNodeTests(option);
    }
    const fullOnly = option === "full" || option.endsWith("-full");
    const result = await runNodeTests(files, { typescript: option === "--host-file" ? format === "typescript" : option !== "standalone" && !editorUnit,
      argv, timeout: option === "dist-slow" || editorUnit || file?.includes("vscode-hson/") ? 240_000 : fullOnly ? 180_000 : undefined });
    if (process.send) process.send(result);
    process.exitCode = Number(result.status !== "passed");
  }
}
