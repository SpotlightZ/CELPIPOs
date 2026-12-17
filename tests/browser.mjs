// Offline DOM integration test, with in-memory IndexedDB and MediaRecorder test doubles.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { setTimeout as wait } from 'node:timers/promises';
import { webcrypto } from 'node:crypto';
import vm from 'node:vm';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { once } from 'node:events';
const { JSDOM } = createRequire(import.meta.url)('jsdom');
const dbs = new Map();
function fakeDB(name) {
  const result = {
    close() {},
    get objectStoreNames() {
      return { contains: (key) => this[key] instanceof Map };
    },
    createObjectStore(k) {
      this[k] = new Map();
    },
    transaction() {
      const tx = {
        objectStore: (k) => {
          const get = (fn) => {
            const req = {};
            queueMicrotask(() => {
              req.result = structuredClone(fn());
              req.onsuccess?.();
            });
            return req;
          };
          const table = result[k];
          return {
            get: (id) => get(() => table.get(id)),
            getAll: () => get(() => [...table.values()]),
            add: (v, id) => {
              assert(!table.has(id), 'duplicate ' + id);
              table.set(id, structuredClone(v));
            },
            put: (v, id) => table.set(id, structuredClone(v)),
            delete: (id) => table.delete(id),
          };
        },
      };
      queueMicrotask(() => tx.oncomplete?.());
      return tx;
    },
  };
  dbs.set(name, result);
  return result;
}
const indexedDB = {
  open(name) {
    const newDB = !dbs.has(name),
      req = { result: dbs.get(name) || fakeDB(name) };
    queueMicrotask(() => {
      if (newDB) req.onupgradeneeded?.();
      req.onsuccess?.();
    });
    return req;
  },
  deleteDatabase(name) {
    dbs.delete(name);
    const req = {};
    queueMicrotask(() => req.onsuccess?.());
    return req;
  },
};
const bridge = spawn('python3', ['tests/bridge.py'], { stdio: ['pipe', 'pipe', 'inherit'] });
const replies = createInterface({ input: bridge.stdout });
let cookie = '';
// The stdin bridge processes replies in request order.
let bridgeTail = Promise.resolve();
function fetchBridge(path, opts) {
  const reply = bridgeTail.then(() => performRequest(path, opts));
  bridgeTail = reply.catch(() => {});
  return reply;
}
async function performRequest(path, { method, body }) {
  const binary = body instanceof Blob;
  const data = {
    path,
    method,
    body: binary ? Buffer.from(await body.arrayBuffer()).toString('base64') : body && JSON.parse(body),
    binary,
    cookie,
  };
  const line = once(replies, 'line');
  bridge.stdin.write(JSON.stringify(data) + '\n');
  const result = JSON.parse((await line)[0]);
  if (result.failed) throw new Error(result.failed);
  if (result.cookie) cookie = result.cookie;
  return new Response(result.binary ? Buffer.from(result.body, 'base64') : JSON.stringify(result.body), {
    headers: { 'Content-Type': result.binary ? 'audio/webm' : 'application/json' },
  });
}
const site = process.env.PREPOS_SITE;
const js = readFileSync(site ? site + '/index.html' : 'index.html', 'utf8');
const errors = [];
const dom = new JSDOM(js, {
  url: site ? 'https://spotlightz.github.io/CELPIPOs/' : 'http://localhost:8791/',
  runScripts: 'outside-only',
  pretendToBeVisual: true,
});
const w = dom.window,
  ctx = dom.getInternalVMContext();
Object.assign(w, { indexedDB, scrollTo: () => {}, Blob, structuredClone });
Object.defineProperty(w, 'crypto', { value: webcrypto });
const syncWarnings = [];
let expectNetworkFailure = false;
w.console.warn = (label, detail) => {
  if (label === 'sync_failed' && expectNetworkFailure && detail === 'TypeError') return;
  syncWarnings.push([label, detail]);
};
w.URL.createObjectURL = () => 'blob:test';
w.URL.revokeObjectURL = () => {};
w.HTMLDialogElement.prototype.showModal = function () {
  this.open = true;
};
w.HTMLDialogElement.prototype.close = function () {
  this.open = false;
};
w.addEventListener('error', (e) => {
  errors.push(e.error);
  console.error(e.error);
});
const q = (s) => w.document.querySelector(s);
const run = (code) => vm.runInContext(code, ctx);
const click = async (sel) => {
  const target = q(sel);
  assert(target, 'missing ' + sel + ' in ' + w.location.hash);
  target.click();
  await wait(12);
  assert.deepEqual(errors, []);
};
const action = (key) => click('[data-action="' + key + '"]');
const go = async (key) => {
  w.location.hash = key;
  await wait(18);
  assert.equal(run('route'), key);
};
const submit = async (name, values = {}) => {
  const f = q('form[data-form="' + name + '"]');
  assert(f, 'missing form ' + name);
  for (const [k, v] of Object.entries(values)) {
    assert(f.elements.namedItem(k), 'no field ' + k);
    f.elements.namedItem(k).value = v;
  }
  assert.ok(
    f.checkValidity(),
    'invalid ' + name + ' ' + [...f.querySelectorAll(':invalid')].map((x) => x.name),
  );
  f.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
  await wait(20);
  assert.equal(f.querySelector('.error')?.textContent || '', '');
  assert.deepEqual(errors, []);
};
try {
  for (const item of w.document.querySelectorAll('script[src]')) {
    const name = item.getAttribute('src');
    vm.runInContext(readFileSync(site ? site + '/' + name : name, 'utf8'), ctx, { filename: name });
  }
  await wait(60);
  assert(q('.tasks-panel'), q('#app').textContent);
  assert.equal(run('all("tasks").length'), 263);
  for (const page of [
    'plan',
    'listening',
    'reading',
    'bank',
    'speaking',
    'writing',
    'mistakes',
    'scores',
    'review',
    'resources',
    'settings',
    'home',
  ]) {
    await go(page);
    assert(q('#app .panel'), page);
    assert(!q('#app').innerHTML.includes('undefined'), page + ' undefined');
    assert.equal(
      run(
        'Array.from(document.querySelectorAll("[data-action]")).filter(e=>![commonActions,bankActions,planActions,writingActions,speechActions,trackActions,settingsActions].some(map=>e.dataset.action in map)).map(e=>e.dataset.action).join()',
      ),
      '',
    );
  }
  console.log('✓ All 12 pages boot and render with actions');
  assert(q('#mobile [href="#writing"]'));
  assert(q('#mobile [href="#reading"]') && q('#mobile [href="#listening"]'));
  await go('bank');
  await action('bank-import');
  const sampleCSV = run('bankCSV(templateExercises)');
  await submit('preview-bank', { paste: sampleCSV });
  assert(q('#modal').textContent.includes('新增 4 组'));
  await action('confirm-bank');
  assert.equal(run('all("exercises").length'), 4);
  assert.equal(run('uniqueSets(parseExercises(bankCSV(all("exercises")))).length'), 0);
  await click('[data-action="bank-skill"][data-id="reading"]');
  await action('create-set');
  await submit('exercise', {
    title: 'Bus stop',
    material: 'The bus stops outside the library.',
    question: 'Where is the bus stop?',
    choiceA: 'The park',
    choiceB: 'The library',
    choiceC: 'The café',
    choiceD: 'The gym',
    answer: 'B',
  });
  assert.equal(run('all("exercises").length'), 5);
  await action('manage-set');
  await action('edit-set');
  await submit('exercise', { title: 'My bus stop' });
  assert(q('#bank-list').textContent.includes('My bus stop'));
  await action('take-set');
  await wait(30);
  assert.equal(run('route'), 'reading');
  assert(q('.passage').textContent.includes('outside the library'));
  await submit('quiz', { a0: 'A' });
  assert.equal(run('answerSheet.correct'), 0);
  await submit('quiz-errors', { why0: '定位错误' });
  assert.equal(run('all("mistakes")[0].reason'), '定位错误');
  await go('listening');
  const spoken = [];
  w.speechSynthesis = {
    getVoices: () => [{ voiceURI: 'local-en', localService: true, name: 'English', lang: 'en-CA' }],
    speak: (t) => {
      spoken.push(t.text);
      t.onend();
    },
    cancel: () => {},
  };
  w.SpeechSynthesisUtterance = class {
    constructor(text) {
      this.text = text;
    }
  };
  await click('[data-id="sample-listening-1"]');
  await action('play-text');
  assert(spoken.join(' ').includes('moving company'));
  const audioInput = q('[data-change="exercise-audio"]');
  Object.defineProperty(audioInput, 'files', { value: [new Blob(['abc'], { type: 'audio/mpeg' })] });
  audioInput.dispatchEvent(new w.Event('change', { bubbles: true }));
  await wait(20);
  assert(!q('#own-audio').hidden);
  await action('leave-set');
  await click('[data-id="sample-listening-1"]');
  assert(!q('#own-audio').hidden);
  await submit('quiz', { a0: 'B', a1: 'C', a2: 'A' });
  assert.equal(run('answerSheet.percent'), 100);
  assert.equal(run('dashboard().official'), undefined);
  await go('writing');
  await action('writing-prompt');
  await action('choose-library');
  await action('choose-bank-set');
  assert(q('.prompt-text').textContent.includes('supervisor'));
  await go('speaking');
  await action('speech-prompt');
  await action('choose-library');
  await action('choose-bank-set');
  assert(q('.prompt-text').textContent.includes('cycling'));
  console.log('✓ Four-skill bank import, editing, listening, reading, scoring and mistake review');
  await go('home');
  if (site) {
    await go('settings');
    assert.equal(run('staticSite'), true);
    assert.equal(run('hosted'), false);
    assert.equal(q('[data-action="show-register"]'), null);
    assert.equal(run('state.pending.size'), 0);
    assert.deepEqual(errors, []);
    console.log('✓ Pages subdirectory runs offline without the private API');
  } else {
    await action('add-task');
    await submit('task', { title: '自定义任务', minutes: 35 });
    assert(q('#app').textContent.includes('自定义任务'));
    await action('toggle-task');
    assert(q('.task.done'));
    await action('toggle-task');
    await action('exam');
    await submit('exam', { exam: '2027-03-19' });
    assert(q('.exam-date').textContent.includes('2027.03.19'));
    console.log('✓ Task and exam changes');
    await go('writing');
    await action('start-writing');
    const first = 'I am writing to ask about our field day.';
    q('#editor').value = first;
    q('#editor').dispatchEvent(new w.Event('input'));
    await wait(2300);
    assert.equal(run('all("drafts")[0].text'), first);
    await run('startSpace(null)');
    await go('home');
    await go('writing');
    assert.equal(q('#editor').value, first);
    await action('submit-essay');
    await action('feedback');
    await submit('feedback', { d4: 'Verb agreement', source: 'teacher' });
    await action('revise');
    await submit('revision', { text: 'I am writing to ask about our upcoming trip.' });
    assert(q('ins') && q('del'));
    assert.equal(run('essays()[0].text'), first);
    assert.equal(run('all("versions").length'), 2);
    await action('new-writing');
    await action('essay');
    assert.equal(q('.essay').textContent, 'I am writing to ask about our upcoming trip.');
    assert(run('markdownEssay(essays()[0].attempt)').includes('Verb agreement'));
    console.log('✓ Local draft, recovery, read-only original, feedback, revision and diff');
    await go('mistakes');
    await action('batch');
    await submit('mistake', {
      next: run('today()'),
      source: 'Practice A',
      batch: Array.from({ length: 10 }, (_, i) => '观点 ' + i + ' | C | B | 漏掉转折').join('\n'),
    });
    assert.equal(run('dueItems().length'), 10);
    assert(q('.reason-chart').textContent.includes('10 次'));
    await action('review-mistake');
    await action('correct');
    assert.equal(run('dueItems().length'), 9);
    await action('add-mistake');
    await submit('mistake', {
      skill: 'reading',
      question: '7',
      source: 'Test B',
      answer: 'C',
      correct: 'D',
      customReason: '看漏范围',
    });
    assert.equal(run('all("reasons").length'), 1);
    console.log('✓ 10-row batch, review interval and custom reason');
    await go('scores');
    for (const type of ['practice', 'mock', 'official']) {
      await click('.lane.' + type + ' button');
      await submit('score', {
        date: run('today()'),
        source: 'A',
        speaking: 7,
        writing: 9,
        listening: 8,
        reading: 8,
      });
      if (type !== 'official') assert.equal(run('dashboard().focus'), null);
    }
    assert.equal(w.document.querySelectorAll('.score-entry').length, 5);
    assert(q('.focused'));
    await action('edit-targets');
    await submit('targets', { proficient_speaking: 10 });
    assert.equal(run('targets().proficient.speaking'), 10);
    await go('review');
    await submit('review', { note: '下周练发音' });
    assert.equal(run('all("reviews").some(r=>r.note==="下周练发音")'), true);
    console.log('✓ Independent score types, target history, weekly review');
    await go('resources');
    await action('add-resource');
    q('[name=skill]').checked = true;
    await submit('resource', { name: '练习参考', url: 'https://www.celpip.ca/' });
    await action('use-resource');
    await submit('use');
    assert.equal(run('all("uses").length'), 1);
    await go('settings');
    await submit('profile', { hours: 11, name: 'Tester' });
    await submit('timings', { prep0: 1, answer0: 1 });
    assert.equal(run('state.profile.speaking[0][2]'), 1);

    await action('device-check');
    assert.ok(q('#modal').textContent.includes('本机数据库'));
    await action('close');
    console.log('✓ Resource use and settings');
    w.navigator.mediaDevices = {
      getUserMedia: async () => ({
        active: true,
        getTracks: () => [{ stop() {} }],
        getAudioTracks: () => [{}],
      }),
    };
    w.AudioContext = class {
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
      createMediaStreamSource() {
        return { connect() {} };
      }
      createAnalyser() {
        return {
          getByteTimeDomainData(a) {
            a.fill(136);
          },
        };
      }
    };
    w.MediaRecorder = class {
      static isTypeSupported(m) {
        return m === 'audio/webm';
      }
      mimeType = 'audio/webm';
      start() {
        this.state = 'recording';
      }
      stop() {
        this.state = 'inactive';
        this.ondataavailable({ data: new Blob(['voice'], { type: this.mimeType }) });
        this.onstop();
      }
    };
    await go('speaking');
    const typePicker = q('[data-change="speech-type"]');
    typePicker.value = '5';
    typePicker.dispatchEvent(new w.Event('change', { bubbles: true }));
    await action('mic');
    await action('prepare');
    assert.equal(run('recording.phase'), 'choose');
    await click('[data-action="choose-option"][data-id="B"]');
    await action('next-choice');
    assert.equal(run('recording.phase'), 'prepare');
    assert(q('.prompt-text').textContent.includes('Option B is better'));
    await action('stop-speech');
    await run('speechChanges["speech-type"]({value:"1"})');
    await action('mic');
    await action('prepare');
    await wait(2400);
    assert(q('audio'), q('#app').textContent);
    assert.equal(run('all("speaking").length'), 1);
    await submit('rating', { s0: 4, s1: 3, s2: 5, s3: 4, phrases: 'intonation' });
    await action('rerecord');
    await action('mic');
    await action('instant');
    await action('stop-speech');
    await click('[data-id="compare"]');
    assert.equal(w.document.querySelectorAll('audio').length, 2);
    await action('speed');
    assert.equal(q('audio').playbackRate, 0.75);
    assert.equal((await run('readLocal("chunks")')).length, 0);
    console.log('✓ Simulated mic, timed and manual recordings, ratings, comparison and speed');
    assert.deepEqual(errors, []);
    await go('settings');
    w.fetch = fetchBridge;
    const account = { email: 'test@example.test', password: 'integration-dummy' };
    await action('show-register');
    const f = q('form[data-form=account]');
    f.elements.email.value = account.email;
    f.elements.password.value = account.password;
    await run('authenticate(document.querySelector("form[data-form=account]"))');
    await wait(50);
    await run('syncNow()');
    assert.equal(run('state.failed'), 0);
    assert.equal(run('state.pending.size'), 0);
    assert.equal((await run('request("/api/export")')).speaking.length, 2);
    const db0 = run('dbName');
    Object.defineProperty(w.navigator, 'onLine', { value: false, configurable: true });
    await go('writing');
    await action('start-writing');
    if (process.env.PREPOS_LONG_TEST) {
      const start = Date.now();
      for (let i = 0; i < 60; i++) {
        q('#editor').value += 'Offline paragraph ' + (i + 1) + '. ';
        q('#editor').dispatchEvent(new w.Event('input'));
        await wait(5000);
        assert.equal(run('all("drafts")[0].text'), q('#editor').value);
      }
      console.log(
        '✓ Five minute draft exercise completed in ' + ((Date.now() - start) / 1000).toFixed(1) + 's',
      );
    } else {
      q('#editor').value = 'Offline work before a refresh.';
      await run('flushEditor()');
    }
    const expectedDraft = q('#editor').value;
    assert.equal(run('state.pending.size'), 1);
    await run('startSpace(state.account)');
    await go('home');
    await go('writing');
    assert.equal(q('#editor').value, expectedDraft);
    Object.defineProperty(w.navigator, 'onLine', { value: true, configurable: true });
    w.dispatchEvent(new w.Event('online'));
    await wait(250);
    assert.equal(run('state.pending.size'), 0);
    console.log('✓ Frontend to Python registration and full sync, offline draft reload and retry');
    await go('speaking');
    Object.defineProperty(w.navigator, 'onLine', { value: false, configurable: true });
    await action('mic');
    await action('instant');
    await action('stop-speech');
    const pendingVoice = run('all("speaking").at(-1)');
    assert.equal(pendingVoice.sha256.length, 64);
    assert.equal(run('state.pending.size'), 1);
    assert.equal((await run('readLocal("audio",all("speaking").at(-1).id)')).size, 5);
    expectNetworkFailure = true;
    w.fetch = async () => {
      throw new TypeError('Simulated network failure');
    };
    Object.defineProperty(w.navigator, 'onLine', { value: true, configurable: true });
    await run('syncNow()');
    assert.equal(run('state.failed'), 1);
    assert.equal(run('state.pending.size'), 1);
    expectNetworkFailure = false;
    w.fetch = fetchBridge;
    w.dispatchEvent(new w.Event('online'));
    await wait(250);
    assert.equal(run('state.pending.size'), 0);
    assert.equal((await run('readLocal("audio",all("speaking").at(-1).id)')).size, 5);
    assert.equal(run('state.failed'), 0);
    console.log('✓ Offline recording with failed first upload and automatic retry');
    await go('settings');
    const db1 = run('state.account.id');
    w.localStorage.removeItem('space-' + db1);
    cookie = '';
    await run('startSpace(null)');
    await run("accountModal('login')");
    const login = q('form[data-form=account]');
    login.elements.email.value = account.email;
    login.elements.password.value = account.password;
    await run('authenticate(document.querySelector("form[data-form=account]"))');
    assert.notEqual(run('dbName'), db0);
    assert.equal(run('all("speaking").length'), 3);
    assert.equal((await run('audioFor(row("speaking","' + pendingVoice.id + '"))')).size, 5);
    assert.equal(await (await run('audioFor(all("speaking")[0])')).text(), 'voice');
    assert.equal(run('all("versions").length'), 2);
    assert.equal(run('all("mistakes").length'), 12);
    assert.equal(run('all("exercises").length'), 5);
    assert.equal(run('all("drafts")[0].text'), expectedDraft);
    console.log('✓ Fresh device signed audio, essay versions, mistakes and draft pull');
    await go('settings');
    run('clearAccountCache=()=>{clearTimeout(retryTimer);state.ready=false;}');
    await run('settingsForms.logout({password:"unused"})');
    assert.equal(cookie, 'prepos=');
    const loginAgain = await fetchBridge('/api/login', { method: 'POST', body: JSON.stringify(account) });
    assert.equal((await loginAgain.json()).id, db1);
    assert.equal((await run('request("/api/export")')).versions.length, 2);
    console.log('✓ UI logout preserves original account, evidence and login');
    const backup = run('({format:"PrepOS",version:1,records:Object.fromEntries(kinds.map(k=>[k,all(k)]))})');
    const files = [{ name: 'backup.json', text: async () => JSON.stringify(backup) }];
    for (const r of backup.records.speaking) {
      const b = new Blob(['voice'], { type: r.mime });
      b.name = run('speechFile(row("speaking","' + r.id + '"))');
      files.push(b);
    }
    w.localStorage.localSpace = 'new-local-space';
    await run('startSpace(null)');
    await run('importBackup')(files);
    await action('restore-confirm');
    assert.equal(run('all("speaking").length'), 3);
    assert.equal(run('all("versions").length'), 2);
    assert.equal(run('all("scores").length'), 5);
    assert.equal(run('state.profile.name'), 'Tester');
    assert.equal(run('all("exercises").length'), 5);
    assert.ok(run('csvDocument([["=formula", "a,b", 7]])').includes("'=formula"));
    console.log('✓ Portable JSON with matching audio files restores on a clean device');
    assert.deepEqual(syncWarnings, []);
  }
  assert.deepEqual(errors, []);
} finally {
  w.close();
  bridge.stdin.end();
  replies.close();
}
