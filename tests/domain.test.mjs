import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const ctx = vm.createContext({});
const d = vm.runInContext(
  readFileSync('src/domain.js', 'utf8') +
    '\n;({defaults,initialTargets,generatePlan,totals,addDays,monday,advance,wordCount,diffWords,recentMistakes,outcome,skills});',
  ctx,
);
const normalize = (x) => JSON.parse(JSON.stringify(x));
const now = '2026-12-16';
const target = d.initialTargets().proficient;
const score = (values, date = now) => ({ values, type: 'official', date, created: 1 });
test('13 complete Monday–Sunday weeks, stable IDs, schedule scaling and all eight speaking tasks', () => {
  const profile = { ...d.defaults(), start: d.monday(now) };
  const tasks = d.generatePlan(profile);
  assert.equal(new Set(tasks.map((x) => x.id)).size, tasks.length);
  assert.equal(new Set(tasks.map((x) => x.date)).size, 91);
  assert.equal(new Set(tasks.filter((t) => t.skill === 'speaking').map((t) => t.type)).size, 8);
  assert.equal(tasks.filter((t) => t.skill === 'mock').length, 5);
  for (const minutes of [120, 600, 630, 720]) {
    const rows = d.generatePlan({ ...profile, minutes });
    for (let i = 0; i < 13; i++)
      assert.equal(d.totals(rows, d.addDays(profile.start, i * 7)).planned, minutes);
    assert.ok(rows.every((t) => t.minutes > 0));
  }
  assert.equal(d.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(d.monday('2028-01-02'), '2027-12-27');
});
test('Practice percentages and mocks never enter gap calculations', () => {
  const records = ['practice', 'mock'].map((type) => ({ ...score(target), type }));
  const r = d.outcome(records, [], target, now);
  assert.equal(r.focus, null);
  assert.equal(r.met, false);
  assert.equal(r.gap.speaking, null);
  assert.equal(d.outcome([...records, score(target, '2026-12-15')], [], target, now).met, true);
});
test('Latest official result, capped gap, and least practice in inclusive 14-day window', () => {
  const tasks = [
    ['writing', 15, 0],
    ['listening', 30, -13],
    ['speaking', 60, -14],
  ].map(([skill, minutes, days]) => ({ skill, minutes, date: d.addDays(now, days), status: 'done' }));
  const result = d.outcome(
    [score(target, '2026-12-15'), score({ speaking: 7, writing: 9, reading: 10, listening: 8 })],
    tasks,
    target,
    now,
  );
  assert.deepEqual(normalize(result.gap), { listening: 1, reading: 0, writing: 1, speaking: 1 });
  assert.equal(result.focus, 'speaking');
  assert.equal(result.minutes.speaking, 0);
  assert.equal(result.weights.reading, 10);
  assert.equal(result.weights.speaking, 40);
  assert.ok(Object.values(d.outcome([score(target)], [], target, now).weights).every((x) => x === 25));
});
test('Spacing resets on incorrect answers, ends only after all five stages', () => {
  let m = { stage: 0 };
  const intervals = d.defaults().intervals;
  for (let i = 1; i < 5; i++) {
    m = d.advance(m, true, now, intervals);
    assert.equal(m.next, d.addDays(now, intervals[i]));
    assert.equal(m.mastered, false);
  }
  const done = d.advance(m, true, now, intervals);
  assert.equal(done.mastered, true);
  assert.equal(done.next, null);
  const retry = d.advance(m, false, now, intervals);
  assert.equal(retry.stage, 0);
  assert.equal(retry.next, d.addDays(now, 1));
});
test('Mistakes counted by date, subject and reason with no future entries', () => {
  const rows = [-14, -13, -10, -1, 0, 1].map((n) => ({
    skill: 'listening',
    date: d.addDays(now, n),
    reason: '连读',
  }));
  rows.push({ skill: 'reading', date: now, reason: '定位' });
  for (const [days, n] of [
    [7, 2],
    [14, 4],
    [30, 5],
  ])
    assert.deepEqual(normalize(d.recentMistakes(rows, 'listening', days, now)), [['连读', n]]);
});
test('Word count and word diff preserve both inputs, including punctuation and whitespace', () => {
  const a = "I've been here.\nThis text is old.",
    b = "I've been here!\nThis new text is actually better.";
  assert.equal(d.wordCount("Don't re-write     5 notes!"), 4);
  const edits = d.diffWords(a, b);
  for (const [filter, want] of [
    ['ins', a],
    ['del', b],
  ])
    assert.equal(
      edits
        .filter(([k]) => k !== filter)
        .map((x) => x[1])
        .join(''),
      want,
    );
  assert.ok(edits.some(([k, v]) => k === 'del' && v === 'old'));
});
test('Speaking task 5 has two prep stages followed by one answer, writing totals 53 minutes', () => {
  const config = d.defaults();
  assert.deepEqual(normalize(config.speaking[4].slice(2)), [60, 60, 60]);
  assert.deepEqual(normalize(config.writing), { email: 27, survey: 26 });
});
