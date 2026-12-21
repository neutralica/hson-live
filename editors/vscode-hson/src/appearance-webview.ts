import { randomBytes } from 'node:crypto';

export function appearanceHtml(): string {
  const nonce = randomBytes(18).toString('base64');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<title>Hson Appearance</title>
<style nonce="${nonce}">
:root {
  color-scheme: light dark;
  --rule: var(--vscode-panel-border, #80808050);
  --control: var(--vscode-input-border, var(--rule));
  --surface: var(--vscode-editor-background);
  --strong: var(--vscode-foreground);
  --muted: var(--vscode-descriptionForeground);
}
body { margin: 0; padding: 0; color: var(--strong); background: var(--surface); font: var(--vscode-font-size)/1.4 var(--vscode-font-family); }
main { padding: 0 12px 16px; }
button, select, input { box-sizing: border-box; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--control); border-radius: 4px; min-width: 0; height: 25px; padding: 2px 6px; }
button { cursor: pointer; white-space: nowrap; }
button:hover:not(:disabled), summary:hover { background: var(--vscode-list-hoverBackground); }
button:disabled, select:disabled, input:disabled { opacity: .65; cursor: default; }
:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 1px; }
.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: transparent; }
.primary:hover:not(:disabled) { background: var(--vscode-button-hoverBackground); }
[hidden] { display: none !important; }
.toolbar { position: sticky; top: 0; z-index: 2; background: var(--surface); padding: 8px 0 5px; }
.bar { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; }
h1 { margin: 0 4px 0 0; font-size: 1.18em; }
#palette { max-width: 156px; }
#search { min-width: 112px; width: clamp(108px, 18vw, 186px); }
#undo, #redo { font-size: 16px; width: 27px; padding: 0; }
#more { position: relative; }
summary { list-style: none; cursor: pointer; padding: 2px 6px; border-radius: 4px; }
summary::-webkit-details-marker { display: none; }
.menu { position: absolute; right: 0; top: 100%; width: min(260px, 88vw); padding: 7px; border: 1px solid var(--rule); border-radius: 4px; background: var(--vscode-menu-background, var(--surface)); box-shadow: 0 3px 12px var(--vscode-widget-shadow, #0005); z-index: 2; }
.notice { margin: 5px 0 1px; padding: 4px 6px; border-left: 2px solid var(--vscode-focusBorder); background: var(--vscode-editorWidget-background, var(--surface)); }
.notice span { margin-right: 4px; }
.line { margin: 3px 0 0; color: var(--muted); }
.line:empty { display: none; }
.error { color: var(--vscode-errorForeground); overflow-wrap: anywhere; }
table { width: 100%; border-spacing: 0; table-layout: fixed; }
col:first-child { width: 36%; }
col { width: 21.333%; }
th, td { padding: 2px 6px; text-align: left; border-bottom: 1px solid var(--rule); }
thead th { position: sticky; top: var(--toolbar-height, 42px); z-index: 1; background: var(--vscode-editorWidget-background, var(--surface)); padding-top: 5px; padding-bottom: 5px; }
tr.construct { cursor: pointer; }
tr.construct:hover { background: var(--vscode-list-hoverBackground); }
tr.open { background: var(--vscode-list-inactiveSelectionBackground); }
tr.construct th { font-weight: normal; overflow-wrap: anywhere; }
.row-title { display: flex; width: 100%; height: auto; min-height: 23px; align-items: baseline; padding: 0; text-align: left; color: inherit; border: 0; background: transparent; white-space: normal; }
.row-title:hover:not(:disabled) { background: transparent; }
.arrow { display: inline-block; text-align: center; inline-size: 13px; flex: 0 0 13px; margin-right: 4px; color: var(--muted); }
tr.open .arrow { transform: rotate(90deg); }
.color-cell { display: flex; align-items: center; gap: 3px; min-height: 23px; }
.color-field { display: flex; align-items: center; min-width: 0; border: 1px solid var(--control); background: var(--vscode-input-background); border-radius: 4px; }
.color-field:focus-within { border-color: var(--vscode-focusBorder); }
.color-field > input { height: 20px; border: 0; border-radius: 0; background: transparent; }
input[type=color] { flex: 0 0 24px; width: 24px; padding: 2px 3px; cursor: pointer; }
input[type=color][disabled] { cursor: default; }
input[type=color]::-webkit-color-swatch-wrapper { padding: 0; }
input[type=color]::-webkit-color-swatch { border: 0; border-radius: 3px; }
input[type=color].theme::-webkit-color-swatch { background: transparent !important; border: 1px dashed var(--muted); }
.hex { width: 78px; padding: 0 3px; font: 11px/1.3 var(--vscode-editor-font-family, monospace); }
.hex[aria-invalid=true] { color: var(--vscode-errorForeground); }
.row-action { width: 21px; padding: 0; height: 21px; flex: 0 0 21px; }
.add { height: 22px; }
.linked { color: var(--vscode-textLink-foreground); }
.details > td { background: var(--vscode-editorWidget-background, var(--surface)); padding: 6px 12px 7px 22px; }
.description { margin: 0 0 5px; color: var(--muted); }
.example { padding: 4px 7px; margin: 0; border-radius: 3px; background: var(--surface); font: 11px/1.4 var(--vscode-editor-font-family, monospace); white-space: pre-wrap; overflow-wrap: anywhere; }
.details-content { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); gap: 6px 10px; align-items: start; }
.source-controls select { max-width: 100%; }
.details-actions { margin-top: 5px; }
@media (max-width: 590px) {
  main { padding-inline: 7px; }
  th, td { padding-inline: 3px; }
  .details-content { grid-template-columns: minmax(0, 1fr); }
  .color-field { max-width: 100%; }
  .hex { width: 65px; }
  input[type=color] { flex-basis: 19px; width: 19px; padding-inline: 2px; }
  .color-cell { gap: 2px; }
  .row-action { width: 16px; flex-basis: 16px; }
  .add { padding-inline: 4px; }
}
@media (max-width: 490px) {
  .color-cell { flex-wrap: wrap; }
  .color-field { flex: 1 0 100%; }
  .hex { flex: 1; }
}
@media (max-width: 350px) {
  .toolbar { position: static; }
  thead th { top: 0; }
  .add-word { display: none; }
  .details > td { padding-inline: 6px; }
}
#preview-background-form { padding: 5px 0; }
#branding-preview { color: var(--vscode-editor-foreground, var(--strong)); }
.editor-colors { padding: 5px 0; border-bottom: 1px solid var(--rule); }
.editor-colors summary { width: fit-content; padding-inline: 0; }
.editor-colors summary::before { content: '▸ '; }
.editor-colors[open] summary::before { content: '▾ '; }
.editor-color-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.editor-color-row label { min-width: 7ch; }
#branding-colors { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,250px),1fr)); gap: 4px 10px; margin: 5px 0; }
.example .affected {
  background: color-mix(in srgb, var(--vscode-focusBorder) 22%, transparent);
  box-shadow: inset 0 -1px var(--vscode-focusBorder);
}
</style>
</head>
<body>
<main>
<header class="toolbar" id="toolbar">
  <div class="bar">
    <h1>Appearance</h1>
    <select id="palette" aria-label="Edited palette"></select>
    <select id="mode" aria-label="Appearance mode"><option value="dark">Dark</option><option value="light">Light</option></select>
    <select id="scope" aria-label="Settings scope"><option value="user">User</option><option value="workspace">Workspace</option></select>
    <button id="undo" title="Undo" aria-label="Undo">↶</button>
    <button id="redo" title="Redo" aria-label="Redo">↷</button>
    <button id="save" class="primary">Save</button>
    <input type="search" id="search" aria-label="Find a construct" placeholder="Find construct">
    <div class="bar">
    <button id="open-scratchpad">Open Scratchpad</button>
    <details id="more"><summary aria-label="More Appearance actions" title="More actions">•••</summary>
      <div class="menu bar">
        <button id="activate">Use This Palette</button><button id="native">Use VS Code Theme</button>
        <button id="new">New</button><button id="duplicate">Duplicate</button><button id="rename">Rename</button>
        <button id="replace-palette">Replace Palette…</button><button id="delete">Remove Palette</button><button id="restore-house">Restore House Defaults</button>
        <button id="import">Import Palette</button><button id="export">Export Palette</button>
        <button id="revert">Discard Changes</button><button id="copy-user">Copy User Palettes</button>
        <button id="remove-workspace">Use User Settings</button><button id="export-original">Export Settings</button>
        <button id="export-backup">Export Original Settings…</button><button id="restore-backup">Restore Original Settings…</button>
        <label>Scratchpad <select id="comparison"><option value="working">Working Colors</option><option value="saved">Saved Colors</option></select></label>
      </div>
    </details>
    </div>
  </div>
  <p class="line" id="assignment"></p>
  <p class="line" id="status" role="status"></p>
  <p class="line error" id="error" role="alert"></p>
  <div class="bar" id="backup-recovery" hidden><p class="line error" id="backup-error" role="alert"></p><button id="retry-backup">Retry Backup</button></div>
  <div class="bar" id="scratchpad-recovery" hidden><p class="line error" id="scratchpad-error" role="alert"></p><button id="retry-scratchpads">Retry Scratchpad Save</button></div>
  <div class="notice bar" id="conflict" hidden><span>Settings changed elsewhere.</span><button id="preview-external">Export External Settings</button><button id="reload">Reload Settings</button></div>
</header>
<p class="notice" id="argument-conversion" hidden>Action and Part arguments now share the Argument name control. Existing Part colors can appear in its Document column. Saving retains the original settings in the backup.</p>
<form class="bar" id="preview-background-form">
  <label for="preview-background">Example Background</label>
  <input class="hex" id="preview-background" maxlength="7" spellcheck="false" aria-describedby="preview-background-help">
  <button id="apply-preview-background" type="submit">Apply</button>
  <button id="reset-preview-background" type="button">Reset</button>
</form>
<p class="line" id="preview-background-help">Applies to examples in the selected palette and mode. The Scratchpad uses the VS Code editor background.</p>
<details class="editor-colors" id="hson-colors">
  <summary>HSON Colors</summary>
  <p class="line">Letter colors apply across Hson palettes. Changes apply immediately in the selected settings scope.</p>
  <p class="line">Preview in the active VS Code theme</p>
  <div class="bar" id="branding-preview">
    <code id="library-branding"></code>
    <code id="authoring-branding"></code>
  </div>
  <div id="branding-colors"></div>
</details>
<table aria-label="Appearance colors">
  <colgroup><col><col><col><col></colgroup>
  <thead><tr><th scope="col">Construct</th><th scope="col">Base</th><th scope="col">Document</th><th scope="col">Data</th></tr></thead>
  <tbody id="roles"></tbody>
</table>
<p class="line" id="empty" hidden>No matching constructs.</p>
</main>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const el = id => document.getElementById(id);
const node = (tag, text) => { const output = document.createElement(tag); if (text !== undefined) output.textContent = text; return output; };
const button = (label, action) => { const output = node('button', label); output.type = 'button'; output.onclick = action; return output; };
const option = (value, label) => new Option(label, value);
const scopes = {base: 'Base', document: 'Document', data: 'Data'};
const rows = new Map();
let state, expanded, context = 'base', linkMenu = false, nextFocus, lastInput;
const send = (type, value, targets = {}) => vscode.postMessage({type,value,...targets});

function target(id, cell) { return { construct:id, context:cell, palette:state.palette, mode:state.mode, scope:state.scope }; }
function edit(type, id, cell, value) {
  lastInput = type === 'edit' ? rows.get(id).cells[cell].hex : undefined;
  send(type,value,target(id,cell));
}
function clickRow(id) {
  const previous = expanded;
  expanded = expanded === id ? undefined : id;
  context = 'base';
  linkMenu = false;
  if (previous) paintDetail(rows.get(previous));
  if (expanded) paintDetail(rows.get(expanded));
}
function filterRows() {
  if (!state) return;
  const query = el('search').value.trim().toLowerCase();
  let found = 0;
  for (const entry of rows.values()) {
    entry.row.hidden = !entry.data.label.toLowerCase().includes(query);
    entry.details.hidden = entry.row.hidden || expanded !== entry.data.id;
    if (!entry.row.hidden) found++;
  }
  el('empty').hidden = found > 0;
}
function makeCell(id, key, label) {
  const cell = node('td');
  cell.dataset.context = key;
  const area = node('div'); area.className = 'color-cell';
  const group = node('div'); group.className = 'color-field';
  const swatch = node('input'); swatch.type = 'color'; swatch.id = 'swatch-' + key + '-' + id;
  swatch.setAttribute('aria-label', label + ' · ' + scopes[key] + ' color picker');
  const hex = node('input');
  hex.type = 'text'; hex.id = 'hex-' + key + '-' + id; hex.className = 'hex'; hex.maxLength = 9; hex.spellcheck = false;
  hex.setAttribute('aria-label', label + ' · ' + scopes[key] + ' hexadecimal color');
  hex.onchange = () => edit('edit', id, key, hex.value.trim());
  hex.onkeydown = event => {
    if (event.key === 'Enter') { event.preventDefault(); hex.blur(); }
    if (event.key === 'Escape') { hex.value = hex.dataset.color; send('cancel-input'); hex.blur(); }
  };
  swatch.onchange = () => edit('edit', id, key, swatch.value + (hex.dataset.color?.slice(7) ?? ''));
  group.append(swatch, hex);
  const add = button('+', () => {
    nextFocus = hex;
    edit('add-context', id, key);
  });
  add.className = 'add'; add.id = 'add-' + key + '-' + id;
  const addWord = node('span', ' Add'); addWord.className = 'add-word'; add.append(addWord);
  add.setAttribute('aria-label', 'Add ' + scopes[key] + ' override for ' + label);
  add.title = add.getAttribute('aria-label');
  const remove = button('×', () => {
    nextFocus = add;
    edit('clear-context', id, key);
  });
  remove.className = 'row-action'; remove.id = 'remove-' + key + '-' + id;
  remove.setAttribute('aria-label', 'Remove ' + scopes[key] + ' override for ' + label);
  remove.title = remove.getAttribute('aria-label');
  area.append(group, add, remove); cell.append(area);
  return { cell, swatch, group, hex, add, remove };
}
function createRow(data) {
  const {id, label} = data;
  const row = node('tr'); row.dataset.construct = id; row.className = 'construct';
  const header = node('th'); header.scope = 'row';
  const toggle = button('', () => clickRow(id)); toggle.className = 'row-title'; toggle.id = 'row-' + id;
  const arrow = node('span', '›'); arrow.className = 'arrow'; arrow.setAttribute('aria-hidden','true');
  toggle.append(arrow, node('span', label));
  const details = node('tr'); details.className = 'details'; details.id = 'details-' + id; details.hidden = true;
  toggle.setAttribute('aria-controls', details.id); toggle.setAttribute('aria-expanded','false');
  header.append(toggle); row.append(header);
  row.onclick = event => { if (!event.target.closest('button, input, a, label, select')) clickRow(id); };
  const cells = {};
  for (const key of Object.keys(scopes)) {
    const item = data.cells.find(cell => cell.context === key);
    if (!item) { row.append(node('td')); continue; }
    const ui = cells[key] = makeCell(id, key, label);
    row.append(ui.cell);
  }
  const cell = node('td'); cell.colSpan = 4;
  const description = node('p', data.help); description.className = 'description';
  const contents = node('div'); contents.className = 'details-content';
  const example = node('pre'); example.className = 'example';
  const exampleNote = node('small');
  const controls = node('div');
  const sources = node('div'); sources.className = 'bar source-controls';
  const chosenContext = node('select');
  chosenContext.id = 'context-' + id;
  chosenContext.setAttribute('aria-label','Color context for ' + label);
  for (const item of data.cells) chosenContext.append(option(item.context,scopes[item.context]));
  chosenContext.onchange = () => { context = chosenContext.value; linkMenu = false; paintDetail(rows.get(id)); };
  const source = node('select'); source.id = 'source-' + id; source.setAttribute('aria-label','Color source for ' + label);
  source.append(option('default','Default'), option('color','Direct Color'), option('link','Follow Color'), option('theme','VS Code Theme'));
  const chooseLink = () => {
    linkMenu = true;
    const selection = target(id, context);
    links.hidden = false; links.replaceChildren(option('','Choose a color'));
    send('link-options',undefined,selection);
  };
  source.onchange = () => {
    if (source.value === 'link') { chooseLink(); return; }
    linkMenu = false;
    links.hidden = true;
    if (source.value === 'color') {
      const item = rows.get(id).data.cells.find(cell => cell.context === context);
      const control = cells[context];
      if (context !== 'base' && item.color === undefined) control.add.click();
      else { control.hex.focus(); control.hex.select(); }
    } else edit('edit', id, context, source.value === 'theme' ? 'theme' : null);
  };
  const links = node('select'); links.id = 'links-' + id; links.hidden = true; links.setAttribute('aria-label','Follow color from');
  links.onchange = () => { if (links.value) { linkMenu = false; edit('edit',id,context,{follow:links.value}); } };
  const changeLink = button('Change Link', chooseLink);
  changeLink.id = 'change-link-' + id;
  links.id = 'links-' + id;
  sources.append(chosenContext,source,changeLink,links);
  const actions = node('div'); actions.className = 'bar details-actions';
  const restore = button('Restore', () => edit('restore-color', id, context));
  const append = button('Add to Scratchpad', () => send('add-example',id,{context}));
  const copyLink = button('Link Both Modes', () => edit('copy-link', id, context));
  restore.id = 'restore-' + id; append.id = 'example-' + id;
  actions.append(restore,append,copyLink);
  controls.append(sources,actions); contents.append(example,exampleNote,controls); cell.append(description,contents); details.append(cell);
  el('roles').append(row,details);
  return {data,row,toggle,cells,details,example,exampleNote,chosenContext,source,links,restore,append,copyLink,changeLink};
}
function paintDetail(entry) {
  if (!entry) return;
  const open = expanded === entry.data.id;
  entry.row.classList.toggle('open', open);
  entry.toggle.setAttribute('aria-expanded', String(open));
  entry.details.hidden = !open || entry.row.hidden;
  if (!open) return;
  const {example, exampleNote, chosenContext,source,links,restore,append,copyLink,changeLink} = entry;
  const item = entry.data.cells.find(item => item.context === context) ?? entry.data.cells[0];
  const label = entry.data.label;
  chosenContext.hidden = entry.data.cells.length === 1;
  chosenContext.value = item.context;
  chosenContext.options[0].textContent = 'Base';
  source.options[0].textContent = item.context === 'base' ? 'Default' : 'Use Base';
  const linked = typeof item.color === 'object';
  if (!linkMenu) {
    source.value = linked ? 'link' : item.color === 'theme' ? 'theme' : item.color ? 'color' : 'default';
    links.hidden = true;
  }
  if (linked && !linkMenu) source.options[2].textContent = 'Follows ' + (rows.get(item.color.follow)?.data.label ?? 'Color');
  else source.options[2].textContent = 'Follow Color';
  source.disabled = unavailable();
  changeLink.hidden = !linked || linkMenu; changeLink.disabled = unavailable();
  restore.disabled = unavailable() || !item.changed;
  restore.setAttribute('aria-label','Restore ' + label + ' · ' + scopes[item.context]);
  append.disabled = !item.example || !!item.example.authoringMode;
  append.title = item.example?.authoringMode ? 'This example uses explicit Data authoring mode.' : '';
  copyLink.hidden = !linked; copyLink.disabled = unavailable();
  example.style.backgroundColor = state.exampleSurface.background;
  example.style.color = state.exampleSurface.foreground;
  example.replaceChildren();
  const sample = item.example;
  exampleNote.textContent = [sample?.authoringMode ? 'Example in Data authoring mode.' : '', sample?.note].filter(Boolean).join(' ');
  exampleNote.hidden = !exampleNote.textContent;
  if (sample) {
    let cursor = 0;
    for (const {range,color,themeColor,affected} of sample.colors) {
      if (range.start < cursor) continue;
      const fragment = node('span',sample.text.slice(range.start,range.end));
      fragment.style.color = color ?? (themeColor ? 'var(--vscode-' + themeColor.replaceAll('.', '-') + ')' : '');
      if (themeColor) fragment.title = 'HSON nesting color · ' + themeColor;
      if (affected) fragment.className = 'affected';
      example.append(document.createTextNode(sample.text.slice(cursor,range.start)),fragment);
      cursor = range.end;
    }
    example.append(document.createTextNode(sample.text.slice(cursor)));
  }
}
function unavailable() { return !!state.configurationError || state.saving; }
const brandingControls = new Map();
function brandingColorControl(id, label, cssVariable) {
  const row = node('div'); row.className = 'editor-color-row';
  const caption = node('label', label); caption.htmlFor = 'hex-' + id;
  const hex = node('input'); hex.className = 'hex'; hex.type = 'text'; hex.id = caption.htmlFor; hex.maxLength = 9; hex.spellcheck = false;
  const swatch = node('input'); swatch.type = 'color'; swatch.id = 'swatch-' + id;
  swatch.setAttribute('aria-label', label + ' color picker');
  hex.oninput = () => { hex.dataset.pending = 'true'; };
  swatch.onchange = () => { hex.value = swatch.value; hex.dataset.pending = 'true'; };
  const details = () => ({ key: id, scope: state.scope });
  const apply = button('Apply', () => {
    delete hex.dataset.pending;
    send('branding-color', hex.value.trim(), details());
  });
  apply.id = 'apply-' + id;
  apply.setAttribute('aria-label', 'Apply ' + label);
  hex.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); apply.click(); } };
  const reset = button('Reset', () => {
    delete hex.dataset.pending;
    send('branding-color', undefined, details());
  });
  reset.id = 'reset-' + id;
  reset.setAttribute('aria-label', 'Reset ' + label);
  row.append(caption, swatch, hex, apply, reset);
  el('branding-colors').append(row);
  brandingControls.set(id, {hex, swatch, apply, reset, cssVariable});
}
for (const [key, label, suffix] of [
  ['blue','H/h','h'], ['yellow','s','s'], ['pink','o','o'], ['green','n','n'],
  ['librarySeparatorColor','Library period','separator'],
]) {
  brandingColorControl(key, label, '--vscode-hson-libraryMarker-' + suffix);
}
function paintMarkerSample(id, parts, enabled, suffix) {
  const sample = el(id);
  sample.replaceChildren(...parts.map(part => {
    const letter = node('span', part.letter);
    if (enabled) {
      letter.style.color = part.color ?? 'var(--vscode-' + part.colorId.replaceAll('.', '-') + ')';
      letter.style.opacity = String(part.opacity);
    }
    return letter;
  }), document.createTextNode(suffix));
}
function paintBrandingColors() {
  const {colors, libraryEnabled, library, authoring} = state.branding;
  paintMarkerSample('library-branding', library, libraryEnabled, 'fromHson(…)');
  paintMarkerSample('authoring-branding', authoring, true, '.document…');
  for (const {key,color,effective: override} of colors) {
    const {hex,swatch,apply,reset,cssVariable} = brandingControls.get(key);
    const fallback = getComputedStyle(document.body).getPropertyValue(cssVariable).trim();
    const rgb = fallback.match(/^rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/)?.slice(1,4);
    const effective = rgb ? '#' + rgb.map(digit => Number(digit).toString(16).padStart(2,'0')).join('') : fallback;
    const value = color ?? override ?? effective;
    if (!hex.dataset.pending && document.activeElement !== hex) hex.value = value;
    const digits = value.match(/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1];
    swatch.value = digits && (digits.length > 4 ? '#' + digits.slice(0,6) : '#' + [...digits.slice(0,3)].map(digit => digit + digit).join('')) || '#808080';
    for (const control of [hex,swatch,apply]) control.disabled = state.saving;
    reset.disabled = state.saving || color === undefined;
  }
}
function clearPendingBrandingColors() {
  for (const {hex} of brandingControls.values()) delete hex.dataset.pending;
}
let lastTheme = document.body.dataset.vscodeThemeId;
new MutationObserver(() => {
  const theme = document.body.dataset.vscodeThemeId;
  if (theme !== lastTheme) { lastTheme = theme; clearPendingBrandingColors(); }
  if (state) paintBrandingColors();
}).observe(document.body, {
  attributes: true, attributeFilter: ['class','style','data-vscode-theme-id'],
});

const previewBackground = el('preview-background');
function editPreviewBackground(value) {
  send('preview-background', value, {palette: state.palette, mode: state.mode, scope: state.scope});
}
el('preview-background-form').onsubmit = event => {
  event.preventDefault();
  editPreviewBackground(previewBackground.value.trim());
};
el('reset-preview-background').onclick = () => editPreviewBackground(null);
function paintPreviewBackground(changed) {
  if (changed || document.activeElement !== previewBackground) previewBackground.value = state.exampleSurface.background;
  for (const id of ['preview-background', 'apply-preview-background', 'reset-preview-background']) {
    el(id).disabled = unavailable() || !!state.draftError;
  }
  el('reset-preview-background').disabled ||= !state.exampleSurface.customized;
}

function paintRows() {
  for (const data of state.rows) {
    let entry = rows.get(data.id);
    if (!entry) { entry = createRow(data); rows.set(data.id,entry); }
    entry.data = data;
    for (const item of data.cells) {
      const ui = entry.cells[item.context];
      const absent = item.context !== 'base' && item.color === undefined;
      ui.group.hidden = absent;
      ui.add.hidden = !absent;
      ui.remove.hidden = item.context === 'base' || absent;
      const color = item.resolved.color ?? '';
      ui.hex.dataset.color = color;
      const invalid = ui.hex === lastInput && !!state.draftError;
      ui.hex.setAttribute('aria-invalid', String(invalid));
      if (!invalid && document.activeElement !== ui.hex) ui.hex.value = color;
      if (invalid && document.activeElement !== ui.hex && !ui.hex.value) ui.hex.value = color;
      ui.hex.placeholder = typeof item.color === 'object' ? 'Linked' : 'Theme';
      ui.hex.classList.toggle('linked',typeof item.color === 'object');
      ui.group.title = typeof item.color === 'object' ? 'Follows ' + (rows.get(item.color.follow)?.data.label ?? 'another construct') : '';
      ui.swatch.value = color ? color.slice(0,7) : getComputedStyle(document.body).color.match(/\\d+/g)?.slice(0,3)
        .reduce((hex, digit) => hex + Number(digit).toString(16).padStart(2,'0'),'#') ?? '#808080';
      ui.swatch.classList.toggle('theme', !color);
      for (const control of [ui.hex,ui.swatch,ui.add,ui.remove]) control.disabled = unavailable();
    }
  }
  filterRows();
  if (expanded) paintDetail(rows.get(expanded));
  if (nextFocus && !nextFocus.closest('[hidden]') && !nextFocus.disabled) {
    nextFocus.focus();
    if (nextFocus.type === 'text') { nextFocus.value = nextFocus.dataset.color; nextFocus.select(); }
    nextFocus = undefined;
  }
}
for (const id of ['palette','scope','mode','comparison']) el(id).onchange = () => {
  linkMenu = false;
  send(id === 'palette' ? 'select-palette' : id,el(id).value);
};
for (const id of ['undo','redo','save','activate','native','new','duplicate','rename','replace-palette','delete','export','import','restore-house',
  'copy-user','remove-workspace','export-original','export-backup','restore-backup','open-scratchpad','preview-external','revert','reload','retry-backup','retry-scratchpads']) {
  el(id).onclick = () => {
    if (el(id).closest('.menu')) el('more').open = false;
    send(id === 'reload' ? 'revert' : id);
  };
}
el('search').addEventListener('input',filterRows);
document.addEventListener('click', event => { if (!event.target.closest('#more')) el('more').open = false; });
document.addEventListener('keydown', event => {
  if (event.key === 'Escape') el('more').open = false;
  if (event.target.matches('input,textarea,select')) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z' && !event.altKey) {
    event.preventDefault();
    send(event.shiftKey ? 'redo' : 'undo');
  }
});
function placeMenu() {
  const more = el('more');
  if (!more.open) return;
  const menu = more.querySelector('.menu');
  const anchor = more.getBoundingClientRect();
  const left = Math.max(6, Math.min(innerWidth - menu.offsetWidth - 6, anchor.right - menu.offsetWidth));
  menu.style.left = (left - anchor.left) + 'px';
  menu.style.right = 'auto';
}
el('more').addEventListener('toggle',placeMenu);
new ResizeObserver(() => {
  document.documentElement.style.setProperty('--toolbar-height', el('toolbar').offsetHeight + 'px');
  placeMenu();
}).observe(el('toolbar'));
window.addEventListener('message', ({data}) => {
  if (data.type === 'links' && state && expanded === data.selection.construct && context === data.selection.context
      && data.selection.palette === state.palette && data.selection.mode === state.mode && data.scope === state.scope && linkMenu) {
    const links = rows.get(expanded).links;
    links.replaceChildren(option('','Choose a color'));
    for (const item of data.choices) {
      const choice = option(item.id, rows.get(item.id).data.label);
      choice.disabled = Boolean(item.unavailable);
      choice.title = item.unavailable ?? '';
      links.append(choice);
    }
    links.focus();
    return;
  }
  if (data.type !== 'state') return;
  const changed = state && (data.mode !== state.mode || data.scope !== state.scope || data.palette !== state.palette);
  if (changed) { linkMenu = false; nextFocus = undefined; lastInput = undefined; }
  if (state && state.scope !== data.scope) clearPendingBrandingColors();
  state = data;
  el('palette').replaceChildren(...state.palettes.map(p => option(p.id,p.name)));
  for (const id of ['palette','mode','scope']) el(id).value = state[id];
  el('scope').querySelector('[value=workspace]').disabled = !state.workspaceAvailable;
  el('comparison').value = state.comparison ? 'saved' : 'working';
  el('assignment').textContent = state.masked ? 'Workspace colors are active here.' :
    state.active === state.palette ? '' : 'Active: ' + (state.palettes.find(p => p.id === state.active)?.name ?? 'VS Code Theme');
  el('save').textContent = 'Save to ' + (state.scope === 'user' ? 'User' : 'Workspace');
  el('save').disabled = unavailable() || !state.canSave || state.conflict || !!state.draftError;
  el('undo').disabled = state.saving || !state.canUndo && !state.draftError;
  el('redo').disabled = state.saving || !state.canRedo;
  el('conflict').hidden = !state.conflict;
  el('status').textContent = state.saving ? 'Saving…' : state.status;
  el('error').textContent = state.configurationError || state.draftError || state.error;
  el('backup-error').textContent = state.backupError;
  el('backup-recovery').hidden = !state.backupError;
  el('retry-backup').disabled = state.saving;
  el('scratchpad-error').textContent = state.scratchpadError;
  el('scratchpad-recovery').hidden = !state.scratchpadError;
  el('copy-user').hidden = !state.canCopyUser;
  el('remove-workspace').hidden = state.scope !== 'workspace' || !state.hasWorkspace;
  el('revert').disabled = !state.dirty && !state.conflict && !state.draftError;
  for (const id of ['activate','native','new','duplicate','rename','replace-palette','delete','import','export','restore-house']) el(id).disabled = unavailable();
  el('replace-palette').disabled ||= state.palettes.length < 2 || state.conflict || !!state.draftError;
  el('delete').disabled ||= state.palette === 'house' || state.palette === state.active || state.replacementPending;
  el('argument-conversion').hidden = !state.argumentConversion;
  paintPreviewBackground(changed);
  paintBrandingColors();
  paintRows();
});
send('ready');
</script>
</body>
</html>`;
}
