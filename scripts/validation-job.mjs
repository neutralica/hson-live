import { spawn } from "node:child_process";
import { statSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

const pause = ms => new Promise(done => setTimeout(done, ms));

// A stage owns its POSIX process group. Verify that group is gone before another
// stage inherits the workspace, including after a naturally successful exit.
export async function runChild(command, args, { cwd, env, log, native, timeout, supervise }) {
  const child = spawn(command, args, {
    cwd, env, detached: true,
    stdio: ["ignore", log, log, ...(native ? ["ipc"] : [])],
  });
  const messages = [];
  child.on("message", message => messages.push(message));
  let launchError, timedOut, cleanupError, escalation;
  const signal = name => {
    if (!child.pid) return;
    try { process.kill(-child.pid, name); }
    catch (error) { if (error.code !== "ESRCH") cleanupError ??= error.message; }
  };
  const stop = () => {
    if (escalation || !child.pid) return;
    signal("SIGTERM");
    escalation = pause(1000).then(() => signal("SIGKILL"));
  };
  const groupExists = () => {
    if (!child.pid) return false;
    try { process.kill(-child.pid, 0); return true; }
    catch (error) {
      if (error.code === "ESRCH") return false;
      if (error.code !== "EPERM") cleanupError ??= error.message;
      return true;
    }
  };
  const deadline = timeout && setTimeout(() => { timedOut = true; stop(); }, timeout);
  let leftover = false;
  const closed = new Promise(done => {
    child.once("error", error => { launchError = error.message; stop(); });
    child.once("exit", (code, signalName) => {
      leftover = groupExists();
      if (code !== 0 || signalName || leftover) stop();
    });
    child.once("close", (code, signalName) => done({ code, signal: signalName }));
  });
  supervise(stop);
  try {
    const result = await closed;
    clearTimeout(deadline);
    if (escalation) await escalation;
    for (let i = 0; i < 100 && groupExists(); i++) await pause(10);
    if (groupExists()) cleanupError ??= "Owned process group remains after SIGKILL";
    return { ...result, processId: child.pid, launchError, timedOut, leftover, cleanupError, messages };
  } finally {
    clearTimeout(deadline);
    supervise(null);
  }
}

const archive = path => /\.(?:tgz|vsix)$/.test(path);

export function archiveInputs(needs) {
  return needs.flatMap(need => (need.artifacts ?? []).filter(receipt => archive(receipt.path)));
}

function outputReceipts(root, outputs) {
  return outputs.map(path => {
    const file = resolve(root, path);
    const stat = statSync(file, { throwIfNoEntry: false });
    if (!stat?.isFile() || !stat.size) throw Error("Missing prepared output: " + path);
    return { path, bytes: stat.size, ...(archive(path) ? {
      sha256: createHash("sha256").update(readFileSync(file)).digest("hex"),
    } : {}) };
  });
}

export function outputsPassed(outputs, artifacts = []) {
  return Array.isArray(artifacts) && artifacts.length === outputs.length && outputs.every((path, index) => {
    const receipt = artifacts[index];
    return receipt?.path === path && Number.isSafeInteger(receipt.bytes) && receipt.bytes > 0 &&
      (!archive(path) || (typeof receipt.sha256 === "string" && /^[a-f0-9]{64}$/.test(receipt.sha256)));
  });
}

export function nativePassed(receipt) {
  return receipt?.status === "passed" && Number.isSafeInteger(receipt.files) &&
    receipt.files > 0 && receipt.files === receipt.passed;
}

export function phasePassed({ name, native, files, outputs = [] }, step) {
  return step?.name === name && step.status === "passed" && step.exitCode === 0 && step.signal === null &&
    (!native || (nativePassed(step.completion) && step.completion.files === files)) &&
    outputsPassed(outputs, step.artifacts);
}

export function validationJob({ root, environment, log = "inherit", print = console.log, assertSource = () => {},
  evidence }) {
  if (process.platform === "win32") throw Error("Validation requires POSIX process-group supervision");
  const steps = [];
  let interrupted, active, compromised;
  const handlers = ["SIGINT", "SIGTERM"].map(signal => {
    const listen = () => { interrupted ??= signal; active?.(); };
    process.on(signal, listen);
    return [signal, listen];
  });
  const outcome = (name, status, reason) => {
    const result = { name, status, ...(reason && { reason }) };
    steps.push(result);
    print(name + " " + status + (reason ? " (" + reason + ")" : ""));
    return result;
  };
  return {
    steps,
    get interrupted() { return interrupted; },
    get compromised() { return compromised; },
    get exitCode() {
      return interrupted === "SIGINT" ? 130 : interrupted ? 143
        : Number(!steps.length || steps.some(step => step.status !== "passed"));
    },
    close() {
      for (const [signal, listen] of handlers) process.removeListener(signal, listen);
    },
    async run(name, command, args, { needs = [], outputs = [], native = false, timeout, env = {}, retain, gitInputs } = {}) {
      if (interrupted) return outcome(name, "interrupted", interrupted);
      if (compromised) return outcome(name, "blocked", compromised);
      const unavailable = needs.find(need => need.status === "unavailable");
      const blocked = needs.filter(need => need.status !== "passed" && need.status !== "unavailable");
      if (blocked.length) return outcome(name, "blocked", blocked.map(need => need.name).join(", "));
      if (unavailable) return outcome(name, "unavailable", unavailable.reason);
      const archives = archiveInputs(needs);
      if (archives.length) {
        try {
          if (!isDeepStrictEqual(outputReceipts(root, archives.map(receipt => receipt.path)), archives)) {
            return outcome(name, "blocked", "Prepared archive changed");
          }
        } catch (error) {
          return outcome(name, "blocked", error.message);
        }
      }
      const started = Date.now();
      const childEnv = { ...environment(name), ...env, PWD: root, INIT_CWD: root };
      const { inputs, retained } = retain && !outputs.length && !Object.keys(env).length
        ? evidence?.({ name, command, args, retain, gitInputs, archives, env: childEnv }) ?? {}
        : {};
      if (retained) {
        try { assertSource(); }
        catch (error) { return outcome(name, "failed", compromised = "Source verification failed: " + error.message); }
        steps.push(retained);
        print(name + " retained from " + retained.retainedFrom);
        return retained;
      }
      print("\n" + name + " " + JSON.stringify([command, ...args]));
      let status = "failed", reason, result, artifacts, completion;
      try {
        result = await runChild(command, args, {
          cwd: root, env: childEnv, log, native, timeout,
          supervise(stop) { active = stop; if (interrupted) active?.(); },
        });
        const { code, signal, launchError, timedOut, leftover, cleanupError, messages } = result;
        if (cleanupError) compromised = "Incomplete owned process cleanup: " + cleanupError;
        if (interrupted) { status = "interrupted"; reason = interrupted; }
        else if (cleanupError || launchError || timedOut || leftover) {
          reason = cleanupError ?? launchError ?? (timedOut ? "Command timed out" : "Command left owned descendants running");
          status = "incomplete";
        } else if (code !== 0 || signal) {
          completion = messages.length === 1 ? messages[0] : undefined;
          status = ["incomplete", "skipped"].includes(completion?.status) ? completion.status : "failed";
          reason = signal ? "Signal " + signal : "Exit " + code;
        } else if (native && (messages.length !== 1 || !nativePassed(messages[0]))) {
          status = "incomplete";
          reason = "Missing or invalid positive native file result";
        } else {
          completion = native ? messages[0] : undefined;
          if (outputs.length) artifacts = outputReceipts(root, outputs);
          status = "passed";
        }
      } catch (error) { reason = error.message; }
      try { assertSource(); }
      catch (error) { status = "failed"; reason = compromised = "Source verification failed: " + error.message; }
      return Object.assign(outcome(name, status, reason), {
        wallMs: Date.now() - started, exitCode: result?.code, signal: result?.signal,
        execution: "executed", processId: result?.processId, completion, artifacts,
        ...(inputs && { inputs }), ...(archives.length && { archives }),
      });
    },
  };
}
