import { spawn } from "node:child_process";

const pause = ms => new Promise(done => setTimeout(done, ms));

// A stage owns its POSIX process group. Verify that group is gone before another
// stage inherits the workspace, including after a naturally successful exit.
export async function runChild(command, args, { cwd, env, log, native, timeout, supervise, onSpawn }) {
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
