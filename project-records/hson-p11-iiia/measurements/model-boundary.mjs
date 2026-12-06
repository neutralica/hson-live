import { hsonLiveMap } from 'hson-live';
import { bind_locus_http } from 'hson-live/locus';
const locus = hsonLiveMap.locus.create(
  { base: { json: { n: 0 }, access: 'shared' } },
  {
    local: [
      { name: 'draft', initializer: { json: { n: 0 } } },
      { name: 'panel', initializer: { document: '<aside/>', stylesheet: 'aside{color:red}' } },
      { name: 'collection', initializer: { parts: { item: { kind: 'document', document: '<aside hson:part/>' } } } },
    ],
    authorizeProjection: ({ requested }) => ({ libraries: requested.libraries }),
  },
);
const endpoint = 'http://probe.invalid/echo';
const binding = bind_locus_http(locus, { endpoint: '/echo' });
const results = {};
try {
  for (const [name, libraries] of Object.entries({ empty: [], draft: ['base','draft'], panel: ['base','panel'], collection: ['base','collection'] })) {
    const session = await locus.session.create({ libraries });
    const transport = hsonLiveMap.echo.transport.http({ endpoint, fetch: (input, init) => binding.handle(new Request(input, init), {}) });
    let echo;
    try {
      const now = session.now();
      echo = await hsonLiveMap.echo.create({ now, credential: session.credential, transport });
      results[name] = { state: echo.sync.status, locals: now.local.map(seed => ({ name: seed.name, mode: seed.mode, validation: seed.validation })) };
      if (name === 'panel') results[name].css = echo.doc.must('panel').css.snapshot();
      if (name === 'collection') {
        const part = echo.parts.must('collection').at([]);
        part.object.setKey('added', { kind: 'document', document: '<p hson:part/>' });
        results[name].added = echo.parts.must('collection').snap(['added','document']);
      }
    } catch (error) { results[name] = { error: error.message }; }
    finally { echo?.dispose(); transport.dispose(); session.revoke(); }
  }
} finally { binding.dispose(); locus.dispose(); }
console.log(JSON.stringify(results, null, 2));
