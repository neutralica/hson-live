import { hosted_delivery_session } from "../src/internal/hosted-delivery-session.js";
import { create_test_event_emitter } from "./test-events.mjs";
import { bind_locus_http } from "../src/api/locus/locus.http.js";
import { create_echo_http_transport } from "../src/api/echo/echo.http.js";
import { locus_map_internal } from "../src/internal/governor-maps.js";
import { livemap_identity_epoch_accounting } from "../src/api/livemap/livemap.identity-epoch.js";
import assert from 'node:assert/strict';
import { hsonLiveMap } from '../src/api/livemap/index.js';
import { deliver_hosted_document } from '../src/api/ssr/index.js';
import { decode_ignition, encode_ignition, MAX_IGNITION_BYTES } from '../src/api/continuation/hosted-ignition.js';

export async function hosted_delivery_cases(): Promise<void> {
  const events = create_test_event_emitter("continuation.hosted-delivery");
  events.case_begin("delivery-contract", "Capture, privacy, Parts and ignition contract");
  const ordinary = hsonLiveMap.locus.create({
    page: { document: '<html <head/> <body <p "Native content includes data-hson-ignition as text"/>/>/>', access: 'shared' },
    literal: { json: '<aside hson:part/>', access: 'shared' },
    sharedParts: { parts: { card: { kind: 'document', document: '<aside hson:part/>' } }, access: 'shared' },
  }, {
    local: [
      { name: 'draft', initializer: { json: { value: 0 } } },
      { name: 'panel', initializer: { document: '<aside/>', stylesheet: 'aside{color:red}' } },
      { name: 'templates', initializer: { parts: { card: { kind: 'document', document: '<aside hson:part/>' } } } },
    ],
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
  });
  try {
    const paths = { endpoint: '/_hson', module: '/hosted-document.js' };
    for (const name of ['panel', 'templates']) {
      const unsupported = await ordinary.session.create({ libraries: ['page', name] });
      const capture = unsupported.now({ html: 'page' });
      assert.throws(() => deliver_hosted_document(unsupported, capture, paths), /require local Data seeds/);
      assert.deepEqual(unsupported.now().local, capture.local, 'Rejection precedes Scout delivery ownership');
      unsupported.revoke();
    }
    const sharedParts = await ordinary.session.create({ libraries: ['page', 'sharedParts'] });
    const sharedCut = sharedParts.now({ html: 'page' });
    assert.throws(() => deliver_hosted_document(sharedParts, sharedCut, paths), /Governed Part projections require Echo.create/);
    assert.deepEqual(sharedParts.now().libs, sharedCut.libs, 'Shared Part refusal precedes delivery ownership');
    sharedParts.revoke();
    const session = await ordinary.session.create({ libraries: ['page', 'draft', 'literal'] });
    const now = session.now({ html: 'page' });
    await session.update({ libraries: ['page', 'draft', 'literal', 'sharedParts', 'templates'] });
    assert.doesNotMatch(now.html, /hson-scout/);
    const response = deliver_hosted_document(session, now, { endpoint: '/_hson', module: '/hosted-document.js' });
    const payload = encode_ignition(now, 'page', session.credential!, '/_hson');
    assert.deepEqual(decode_ignition(payload).now.local, now.local);
    assert.equal(await response.text(), now.html.slice(0, -14)
      + `<script type="module" src="/hosted-document.js" data-hson-ignition="${payload}"></script></body></html>`);
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.deepEqual(session.now().libs.libraries.map(entry => entry.name), ['literal', 'page']);
    assert.deepEqual(session.now().local.map(entry => entry.name), ['draft']);
    await session.update({ libraries: ['page', 'sharedParts', 'templates'] });
    assert.deepEqual(session.now().libs.libraries.map(entry => entry.name), ['page']);
    assert.deepEqual(session.now().local, []);
  } finally { ordinary.dispose(); }
  const collision = hsonLiveMap.locus.create({
    page: { document: '<div data-hson-ignition="other"/>', access: 'shared' },
  }, { authorizeProjection: () => ({ libraries: ['page'] }) });
  try {
    const session = await collision.session.create({ libraries: ['page'] });
    assert.throws(() => deliver_hosted_document(session, session.now({ html: 'page' }),
      { endpoint: '/_hson', module: '/hosted-document.js' }), /without delivery infrastructure/);
    assert.equal(collision.session.debug().activeSessionCount, 0);
  } finally { collision.dispose(); }
  let authorizeWithdrawal: (() => void) | undefined;
  const concurrent = hsonLiveMap.locus.create({
    page: { document: '<main/>', access: 'shared' },
    withdraw: { json: true, access: 'shared' },
    parts: { parts: { card: { kind: 'document', document: '<aside hson:part/>' } }, access: 'shared' },
  }, { authorizeProjection: ({ requested }) => requested.libraries.includes('withdraw')
    ? { libraries: requested.libraries }
    : new Promise(resolve => { authorizeWithdrawal = () => resolve({ libraries: requested.libraries }); }) });
  try {
    const session = await concurrent.session.create({ libraries: ['page', 'withdraw'] });
    const capture = session.now({ html: 'page' });
    await session.update({ libraries: ['page', 'withdraw', 'parts'] });
    const withdrawal = session.update({ libraries: ['page', 'parts'] });
    await Promise.resolve();
    assert.ok(authorizeWithdrawal);
    const html = await deliver_hosted_document(session, capture, { endpoint: '/_hson', module: '/hosted-document.js' }).text();
    const decoded = decode_ignition(html.match(/data-hson-ignition="([^"]+)"/)![1]);
    assert.deepEqual(decoded.now.libs.libraries.map(entry => entry.name), ['page', 'withdraw']);
    authorizeWithdrawal();
    assert.equal((await withdrawal).changed, true);
    assert.deepEqual(session.now().libs.libraries.map(entry => entry.name), ['page']);
  } finally { concurrent.dispose(); }
  const timers = new Set<() => void>();
  const locus = hsonLiveMap.locus.create({
    page: { document: '<html <head/> <body <main <p "Original"/>/>/>/>', access: 'shared' },
    secrets: { json: { password: 'private-data-sentinel' }, access: 'private' },
    ui: { parts: { card: { kind: 'document', document: '<aside hson:part/>' } }, access: 'private' },
  }, { authorizeProjection: () => ({ libraries: ["page"] }), sessions: { schedule: (delay, callback) => { assert.equal(delay, 30_000); timers.add(callback); return () => { timers.delete(callback); }; } } });
  try {
    const session = await locus.session.create({ libraries: ['page'] });
    const now = session.now({ html: 'page' });
    const map = locus_map_internal(locus);
    const identities = [map.doc.page, map.parts.ui].map(owner => livemap_identity_epoch_accounting(owner));
    const before = JSON.stringify(locus.cut()), rev = locus.rev, capture = JSON.stringify(now);
    const response = deliver_hosted_document(session, now, { endpoint: '/_hson', module: '/hosted-document.js' });
    const html = await response.text();
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    assert.match(html, /<script type="module" src="[^"]+" data-hson-ignition="[A-Za-z0-9_-]+"><\/script><\/body><\/html>$/);
    const payload = html.match(/data-hson-ignition="([^"]+)"/)![1];
    const decoded = decode_ignition(payload);
    assert.equal(decoded.document, 'page');
    assert.equal(decoded.credential, session.credential);
    assert.deepEqual(decoded.now.libs.libraries.map(entry => entry.name), ['page']);
    assert.doesNotMatch(JSON.stringify(decoded.now), /private-data-sentinel|hson:part/);
    assert.equal(JSON.stringify(now), capture);
    assert.equal(locus.rev, rev);
    assert.deepEqual([map.doc.page, map.parts.ui].map(owner => livemap_identity_epoch_accounting(owner)), identities);
    assert.equal(JSON.stringify(locus.cut()), before);
    assert.equal(timers.size, 1);
    for (const expire of [...timers]) expire();
    assert.equal(locus.session.debug().activeSessionCount, 0);
    timers.clear();
    const fresh = await locus.session.create({ libraries: ['page'] });
    const original = fresh.now({ html: 'page' });
    assert.throws(() => deliver_hosted_document(fresh, { ...original }, { endpoint: '/_hson', module: '/hosted-document.js' }));
    for (const endpoint of ['https://evil.test/x', '//evil.test/x', '/a/../b', '/a//b', '/%2fabc', '/x?q=1', '/x#y', '/x\\y', '/x\ny', '/user@host']) {
      assert.throws(() => encode_ignition(original, 'page', fresh.credential!, endpoint));
    }
    assert.throws(() => encode_ignition(original, 'secrets', fresh.credential!, '/_hson'));
    assert.throws(() => encode_ignition(original, 'page', 'short', '/_hson'));
    for (const payload of ['', 'A', 'AA=', '!!!', 'A'.repeat(MAX_IGNITION_BYTES + 1)]) assert.throws(() => decode_ignition(payload));
    const valid = encode_ignition(original, 'page', fresh.credential!, '/_hson');
    const raw = Buffer.from(valid, 'base64url').toString();
    for (const json of [raw.replace('"version":1', '"version":2'), raw.replace('"version":1', '"version":1,"version":1'), raw.replace('"version":1', '"extra":0,"version":1')]) {
      assert.throws(() => decode_ignition(Buffer.from(json).toString('base64url')));
    }
    const other = await locus.session.create({ libraries: ['page'] });
    assert.throws(() => deliver_hosted_document(other, original, { endpoint: '/_hson', module: '/hosted-document.js' }));
    fresh.revoke(); other.revoke();
    const capturedSession = await locus.session.create({ libraries: ['page'] });
    const old = capturedSession.now({ html: 'page' });
    await locus.stage(w => w.doc.page.at([]).asElement().attrs.set('title', 'after-capture'));
    const delivered = await deliver_hosted_document(capturedSession, old, {endpoint:'/_hson',module:'/hosted-document.js'}).text();
    const oldPayload = delivered.match(/data-hson-ignition="([^"]+)"/)![1];
    assert.deepEqual(decode_ignition(oldPayload).now.libs, old.libs);
    assert.ok(delivered.startsWith(old.html.slice(0,-14)));
    capturedSession.revoke();
    const attached = await locus.session.create({ libraries: ['page'] });
    deliver_hosted_document(attached, attached.now({ html: 'page' }), { endpoint: '/_hson', module: '/hosted-document.js' });
    assert.equal(timers.size, 1);
    const binding = bind_locus_http(locus, { endpoint: '/_hson' });
    const transport = create_echo_http_transport({ endpoint: 'http://localhost/_hson',
      fetch: (input, init) => binding.handle(new Request(input, init), {}) });
    try {
      const admission = await transport.operations.submit({ type: 'session-attach', id: 'scout-attachment', credential: attached.credential });
      assert.equal(admission.kind, 'response');
      assert.equal(timers.size, 0, 'First genuine attachment cancels the initial deadline');
    } finally { transport.dispose(); binding.dispose(); attached.revoke(); }
    const disposal = await locus.session.create({ libraries: ['page'] });
    deliver_hosted_document(disposal, disposal.now({ html: 'page' }), { endpoint: '/_hson', module: '/hosted-document.js' });
    assert.equal(timers.size, 1);
    locus.dispose();
    assert.equal(timers.size, 0, 'Authority disposal cancels pending initial-attachment ownership');
    for (const [name, size] of [['large', 300_000], ['oversize', 2_000_000]] as const) {
      const large = hsonLiveMap.locus.create({ page: { document: `<html <head/> <body <p "${'x'.repeat(size)}"/>/>/>`, access: 'shared' } },
        { authorizeProjection: () => ({ libraries: ['page'] }) });
      try {
        const session = await large.session.create({ libraries: ['page'] }), now = session.now({ html: 'page' });
        const deliver = () => deliver_hosted_document(session, now, { endpoint: '/_hson', module: '/hosted-document.js' });
        if (name === 'oversize') assert.throws(deliver);
        else { const html = await deliver().text(); const payload = html.match(/data-hson-ignition="([^"]+)"/)![1];
          assert.equal(decode_ignition(payload).now.libs.revision, now.libs.revision); assert.ok(html.includes('x'.repeat(size))); }
      } finally { large.dispose(); }
    }
    events.case_end("delivery-contract", "pass");
    events.case_begin("capture-current", "The capture guard checks current projection independently of the Session");
    const scoped = hsonLiveMap.locus.create({
      page: { document: '<html <head/> <body/>/>', access: 'shared' },
      sibling: { json: null, access: 'shared' },
    }, { authorizeProjection: () => ({ libraries: ['page', 'sibling'], systemFeatures: ['interactions'] }) });
    try {
      const session = await scoped.session.create({ libraries: ['page'], systemFeatures: ['interactions'] });
      const captured = session.now({ html: 'page' });
      const guard = hosted_delivery_session(session, captured);
      await session.update({ libraries: ['page', 'sibling'], systemFeatures: ['interactions'] });
      assert.doesNotThrow(guard.assertCurrent, 'A strict expansion still authorizes the entire capture.');
      await session.update({ libraries: ['page'] });
      assert.equal(typeof session.credential, 'string', 'The retained Session is still valid.');
      assert.throws(guard.assertCurrent, { code: 'LOCUS_PROJECTION_UNAVAILABLE' });
      assert.throws(() => hosted_delivery_session(session, captured), { code: 'LOCUS_PROJECTION_UNAVAILABLE' });
      assert.doesNotThrow(() => hosted_delivery_session(session, session.now({ html: 'page' })));
    } finally { scoped.dispose(); }
    await base_capture_regressions();
    events.case_end("capture-current", "pass");
    events.case_begin("lease-regressions", "Stale callbacks, disposal and scheduler failure");
    await lease_regressions();
    events.case_end("lease-regressions", "pass");
    events.terminal("pass");
    console.log('Scout delivery: capture, privacy, detached Parts, strict ignition, limits and abandoned-session checks passed.');
  } finally { locus.dispose(); }
}


async function lease_regressions(): Promise<void> {
  for (const scenario of ["attached", "disposed", "revoked", "expired", "throwing"] as const) {
    let callback: (() => void) | undefined;
    let cancelled = 0;
    const authority = hsonLiveMap.locus.create({
      page: { document: '<html <head/> <body/>/>', access: 'shared' },
    }, { authorizeProjection: () => ({ libraries: ['page'] }), sessions: { schedule(_delay, expire) {
      if (scenario === 'throwing') throw new Error('scheduler sentinel');
      callback = expire; return () => { cancelled++; expire(); };
    } } });
    let binding: ReturnType<typeof bind_locus_http> | undefined;
    let transport: ReturnType<typeof create_echo_http_transport> | undefined;
    try {
      const session = await authority.session.create({ libraries: ['page'] });
      const now = session.now({ html: 'page' });
      const deliver = () => deliver_hosted_document(session, now, { endpoint: '/_hson', module: '/hosted-document.js' });
      if (scenario === 'throwing') {
        assert.throws(deliver, /scheduler sentinel/);
        assert.equal(authority.session.debug().activeSessionCount, 0);
        assert.throws(deliver);
        continue;
      }
      deliver();
      if (scenario === 'attached') {
        binding = bind_locus_http(authority, { endpoint: '/_hson' });
        for (const id of ['first', 'later']) {
          transport?.dispose();
        transport = create_echo_http_transport({ endpoint: 'http://localhost/_hson', fetch: (input, init) => binding!.handle(new Request(input, init), {}) });

          const result = await transport.operations.submit({ type: 'session-attach', id, credential: session.credential });
          assert.equal(result.kind, 'response');
          callback!();
          assert.equal(authority.session.debug().activeSessionCount, 1);
        }
        assert.throws(deliver, /only one/);
        assert.equal(authority.session.debug().activeSessionCount, 1);
      } else {
        if (scenario === 'disposed') authority.dispose();
        if (scenario === 'revoked') session.revoke();
        callback!(); callback!();
        assert.equal(authority.session.debug().activeSessionCount, 0);
      }
      assert.equal(cancelled, 1);
    } finally { transport?.dispose(); binding?.dispose(); authority.dispose(); }
  }
}

async function base_capture_regressions(): Promise<void> {
  const paths = { endpoint: '/_hson', module: '/hosted-document.js' };
  for (const [bases, unsafeIndex] of [
    ['<base href="https://foreign.invalid/"/>', 0],
    ['<base href="//foreign.invalid/"/>', 0],
    ['<base href="//hson.invalid/"/>', 0],
    ['<base href="https://same-origin-unknown.test/"/>', 0],
    ['<base href="/prior-safe/"/> <base href="//foreign.invalid/"/>', 1],
  ] as const) {
    const authority = hsonLiveMap.locus.create({
      page: { document: `<html <head ${bases}/> <body/>/>`, access: 'shared' },
    }, { authorizeProjection: () => ({ libraries: ['page'] }) });
    try {
      const session = await authority.session.create({ libraries: ['page'] });
      const unsafe = session.now({ html: 'page' });
      await authority.stage(writer => {
        writer.doc.page.at([0, unsafeIndex]).asElement().attrs.set('href', '/now-safe/');
      });
      assert.throws(() => deliver_hosted_document(session, unsafe, paths), /relative base/);
      assert.equal(authority.session.debug().activeSessionCount, 0, 'Refusal revokes the claimed session');
    } finally { authority.dispose(); }
  }

  const authority = hsonLiveMap.locus.create({
    page: { document: '<html <head <base href="/assets/?a=1&b=2"/>/> <body <p "<base href=//foreign.invalid/>"/>/>/>', access: 'shared' },
  }, { authorizeProjection: () => ({ libraries: ['page'] }) });
  try {
    const session = await authority.session.create({ libraries: ['page'] });
    const safe = session.now({ html: 'page' });
    assert.match(safe.html, /<base href="\/assets\/\?a=1&amp;b=2">/);
    assert.match(safe.html, /&lt;base href=\/\/foreign\.invalid\/>/);
    assert.equal(Object.hasOwn(safe, 'baseVerified'), false);
    await authority.stage(writer => writer.doc.page.at([0, 0]).asElement().attrs.set('href', '//foreign.invalid/'));
    const ongoing = await deliver_hosted_document(session, safe, paths).text();
    assert.ok(ongoing.startsWith(safe.html.slice(0, -14)));
    assert.doesNotMatch(ongoing, /<base href="\/\/foreign/);
  } finally { authority.dispose(); }
}
