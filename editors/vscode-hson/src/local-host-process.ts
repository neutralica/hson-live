import { execFile, type ChildProcess } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";

const ownedChildren = new WeakSet<ChildProcess>();

export function own_local_process(child: ChildProcess): ChildProcess {
  ownedChildren.add(child);
  return child;
}

// Only children launched detached by Local App own a POSIX group. An injected
// launcher and a failed spawn confer no authority to signal a negative PID.
export function local_process(child: ChildProcess) {
  const pid = child.pid;
  let group = process.platform !== "win32" && ownedChildren.has(child) && pid !== undefined ? -pid : undefined;
  let exited = false;
  let inspectionError: unknown;
  const exit = new Promise<{ code: number | null; signal: NodeJS.Signals | null; error?: Error }>(resolve => {
    const finish = (code: number | null, signal: NodeJS.Signals | null, error?: Error): void => {
      if (exited) return;
      exited = true;
      child.off("exit", finish);
      child.off("close", finish);
      resolve({ code, signal, error });
    };
    child.once("exit", finish);
    child.once("close", finish);
    child.on("error", error => { if (pid === undefined && ownedChildren.has(child)) finish(null, null, error); });
  });

  function remaining(signal: NodeJS.Signals | 0 = 0): boolean {
    if (group === undefined) return !exited;
    try {
      process.kill(group, signal);
      return true;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ESRCH") throw error;
      // Once empty, this group identifier must never be signaled again.
      group = undefined;
      return !exited;
    }
  }

  async function wait(ms: number, pending: () => boolean): Promise<void> {
    const until = performance.now() + ms;
    while (pending() && performance.now() < until) await pause(Math.min(20, until - performance.now()));
  }

  function inspect(): boolean {
    try {
      return remaining();
    } catch (error) {
      // Darwin can report EPERM while an exited member is still being reaped.
      if (process.platform !== "darwin" || !exited || (error as NodeJS.ErrnoException).code !== "EPERM") throw error;
      inspectionError ??= error;
      return true;
    }
  }

  async function confirm_absence(ms: number): Promise<void> {
    // After a denied probe, only observe. ESRCH is required to release custody.
    await wait(Math.min(ms, 250), inspect);
    if (inspect()) throw inspectionError;
  }

  let task: Promise<boolean> | undefined;
  return {
    managed: ownedChildren.has(child),
    exit,
    terminate(grace: number, forceDeadline: number, forced?: () => void, drain = 0): Promise<boolean> {
      return task ??= (async () => {
        if (!exited && grace > 0) {
          await new Promise<void>(resolve => {
            const timer = setTimeout(resolve, grace);
            void exit.then(() => { clearTimeout(timer); resolve(); });
          });
        }
        if (exited && drain > 0) await wait(drain, inspect);
        if (!inspect()) return false;
        if (inspectionError !== undefined) {
          await confirm_absence(forceDeadline);
          return false;
        }
        if (group !== undefined) {
          remaining("SIGTERM");
          await wait(250, inspect);
        }
        if (!inspect()) return true;
        if (inspectionError !== undefined) {
          await confirm_absence(forceDeadline);
          return true;
        }
        forced?.();
        if (group !== undefined) remaining("SIGKILL");
        else if (!exited && process.platform === "win32" && ownedChildren.has(child) && pid !== undefined) {
          await new Promise<void>(resolve => {
            execFile("taskkill", ["/pid", String(pid), "/t", "/f"], { timeout: forceDeadline, windowsHide: true }, error => {
              if (error && !exited) child.kill("SIGKILL");
              resolve();
            });
          });
        } else if (!exited) child.kill("SIGKILL");
        await wait(forceDeadline, inspect);
        if (inspectionError !== undefined) await confirm_absence(forceDeadline);
        if (inspect()) throw new Error("Local App process cleanup incomplete after forced termination.");
        return true;
      })().catch(error => { task = undefined; throw error; });
    },
  };
}
