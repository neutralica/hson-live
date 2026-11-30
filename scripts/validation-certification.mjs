import { spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createServer } from "node:net";
import { devNull, release } from "node:os";
import { delimiter, dirname, isAbsolute, resolve } from "node:path";

export const certificationGitEnvironment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))),
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1",
};

function findExecutable(names, paths) {
  for (const name of names) {
    for (const file of isAbsolute(name) ? [name] : paths.map(path => resolve(path, name))) {
      try { accessSync(file, constants.X_OK); return file; }
      catch { /* Continue to the next standard location. */ }
    }
  }
}

export function certificationTools(root, temporary) {
  const callerPaths = new Set();
  for (const initial of [root, process.env.npm_config_local_prefix]) {
    for (let dir = initial; dir; dir = dirname(dir)) {
      callerPaths.add(resolve(dir, "node_modules/.bin"));
      if (dirname(dir) === dir) break;
    }
  }
  const paths = (process.env.PATH ?? "").split(delimiter).filter(path => isAbsolute(path) && !callerPaths.has(path));
  paths.unshift(dirname(process.execPath));
  const npm = findExecutable(["npm"], paths);
  if (!npm) throw new Error("npm is unavailable on the certification host");
  const npmScript = realpathSync(npm);
  const home = resolve(temporary, "home");
  const temp = resolve(temporary, "tmp");
  // The full checkout owner selects a short /tmp parent on macOS so the
  // nested editor profiles stay within the native Unix socket path limit.
  const editorProfiles = resolve(temporary, "vscode");
  for (const path of [home, temp, editorProfiles]) mkdirSync(path, { recursive: true, mode: 0o700 });
  const base = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:LANG|LC_\w+|TZ|https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(name)));
  Object.assign(base, { PATH: [...new Set(paths)].join(delimiter), HOME: home, TMPDIR: temp,
    XDG_CACHE_HOME: resolve(home, ".cache"), XDG_CONFIG_HOME: resolve(home, ".config"),
    NODE_PATH: "", npm_config_userconfig: resolve(home, "user.npmrc"), npm_config_globalconfig: resolve(home, "global.npmrc"),
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1" });
  const environment = name => {
    const npmRoot = resolve(temporary, "npm", name);
    return { ...base, npm_config_cache: resolve(npmRoot, "cache"), npm_config_logs_dir: resolve(npmRoot, "logs") };
  };
  const version = spawnSync(process.execPath, [npmScript, "--version"], { cwd: root, env: environment("gate"), encoding: "utf8" });
  if (version.status !== 0 || !version.stdout?.trim()) {
    throw new Error("Cannot identify the npm used for certification: " + (version.error?.message ?? version.stderr?.trim()));
  }
  const toolchain = { node: process.version, nodeExecutable: process.execPath,
    npm: version.stdout.trim(), npmExecutable: npmScript, platform: process.platform,
    architecture: process.arch, osRelease: release() };
  async function probeHosts(required) {
    const hosts = {};
    if (required.has("chrome")) {
      const executable = findExecutable(["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium", "chromium-browser"], paths);
      hosts.chrome = executable ? { status: "available", executable } : { status: "unavailable", reason: "Chrome/Chromium executable not found" };
      if (executable) base.HSON_CHROME_BIN = executable;
    }
    if (required.has("vscode")) {
      const executable = findExecutable(["/Applications/Visual Studio Code.app/Contents/MacOS/Code",
        "/usr/share/code/code", "/opt/visual-studio-code/code"], paths);
      const sdk = executable && (process.platform === "darwin"
        ? resolve(dirname(executable), "../Resources/app/extensions/node_modules/typescript/lib")
        : resolve(dirname(executable), "resources/app/extensions/node_modules/typescript/lib"));
      hosts.vscode = executable ? { status: "available", executable, sdk }
        : { status: "unavailable", reason: "Installed VS Code executable not found" };
      if (executable) {
        base.HSON_VSCODE_EXECUTABLE = executable;
        base.HSON_VSCODE_TEST_ROOT = editorProfiles;
      }
    }
    if (required.has("loopback-listener")) {
      hosts["loopback-listener"] = await new Promise(done => {
        const listener = createServer();
        listener.once("error", error => done({ status: "unavailable", reason: error.message }));
        listener.listen(0, "127.0.0.1", () => listener.close(error => done(error
          ? { status: "unavailable", reason: error.message } : { status: "available", address: "127.0.0.1" })));
      });
    }
    return hosts;
  }
  return { toolchain, npmScript, environment, probeHosts };
}

export function installedToolVersions(root) {
  return Object.fromEntries(["typescript", "tsx", "esbuild"].flatMap(name => {
    try {
      const file = resolve(root, "node_modules", name, "package.json");
      const metadata = JSON.parse(readFileSync(file, "utf8"));
      if (typeof metadata?.version !== "string" || !metadata.version) throw new Error("Missing package version");
      return [[name, metadata.version]];
    } catch (error) {
      if (error.code === "ENOENT") return [];
      throw new Error("Cannot identify the installed " + name + " version: " + error.message, { cause: error });
    }
  }));
}

export function certificationCompletion(setup, gate, gateNames) {
  const required = [
    { ledger: setup.report, names: ["install-root", "install-editor"] },
    { ledger: gate.report, names: ["inventory-preflight", ...gateNames], positive: true },
  ];
  const issues = [];
  for (const { ledger, names, positive } of required) {
    const actual = positive ? ledger?.stages : ledger?.stages?.slice(1);
    if (JSON.stringify(actual?.map(row => row.name)) !== JSON.stringify(names)) {
      issues.push({ status: "missing", reason: "Required stage list does not match the executed ledger", expected: names });
    }
    for (const name of names) {
      const row = actual?.find(stage => stage.name === name);
      if (row?.status !== "passed") {
        let status = row?.status ?? "missing";
        if (row?.completion && row.completion.status !== "passed") status = row.completion.status;
        if (row?.failureKind === "checkout-integrity") status = row.failureKind;
        issues.push({ stage: name, status, reason: row?.error ?? row?.diagnosticStopReason ?? row?.completion?.reason,
          blockedBecause: row?.blockedBecause });
      } else if (!row.startedAt || !row.endedAt || row.cleanup?.status === "incomplete") {
        issues.push({ stage: name, status: "incomplete", reason: "No completed stage run" });
      }
      else if (positive && row.completion?.status !== "passed") {
        issues.push({ stage: name, status: row.completion?.status ?? "missing", reason: row.completion?.reason });
      }
    }
    if (ledger?.status !== "passed" || ledger.exitStatus !== 0 || !ledger.endedAt || ledger.observationIncomplete) {
      issues.push({ status: "incomplete", reason: "Stage ledger did not finish successfully" });
    }
  }
  return { status: issues.length ? "incomplete" : "passed", issues };
}
