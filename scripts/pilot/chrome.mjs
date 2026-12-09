import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { WebSocket } from "ws";
import { chromeIsolationArgs } from "../validation-host-flags.mjs";

export const chromeBinary = process.env.HSON_CHROME_BIN ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";

export async function withChrome(exercise) {
  const profile = await mkdtemp(join(tmpdir(), "hson-m07-chrome-"));
  const browser = spawn(chromeBinary, ["--headless=new", ...chromeIsolationArgs, "--disable-gpu",
    "--no-first-run", "--no-default-browser-check", "--remote-debugging-port=0",
    "--remote-debugging-address=127.0.0.1", `--user-data-dir=${profile}`, "about:blank"]);
  const closed = once(browser, "close");
  void closed.catch(() => {});
  let socket, stderr = "", sequence = 0;
  const tasks = new Map(), events = new Map();
  browser.stderr.on("data", data => { stderr = (stderr + data).slice(-12_000); });
  try {
    await once(browser, "spawn");
    console.log("Chrome main pid", browser.pid);
    let port;
    for (let i = 0; i < 150 && browser.exitCode === null; i++) {
      try { port = Number((await readFile(join(profile, "DevToolsActivePort"), "utf8")).split("\n")[0]); }
      catch (error) { if (error.code !== "ENOENT") throw error; }
      if (port) break;
      await delay(50);
    }
    assert.ok(port, "headless Chrome did not publish its DevTools port\n" + stderr);
    const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(4000) })).json();
    socket = new WebSocket(targets.find(target => target.type === "page").webSocketDebuggerUrl);
    await once(socket, "open");
    socket.on("error", error => { for (const task of tasks.values()) task.reject(error); });
    socket.on("message", data => {
      const message = JSON.parse(String(data));
      if (message.method) events.get(message.method)?.push(message.params);
      const task = tasks.get(message.id);
      if (task) {
        if (message.error) task.reject(Error(message.error.message));
        else task.resolve(message.result);
      }
    });
    const command = async (method, params = {}) => {
      const id = ++sequence;
      const result = new Promise((resolve, reject) => tasks.set(id, { resolve, reject }));
      const timeout = setTimeout(() => tasks.get(id)?.reject(Error("Chrome timed out: " + method)), 10_000);
      try {
        socket.send(JSON.stringify({ id, method, params }));
        return await result;
      } finally { clearTimeout(timeout); tasks.delete(id); }
    };
    const evaluate = async expression => {
      const result = await command("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      assert.equal(result.exceptionDetails, undefined, JSON.stringify(result.exceptionDetails));
      return result.result.value;
    };
    const until = async (expression, label) => {
      for (let i = 0; i < 150; i++) {
        if (await evaluate(expression)) return;
        await delay(40);
      }
      assert.fail(label);
    };
    const version = await command("Browser.getVersion");
    assert.match(version.userAgent, /HeadlessChrome/);
    await exercise({ command, evaluate, until, events });
    assert.equal(browser.exitCode, null, "Chrome exited before positive completion");
    assert.equal(browser.signalCode, null, "Chrome was interrupted before positive completion");
    return { pid: browser.pid, version: version.product };
  } finally {
    socket?.terminate();
    if (browser.exitCode === null && browser.signalCode === null) browser.kill("SIGTERM");
    await closed.catch(() => {});
    await rm(profile, { recursive: true, force: true, maxRetries: 4, retryDelay: 100 });
  }
}
