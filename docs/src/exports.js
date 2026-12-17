'use strict';
function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function downloadText(text, name, mime = 'text/markdown;charset=utf-8') {
  downloadBlob(new Blob([text], { type: mime }), name);
}
function csvDocument(rows) {
  const cell = (value) => {
    let s = String(value ?? '');
    if (typeof value === 'string' && /^\s*[=+@-]/.test(s)) s = "'" + s;
    return '"' + s.replaceAll('"', '""') + '"';
  };
  return '\ufeff' + rows.map((row) => row.map(cell).join(',')).join('\r\n');
}
function exportCSV(kind) {
  const tables = {
    scores: [
      ['类别', '日期', '单位', ...skills.map((k) => subjects[k]), '来源'],
      ...newest(all('scores')).map((r) => [
        scoreNames[r.type],
        r.date,
        r.unit,
        ...skills.map((k) => r.values[k]),
        r.source,
      ]),
    ],
    mistakes: [
      ['日期', '科目', '题型', '来源', '我的答案', '正确答案', '错误原因', '下次复习', '已掌握'],
      ...newest(all('mistakes')).map((m) => [
        m.date,
        subjects[m.skill],
        m.question,
        m.source,
        m.answer,
        m.correct,
        m.reason,
        m.next,
        m.mastered ? '是' : '否',
      ]),
    ],
    tasks: [
      ['日期', '原计划日期', '科目', '内容', '用时（分钟）', '状态', '完成日期'],
      ...newest(all('tasks')).map((t) => [
        t.date,
        t.original,
        subjects[t.skill],
        t.title,
        t.minutes,
        { todo: '待做', done: '完成', skipped: '跳过' }[t.status],
        t.completed,
      ]),
    ],
    speaking: [
      ['日期', '题型', '来源', '题目或定位', '录音文件', '秒数', ...speakDims, '备注', '改进表达'],
      ...newest(all('speaking')).map((v) => {
        const r = ratingOf(v.id);
        return [
          v.date,
          v.type,
          promptSources[v.source],
          v.prompt,
          speechFile(v),
          v.seconds,
          ...speakDims.map((_, i) => r.stars[i]),
          r.note,
          r.phrases.join(' / '),
        ];
      }),
    ],
  };
  downloadText(
    csvDocument(tables[kind]),
    'PrepOS-' + kind + '-' + today() + '.csv',
    'text/csv;charset=utf-8',
  );
}
function markdownEssay(attempt) {
  const versions = versionsFor(attempt),
    first = versions[0];
  const md = [
    '# ' + writingNames[first.type] + ' · ' + first.date,
    '题目来源　' + promptSources[first.source],
    first.prompt,
    '原稿用时　' + timeStr(first.used) + ' / ' + timeStr(first.limit) + (first.overtime ? '（超时）' : ''),
  ];
  for (const v of versions) {
    md.push(
      '## ' + (v.number ? '修改稿 v' + v.number : '原稿 v0') + ' · ' + wordCount(v.text) + ' 词',
      v.text,
    );
    for (const f of all('feedback').filter((f) => f.version === v.id))
      md.push('### ' + f.dimension + ' · ' + feedbackSources[f.source], f.text);
  }
  return md.join('\n\n');
}
trackActions['export-one'] = (id) =>
  downloadText(markdownEssay(id), 'PrepOS-' + versionsFor(id)[0].date + '-' + id.slice(0, 8) + '.md');
function exportEssays() {
  if (!essays().length) throw new Error('还没有已提交的作文');
  downloadText(
    essays()
      .map((v) => markdownEssay(v.attempt))
      .join('\n\n---\n\n'),
    'PrepOS-essays-' + today() + '.md',
  );
}
function exportBackup() {
  const data = {
    format: 'PrepOS',
    version: 1,
    exportedAt: new Date().toISOString(),
    records: Object.fromEntries(kinds.map((k) => [k, all(k)])),
    files: all('speaking').map((v) => ({ id: v.id, name: speechFile(v) })),
  };
  downloadText(
    JSON.stringify(data, null, 2),
    'PrepOS-' + today() + '.json',
    'application/json;charset=utf-8',
  );
}
const safeId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,120}$/.test(id);
const validDay = (day) =>
  typeof day === 'string' &&
  /^\d{4}-\d\d-\d\d$/.test(day) &&
  Number.isFinite(Date.parse(day)) &&
  addDays(day, 0) === day;
function checkImport(k, r) {
  if (!r || !safeId(r.id) || !Number.isFinite(r.created) || !Number.isFinite(r.updated)) return false;
  if (
    (r.date || ['tasks', 'scores', 'speaking', 'uses', 'mistakes', 'versions', 'drafts'].includes(k)) &&
    !validDay(r.date)
  )
    return false;
  if (
    ['drafts', 'versions', 'speaking', 'recovery'].includes(k) &&
    (!Object.hasOwn(promptSources, r.source) ||
      typeof r.prompt !== 'string' ||
      (r.source.endsWith('_ref') && (r.prompt.length > 240 || r.prompt.includes('\n'))))
  )
    return false;
  for (const key of ['attempt', 'version', 'task', 'resource', 'originalId'])
    if (r[key] && !safeId(r[key])) return false;
  if (k === 'tasks')
    return (
      validDay(r.date) &&
      validDay(r.original) &&
      Object.hasOwn(subjects, r.skill) &&
      ['done', 'todo', 'skipped'].includes(r.status) &&
      Number.isInteger(r.minutes) &&
      (!r.type || r.skill !== 'speaking' || (Number.isInteger(r.type) && r.type >= 1 && r.type <= 8))
    );
  if (k === 'profile') {
    new Intl.DateTimeFormat('en', { timeZone: r.timezone });
    return (
      r.id === 'profile' &&
      validDay(r.exam) &&
      validDay(r.start) &&
      Object.hasOwn(stages, r.stage) &&
      r.speaking.length === 8 &&
      r.speaking.every((t) => Array.isArray(t) && typeof t[0] === 'string' && typeof t[1] === 'string') &&
      Number.isInteger(r.baseWeight) &&
      r.baseWeight >= 0 &&
      r.baseWeight <= 25 &&
      r.intervals.length === 5 &&
      typeof r.name === 'string' &&
      [
        ...r.intervals,
        r.writing.email,
        r.writing.survey,
        ...r.speaking.flatMap((v) => v.slice(2).filter((x) => x != null)),
      ].every((n) => Number.isInteger(n) && n > 0 && n <= 365)
    );
  }
  if (k === 'exercises') return validExercise(r);
  if (k === 'resources')
    return (
      ['官方', '个人添加'].includes(r.origin) &&
      ['免费', '付费'].includes(r.cost) &&
      !('body' in r) &&
      /^https?:\/\//i.test(r.url) &&
      Array.isArray(r.skills) &&
      r.skills.every((x) => skills.includes(x)) &&
      typeof r.name === 'string'
    );
  if (k === 'targets')
    return (
      validDay(r.checked) &&
      validDay(r.effective) &&
      Object.keys(stages).every((stage) =>
        skills.every((s) => Number.isInteger(r[stage][s]) && r[stage][s] >= 1 && r[stage][s] <= 12),
      )
    );
  if (k === 'scores')
    return (
      Object.hasOwn(scoreNames, r.type) &&
      ['percent', 'level'].includes(r.unit) &&
      Object.values(r.values).every(
        (v) =>
          Number.isFinite(v) &&
          (r.unit === 'percent' ? v >= 0 && v <= 100 : Number.isInteger(v) && v >= 1 && v <= 12),
      ) &&
      (r.type !== 'official' ||
        (r.manual === true && r.unit === 'level' && skills.every((s) => Number.isFinite(r.values[s]))))
    );
  if (k === 'mistakes')
    return (
      ['listening', 'reading'].includes(r.skill) &&
      Number.isInteger(r.stage) &&
      (r.mastered || validDay(r.next))
    );
  if (k === 'speaking')
    return Number.isInteger(r.type) && r.type >= 1 && r.type <= 8 && Number.isInteger(r.seconds);
  if (k === 'ratings')
    return (
      r.stars.length === 4 &&
      r.stars.every((x) => Number.isInteger(x) && x >= 1 && x <= 5) &&
      r.phrases.every((x) => typeof x === 'string')
    );
  if (k === 'versions' || k === 'drafts' || k === 'recovery')
    return (
      Object.hasOwn(writingNames, r.type) &&
      typeof r.text === 'string' &&
      (k !== 'versions' || (safeId(r.attempt) && Number.isInteger(r.number)))
    );
  if (k === 'feedback') return dimensions.includes(r.dimension) && Object.hasOwn(feedbackSources, r.source);
  return true;
}
let pendingImport;
async function importBackup(files) {
  const list = Array.from(files),
    file = list.find((f) => f.name.endsWith('.json'));
  if (!file) throw new Error('请选择 JSON 备份文件，可同时选中配套录音。');
  const data = JSON.parse(await file.text());
  if (data.format !== 'PrepOS' || data.version !== 1 || !data.records)
    throw new Error('请选择 PrepOS 的 JSON 备份。');
  const changes = [],
    ops = [],
    seen = new Set(),
    origins = new Set(all('versions').map((v) => v.attempt + ':' + v.number));
  let skipped = 0;
  const pristine =
    !state.account &&
    !all('versions').length &&
    !all('drafts').length &&
    !all('speaking').length &&
    !all('scores').length &&
    !all('mistakes').length &&
    all('tasks').every((t) => t.template && t.updated === t.created) &&
    state.profile.created === state.profile.updated;
  for (const kind of kinds) {
    for (const entry of data.records[kind] || []) {
      if (!checkImport(kind, entry)) throw new Error('备份中有不完整的记录，未进行导入。');
      const key = keyOf(kind, entry.id),
        prior = row(kind, entry.id);
      if (seen.has(key)) throw new Error('备份中存在重复记录，请检查文件。');
      seen.add(key);
      if (prior && (fixed.includes(kind) || !pristine || !['tasks', 'profile'].includes(kind))) continue;
      if (kind === 'versions') {
        const slot = entry.attempt + ':' + entry.number;
        if (origins.has(slot)) throw new Error('同一篇作文存在不同的同号版本，导入已取消。');
        origins.add(slot);
      }
      if (kind === 'speaking') {
        const audio = list.find((f) => f.name === speechFile(entry) && f.size === entry.bytes);
        if (!audio) {
          skipped++;
          continue;
        }
        if (entry.sha256 && crypto.subtle && (await audioHash(audio)) !== entry.sha256)
          throw new Error('录音与备份清单不匹配，请重新选择原文件。');
        ops.push(['audio', entry.id, audio.slice(0, audio.size, entry.mime), true]);
      }
      changes.push([kind, entry]);
    }
  }
  if (pristine && seen.has('profile:profile') && data.records.tasks?.length)
    for (const t of all('tasks'))
      if (!seen.has(keyOf('tasks', t.id))) changes.push(['tasks', { ...t, deleted: true }]);
  pendingImport = { changes, ops };
  show(
    '恢复备份',
    `<p>将恢复 ${changes.length} 条记录，包含 ${ops.length} 个录音文件。已有的原稿、录音和成绩将保留。</p>${skipped ? `<p class="note warn">未选择 ${skipped} 个配套录音，已跳过。可再次选择 JSON 和原录音一起导入。</p>` : ''}${pristine ? '<p>当前设备只有初始设置，将使用备份中的设置和任务。</p>' : ''}<div class="actions">${btn('close', '取消') + btn('restore-confirm', '确认导入', 'upload', null, 'primary')}</div>`,
  );
}
trackActions['restore-confirm'] = async () => {
  await commit(pendingImport.changes, pendingImport.ops);
  pendingImport = null;
  modal.close();
  render();
  toast('备份导入完成');
};
