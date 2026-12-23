import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

const action = 'SCOUT_FORM_INPUT';
export const captured = 'scout-private-captured-marker';
export const privateFailure = 'scout-private-handler-exception';

export const hostedActionPage = {
  document: '<html <head/> <body <hson-part lib:at=ui/form/>/>/>',
  access: 'shared',
};
export const hostedActionPart = {
  document: `<form hson:part
    <input id="scout-input" name="query" event:input/>
    <div id="scout-editable" contenteditable="true" event:input/>
    <button id="scout-unregistered" type="button" event:unregistered "Unregistered"/>
    <button id="scout-invalid" type="button" event:invalid "Invalid"/>
    <button id="scout-once" type="button" event:once "Run once"/>
  />`,
  events: {
    input: `<hson:event on:input str:value=^{input.target.value} str:marker="${captured}" {host:${action}(<'value' ^{value} 'marker' ^{marker}>)}
      pend {local:SCOUT_OBSERVE(<'value' ^{args.0.value} 'phase' ^{settlement.status}>)}
      ok {local:SCOUT_OBSERVE(<'value' ^{args.0.value} 'phase' ^{settlement.status} 'message' ^{result.message}>)}>`,
    unregistered: "<hson:event on:click {host:SCOUT_UNREGISTERED()}>",
    invalid: "<hson:event on:click {host:SCOUT_NEEDS_ARGS()}>",
    once: "<hson:event on:click once preventDefault {host:SCOUT_ONCE()}>",
  },
};

export async function exerciseHostedActions({
  locus, base, command, evaluate, until, requests, executions, responses, diagnostics, dropNextResponse,
}) {
  diagnostics.length = 0;
  async function expectDiagnostic(stage, operation) {
    const before = diagnostics.length;
    await operation();
    for (let i = 0; i < 150 && diagnostics.length === before; i++) await delay(50);
    assert.equal(diagnostics.length, before + 1, `Expected one ${stage} diagnostic`);
    const entry = diagnostics.at(-1);
    assert.equal(entry.length, 1);
    assert.match(entry[0], new RegExp(`\\[${stage}\\]`));
    assert.ok(!entry[0].includes(captured) && !entry[0].includes(privateFailure) && !entry[0].includes('secret-input'));
    return entry[0];
  }
  async function enter(text) {
    await evaluate("document.getElementById('scout-input').select(); true");
    await command('Input.insertText', { text });
  }
  await command('Page.navigate', { url: base + '/action-manual' });
  await until("location.pathname === '/action-manual' && !!document.getElementById('scout-input')", 'explicit hosted SSR');
  await evaluate("import('/manual.js').then(async m => { globalThis.explicit = await m.start(document.documentElement); return true; })");
  await evaluate("document.getElementById('scout-input').focus(); true");
  await command('Input.insertText', { text: 'explicit' });
  await until("document.documentElement.getAttribute('data-form-value') === 'explicit'", 'explicit Action publication');
  await until('globalThis.explicitOutcomes.length === 2', 'explicit local Event outcomes');
  assert.deepEqual(await evaluate('globalThis.explicitOutcomes'), [
    { value: 'explicit', phase: 'pend', native: false },
    { value: 'explicit', phase: 'ok', message: 'accepted:explicit', native: false },
  ]);
  assert.deepEqual(executions.splice(0), ['explicit']);
  assert.deepEqual(requests.splice(0), [action]);
  responses.length = 0;
  await evaluate("explicit.dispose(); true");
  console.log('Scout Action control: explicitly continued the authored Event and delivered correlated waiting and success outcomes.');
  await command('Page.navigate', { url: base + '/action-authorized' });
  await until("location.pathname === '/action-authorized' && !!document.getElementById('scout-input') && !document.querySelector('[data-hson-ignition]')", 'authorized Scout adoption');
  await locus.stage(w => w.doc.action.at([]).asElement().attrs.set('title', 'action-ready'));
  await until("document.documentElement.title === 'action-ready'", 'authorized Scout continuation');
  await evaluate(`globalThis.originalInput = document.getElementById('scout-input');
    originalInput.addEventListener('input', event => { globalThis.trustedInput = event.isTrusted; }, { once: true });
    originalInput.focus(); true`);
  await command('Input.insertText', { text: 'sample' });
  assert.equal(await evaluate('trustedInput'), true);
  try {
    await until("document.documentElement.getAttribute('data-form-value') === 'sample'", 'authorized Scout Action publication');
  } catch (error) {
    assert.fail(`Native input after confirmed Scout continuation produced ${requests.length} Action request(s) and ${executions.length} handler execution(s). ${error.message}`);
  }
  assert.equal(await evaluate("originalInput === document.getElementById('scout-input')"), true);
  assert.deepEqual(executions, ['sample']);
  assert.deepEqual(requests, [action]);
  await evaluate("import('/releases/v3.5.0/hosted-document.js').then(() => true)");
  assert.deepEqual(requests, [action]);
  assert.deepEqual(diagnostics, [], 'Explicit and automatic successes are quiet');
  await expectDiagnostic('authorization', () => enter('denied'));
  assert.equal(responses[1]?.error?.code, 'LOCUS_ACTION_FORBIDDEN');
  assert.deepEqual(requests, [action, action]);
  assert.deepEqual(executions, ['sample']);
  assert.equal(await evaluate("document.documentElement.getAttribute('data-form-value')"), 'sample');
  await expectDiagnostic('extraction', async () => {
    await evaluate("document.getElementById('scout-editable').focus(); true");
    await command('Input.insertText', { text: 'secret-input' });
  });
  assert.deepEqual(requests, [action, action], 'Extraction failure never reaches Locus');
  await expectDiagnostic('resolution', () => evaluate("document.getElementById('scout-unregistered').click(); true"));
  assert.equal(responses.at(-1)?.error?.code, 'LOCUS_UNKNOWN_ACTION');
  await expectDiagnostic('admission', () => evaluate("document.getElementById('scout-invalid').click(); true"));
  assert.equal(responses.at(-1)?.error?.code, 'LOCUS_SCHEMA_INVALID_PAYLOAD');
  await expectDiagnostic('execution', () => enter('fail'));
  assert.equal(responses.at(-1)?.error?.code, 'LOCUS_ACTION_FAILED');
  assert.equal(responses.at(-1)?.error?.message, 'Hosted aggregate action failed.');
  assert.equal(await evaluate("document.documentElement.getAttribute('data-form-value')"), 'sample');
  dropNextResponse();
  const transport = await expectDiagnostic('transport', () => enter('lost'));
  assert.match(transport, /may have executed/i);
  assert.equal(responses.at(-1)?.delivery, 'executed');
  await until("document.documentElement.getAttribute('data-form-value') === 'lost'", 'lost acknowledgment with published mutation');
  assert.deepEqual(executions, ['sample', 'lost']);

  const attachmentCount = locus.session.debug().reattachmentCount;
  await evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })); true");
  await locus.stage(w => w.doc.action.at([]).asElement().attrs.set('title', 'action-reconnected'));
  await evaluate("dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })); true");
  await until("document.documentElement.title === 'action-reconnected'", 'Action document recovered after suspension');
  assert.equal(locus.session.debug().reattachmentCount, attachmentCount + 1);
  await evaluate("globalThis.reconnectedInput = document.getElementById('scout-input'); reconnectedInput.focus(); true");
  const preReconnectRequests = requests.length;
  const preReconnectWarnings = diagnostics.length;
  await enter('reconnected');
  await until("document.documentElement.getAttribute('data-form-value') === 'reconnected'", 'Action publication after reconnect');
  assert.deepEqual(requests.slice(preReconnectRequests), [action]);
  assert.deepEqual(executions, ['sample', 'lost', 'reconnected']);
  assert.equal(diagnostics.length, preReconnectWarnings);
  assert.equal(await evaluate("reconnectedInput === document.getElementById('scout-input')"), true);

  await evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); true");
  await enter('disposed');
  await delay(100);
  assert.equal(await evaluate("reconnectedInput.value"), 'disposed');
  assert.deepEqual(requests.slice(preReconnectRequests), [action], 'Disposed Scout listeners do not dispatch');
  assert.equal(diagnostics.length, preReconnectWarnings);
  const invoked = requests.slice();
  const warnings = diagnostics.length;
  for (const [path, doc] of [['/action-no-grant', 'actionDenied'], ['/action-no-request', 'action']]) {
    await command('Page.navigate', { url: base + path });
    await until(`location.pathname === '${path}' && !!document.getElementById('scout-input') && !document.querySelector('[data-hson-ignition]')`,
      'inert Scout adoption ' + path);
    await locus.stage(w => w.doc[doc].at([]).asElement().attrs.set('title', doc));
    await until(`document.documentElement.title === '${doc}'`, 'inert Scout continuation ' + path);
    await evaluate("document.getElementById('scout-input').focus(); true");
    await command('Input.insertText', { text: 'inert' });
    await delay(100);
    assert.equal(await evaluate("document.getElementById('scout-input').value"), 'inert');
    assert.deepEqual(requests, invoked);
    assert.equal(diagnostics.length, warnings, 'Unadmitted descriptors do not produce warnings');
  }

  const { identifier } = await command('Page.addScriptToEvaluateOnNewDocument', { source: `
    const path = location.pathname;
    if (path === '/action-authorized' || path === '/action-fatal') {
      const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
      const inputListeners = new Map(), lifecycle = new Set(), order = [];
      const capture = options => typeof options === 'boolean' ? options : options?.capture === true;
      globalThis.scoutFailureFixture = { input: undefined, inputListeners, lifecycle, order, onceAdds: 0 };
      EventTarget.prototype.addEventListener = function(type, listener, options) {
        if (path === '/action-authorized' && this.id === 'scout-invalid' && type === 'click') {
          order.push('descriptor-failure');
          throw new Error('${privateFailure}');
        }
        const result = add.call(this, type, listener, options);
        if (this.id === 'scout-once' && type === 'click') scoutFailureFixture.onceAdds++;
        if (this.id === 'scout-input' && type === 'input') {
          scoutFailureFixture.input = this;
          inputListeners.set(listener, capture(options));
          order.push('registered');
        }
        if (this === window && (type === 'pagehide' || type === 'pageshow')) lifecycle.add(listener);
        return result;
      };
      EventTarget.prototype.removeEventListener = function(type, listener, options) {
        const result = remove.call(this, type, listener, options);
        if (this === scoutFailureFixture.input && type === 'input' && inputListeners.get(listener) === capture(options)) {
          inputListeners.delete(listener);
        }
        if (this === window && (type === 'pagehide' || type === 'pageshow')) lifecycle.delete(listener);
        return result;
      };
      globalThis.abortHostedStartup = () => {
        if (inputListeners.size === 1) order.push('fatal-after-registration');
        throw new Error('${privateFailure}');
      };
    }` });
  async function nativeInput(text) {
    assert.equal(await evaluate(`(() => {
      const fixture = scoutFailureFixture;
      const node = document.getElementById('scout-input');
      document.addEventListener('input', event => {
        fixture.nativeInput = [event.target === fixture.input, event.isTrusted, event.defaultPrevented];
      }, { once: true });
      node.focus(); node.select();
      return node === fixture.input;
    })()`), true, 'Dispatch on the same node that received the earlier binding');
    await command('Input.insertText', { text });
    assert.deepEqual(await evaluate("scoutFailureFixture.nativeInput"), [true, true, false]);
    assert.equal(await evaluate("scoutFailureFixture.input.value"), text);
  }
  try {
    const baseline = executions.slice();
    const isolated = await expectDiagnostic('activation', () => command('Page.navigate', { url: base + '/action-authorized' }));
    assert.match(isolated, /^\[HSON hosted Action\] "SCOUT_NEEDS_ARGS"/);
    assert.deepEqual(await evaluate("scoutFailureFixture.order"), ['registered', 'descriptor-failure']);
    assert.equal(await evaluate("scoutFailureFixture.onceAdds"), 1,
      "Final startup qualification preserves the listener following an isolated refusal");
    assert.equal(await evaluate("scoutFailureFixture.inputListeners.size"), 1);
    await evaluate(`document.addEventListener('click', event => {
      scoutFailureFixture.nativeClick = [event.target.id, event.defaultPrevented];
    }, { once: true }); document.getElementById('scout-invalid').click(); true`);
    assert.deepEqual(await evaluate("scoutFailureFixture.nativeClick"), ['scout-invalid', false]);
    await nativeInput('survived-descriptor-failure');
    await until("document.documentElement.getAttribute('data-form-value') === 'survived-descriptor-failure'",
      'Earlier Scout binding survived descriptor failure');
    assert.deepEqual(requests, [...invoked, action]);
    assert.deepEqual(executions, [...baseline, 'survived-descriptor-failure']);

    await evaluate("dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })); true");
    assert.deepEqual(await evaluate("[scoutFailureFixture.inputListeners.size, scoutFailureFixture.lifecycle.size]"), [0, 0]);
    await nativeInput('after-isolated-disposal');
    await delay(100);
    assert.deepEqual(requests, [...invoked, action]);
    assert.deepEqual(executions, [...baseline, 'survived-descriptor-failure']);

    const fatal = await expectDiagnostic('activation', () => command('Page.navigate', { url: base + '/action-fatal' }));
    assert.equal(fatal, '[HSON hosted Document] [activation] Could not activate the hosted Event bindings.');
    assert.deepEqual(await evaluate("scoutFailureFixture.order"), ['registered', 'fatal-after-registration']);
    assert.deepEqual(await evaluate("[scoutFailureFixture.inputListeners.size, scoutFailureFixture.lifecycle.size]"), [0, 0]);
    await nativeInput('after-fatal-rollback');
    await delay(100);
    assert.deepEqual(requests, [...invoked, action]);
    assert.deepEqual(executions, [...baseline, 'survived-descriptor-failure']);
    assert.equal(await evaluate("document.documentElement.getAttribute('data-form-value')"), 'survived-descriptor-failure');
  } finally {
    await command('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
  console.log('Scout authored Action: trusted input and publication, denied descriptors, and safe, staged failure diagnostics passed.');
  console.log('Scout transport: one Action executed and published after its acknowledgment was deliberately lost.');
}
