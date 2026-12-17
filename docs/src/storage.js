'use strict';
const DB_VERSION = 2;
const kinds = [
  'profile',
  'targets',
  'tasks',
  'drafts',
  'versions',
  'feedback',
  'speaking',
  'ratings',
  'mistakes',
  'scores',
  'resources',
  'uses',
  'reviews',
  'recovery',
  'reasons',
  'exercises',
];
const fixed = ['targets', 'versions', 'feedback', 'speaking', 'scores', 'uses', 'recovery'];
const staticSite =
  location.hostname.endsWith('.github.io') || !!document.querySelector('meta[name="prepos-static"]');
const hosted = location.protocol !== 'file:' && !staticSite;
const state = {
  profile: null,
  ready: false,
  account: null,
  cursor: 0,
  records: new Map(),
  pending: new Map(),
  busy: false,
  failed: 0,
  failures: 0,
};
const keyOf = (k, id) => k + ':' + id;
const row = (k, id) => state.records.get(keyOf(k, id))?.data;
const all = (k) =>
  [...state.records.values()].filter((r) => r.kind === k && !r.data.deleted).map((r) => r.data);
const newest = (rs) => rs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.created - a.created);
const targets = () =>
  all('targets')
    .filter((t) => t.effective <= today())
    .sort((a, b) => b.effective.localeCompare(a.effective) || b.created - a.created)[0] || initialTargets();
const dashboard = (stage = state.profile.stage, end = today()) =>
  outcome(all('scores'), all('tasks'), targets()[stage], end, state.profile.baseWeight);
let database,
  retryTimer,
  syncDue = 0,
  dbName,
  clock = 0;
const client = localStorage.preposDevice || (localStorage.preposDevice = uid());
function storageFault(err) {
  console.warn('local_write', err.name);
  toast('保存失败，请检查设备剩余空间，暂时不要关闭此页。', true);
  throw err;
}
function openStorage(name) {
  return new Promise((ok, fail) => {
    const req = indexedDB.open('prepos-' + name, DB_VERSION);
    req.onupgradeneeded = () => {
      for (const key of ['records', 'outbox', 'audio', 'chunks', 'meta', 'exerciseMedia'])
        if (!req.result.objectStoreNames.contains(key)) req.result.createObjectStore(key);
    };
    req.onsuccess = () => {
      req.result.onversionchange = () => {
        req.result.close();
        if (database === req.result) {
          state.ready = false;
          location.reload();
        }
      };
      ok(req.result);
    };
    req.onerror = () => fail(req.error);
  });
}
function readLocal(store, key) {
  return new Promise((ok, fail) => {
    const ref = database.transaction(store).objectStore(store);
    const req = key === undefined ? ref.getAll() : ref.get(key);
    req.onsuccess = () => ok(req.result);
    req.onerror = () => fail(req.error);
  });
}
function writeLocal(ops) {
  if (!ops.length) return Promise.resolve();
  return new Promise((ok, fail) => {
    const tx = database.transaction([...new Set(ops.map((o) => o[0]))], 'readwrite');
    tx.oncomplete = () => ok();
    tx.onabort = () => fail(tx.error || new Error('存储中断'));
    for (const [table, id, v, onlyNew] of ops) {
      const db = tx.objectStore(table);
      if (v === undefined) db.delete(id);
      else if (onlyNew) db.add(v, id);
      else db.put(v, id);
    }
  }).catch(storageFault);
}
function mergeItem(item) {
  const k = keyOf(item.kind, item.data.id);
  state.records.set(k, item);
  if (item.kind === 'profile') state.profile = item.data;
}
async function commit(changes, additional = []) {
  const ops = [...additional],
    list = [];
  for (const [kind, input] of changes) {
    const id = input.id || uid(),
      key = keyOf(kind, id),
      prior = state.records.get(key),
      old = prior?.data;
    if (old && fixed.includes(kind)) throw new Error('原始证据不可更改');
    clock = Math.max(clock + 1, Date.now(), (old?.updated || 0) + 1);
    const data = { ...input, id, created: old?.created || input.created || clock, updated: clock };
    if (kind === 'mistakes' || kind === 'ratings') {
      data._fields = { ...old?._fields };
      for (const field of Object.keys(data))
        if (field !== '_fields' && JSON.stringify(data[field]) !== JSON.stringify(old?.[field]))
          data._fields[field] = clock;
    }
    const item = { kind, data, base: prior?.rev || prior?.base || 0 };
    list.push(item);
    ops.push(['records', key, item, fixed.includes(kind)]);
    if (state.account) ops.push(['outbox', key, item]);
  }
  await writeLocal(ops);
  for (const item of list) {
    mergeItem(item);
    if (state.account) state.pending.set(keyOf(item.kind, item.data.id), item);
  }
  syncLabel();
  if (state.account) scheduleSync(changes.every(([k]) => k === 'drafts') ? 5000 : 300);
  return list.map((it) => it.data);
}
const put = async (k, v) => (await commit([[k, v]]))[0];
function starterResources() {
  return [
    ['test', 'CELPIP 免费模拟练习', 'https://www.celpip.ca/free-practice-tests/', skills],
    ['free', 'CELPIP 免费备考资料', 'https://www.celpip.ca/free-resources/', skills],
    ['webinars', 'CELPIP 官方讲座与回放', 'https://www.celpip.ca/webinars-workshops/', skills],
    ['podcast', 'CELPIP 官方播客', 'https://www.celpip.ca/podcast/', ['listening', 'speaking']],
    ['format', 'CELPIP-General 考试结构', 'https://www.celpip.ca/test-format-scoring/', skills],
    [
      'listening',
      'Listening Pro · 听力指南',
      'https://www.celpip.ca/wp-content/uploads/2026/10/Listening-Pro-Study-Pack-2026.pdf',
      ['listening'],
    ],
    [
      'reading',
      'Reading Pro · 阅读指南',
      'https://www.celpip.ca/wp-content/uploads/2026/10/Reading-Pro-Study-Pack-2026.pdf',
      ['reading'],
    ],
    ['speaking', 'Speaking Pro · 口语指南', timingSources.speaking, ['speaking']],
    ['writing', 'Writing Pro · 写作指南', timingSources.writing, ['writing']],
  ].map(([id, name, url, skills]) => ({
    id: 'resource-' + id,
    name,
    url,
    skills,
    cost: '免费',
    origin: '官方',
  }));
}
async function startSpace(account, mode = 'open') {
  clearTimeout(retryTimer);
  syncDue = 0;
  database?.close();
  dbName = account ? localStorage['space-' + account.id] || account.id : localStorage.localSpace || 'device';
  if (staticSite) {
    account = null;
    dbName = 'pages-celpipos';
    mode = 'static';
  }
  database = await openStorage(dbName);
  Object.assign(state, {
    account,
    ready: false,
    profile: null,
    cursor: 0,
    pending: new Map(),
    records: new Map(),
    failed: 0,
    failures: 0,
  });
  for (const r of await readLocal('records')) mergeItem(r);
  for (const r of await readLocal('outbox')) state.pending.set(keyOf(r.kind, r.data.id), r);
  state.cursor = (await readLocal('meta', 'cursor')) || 0;
  if (mode === 'register' && account) {
    const items = [...state.records.values()].sort((a, b) => a.data.created - b.data.created);
    await writeLocal(items.map((it) => ['outbox', keyOf(it.kind, it.data.id), it]));
    for (const it of items) state.pending.set(keyOf(it.kind, it.data.id), it);
  }
  if (account && (mode === 'login' || (!state.profile && mode !== 'register'))) await pull();
  if (!state.profile) {
    const p = defaults();
    const changes = [
      ['profile', p],
      ['targets', initialTargets()],
      ...generatePlan(p).map((t) => ['tasks', t]),
      ...starterResources().map((r) => ['resources', r]),
    ];
    await commit(changes);
  }
  if (account) localStorage.preposAccount = JSON.stringify(account);
  else if (!staticSite) localStorage.removeItem('preposAccount');
  state.ready = true;
  await restoreAudio();
  await autoReview();
  if (account) scheduleSync(100);
  if (navigator.storage?.persist)
    navigator.storage
      .persist()
      .then((ok) => (state.persisted = ok))
      .catch(() => {});
}
async function request(path, data, method = data ? 'POST' : 'GET') {
  if (!hosted)
    throw new Error(
      staticSite ? 'GitHub Pages 版本只保存在本机浏览器，不提供账号同步。' : '当前为本机练习模式。',
    );
  const binary = data instanceof Blob;
  const response = await fetch(path, {
    method,
    signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(30000) : undefined,
    cache: 'no-store',
    headers: data ? { 'Content-Type': binary ? 'application/octet-stream' : 'application/json' } : {},
    body: data ? (binary ? data : JSON.stringify(data)) : undefined,
  });
  if (!response.ok) {
    const error = new Error((await response.json().catch(() => ({}))).error || '请求失败');
    error.status = response.status;
    throw error;
  }
  return response.headers.get('Content-Type')?.startsWith('audio/') ? response.blob() : response.json();
}
async function audioHash(blob) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
}
async function audioFor(v) {
  let blob = await readLocal('audio', v.id);
  if (!blob && state.account) {
    const { url } = await request('/api/audio/' + v.id + '/download', {});
    blob = await request(url);
    if (blob.size !== v.bytes || (v.sha256 && (await audioHash(blob)) !== v.sha256))
      throw new Error('下载不完整');
    await writeLocal([['audio', v.id, blob]]);
  }
  if (!blob) throw new Error('此设备没有录音文件');
  return blob;
}
async function sendAudio(v) {
  const base = '/api/audio/' + v.id + '/',
    info = { bytes: v.bytes, mime: v.mime };
  const blob = await audioFor(v);
  info.hash = v.sha256 || (await audioHash(blob));
  const { ready, urls, chunk } = await request(base + 'upload', info);
  if (ready) return;
  for (const [i, url] of urls.entries()) await request(url, blob.slice(i * chunk, (i + 1) * chunk), 'PUT');
  await request(base + 'complete', info);
}
async function pull() {
  let count,
    changed = false;
  do {
    const { items, owner } = await request('/api/sync/pull?since=' + state.cursor);
    if (owner !== state.account.id) throw Object.assign(new Error('请重新登录'), { status: 401 });
    count = items.length;
    if (!count) break;
    const incoming = [],
      ops = [];
    for (const item of items) {
      const key = keyOf(item.kind, item.data.id);
      if (state.pending.has(key) || state.records.get(key)?.rev === item.rev) continue;
      if (item.kind === 'recovery') toast('草稿发生冲突，已保留副本，可在写作页找回。');
      incoming.push(item);
      ops.push(['records', key, item]);
    }
    const cursor = items.at(-1).rev;
    await writeLocal([...ops, ['meta', 'cursor', cursor]]);
    for (const item of incoming) {
      const key = keyOf(item.kind, item.data.id);
      if (!state.pending.has(key)) mergeItem(item);
    }
    state.cursor = cursor;
    if (incoming.length) changed = true;
  } while (count === 250);
  return changed;
}
async function push(batch) {
  for (const { kind, data } of batch) if (kind === 'speaking') await sendAudio(data);
  const { items } = await request('/api/sync/push', { owner: state.account.id, client, changes: batch });
  const ack = [],
    ops = [];
  for (const [i, it] of items.entries()) {
    const key = keyOf(it.kind, it.data.id);
    if (state.pending.get(key)?.data.updated !== batch[i].data.updated) continue;
    ops.push(['records', key, it], ['outbox', key]);
    ack.push([key, it, batch[i].data.updated]);
  }
  await writeLocal(ops);
  for (const [k, item, stamp] of ack)
    if (state.pending.get(k)?.data.updated === stamp) {
      state.pending.delete(k);
      mergeItem(item);
    }
}
function scheduleSync(delay = 5000) {
  if (!state.account || !hosted || !navigator.onLine) return;
  if (syncDue && syncDue <= Date.now() + delay) return;
  clearTimeout(retryTimer);
  syncDue = Date.now() + delay;
  retryTimer = setTimeout(() => {
    syncDue = 0;
    syncNow();
  }, delay);
}
function dirtyForms() {
  return !!document.querySelector('#app form[data-dirty]');
}
document.addEventListener('input', (e) => {
  if (e.target.form) e.target.form.dataset.dirty = '1';
});
async function syncNow() {
  if (!state.ready || !state.account || state.busy || !navigator.onLine) return;
  clearTimeout(retryTimer);
  syncDue = 0;
  state.busy = true;
  syncLabel();
  let errors = 0;
  try {
    const batch = [...state.pending.values()].sort((a, b) => a.data.created - b.data.created);
    for (let i = 0; i < batch.length; ) {
      const slice = [];
      let bytes = 0;
      while (i < batch.length && slice.length < 60) {
        const length = new Blob([JSON.stringify(batch[i])]).size;
        if (bytes + length > 3500000 && slice.length) break;
        bytes += length;
        slice.push(batch[i++]);
      }
      try {
        await push(slice);
      } catch (e) {
        if (![409, 422].includes(e.status)) throw e;
        for (const entry of slice) {
          try {
            await push([entry]);
          } catch (single) {
            if (entry.kind === 'versions' && single.status === 409 && entry.data.number === 0) {
              const { id, ...copy } = entry.data;
              const key = keyOf(entry.kind, id);
              await commit(
                [['recovery', { ...copy, original: copy.attempt, id: uid() }]],
                [
                  ['records', key],
                  ['outbox', key],
                  ['meta', 'cursor', 0],
                ],
              );
              state.pending.delete(key);
              state.records.delete(key);
              state.cursor = 0;
              toast('其他设备已提交原稿，此设备内容已保留在草稿副本。');
            } else {
              errors++;
              console.warn('sync_rejected', entry.data.id, single.status);
            }
          }
        }
      }
    }
    const changed = await pull();
    state.failed = errors;
    state.failures = errors ? state.failures + 1 : 0;
    if (
      changed &&
      !document.querySelector('dialog[open]') &&
      !recording &&
      !editing &&
      !document.activeElement?.matches('input,textarea,select') &&
      !dirtyForms() &&
      (['home', 'plan', 'scores', 'review', 'resources', 'mistakes'].includes(route) ||
        (route === 'writing' && writingMode === 'start') ||
        (route === 'speaking' && speechTab === 'history'))
    )
      render();
  } catch (e) {
    state.failed = state.pending.size || 1;
    state.failures++;
    if (e.status === 401) {
      state.expired = true;
      toast('登录已过期，请重新登录后同步。');
    }
    console.warn('sync_failed', e.status || e.name);
  } finally {
    state.busy = false;
    syncLabel();
    if (!state.expired)
      scheduleSync(
        state.failed ? Math.min(120000, 2000 * 2 ** state.failures) : state.pending.size ? 1500 : 20000,
      );
  }
}
function syncLabel() {
  const target = document.querySelector('#sync-label');
  if (!target) return;
  for (const el of document.querySelectorAll('.player .audio-status')) {
    el.textContent = uploadStatus(el.closest('.player').dataset.record);
  }
  const text = !state.account
    ? '仅存本机'
    : state.expired
      ? '请重新登录'
      : state.failed
        ? '同步失败 ' + state.failed + ' 项'
        : state.busy
          ? '同步中'
          : state.pending.size
            ? '待同步 ' + state.pending.size + ' 项'
            : !navigator.onLine
              ? '离线 · 已保存'
              : '已同步';
  target.innerHTML = icon(state.account ? 'cloud' : 'drive', 16) + '<span>' + text + '</span>';
  target.classList.toggle('warn', !!state.failed);
}
async function authenticate(form) {
  if (!hosted) throw new Error('请通过启动程序打开 PrepOS 以使用同步');
  const mode = form.dataset.mode;
  const data = Object.fromEntries(new FormData(form));
  if (state.account && mode === 'register') throw new Error('已有个人账号，请登录。');
  await flushEditor();
  const owner = await request('/api/' + mode, data);
  if (mode === 'register') {
    localStorage['space-' + owner.id] = dbName;
    localStorage.localSpace = uid();
  }
  state.expired = false;
  const previousAccount = state.account;
  try {
    await startSpace(owner, mode);
  } catch (error) {
    await startSpace(previousAccount);
    throw error;
  }
  editing = null;
  writingPrompt = speechPrompt = null;
  writeAttempt = writeVersion = null;
  speechTab = 'practice';
  speechSelection = null;
  compareIds = [];
  stopPreview();
  clearInterval(editorTimer);
  modal.close();
  navigate('home');
  toast(mode === 'register' ? '个人账号已创建，本机资料开始同步。' : '已打开个人学习空间');
}
async function leaveAccount() {
  if (state.pending.size || state.busy) throw new Error('请先完成同步，以保护待上传的资料。');
  clearTimeout(retryTimer);
  await request('/api/logout', {});
  clearAccountCache();
}
async function deleteAccount(password) {
  if (!password) throw new Error('请输入当前账号密码。');
  if (state.pending.size || state.busy) throw new Error('请先完成同步，以保护待上传的资料。');
  clearTimeout(retryTimer);
  try {
    await request('/api/account', { password }, 'DELETE');
  } catch (e) {
    scheduleSync();
    throw e;
  }
  clearAccountCache();
}
function clearAccountCache() {
  clearTimeout(retryTimer);
  state.ready = false;
  modal.close();
  root.innerHTML = empty('正在清除本机账号缓存…', 'lock');
  document.getElementById('sidebar').replaceChildren();
  document.getElementById('top').replaceChildren();
  database.close();
  localStorage.removeItem('preposAccount');
  const remove = indexedDB.deleteDatabase('prepos-' + dbName);
  remove.onblocked = () => toast('请关闭其他 PrepOS 标签页以清除本机缓存。', true);
  remove.onsuccess = () => location.reload();
}
window.addEventListener('online', () => {
  syncLabel();
  scheduleSync(0);
});
window.addEventListener('offline', syncLabel);
