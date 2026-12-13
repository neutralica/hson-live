import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { setTimeout as pause } from "node:timers/promises";

export function rendererEndpoint(log) {
  return log.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:[0-9]+\/devtools\/browser\/[0-9a-f-]+)(?:\r?\n|$)/)?.[1];
}

export function selectWorkbench(targets) {
  const matches = targets.filter(target =>
    target.type === "page" && target.url.startsWith("vscode-file://vscode-app/") && /\/workbench\.html(?:[?#].*)?$/.test(target.url));
  assert(matches.length <= 1, "Expected one workbench in the owned renderer");
  return matches[0];
}

export function assertWorkbenchTitle(title, nonce) {
  assert(typeof title === "string" && title.includes(nonce), "Renderer title did not identify the fixture workbench");
}

export function createRenderer({ logPath, nonce }) {
  let socket, connected, verified, stopped = false, serial = 0;
  const pending = new Map(), contexts = new Map(), attached = new Map();
  const deadline = () => Date.now() + 10000;
  function rejectPending(message) {
    for (const request of pending.values()) request.reject(Error(message));
    pending.clear();
  }

  async function send(method, params = {}, sessionId) {
    assert(!stopped && socket?.readyState === WebSocket.OPEN, "Owned renderer closed");
    const id = ++serial;
    const answer = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    const timer = setTimeout(() => pending.get(id)?.reject(Error("Renderer timed out: " + method)), 4500);
    try {
      socket.send(JSON.stringify({ id, method, params, sessionId }));
      return await answer;
    } finally {
      clearTimeout(timer);
      pending.delete(id);
    }
  }

  async function connect() {
    const end = deadline();
    while (!stopped && Date.now() < end) {
      const log = await readFile(logPath, "utf8").catch(error => {
        if (error.code !== "ENOENT") throw error;
        return "";
      });
      const endpoint = rendererEndpoint(log);
      if (endpoint) {
        socket = new WebSocket(endpoint);
        socket.addEventListener("message", event => {
          const reply = JSON.parse(event.data);
          const ids = contexts.get(reply.sessionId);
          if (reply.method === "Runtime.executionContextCreated" && reply.params.context.auxData?.isDefault) ids?.add(reply.params.context.id);
          if (reply.method === "Runtime.executionContextsCleared") ids?.clear();
          if (reply.method === "Runtime.executionContextDestroyed") ids?.delete(reply.params.executionContextId);
          const request = pending.get(reply.id);
          if (reply.error) request?.reject(Error(reply.error.message));
          else request?.resolve(reply.result);
        });
        socket.addEventListener("close", () => rejectPending("Owned renderer closed"));
        try { await once(socket, "open", { signal: AbortSignal.timeout(4000) }); }
        catch (error) { socket.close(); throw error; }
        return;
      }
      await pause(40);
    }
    throw Error("The launched workbench did not announce a loopback renderer endpoint");
  }

  async function evaluate(expression, sessionId, contextId) {
    const result = await send("Runtime.evaluate", { expression, contextId, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }

  async function workbench() {
    connected ??= connect();
    await connected;
    const end = deadline();
    while (!stopped && Date.now() < end) {
      const { targetInfos } = await send("Target.getTargets");
      const target = selectWorkbench(targetInfos);
      if (target) {
        if (verified && target.targetId !== verified.targetId) throw Error("The owned workbench target changed");
        const sessionId = await attach(target.targetId);
        const title = await evaluate("document.title", sessionId);
        if (verified || (typeof title === "string" && title.includes(nonce))) {
          assertWorkbenchTitle(title, nonce);
          verified = { sessionId, targetId: target.targetId };
          return sessionId;
        }
      }
      await pause(45);
    }
    throw Error("Could not verify the fixture workbench title and target");
  }

  function attach(targetId) {
    if (!attached.has(targetId)) {
      attached.set(targetId, (async () => {
        const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
        contexts.set(sessionId, new Set());
        await send("Runtime.enable", {}, sessionId);
        return sessionId;
      })());
    }
    return attached.get(targetId);
  }

  async function panel() {
    const main = await workbench();
    const { targetInfos } = await send("Target.getTargets");
    const valid = new Set([main]);
    for (const target of targetInfos.filter(target => target.type === "iframe" && target.url.startsWith("vscode-webview://"))) {
      valid.add(await attach(target.targetId));
    }
    const matches = [];
    for (const sessionId of valid) for (const contextId of contexts.get(sessionId) ?? []) {
      try {
        if (await evaluate("!!document.getElementById('roles') && !!document.getElementById('open-scratchpad') && !!document.querySelector('.hex')", sessionId, contextId)) {
          matches.push({ sessionId, contextId });
        }
      } catch { /* A webview can have navigated between context discovery and inspection. */ }
    }
    assert(matches.length <= 1, "Appearance controls were ambiguous inside the owned workbench");
    return matches[0];
  }

  async function input(method, params, sessionId) {
    assert(["Input.dispatchKeyEvent", "Input.insertText", "Page.captureScreenshot"].includes(method), "Unknown renderer operation");
    const owner = await workbench();
    if (sessionId !== owner) {
      const current = await panel();
      assert.equal(current?.sessionId, sessionId, "Input target is not the owned Appearance webview");
    }
    if (method === "Input.dispatchKeyEvent" && (params.modifiers & 6)) {
      const history = params.code === "KeyZ" && [4, 12].includes(params.modifiers);
      const suggest = params.code === "Space" && params.modifiers === 2;
      assert(history || suggest, "Renderer modifier chord is outside the verified editor operations");
    }
    return send(method, params, sessionId);
  }

  return {
    workbench, panel, evaluate, input,
    close() {
      stopped = true;
      rejectPending("Owned renderer stopped");
      socket?.close();
    },
  };
}
