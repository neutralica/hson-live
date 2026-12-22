import { spawnSync } from "node:child_process";
import { accessSync, constants, lstatSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { devNull, release } from "node:os";
import { VerificationError } from "./validation.mjs";
import { delimiter, dirname, isAbsolute, resolve } from "node:path";

const certificationGitEnvironment = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"))),
  GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1",
};

export function git(cwd, ...args) {
  const result = spawnSync("git", ["--no-replace-objects", ...args], {
    cwd, env: certificationGitEnvironment, encoding: "utf8", timeout: 30_000,
  });
  if (result.status !== 0) {
    const detail = result.error?.message ?? result.stderr?.trim();
    const error = new VerificationError("environment or invocation failure",
      `git ${args[0]} (${result.signal ?? "exit " + result.status})${detail ? ": " + detail : ""}`);
    error.status = result.status;
    throw error;
  }
  return result.stdout.trim();
}

export function identity(cwd, target, { recheck = false } = {}) {
  let commit;
  try { commit = git(cwd, "rev-parse", "--verify", "--quiet", "--end-of-options", target + "^{commit}"); }
  catch (error) {
    if (error.status !== 1) throw error;
    throw new VerificationError(recheck ? "candidate identity changed" : "environment or invocation failure",
      `Target ${target} ${recheck ? "no longer resolves" : "does not resolve"} to a commit`);
  }
  return { commit, tree: git(cwd, "rev-parse", commit + "^{tree}") };
}

export function prepareCommit(repository, commit, checkout) {
  const tree = git(repository, "rev-parse", commit + "^{tree}");
  git(repository, "-c", "init.templateDir=", "clone", "--shared", "--no-checkout", "--quiet", "--", repository, checkout);
  git(checkout, "update-ref", "--no-deref", "HEAD", commit);
  git(checkout, "read-tree", tree);
  if (/^(?:120000|160000) /m.test(git(checkout, "ls-files", "--stage"))) {
    throw Error("Certification requires a complete tracked tree without symlinks or submodules");
  }
  // The higher-precedence checkout attributes preserve the authored Git blobs,
  // including paths that archive would omit or normal checkout would convert.
  const attributesPath = resolve(checkout, ".git/info/attributes");
  const attributes = "* -text -filter -ident -working-tree-encoding\n";
  mkdirSync(resolve(checkout, ".git/info"), { recursive: true });
  writeFileSync(attributesPath, attributes);
  git(checkout, "checkout-index", "--all", "--force", "--index");
  const verify = () => {
    if (git(checkout, "rev-parse", "HEAD") !== commit ||
        git(checkout, "rev-parse", "--symbolic-full-name", "HEAD") !== "HEAD" ||
        git(checkout, "write-tree") !== tree) throw new VerificationError("candidate identity changed", "Certification checkout HEAD or index changed");
    if (!lstatSync(attributesPath, { throwIfNoEntry: false })?.isFile() ||
        readFileSync(attributesPath, "utf8") !== attributes) throw new VerificationError("candidate identity changed", "Certification checkout attributes changed");
    if (git(checkout, "ls-files", "-v", "-z").split("\0").some(entry => entry && !entry.startsWith("H "))) {
      throw new VerificationError("candidate identity changed", "Certification checkout index hides tracked paths");
    }
    try {
      git(checkout, "-c", "core.fileMode=true", "-c", "core.ignoreStat=false", "-c", "core.fsmonitor=false",
        "diff", "--quiet", "--no-ext-diff", "--no-textconv", commit, "--");
    } catch (error) {
      if (error.status !== 1) throw error;
      throw new VerificationError("candidate identity changed", "Tracked files in the certification checkout changed");
    }
  };
  verify();
  if (git(checkout, "ls-files", "--others", "-z")) throw Error("Certification checkout did not start empty");
  return { tree, verify };
}

function findExecutable(names, paths) {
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
  const ignored = new Set();
  for (const initial of [root, process.env.npm_config_local_prefix]) {
    for (let dir = initial; dir; dir = dirname(dir)) {
      ignored.add(resolve(dir, "node_modules/.bin"));
      if (dirname(dir) === dir) break;
    }
  }
  const paths = (process.env.PATH ?? "").split(delimiter).filter(path => isAbsolute(path) && !ignored.has(path));
  paths.unshift(dirname(process.execPath));
  const npm = findExecutable(["npm"], paths);
  if (!npm) throw Error("npm is unavailable on the certification host");
  const npmScript = realpathSync(npm);
  const environment = temporary ? Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    /^(?:LANG|LC_\w+|TZ|https?_proxy|all_proxy|no_proxy|SSL_CERT_FILE|SSL_CERT_DIR)$/i.test(name))) : { ...process.env };
  const chrome = findExecutable([
    ...(!temporary && process.env.HSON_CHROME_BIN ? [process.env.HSON_CHROME_BIN] : []),
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium", "google-chrome", "chromium",
  ], paths);
  if (chrome) environment.HSON_CHROME_BIN = chrome;
  if (temporary) {
    const home = resolve(temporary, "home"), scratch = resolve(temporary, "tmp");
    for (const path of [home, scratch]) mkdirSync(path, { mode: 0o700 });
    Object.assign(environment, { PATH: [...new Set(paths)].join(delimiter), HOME: home, TMPDIR: scratch,
      XDG_CACHE_HOME: resolve(home, ".cache"), XDG_CONFIG_HOME: resolve(home, ".config"),
      npm_config_cache: resolve(temporary, "npm-cache"), npm_config_userconfig: resolve(home, "user.npmrc"),
      npm_config_globalconfig: resolve(home, "global.npmrc"),
      GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_ATTR_NOSYSTEM: "1" });
  }
  delete environment.NODE_OPTIONS;
  delete environment.NODE_PATH;
  const version = spawnSync(process.execPath, [npmScript, "--version"], { cwd: root, env: environment, encoding: "utf8", timeout: 30_000 });
  if (version.status !== 0 || !version.stdout?.trim()) {
    throw Error("Cannot identify npm: " + (version.error?.message ?? version.stderr?.trim()));
  }
  return { environment, npmScript, toolchain: { node: process.version, nodeExecutable: process.execPath,
    npm: version.stdout.trim(), npmExecutable: npmScript, platform: process.platform, architecture: process.arch,
    osRelease: release(), git: git(root, "--version"), chrome } };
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
