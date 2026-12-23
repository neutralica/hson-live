import { spawn } from "node:child_process";

const pause = ms => new Promise(done => setTimeout(done, ms));

// A stage owns its POSIX process group. Verify that group is gone before another
// stage inherits the workspace, including after a naturally successful exit.
export async function runChild(command, args, { cwd, env, log, native, timeout, supervise, onSpawn, exitDrainMs = 0 }) {
  const child = spawn(command, args, {
    cwd, env, detached: true,
    stdio: ["ignore", log, log, ...(native ? ["ipc"] : [])],
  });
  const messages = [];
  child.on("message", message => messages.push(message));
  let launchError, timedOut, cleanupError, escalation;
  child.once("spawn", () => {
    try { onSpawn?.(child.pid); }
    catch (error) { launchError = error.message; stop(); }
  });
  let groupGone = false, exited = false, inspectionError;
  const signal = name => {
    if (!child.pid || groupGone || inspectionError) return;
    if (exited && (!groupExists() || inspectionError)) return;
    try { process.kill(-child.pid, name); }
    catch (error) {
      if (error.code === "ESRCH") groupGone = true;
      else cleanupError ??= error.message;
    }
  };
  const stop = () => {
    if (escalation || !child.pid) return;
    signal("SIGTERM");
    escalation = (async () => {
      for (let i = 0; i < 100 && groupExists(); i++) await pause(10);
      if (groupExists()) signal("SIGKILL");
    })();
  };
  const groupExists = () => {
    if (!child.pid || groupGone) return false;
    try { process.kill(-child.pid, 0); return true; }
    catch (error) {
      if (error.code === "ESRCH") { groupGone = true; return false; }
      if (error.code === "EPERM" && exited && process.platform === "darwin") {
        // A denied post-exit probe can be transient during reaping. Keep
        // observing for ESRCH and never signal a group after such a denial.
        inspectionError ??= error.message;
      } else if (error.code !== "EPERM") cleanupError ??= error.message;
      return true;
    }
  };
  const deadline = timeout && setTimeout(() => { timedOut = true; stop(); }, timeout);
  let leftover = false;
  let exitDrain;
  const closed = new Promise(done => {
    child.once("error", error => { launchError = error.message; stop(); });
    child.once("exit", (code, signalName) => {
      exited = true;
      if (code === 0 && signalName === null && !escalation && exitDrainMs > 0) {
        exitDrain = (async () => {
          const until = Date.now() + exitDrainMs;
          while (!escalation && groupExists() && Date.now() < until) await pause(10);
          leftover = groupExists() && !inspectionError;
          if (leftover) stop();
        })();
      } else {
        leftover = groupExists() && !inspectionError;
        if (code !== 0 || signalName || leftover) stop();
      }
    });
    child.once("close", (code, signalName) => done({ code, signal: signalName }));
  });
  supervise(stop);
  try {
    const result = await closed;
    await exitDrain;
    clearTimeout(deadline);
    if (escalation) await escalation;
    for (let i = 0; i < 100 && groupExists(); i++) await pause(10);
    if (groupExists()) cleanupError ??= inspectionError
      ? "Owned process-group absence unverified after inspection was denied: " + inspectionError
      : "Owned process group remains after SIGKILL";
    return { ...result, processId: child.pid, launchError, timedOut, leftover, cleanupError, messages };
  } finally {
    clearTimeout(deadline);
    supervise(null);
  }
}
