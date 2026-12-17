import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
const scripts = ['domain', 'exercises', 'exports', 'bank-editor'].map((name) =>
  readFileSync('src/' + name + '.js', 'utf8'),
);
const ctx = vm.createContext({
  trackActions: {},
  bankForms: {},
  bankActions: {},
  bankChanges: {},
  all: () => [],
});
const api = vm.runInContext(
  [
    ...scripts,
    '({samples,validExercise,parseExercises,bankCSV,templateExercises,scoreExercise,uniqueSets})',
  ].join('\n'),
  ctx,
);
test('All ten sets have four choices, explanations and fully correct and fully wrong outcomes', () => {
  assert.equal(api.samples.length, 10);
  assert.equal(api.samples.filter((v) => v.skill === 'reading').length, 4);
  for (const v of api.samples) {
    assert(api.validExercise(v));
    assert.equal(v.questions.length, 3);
    assert.ok(v.questions.every((q) => q.explanation.length > 0));
    const correct = v.questions.map((q) => q.answer);
    assert.equal(api.scoreExercise(v, correct).percent, 100);
    assert.equal(
      api.scoreExercise(
        v,
        correct.map((x) => (x === 'A' ? 'B' : 'A')),
      ).percent,
      0,
    );
    assert.throws(() => api.scoreExercise(v, correct.slice(1)));
  }
});
test('The bank template round-trips and CSV preserves quotes, commas, and multiline fields', () => {
  assert.equal(api.parseExercises(readFileSync('PrepOS-题库模板.csv', 'utf8')).length, 4);
  const v = structuredClone(api.templateExercises[0]);
  v.material = 'Please use the "north" door,\nopen all day.';
  const sets = api.parseExercises(api.bankCSV([v]));
  assert.equal(sets[0].material, v.material);
  assert.equal(sets[0].questions.length, 2);
  assert.equal(api.uniqueSets([...sets, ...sets]).length, 1);
  const tsv = api.bankCSV([api.templateExercises[1]]).replace(/","/g, '\t').replaceAll('"', '');
  assert.equal(api.parseExercises(tsv)[0].type, '信息匹配');
});
test('Invalid CSV is rejected without committing partial rows or allowing external source bodies', () => {
  const csv = api.bankCSV(api.templateExercises);
  assert.throws(() => api.parseExercises(csv.replace('"AI"', '"official_paid_ref"')));
  assert.throws(() => api.parseExercises(csv.replace(',"A",', ',"Z",')));
  assert.throws(() => api.parseExercises(csv.slice(0, -1)));
  assert.throws(() => api.parseExercises('科目,题目\n写作,test'));
  const out = api.bankCSV([
    { ...api.templateExercises[0], title: '=1+1', email: 'private@example.test', answers: ['a'] },
  ]);
  assert.ok(out.includes("'=1+1"));
  assert(!out.includes('private@example.test'));
});
test('Version 1 browser stores are preserved when adding exercise audio', async () => {
  const stores = new Set(['records', 'outbox', 'audio', 'chunks', 'meta']);
  const fake = {
    objectStoreNames: { contains: (k) => stores.has(k) },
    createObjectStore(k) {
      assert(!stores.has(k));
      stores.add(k);
    },
  };
  const sandbox = vm.createContext({
    location: { protocol: 'https:', hostname: 'localhost' },
    document: { querySelector: () => null, addEventListener() {} },
    window: { addEventListener() {} },
    localStorage: { preposDevice: 'test' },
    indexedDB: {
      open(name, version) {
        assert.equal(version, 2);
        const r = { result: fake };
        queueMicrotask(() => {
          r.onupgradeneeded();
          r.onsuccess();
        });
        return r;
      },
    },
  });
  await vm.runInContext(readFileSync('src/storage.js', 'utf8') + '\nopenStorage("existing")', sandbox);
  assert.equal(stores.size, 6);
  assert(stores.has('exerciseMedia'));
});
