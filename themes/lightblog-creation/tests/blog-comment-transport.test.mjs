import assert from 'node:assert/strict';
import test from 'node:test';

test('a late response keeps using its own note when the visitor switches comments', async t => {
  const originalWebFetch = globalThis.fetch;
  const originalLocation = globalThis.location;
  const requests = [];
  let releaseFirst;
  globalThis.location = new URL('https://halo.example/');
  globalThis.fetch = async path => {
    const request = new URL(path, globalThis.location);
    const name = request.searchParams.get('name');
    requests.push(name);
    if (requests.length === 1) {
      await new Promise(resolve => { releaseFirst = resolve; });
      return Response.json({items: [], total: 1});
    }
    return Response.json({items: [], total: 0, hasNext: false});
  };
  t.after(() => {
    globalThis.fetch = originalWebFetch;
    if (originalLocation) globalThis.location = originalLocation;
    else delete globalThis.location;
  });

  const {configure, walineFetch} = await import('../templates/assets/butterfly/waline/transport.mjs');
  const open = name => configure({path: `/Post/${name}`, comments: '/comments',
    subject: {group: 'content.halo.run', version: 'v1alpha1', kind: 'Post', name}});
  const address = (session, name) => `${session.serverURL}/api/comment?path=/Post/${name}`;

  const first = open('first-note');
  const response = walineFetch(address(first, 'first-note'));
  const second = open('second-note');
  first.close();
  assert.equal((await (await walineFetch(address(second, 'second-note'))).json()).errno, 0);
  releaseFirst();
  assert.equal((await (await response).json()).errno, 0);
  assert.notEqual((await (await walineFetch(address(first, 'first-note'))).json()).errno, 0);
  assert.deepEqual(requests, ['first-note', 'second-note', 'first-note']);
  second.close();
});
