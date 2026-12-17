import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
test('Offline app shell covers root, manifest, local scripts, styles and images only', async () => {
  const scope = 'https://study.invalid/CELPIPOs/',
    handlers = {},
    files = new Map(),
    dropped = [];
  let claimed = false;
  const cache = {
    addAll: async (list) => {
      for (const file of list) {
        assert.ok(existsSync(file), file);
        files.set(new URL(file, scope).href, readFileSync(file));
      }
    },
    match: (url) => files.get(url),
  };
  const env = {
    URL,
    location: new URL(scope),
    self: {
      registration: { scope },
      clients: {
        claim() {
          claimed = true;
        },
      },
      addEventListener: (k, fn) => (handlers[k] = fn),
    },
    caches: {
      open: async () => cache,
      keys: async () => ['other-project', 'prepos-shell-/other/-test', 'prepos-shell-/CELPIPOs/-old'],
      delete: async (k) => dropped.push(k),
    },
    fetch: () => assert.fail('Attempted network fetch while offline'),
  };
  vm.runInNewContext(readFileSync('sw.js', 'utf8'), vm.createContext(env));
  for (const name of ['install', 'activate']) {
    let done;
    handlers[name]({ waitUntil: (p) => (done = p) });
    await done;
  }
  assert(claimed);
  assert.deepEqual(dropped, ['prepos-shell-/CELPIPOs/-old']);
  async function visit(path, method = 'GET') {
    let response;
    handlers.fetch({
      request: { url: new URL(path, scope).href, method },
      respondWith: (p) => (response = p),
    });
    return response;
  }
  assert.ok((await visit('./#writing')).toString().includes('id="app"'));
  for (const [, file] of readFileSync('index.html', 'utf8').matchAll(
    /(?:href|src)="([^"]+\.(?:js|webmanifest|svg|png|css))"/g,
  )) {
    assert.ok((await visit(file)).length > 0, file);
  }
  assert.ok(await visit('assets/camp.svg'));
  assert.ok(await visit('assets/alpine.svg'));
  for (const path of ['/api/sync/pull', '/api/export', '/private/1/download/0', 'https://www.celpip.ca/'])
    assert.equal(await visit(path), undefined);
  assert.equal(await visit('/api/sync/push', 'POST'), undefined);
});
