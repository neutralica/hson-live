import { randomBytes } from 'node:crypto';

export function appearanceHtml(): string {
  const nonce = randomBytes(18).toString('base64');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<title>Hson Appearance</title>
<style nonce="${nonce}">
:root { color-scheme: light dark; }
body { color:var(--vscode-foreground); background:var(--vscode-editor-background); margin:0; padding:14px; font:var(--vscode-font-size)/1.5 var(--vscode-font-family); }
h1 {font-size:1.25em;margin:0} h2 {font-size:1.07em;margin:.6em 0}
button,select,input {font:inherit;color:var(--vscode-input-foreground);background:var(--vscode-input-background);border:1px solid var(--vscode-input-border, var(--vscode-panel-border));border-radius:3px;padding:3px 6px;min-width:0}
button {cursor:pointer} button.primary {background:var(--vscode-button-background);color:var(--vscode-button-foreground);border-color:transparent}
button:disabled {cursor:default;opacity:.55}
:focus-visible {outline:2px solid var(--vscode-focusBorder);outline-offset:1px}
.bar {display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin:8px 0}
fieldset {border:1px solid var(--vscode-panel-border);margin:10px 0;padding:9px;min-width:0}
summary {cursor:pointer}
p {margin:5px 0}
.muted {color:var(--vscode-descriptionForeground)}
.error {color:var(--vscode-errorForeground);white-space:pre-wrap}
.scroll {max-height:48vh;overflow:auto;border-block:1px solid var(--vscode-panel-border)}
table {border-collapse:collapse;table-layout:fixed;width:100%}
thead {position:sticky;top:0;background:var(--vscode-editor-background);z-index:1}
th {text-align:left}
th,td {padding:4px;overflow-wrap:anywhere}
th:first-child {width:34%}
tr {border-bottom:1px solid var(--vscode-panel-border)}
tbody th {font-weight:normal}
td button {max-width:100%;text-align:left}
td.selected button:first-child {border-color:var(--vscode-focusBorder)}
.remove {margin-left:3px}
.context-toggle {display:none}
.swatch {display:inline-block;width:.7em;height:.7em;border:1px solid var(--vscode-panel-border);margin-right:.35em;border-radius:50%}
.native {padding:.25em .5em;border:1px solid var(--vscode-panel-border)}
.settings-menu .bar {padding:3px 0}
.preview {display:block;padding:7px 9px;background:var(--vscode-textCodeBlock-background);border-radius:3px;white-space:pre-wrap}
[hidden] {display:none!important}
@media(max-width:480px){
  .scroll {max-height:42vh}
  th:first-child {width:40%}
  th,td {padding:2px}
  .swatch {display:none}
  td button {border-width:0 0 1px}
  .context-toggle {display:block;margin-top:4px}
  thead th:nth-child(n+3), tr:not(.contexts-expanded) .context-cell {display:none}
  tbody tr.contexts-expanded {display:table-row}
  tbody tr.contexts-expanded td.context-cell::before {content:attr(data-context);display:block;color:var(--vscode-descriptionForeground)}
}
</style>
</head>
<body>
<div class="bar">
  <h1>Appearance</h1>
  <select id="palette" aria-label="Edited palette"></select>
  <select id="mode" aria-label="Appearance mode"><option value="dark">Dark</option><option value="light">Light</option></select>
  <select id="scope" aria-label="Settings scope"><option value="user">User</option><option value="workspace">Workspace</option></select>
</div>
<p id="assignment" class="muted"></p>
<div class="bar">
  <button id="undo">Undo</button><button id="redo">Redo</button><button id="revert">Revert Draft</button>
  <button id="save" class="primary">Save</button>
  <details class="settings-menu"><summary>Palette Actions</summary>
    <div class="bar">
      <button id="activate">Use This Palette</button><button id="native">Use VS Code Theme</button>
      <button id="new">New</button><button id="duplicate">Duplicate</button><button id="rename">Rename</button><button id="delete">Remove</button>
      <button id="export">Export</button><button id="import">Import</button><button id="restore-house">Restore Original House</button>
      <button id="copy-user">Copy User Collection</button><button id="remove-workspace">Use User Settings in Workspace</button>
      <button id="export-original">Export Current Settings</button>
    </div>
  </details>
</div>
<p id="status" role="status"></p>
<p id="error" class="error" role="alert"></p>
<p id="conflict" class="error" hidden>Appearance settings changed outside this panel. Export the external version or revert to load it.</p>
<button id="preview-external" hidden>Export External Settings</button>
<section id="conversion" hidden>
  <h2>Review Existing Appearance</h2>
  <p>Choose a value for each affected setting. Export the original collection to recover it or use it with an earlier extension.</p>
  <div class="bar"><button id="export-legacy">Export Original Settings</button><button id="review-conversion">Use Reviewed Conversion</button></div>
  <details><summary>Changes to existing preferences</summary><ul id="disclosures"></ul></details>
  <div id="conflicts"></div>
</section>
<div class="bar">
  <input type="search" id="search" aria-label="Find a construct" placeholder="Find a construct">
  <select id="filter" aria-label="Filter constructs"><option value="all">All</option><option value="changed">Changed</option><option value="overrides">Overrides</option><option value="linked">Linked</option></select>
</div>
<div class="scroll" tabindex="0" aria-label="Appearance constructs">
<table><thead><tr><th scope="col">Construct</th><th scope="col">Base</th><th scope="col">Document</th><th scope="col">Data</th></tr></thead><tbody id="roles"></tbody></table>
</div>
<fieldset id="detail">
  <legend id="detail-title">Construct</legend>
  <p id="description" class="muted"></p>
  <div class="bar">
    <label>Foreground <select id="source"><option value="color">Color</option><option value="link">Follow Color</option><option value="theme">VS Code Theme</option></select></label>
    <label id="literal">Hexadecimal <input id="hex" type="text" spellcheck="false" size="10" placeholder="#AABBCC"></label>
    <input id="picker" type="color" aria-label="Pick foreground color">
    <label id="link-label" hidden>Follow <select id="links"></select></label>
    <button id="jump" hidden>Go to Source</button>
    <button id="copy-link" hidden>Copy Link to Both Modes</button>
    <button id="reset-color">Clear Local Foreground</button>
  </div>
  <p id="foreground-result" class="muted"></p>
  <p id="input-error" class="error" role="alert"></p>
  <button id="cancel-input" hidden>Discard Rejected Input</button>
  <div id="typography" class="bar"></div>
  <p class="muted">VS Code applies underline and strikethrough together. Either authored value can replace a theme line.</p>
  <button id="restore-recipe">Restore Saved Cell</button>
</fieldset>
<fieldset>
  <legend>Preview</legend>
  <div class="bar">
    <label>Colors <select id="comparison"><option value="working">Working</option><option value="saved">Last Saved</option></select></label>
    <label>Sample context <select id="sample"><option value="base">Base</option><option value="document">Document</option><option value="data">Data</option></select></label>
  </div>
  <p id="compare-note" class="muted" hidden>Showing saved colors in the Scratchpad. Edits apply to Working.</p>
  <p id="bracket-note" class="muted" hidden>Bracket pair colorization supplies the foreground for these delimiters in editors where it is enabled.</p>
  <code id="example" class="preview"></code>
  <div class="bar">
    <button id="open-scratchpad">Open Scratchpad</button><button id="retained">Open Retained Scratchpad</button>
    <label>Example <select id="examples"><option value="Document">Document and Part</option><option value="Data">Data</option><option value="Mixed">Mixed</option></select></label>
    <button id="insert-example">Append Example</button><button id="move-scratchpads">Move Retained Scratchpads</button>
    <button id="retry-scratchpads" hidden>Retry Scratchpad Save</button>
  </div>
  <p id="scratchpad-error" class="error" role="alert"></p>
</fieldset>
<script nonce="${nonce}">
const vscode = acquireVsCodeApi();
const el = id => document.getElementById(id);
const send = (type, value, extra = {}) => vscode.postMessage({type, value, ...extra});
const families = ['base', 'document', 'data'];
const flags = ['bold', 'italic', 'underline', 'strikethrough'];
const title = text => text[0].toUpperCase() + text.slice(1);
const rows = new Map();
let state, currentKey, sourceChoice, pending = false, choosingLink = false;

function node(tag, text) {
  const item = document.createElement(tag);
  if (text !== undefined) item.textContent = text;
  return item;
}
function option(value, label) {
  const item = node('option', label);
  item.value = value;
  return item;
}
function schedule(type, value, extra) {
  pending = true;
  el('save').disabled = true;
  send(type, value, extra);
}
function selectOptions(id, values, selected) {
  const control = el(id);
  const signature = JSON.stringify(values);
  if (control.dataset.signature !== signature) {
    control.replaceChildren(...values.map(([value, label]) => option(value, label)));
    control.dataset.signature = signature;
  }
  control.value = selected;
}
const selection = (construct = state.selection.construct, context = state.selection.context) => ({
  construct, context, mode: state.mode, palette: state.palette
});
function swatch(container, color, text) {
  container.replaceChildren();
  if (color) {
    const dot = node('span');
    dot.className = 'swatch';
    dot.ariaHidden = 'true';
    dot.style.backgroundColor = color;
    container.append(dot);
  }
  container.append(document.createTextNode(text));
}
function filter() {
  if (!state) return;
  const query = el('search').value.trim().toLowerCase();
  const filter = el('filter').value;
  for (const row of state.rows) {
    const override = row.cells.some(cell => cell.context !== 'base' && Object.keys(cell.recipe).length);
    const linked = row.cells.some(cell => typeof cell.recipe.color === 'object');
    rows.get(row.id).row.hidden = ![row.label, row.id, row.example].join(' ').toLowerCase().includes(query)
      || filter === 'changed' && !row.cells.some(cell => cell.changed)
      || filter === 'overrides' && !override || filter === 'linked' && !linked;
  }
}
function paintRows() {
  const readOnly = !!state.configurationError;
  for (const construct of state.rows) {
    let entry = rows.get(construct.id);
    if (!entry) {
      const row = node('tr');
      row.dataset.construct = construct.id;
      const label = node('th', construct.label);
      label.scope = 'row';
      if (construct.cells.length > 1) {
        const toggle = node('button', 'Context overrides');
        toggle.className = 'context-toggle';
        toggle.ariaExpanded = 'false';
        toggle.ariaLabel = 'Context overrides for ' + construct.label;
        toggle.addEventListener('click', () => {
          toggle.ariaExpanded = String(row.classList.toggle('contexts-expanded'));
        });
        label.append(toggle);
      }
      row.append(label);
      const cells = new Map();
      for (const context of families) {
        const cell = node('td');
        if (context !== 'base') { cell.className = 'context-cell'; cell.dataset.context = title(context); }
        row.append(cell);
        if (!construct.cells.some(item => item.context === context)) continue;
        const button = node('button');
        button.addEventListener('click', () => send('select-cell', undefined, selection(construct.id, context)));
        cell.append(button);
        const clear = node('button', '×');
        clear.className = 'remove';
        clear.ariaLabel = 'Remove ' + title(context) + ' override for ' + construct.label;
        clear.addEventListener('click', () => schedule('clear-context', undefined, selection(construct.id, context)));
        cell.append(clear);
        cells.set(context, {cell, button, clear});
      }
      el('roles').append(row);
      rows.set(construct.id, entry = {row, cells});
    }
    for (const cell of construct.cells) {
      const {button, clear, cell: column} = entry.cells.get(cell.context);
      const local = Object.keys(cell.recipe).length !== 0;
      const label = cell.context !== 'base' && !local ? 'Use Base' : cell.resolved.color ?? 'VS Code Theme';
      const linked = typeof cell.recipe.color === 'object';
      swatch(button, cell.resolved.color, (linked ? '↳ ' : '') + label);
      button.ariaLabel = construct.label + ', ' + title(cell.context) + (construct.family ? ', ' + title(construct.family) + ' only' : '') + ', ' + label;
      button.disabled = readOnly;
      clear.hidden = cell.context === 'base' || !local;
      clear.disabled = readOnly;
      column.classList.toggle('selected', state.selection.construct === construct.id && state.selection.context === cell.context);
    }
  }
  filter();
}
function showForegroundControls() {
  el('literal').hidden = sourceChoice !== 'color';
  el('picker').hidden = sourceChoice !== 'color';
  el('link-label').hidden = sourceChoice !== 'link';
}
function paintDetail() {
  const construct = state.rows.find(row => row.id === state.selection.construct);
  const cell = construct.cells.find(item => item.context === state.selection.context);
  const key = [state.palette, state.mode, construct.id, cell.context].join('/');
  const recipe = cell.recipe;
  const source = typeof recipe.color === 'object' ? recipe.color.follow : '';
  const sourceRow = state.rows.find(row => row.id === source);
  el('detail').disabled = !!state.conversion || !!state.configurationError || state.saving;
  el('detail-title').textContent = construct.label + ' · ' + title(cell.context) + (construct.family ? ' · ' + title(construct.family) + ' only' : '');
  el('description').textContent = construct.help;
  el('example').textContent = construct.example;
  el('example').style.color = construct.sample.color ?? '';
  for (const [flag, field] of [['bold', 'fontWeight'], ['italic', 'fontStyle']]) {
    el('example').style[field] = construct.sample.emphasis[flag] === true ? flag : '';
  }
  el('example').style.textDecoration = [construct.sample.emphasis.underline === true ? 'underline' : '',
    construct.sample.emphasis.strikethrough === true ? 'line-through' : ''].filter(Boolean).join(' ');
  el('bracket-note').hidden = !state.brackets || !construct.nativeBrackets;
  el('foreground-result').textContent = (sourceRow ? 'Following ' + sourceRow.label + ' · ' + title(cell.resolved.context) + ' · ' : '')
    + (cell.resolved.color ?? 'VS Code Theme');
  el('jump').hidden = !sourceRow;
  el('copy-link').hidden = !sourceRow;
  el('jump').onclick = sourceRow ? () => send('select-cell', undefined, selection(sourceRow.id, 'base')) : null;
  if (key !== currentKey || !state.draftError) {
    sourceChoice = choosingLink && key === currentKey ? 'link' : source ? 'link' : recipe.color === 'theme' || !recipe.color && !cell.resolved.color ? 'theme' : 'color';
    el('source').value = sourceChoice;
    if (document.activeElement !== el('hex') || key !== currentKey) el('hex').value = cell.resolved.color ?? '';
    el('picker').value = (cell.resolved.color ?? '#000000').slice(0, 7);
  }
  currentKey = key;
  showForegroundControls();
  const available = new Map((state.linkChoices ?? []).map(item => [item.id, item.unavailable]));
  selectOptions('links', [['', 'Select a construct'], ...state.rows.filter(row => row.id !== construct.id)
    .map(row => [row.id, row.label + (row.family ? ' · ' + title(row.family) + ' only' : '')
      + (available.get(row.id) ? ' · Foreground unavailable' : '')])], source);
  for (const option of el('links').options) {
    const reason = available.get(option.value);
    option.disabled = !!reason;
    option.title = reason ?? '';
  }
  if (state.linkChoices && choosingLink) choosingLink = false;
  for (const flag of flags) {
    const value = recipe[flag];
    el(flag).value = value === undefined ? '' : String(value);
  }
}
function paintConversion() {
  const data = state.conversion;
  el('conversion').hidden = !data;
  if (!data) return;
  const choices = new Map(data.choices);
  const container = el('conflicts');
  const signature = JSON.stringify(data.conflicts);
  if (container.dataset.signature !== signature) {
    container.dataset.signature = signature;
    container.replaceChildren(...data.conflicts.map(conflict => {
      const row = state.rows.find(item => item.id === conflict.construct);
      const label = node('label', conflict.palette + ' · ' + row.label + ' · ' + title(conflict.context) + ' · ' + title(conflict.mode) + ' ');
      const select = node('select');
      select.dataset.key = conflict.key;
      select.append(option('', 'Choose a previous recipe'), ...conflict.options.map((item, index) => option(index,
        item.origin + ' · ' + (item.recipe.color ?? 'VS Code Theme') + ' · ' + flags.map(flag => flag + ' ' + (item.recipe[flag] === 'theme' ? 'theme' : item.recipe[flag] ? 'on' : 'off')).join(', '))));
      select.addEventListener('change', () => { if (select.value !== '') send('choice', Number(select.value), {key: conflict.key}); });
      label.append(select);
      return node('p').appendChild(label).parentNode;
    }));
  }
  for (const choice of container.querySelectorAll('select')) choice.value = choices.get(choice.dataset.key) ?? '';
  el('review-conversion').disabled = data.conflicts.some(item => !choices.has(item.key)) || state.conflict;
  el('disclosures').replaceChildren(...data.disclosures.map(text => node('li', text)));
}
for (const flag of flags) {
  const label = node('label', title(flag) + ' ');
  const select = node('select');
  select.id = flag;
  select.append(option('', 'Use inherited value'), option('true', 'On'), option('false', 'Off'), option('theme', 'VS Code Theme'));
  select.addEventListener('change', () => {
    const value = select.value === 'theme' ? 'theme' : select.value ? select.value === 'true' : null;
    schedule('edit', value, {...selection(), property: flag});
  });
  label.append(select);
  el('typography').append(label);
}
el('source').addEventListener('change', () => {
  sourceChoice = el('source').value;
  showForegroundControls();
  if (sourceChoice === 'theme') schedule('edit', 'theme', {...selection(), property:'color'});
  else if (sourceChoice === 'link') { choosingLink = true; send('link-options'); el('links').focus(); }
  else {
    if (/^#(?:[a-f\\d]{3,4}|[a-f\\d]{6}|[a-f\\d]{8})$/i.test(el('hex').value)) schedule('edit', el('hex').value, {...selection(), property:'color'});
    el('hex').focus();
  }
});
for (const id of ['hex', 'picker']) el(id).addEventListener('change', () => schedule('edit', el(id).value.trim(), {...selection(), property:'color'}));
el('links').addEventListener('change', () => {
  if (el('links').value) { choosingLink = false; schedule('edit', {follow: el('links').value}, {...selection(), property:'color'}); }
});
el('reset-color').onclick = () => schedule('edit', null, {...selection(), property:'color'});
for (const type of ['restore-recipe', 'copy-link']) el(type).onclick = () => schedule(type, undefined, selection());
for (const id of ['scope','mode','comparison','sample','palette']) {
  el(id).addEventListener('change', () => send(id === 'palette' ? 'select-palette' : id, el(id).value));
}
el('hex').addEventListener('keydown', event => {
  if (event.key === 'Enter') { event.preventDefault(); el('hex').blur(); }
});
window.addEventListener('keydown', event => {
  const target = event.target;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z'
    && !(target instanceof HTMLInputElement && (target.type === 'text' || target.type === 'search'))) {
    event.preventDefault();
    send(event.shiftKey ? 'redo' : 'undo');
  }
});
el('search').addEventListener('input', filter);
el('filter').addEventListener('change', filter);
el('insert-example').onclick = () => send('insert-example', el('examples').value);
el('export-legacy').onclick = () => send('export-original');
for (const type of ['undo','redo','revert','save','activate','native','new','duplicate','rename','delete','export','import',
  'restore-house','copy-user','remove-workspace','export-original','cancel-input','preview-external','open-scratchpad',
  'retained','move-scratchpads','retry-scratchpads','review-conversion']) el(type).onclick = () => send(type);
window.addEventListener('message', ({data}) => {
  if (data?.type !== 'state') return;
  state = data;
  pending = false;
  selectOptions('palette', state.palettes.map(palette => [palette.id, palette.name]), state.palette);
  for (const id of ['scope','mode','sample']) el(id).value = state[id];
  el('scope').querySelector('[value=workspace]').disabled = !state.workspaceAvailable;
  el('comparison').value = state.comparison ? 'saved' : 'working';
  const active = state.palettes.find(palette => palette.id === state.active)?.name ?? 'VS Code Theme';
  const scope = title(state.scope);
  el('assignment').textContent = (state.active === state.palette ? 'Active palette' : 'Active: ' + active + ' · Editing preview') + ' · ' + scope
    + (state.masked ? ' · Workspace settings override this collection' : '');
  el('save').textContent = 'Save to ' + scope;
  el('save').disabled = pending || !state.dirty || state.conflict || state.saving || !!state.draftError || !!state.configurationError || !!state.conversion;
  el('undo').disabled = !state.canUndo && !state.draftError;
  el('redo').disabled = !state.canRedo;
  el('revert').disabled = !state.dirty && !state.conflict && !state.draftError && !state.conversion;
  el('conflict').hidden = !state.conflict;
  el('preview-external').hidden = !state.conflict;
  el('cancel-input').hidden = !state.draftError;
  el('compare-note').hidden = !state.comparison;
  el('status').textContent = state.saving ? 'Saving…' : state.status;
  el('error').textContent = state.configurationError || state.error;
  el('input-error').textContent = state.draftError;
  el('scratchpad-error').textContent = state.scratchpadError;
  el('retry-scratchpads').hidden = !state.scratchpadError;
  el('copy-user').hidden = !state.canCopyUser;
  el('remove-workspace').hidden = state.scope !== 'workspace' || !state.hasWorkspace;
  for (const id of ['activate','native','new','duplicate','rename','delete','export','import','restore-house']) {
    el(id).disabled = !!state.conversion || !!state.configurationError || state.saving;
  }
  el('delete').disabled ||= state.palette === 'house' || state.palette === state.active;
  paintRows();
  paintDetail();
  paintConversion();
});
send('ready');
</script>
</body></html>`;
}
