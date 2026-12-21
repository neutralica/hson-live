import { readFile, writeFile } from "node:fs/promises";
import { join, relative, resolve } from "node:path";

const pause = () => new Promise(resolve => setTimeout(resolve, 100));

class ControlsPending extends Error {}

// Inspect and drive only the nonce-bound renderer and its Appearance webview.
export function monitor_appearance_ui(workspace, renderer) {
  let stopped = false;
  const { workbench, evaluate, input: send } = renderer;
  async function panel() {
    const selected = await renderer.panel();
    if (!selected) throw new ControlsPending("Appearance controls unavailable");
    return selected;
  }
  async function focusEditor(sessionId, file, source) {
    const state = await evaluate(`(() => {
      const groups = [...document.querySelectorAll(".editor-group-container")];
      const label = group => group.querySelector(".tabs-container .tab.active .label-name")?.textContent ?? "";
      const expected = ${JSON.stringify(file ?? "")};
      const choices = expected ? groups.filter(group => label(group) === expected) : groups;
      const group = choices.find(group => group.classList.contains("active")) ?? (choices.length === 1 ? choices[0] : undefined);
      const editor = [...group?.querySelectorAll(".monaco-editor") ?? []].find(node =>
        node.getBoundingClientRect().width > 100 && node.querySelector(".view-lines"));
      const source = ${JSON.stringify(source ?? null)};
      const view = editor?.querySelector(".view-lines");
      if (source !== null && view?.textContent?.replaceAll(String.fromCharCode(160), " ") !== source) return { focused: false };
      const field = editor?.querySelector("textarea.inputarea, .native-edit-context");
      field?.focus({preventScroll:true});
      return {focused:!!field && (document.activeElement === field || field.contains(document.activeElement)),
        label:group && label(group), documentFocused:document.hasFocus()};
    })()`, sessionId);
    if (!state.focused) throw new ControlsPending("Synthetic editor input is unavailable: " + (file ?? "active group"));
    return state;
  }
  async function perform(request) {
    if (request.action === "editor-background") {
      return evaluate(`[...document.querySelectorAll('.monaco-editor .monaco-editor-background')]
        .filter(node => node.getBoundingClientRect().width > 100).map(node => getComputedStyle(node).backgroundColor)`, await workbench());
    }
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
    if (request.action === "editor-key") {
      const sessionId = await workbench();
      if (!request.file) throw Error("Renderer input requires an identified fixture editor");
      await focusEditor(sessionId, request.file);
      const { key, code, text, modifiers, windowsVirtualKeyCode } = request;
      if (code === undefined) await send("Input.insertText", { text }, sessionId);
      else {
        // The trace observes only the trusted synthetic event within this test
        // renderer. The fixture independently checks actual source and carets.
        await evaluate(`(() => {
          window.__hsonVerificationKey = undefined;
          document.addEventListener("keydown", event => {
            window.__hsonVerificationKey = { code: event.code, trusted: event.isTrusted };
          }, {capture:true, once:true});
        })()`, sessionId);
        await send("Input.dispatchKeyEvent", { type: text === undefined ? "rawKeyDown" : "keyDown", key, code, text, modifiers, windowsVirtualKeyCode }, sessionId);
        await send("Input.dispatchKeyEvent", { type: "keyUp", key, code, modifiers, windowsVirtualKeyCode }, sessionId);
        const observed = await evaluate("window.__hsonVerificationKey", sessionId);
        if (observed?.trusted !== true || observed.code !== code) throw Error("Native renderer key was not observed: " + code);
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
      if (request.action === "focus-editor") return focusEditor(sessionId, request.file, request.source);
      if (request.action === "screenshot") {
        if (!/^[a-z0-9-]+$/i.test(request.name)) throw Error("Invalid fixture screenshot name");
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
    if (request.action === 'native-save-as') {
      const path = relative(workspace, resolve(request.path));
      if (!path || path === '..' || path.startsWith('../')) throw Error('Save As requires a fixture destination');
      const sessionId = await workbench();
      const ready = await evaluate(`(() => {const input=document.querySelector('input[aria-label="Folder path - Save As"]');if(!input || !input.value.includes('Hson '))return false;input.focus();input.select();return true;})()`,sessionId);
      if (!ready) throw new ControlsPending('Native Save As is not ready');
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
      await evaluate(`(() => { const node = document.getElementById(${JSON.stringify(request.control)}); for(let parent=node.parentElement;parent;parent=parent.parentElement)if(parent.tagName==='DETAILS')parent.open=true; node.scrollIntoView({block:'nearest'}); node.focus(); node.select(); })()`,sessionId,contextId);
      await send('Input.insertText', {text:request.value}, sessionId);
      if(!request.keepFocus) {
        await send('Input.dispatchKeyEvent', {type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
        await send('Input.dispatchKeyEvent', {type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9},sessionId);
      }
      return {};
    }
    if (request.action === 'type') {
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
      const markerStyles = id => [...document.querySelectorAll('#' + id + ' span')].map(span => {
        const {color, opacity} = getComputedStyle(span);
        return {color, opacity};
      });
      const example = document.querySelector("#roles tr.details:not([hidden]) .example");
      return {
        exampleBackground: example && getComputedStyle(example).backgroundColor,
        branding: {library: markerStyles("library-branding"), authoring: markerStyles("authoring-branding")},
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
        backgroundControls: Boolean(document.querySelector("#editor-background, #apply-editor-background, #reset-editor-background")),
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
        try { value = await perform(request); error = undefined; break; }
        catch (cause) {
          error = String(cause);
          if (!(cause instanceof ControlsPending)) break;
          await pause();
        }
      }
      await writeFile(join(workspace, "appearance-ui-response.json"), JSON.stringify({ id: request.id, value, error }));
    }
  })();
  return { done, stop() { stopped = true; } };
}
