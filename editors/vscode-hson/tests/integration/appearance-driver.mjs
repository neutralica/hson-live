import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const pause = () => new Promise(resolve => setTimeout(resolve, 100));

// Preserve native renderer input. Reacquire the workbench only when it is
// unfocused, instead of asking the platform to activate it for every key.
export async function focusWorkbench(send, evaluate, sessionId) {
  if (await evaluate("document.hasFocus()", sessionId) !== true) {
    await send("Page.bringToFront", {}, sessionId);
  }
}
// Drive and inspect the rendered panel in the isolated test process only.
// The workbench is not patched and no internal editor/theme services are used.
export function monitor_appearance_ui(workspace, port) {
  let stopped = false, socket, sequence = 0;
  const pending = new Map(), contexts = new Map(), sessions = new Map();
  async function connect() {
    const version = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();
    socket = new WebSocket(version.webSocketDebuggerUrl);
    socket.addEventListener("message", event => {
      const reply = JSON.parse(event.data);
      if (reply.method === "Runtime.executionContextCreated") {
        const entries = contexts.get(reply.sessionId) ?? [];
        entries.push(reply.params.context.id); contexts.set(reply.sessionId, entries);
      }
      if (reply.method === "Runtime.executionContextsCleared") contexts.delete(reply.sessionId);
      const handler = pending.get(reply.id);
      if (handler) { pending.delete(reply.id); reply.error ? handler.reject(new Error(reply.error.message)) : handler.resolve(reply.result); }
    });
    socket.addEventListener("close", () => { for (const handler of pending.values()) handler.reject(new Error("Renderer closed")); pending.clear(); });
    await new Promise((accept, reject) => { socket.addEventListener("open", accept, { once: true }); socket.addEventListener("error", reject, { once: true }); });
  }
  async function send(method, params = {}, sessionId) {
    const id = ++sequence;
    const response = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
    socket.send(JSON.stringify({ id, method, params, sessionId }));
    return response;
  }
  async function targets() {
    if (!socket) await connect();
    const { targetInfos } = await send("Target.getTargets");
    for (const target of targetInfos.filter(target => ["page", "iframe"].includes(target.type))) {
      if (sessions.has(target.targetId)) continue;
      const { sessionId } = await send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
      sessions.set(target.targetId, { sessionId, url: target.url });
      await send("Runtime.enable", {}, sessionId);
    }
  }
  async function evaluate(expression, sessionId, contextId) {
    const result = await send("Runtime.evaluate", { expression, contextId, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description ?? result.exceptionDetails.text);
    return result.result.value;
  }
  async function workbench() {
    await targets();
    const target = [...sessions.values()].find(target => target.url.includes("workbench"));
    if (!target) throw new Error("Workbench unavailable");
    return target.sessionId;
  }
  async function panel() {
    await targets();
    for (const [sessionId, ids] of contexts) for (const contextId of ids) {
      try {
        if (await evaluate("!!document.getElementById('roles') && !!document.getElementById('open-scratchpad') && !!document.querySelector('.hex')", sessionId, contextId)) return { sessionId, contextId };
      } catch {}
    }
    throw new Error("Appearance controls unavailable");
  }
  async function perform(request) {
    if (request.action === "workbench-alerts") {
      return evaluate(`[...document.querySelectorAll('.notification-list-item-message, .monaco-dialog-box')].map(item => item.textContent)`, await workbench());
    }
    if (request.action === "selected-suggestion") {
      return evaluate(`(() => {
        const id = document.activeElement?.getAttribute('aria-activedescendant');
        const option = id && document.getElementById(id);
        if (!option?.closest('[role="listbox"][aria-label="Suggest"]') || !option.getClientRects().length) return null;
        return { id, label: option.getAttribute('aria-label')?.split(', ')[0] };
      })()`, await workbench());
    }
    if (request.action === "dialog-choice") {
      const sessionId = await workbench();
      await focusWorkbench(send, evaluate, sessionId);
      const chosen = await evaluate(`(() => {
        const buttons = [...document.querySelectorAll('.monaco-dialog-box a, .monaco-dialog-box button')];
        const labels = buttons.map(item => item.textContent.replaceAll('&', '').trim());
        const button = buttons[labels.indexOf(${JSON.stringify(request.label)})];
        if (!button) return labels;
        button.focus();
        return document.activeElement === button;
      })()`, sessionId);
      if (chosen !== true) throw new Error("Dialog choice unavailable: " + request.label + " " + JSON.stringify(chosen));
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, sessionId);
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, sessionId);
      return {};
    }
    if (request.action === "export-path") {
      const sessionId = await workbench();
      const initial = await evaluate(`(() => {
        const input = [...document.querySelectorAll('.quick-input-widget input')].find(item =>
          item.getClientRects().length > 0 && item.value.endsWith('/hson-appearance-original.json'));
        if (!input) return [...document.querySelectorAll('input:focus, .quick-input-widget input')].map(item =>
          [item.getAttribute('aria-label'), item.value, item.getClientRects().length]);
        input.focus();
        const value = input.value;
        input.select();
        return value;
      })()`, sessionId);
      if (typeof initial !== "string") throw new Error("Save As input is unavailable: " + JSON.stringify(initial));
      await send("Input.insertText", { text: request.path }, sessionId);
      await pause();
      await send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, sessionId);
      await send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 }, sessionId);
      return { initial };
    }
    if (request.action === "editor-key") {
      const sessionId = await workbench();
      await focusWorkbench(send, evaluate, sessionId);
      const focused = await evaluate(`(() => {
        const editor = [...document.querySelectorAll('.monaco-editor')].find(node =>
          node.getBoundingClientRect().width > 100 && node.querySelector('.view-lines'));
        const input = editor?.querySelector('textarea.inputarea, .native-edit-context');
        input?.focus();
        return !!input && (document.activeElement === input || input.contains(document.activeElement));
      })()`, sessionId);
      if (!focused) throw new Error("Editor input is unavailable");
      const { key, code, text, modifiers, windowsVirtualKeyCode } = request;
      if (code === undefined) await send("Input.insertText", { text }, sessionId);
      else {
        await send("Input.dispatchKeyEvent", { type: "keyDown", key, code, text, modifiers, windowsVirtualKeyCode }, sessionId);
        await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode }, sessionId);
      }
      return {};
    }
    if (["layout", "screenshot", "focus-editor", "text-style"].includes(request.action)) {
      const sessionId = await workbench();
      if(request.action === 'text-style') return evaluate(`(() => {
        const span=[...document.querySelectorAll('.view-line span')].find(span=>span.childNodes.length===1&&span.firstChild.nodeType===Node.TEXT_NODE&&span.textContent.replaceAll(String.fromCharCode(160),' ').includes(${JSON.stringify(request.needle)}));
        if(!span)throw new Error('Text span unavailable');const style=getComputedStyle(span);
        return {color:style.color,fontStyle:style.fontStyle,fontWeight:style.fontWeight,textDecoration:style.textDecorationLine};
      })()`,sessionId);
      if (request.action === "focus-editor") {
        await focusWorkbench(send, evaluate, sessionId);
        return evaluate(`(() => {
          const editor = [...document.querySelectorAll('.monaco-editor')].find(editor => editor.getBoundingClientRect().width > 100 && editor.querySelector('.view-lines'));
          const input = editor.querySelector('textarea.inputarea, .native-edit-context');
          input.focus(); return {active: document.activeElement.className, focused: document.hasFocus()};
        })()`, sessionId);
      }
      if (request.action === "screenshot") {
        const { data } = await send("Page.captureScreenshot", { format: "png" }, sessionId);
        await writeFile(join(workspace, request.name + ".png"), Buffer.from(data, "base64"));
        return { screenshot: request.name + ".png" };
      }
      return evaluate(`JSON.stringify([...document.querySelectorAll('.editor-group-container')].map(group => {
        const rect = group.getBoundingClientRect();
        return {x: rect.x, y: rect.y, width: rect.width, height: rect.height,
          controls: group.textContent.includes('Hson Appearance'), native: !!group.querySelector('.monaco-editor .view-lines')};
      }))`, sessionId).then(JSON.parse);
    }
    if(request.action==='native-pick'||request.action==='cancel-name') {
      const sessionId=await workbench();
      const ready=await evaluate(`document.activeElement?.tagName==='INPUT' && !!document.activeElement.closest('.quick-input-widget')`,sessionId);
      if(!ready)throw new Error('Quick pick not ready');
      if(request.action==='cancel-name'){
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27},sessionId);return {};
      }
      await send('Input.insertText',{text:request.label},sessionId);await pause();
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);return {};
    }
    if (request.action === 'native-save-as') {
      const sessionId = await workbench();
      const ready = await evaluate(`(() => {const input=document.querySelector('input[aria-label="Folder path - Save As"]');if(!input || !input.value.includes('Hson '))return false;input.focus();input.select();return true;})()`,sessionId);
      if (!ready) throw new Error('Native Save As is not ready');
      await send('Input.insertText',{text:request.path},sessionId);
      await pause();
      const value=await evaluate('document.activeElement.value',sessionId);
      if(value!==request.path)throw new Error('Save As destination differs');
      await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
      await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13},sessionId);
      return {};
    }
    const { sessionId, contextId } = await panel();
    if (request.action === 'type-field') {
      await focusWorkbench(send, evaluate, await workbench());
      await evaluate(`(() => { const node = document.getElementById(${JSON.stringify(request.control)}); node.scrollIntoView({block:'nearest'}); node.focus(); node.select(); })()`,sessionId,contextId);
      await send('Input.insertText', {text:request.value}, sessionId);
      if(!request.keepFocus) {
        await send('Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
        await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
      }
      return {};
    }
    if (request.action === 'type') {
      await focusWorkbench(send, evaluate, await workbench());
      const activeControl = await evaluate('document.activeElement.id', sessionId, contextId);
      if (activeControl !== request.control) throw new Error('Cannot type into unfocused ' + request.control);
      await send('Input.insertText', {text:request.text}, sessionId);
      return {activeControl};
    }
    if (request.action === 'key') {
      await send('Input.dispatchKeyEvent', {type:'keyDown', key:request.key, code:request.key, windowsVirtualKeyCode:({Escape:27,Enter:13,Tab:9,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40})[request.key]}, sessionId);
      await send('Input.dispatchKeyEvent', {type:'keyUp', key:request.key, code:request.key, windowsVirtualKeyCode:({Escape:27,Enter:13,Tab:9,ArrowLeft:37,ArrowUp:38,ArrowRight:39,ArrowDown:40})[request.key]}, sessionId);
      return {};
    }
    if (request.action === 'key-activate' || request.action === 'shortcut') {
      const target = await workbench();
      await focusWorkbench(send, evaluate, target);
      const focused = await evaluate(`(() => {
        const node = document.getElementById(${JSON.stringify(request.control)});
        for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS'&&!parent.firstElementChild.contains(node))parent.open=true;node.scrollIntoView({block:'nearest'});node.focus();
        return document.activeElement === node;
      })()`, sessionId, contextId);
      if (!focused) throw new Error('Cannot focus ' + request.control);
      if(request.action==='shortcut'){
        const modifiers=4+(request.redo?8:0);
        await send('Input.dispatchKeyEvent',{type:'keyDown',key:request.redo?'Z':'z',code:'KeyZ',modifiers,windowsVirtualKeyCode:90},sessionId);
        await send('Input.dispatchKeyEvent',{type:'keyUp',key:request.redo?'Z':'z',code:'KeyZ',modifiers,windowsVirtualKeyCode:90},sessionId);return {focused};
      }
      await send('Input.dispatchKeyEvent', {type:'keyDown', key:'Enter', code:'Enter', text:'\r', windowsVirtualKeyCode:13}, sessionId);
      await send('Input.dispatchKeyEvent', {type:'keyUp', key:'Enter', code:'Enter', windowsVirtualKeyCode:13}, sessionId);
      return {focused};
    }
    return evaluate(`(${function (request) {
      function reveal(node) {
        if (!node) throw new Error("Missing control " + (request.control ?? request.construct));
        for (let parent = node.parentElement; parent; parent = parent.parentElement) {
          if (parent.tagName === "DETAILS" && !parent.firstElementChild.contains(node)) parent.open = true;
        }
        node.scrollIntoView({block: "nearest"});
      }
      if (request.action === "construct-cell") {
        const row = document.getElementById('row-' + request.construct);
        reveal(row);
        if (request.expand && row.getAttribute('aria-expanded') !== 'true') row.click();
        const add = document.getElementById('add-' + request.context + '-' + request.construct);
        if (add && !add.hidden) add.click();
        if (request.expand && request.context !== 'base') {
          const context = document.getElementById('context-' + request.construct);
          context.value = request.context;
          context.dispatchEvent(new Event('change', {bubbles:true}));
        }
      } else if (request.action === "scroll-end") {
        window.scrollTo(0, document.documentElement.scrollHeight);
      } else if (request.action === "scroll-top") {
        window.scrollTo(0, 0);
      } else if (request.action === "input") {
        const input = document.getElementById(request.control);
        reveal(input);
        if (input.disabled || (input.tagName === 'SELECT' && ![...input.options].some(option=>option.value===request.value && !option.disabled))) {
          throw new Error("Input value unavailable " + request.control + " " + request.value);
        }
        input.value = request.value;
        input.dispatchEvent(new Event("input", {bubbles: true}));
        input.dispatchEvent(new Event("change", {bubbles: true}));
      } else if (request.action === "click") {
        const control = document.getElementById(request.control);
        reveal(control);
        control.click();
      }
      return {
        rows: [...document.querySelectorAll("#roles tr.construct")].map(row => ({
          id: row.dataset.construct,
          label: row.querySelector(".row-title").lastChild.textContent,
          cells: [...row.querySelectorAll("td")].map(cell => cell.dataset.context
            ? {hex:cell.querySelector(".hex").value, swatch:cell.querySelector("input[type=color]").value,
              add:!cell.querySelector(".add").hidden, remove:!cell.querySelector(".row-action").hidden}
            : null),
        })),
        titles: [...document.querySelectorAll("thead th")].map(header => header.textContent),
        expanded: document.querySelector("#roles tr.open")?.dataset.construct,
        example: document.querySelector("#roles tr.details:not([hidden]) .example")?.textContent,
        examplePaint: [...document.querySelectorAll("#roles tr.details:not([hidden]) .example span")].map(span => ({
          text: span.textContent, affected: span.classList.contains("affected"),
          foreground: getComputedStyle(span).color, background: getComputedStyle(span).backgroundColor,
          marker: getComputedStyle(span).boxShadow,
        })),
        links: request.control ? [...document.getElementById(request.control)?.options ?? []].map(option => option.textContent) : [],
        removalDisabled: document.getElementById("delete").disabled,
        geometry: {
          width: innerWidth, height: innerHeight, scrollHeight: document.scrollingElement.scrollHeight,
          top: document.querySelector("thead").getBoundingClientRect().top,
          nestedScrollers: [...document.querySelectorAll("main *")].filter(node =>
            ["auto","scroll"].includes(getComputedStyle(node).overflowY) && node.scrollHeight>node.clientHeight
            && node.tagName !== "SELECT" && node.tagName !== "INPUT").length,
          lastVisible: [...document.querySelectorAll("tr.construct")].at(-1)?.getBoundingClientRect().bottom <= innerHeight,
        },
        saveDisabled: document.getElementById("save").disabled,
        status: document.getElementById("status").textContent,
        error: document.getElementById("error").textContent,
        inputError: document.getElementById("error").textContent,
        scratchpadError: document.getElementById("scratchpad-error").textContent,
        conflict: !document.getElementById("conflict").hidden,
        review: document.getElementById("conversion")?.hidden === false,
        backupError: document.getElementById("backup-error")?.textContent,
      };
    }.toString()})(${JSON.stringify(request)})`, sessionId, contextId);
  }
  const done = (async () => {
    let last;
    while (!stopped) {
      const request = await readFile(join(workspace, "appearance-ui-request.json"), "utf8").then(JSON.parse).catch(() => undefined);
      if (!request || request.id === last) { await pause(); continue; }
      last = request.id;
      let value, error;
      for (let attempt = 0; attempt < 120 && !stopped; attempt++) {
        try { value = await perform(request); error = undefined; break; } catch (cause) { error = String(cause); await pause(); }
      }
      await writeFile(join(workspace, "appearance-ui-response.json"), JSON.stringify({ id: request.id, value, error }));
    }
  })();
  return { done, stop() { stopped = true; socket?.close(); } };
}
