import { spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { createConnection, createServer } from "node:net";
import { devNull, release } from "node:os";
import { delimiter, dirname, isAbsolute, resolve } from "node:path";

export const certificationGitEnvironment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))),
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1",
};

export function findExecutable(names, paths) {
  for (const name of names) {
    for (const file of isAbsolute(name) ? [name] : paths.map(path => resolve(path, name))) {
      try {
        accessSync(file, constants.X_OK);
        if (statSync(file).isFile()) return file;
      }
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
  const home = temporary && resolve(temporary, "home");
  const temp = temporary && resolve(temporary, "tmp");
  // The full checkout owner selects a short /tmp parent on macOS so the
  // nested editor profiles stay within the native Unix socket path limit.
  const editorProfiles = temporary && resolve(temporary, "vscode");
  if (temporary) for (const path of [home, temp, editorProfiles]) mkdirSync(path, { recursive: true, mode: 0o700 });
  const base = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:LANG|LC_\w+|TZ|https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(name)));
  if (temporary) Object.assign(base, { PATH: [...new Set(paths)].join(delimiter), HOME: home, TMPDIR: temp,
    XDG_CACHE_HOME: resolve(home, ".cache"), XDG_CONFIG_HOME: resolve(home, ".config"),
    NODE_PATH: "", npm_config_userconfig: resolve(home, "user.npmrc"), npm_config_globalconfig: resolve(home, "global.npmrc"),
    GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1" });
  const hostEnvironment = {};
  const environment = name => {
    if (!temporary) return { ...process.env, ...hostEnvironment };
    const npmRoot = resolve(temporary, "npm", name);
    return { ...base, ...hostEnvironment, npm_config_cache: resolve(npmRoot, "cache"), npm_config_logs_dir: resolve(npmRoot, "logs") };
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
      const executable = findExecutable([...(temporary || !process.env.HSON_CHROME_BIN ? [] : [process.env.HSON_CHROME_BIN]), "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium", "chromium-browser"], paths);
      hosts.chrome = executable ? { status: "available", executable } : { status: "unavailable", reason: "Chrome/Chromium executable not found" };
      if (executable) hostEnvironment.HSON_CHROME_BIN = executable;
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
        hostEnvironment.HSON_VSCODE_EXECUTABLE = executable;
        hostEnvironment.HSON_VSCODE_TEST_ROOT = editorProfiles;
      }
    }
    if (required.has("loopback-listener")) {
      hosts["loopback-listener"] = await new Promise(done => {
        const address = "127.0.0.1";
        const witness = "hson validation";
        const listener = createServer(socket => socket.end(witness));
        listener.once("error", error => done({ status: "unavailable", reason: error.message }));
        listener.listen(0, address, () => {
          const client = createConnection(listener.address().port, address);
          let reply = "", reason;
          client.setEncoding("utf8").on("data", chunk => { reply += chunk; });
          client.setTimeout(3000, () => client.destroy(Error("Loopback transaction timed out")));
          client.once("error", error => { reason = error.message; });
          client.once("close", () => listener.close(error => done(!reason && !error && reply === witness
            ? { status: "available", address }
            : { status: "unavailable", reason: reason ?? error?.message ?? "Loopback transaction did not complete" })));
        });
      });
    }
    return hosts;
  }
  return { toolchain, npmScript, environment, hostEnvironment, probeHosts };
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
