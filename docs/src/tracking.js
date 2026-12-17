'use strict';
let mistakeTab = 'list',
  mistakeSkill = '',
  mistakeWindow = 14,
  mistakeSearch = '',
  scoreStage = '';
const dueItems = () =>
  all('mistakes')
    .filter((m) => !m.mastered && m.next <= today())
    .sort((a, b) => a.next.localeCompare(b.next) || b.created - a.created);
const reasonOptions = (skill) =>
  byLabels([
    ...reasons[skill],
    ...all('reasons')
      .filter((r) => r.skill === skill)
      .map((r) => r.label),
  ]);
function reasonChart(rows) {
  if (!rows.length) return empty('这段时间还没有记录', 'chart');
  const max = Math.max(1, ...rows.map((x) => x[1]));
  return `<div class="reason-chart">${rows.map(([name, n]) => `<div class="reason-item"><div class="split"><span>${esc(name)}</span><small>${n} 次</small></div><i><b style="width:${(100 * n) / max}%"></b></i></div>`).join('')}</div>`;
}
function mistakeList() {
  const queue = mistakeTab === 'due';
  const rows = (queue ? dueItems() : newest(all('mistakes'))).filter(
    (m) =>
      (!mistakeSkill || m.skill === mistakeSkill) &&
      [m.question, m.reason, m.source].join(' ').toLowerCase().includes(mistakeSearch.toLowerCase()),
  );
  return (
    rows
      .map(
        (
          m,
        ) => `<article class="mistake"><div class="split"><h3>${tag(subjects[m.skill], m.skill)} ${esc(m.question)}</h3>${tag(m.mastered ? '已掌握' : '阶段 ' + (m.stage + 1) + ' / 5', m.mastered ? 'good' : 'amber')}</div>
  <p>${esc(m.source)} · ${m.date}</p>
  ${queue ? '' : `<div class="mistake-answers"><span>我的答案　<b>${esc(m.answer)}</b></span><span>正确答案　<b>${esc(m.correct)}</b></span></div>`}
  <div class="split"><small>${queue ? '请先回忆答案' : esc(m.reason)}${m.mastered ? '' : ' · 复习日 ' + fmt(m.next)}</small><div class="row">${queue ? '' : btn('remove-mistake', '', 'trash', m.id, 'bare small', '移到回收站')}${m.mastered ? '' : btn('review-mistake', queue ? '核对答案' : '复习', 'refresh', m.id, 'soft small')}</div></div></article>`,
      )
      .join('') || empty(queue ? '暂无到期错题' : '暂无匹配的错题', 'mistakes')
  );
}
function mistakesView() {
  const summary = recentMistakes(all('mistakes'), mistakeSkill, mistakeWindow, today());
  const tabs =
    btn('mistake-tab', '全部错题', '', 'list', mistakeTab === 'list' ? 'chosen' : '') +
    btn('mistake-tab', '到期复习 · ' + dueItems().length, '', 'due', mistakeTab === 'due' ? 'chosen' : '');
  const picker = select(
    'skill',
    { '': '听力与阅读', listening: '听力', reading: '阅读' },
    mistakeSkill,
    'aria-label="筛选科目" data-change="mistake-skill"',
  );
  return `<div class="toolbar"><div class="segmented">${tabs}</div><div class="row">${btn('add-score', '记录正确率', 'scores', 'practice') + btn('batch', '批量录入', 'list') + btn('add-mistake', '记录错题', 'plus', null, 'primary')}</div></div>
  <div class="columns wide-left">${panel(mistakeTab === 'due' ? '到期复习' : '听读记录', `<div class="filters">${picker}${input('search', mistakeSearch, 'search', 'id="mistake-search" placeholder="搜索题型、来源或原因" aria-label="搜索错题"')}</div><div id="mistake-results">${mistakeList()}</div>`, link('resources', '练习材料'))}
  <div class="stack">${panel((subjects[mistakeSkill] || '听读') + '错误归因', reasonChart(summary) + `<p class="hint">按练习日期汇总，共 ${summary.reduce((n, x) => n + x[1], 0)} 道错题。</p>`, select('window', { 7: '近 7 天', 14: '近 14 天', 30: '近 30 天' }, mistakeWindow, 'data-change="mistake-window" aria-label="时间范围"'))}
  ${panel('复习间隔', `<div class="intervals">${state.profile.intervals.map((d) => tag(d + ' 天')).join(icon('chevron', 13))}</div><p class="hint">答对进入下一阶段，答错重新从第一阶段开始。</p>`, link('settings', '调整'))}</div></div>`;
}
function mistakeModal(batch = false) {
  const skill = mistakeSkill || 'listening';
  const date = today();
  const entry = batch
    ? field(
        '每行一道，用竖线或制表符分隔。最后一列可省略，默认使用上方原因。',
        area(
          'batch',
          '',
          '题型或题号 | 我的答案 | 正确答案 | 错误原因\n观点判断 1 | B | C | 漏掉转折\n观点判断 2 | C | D',
          'required rows="9"',
        ),
        true,
      )
    : field(
        '题型或题号',
        input('question', '', 'text', 'required maxlength="180" placeholder="例如，观点判断 · 第 4 题"'),
        true,
      ) +
      field('我的答案', input('answer')) +
      field('正确答案', input('correct'));
  show(
    batch ? '批量录入同一套练习' : '记录听读错题',
    form(
      'mistake',
      field(
        '科目',
        select('skill', { listening: '听力', reading: '阅读' }, skill, 'data-change="reason-skill"'),
      ) +
        field(
          '来源',
          input('source', '', 'text', 'required maxlength="180" placeholder="材料名称或定位引用"'),
        ) +
        field(
          '练习日期',
          input('date', date, 'date', 'required data-change="practice-day" max="' + date + '"'),
        ) +
        field('下次复习日期', input('next', addDays(date, state.profile.intervals[0]), 'date')) +
        field('错误原因', select('reason', reasonOptions(skill), null, 'id="reason-select"')) +
        field(
          '新增原因（选填）',
          input('customReason', '', 'text', 'maxlength="80" placeholder="填写后自动选用"'),
        ) +
        entry,
      '保存到错题本',
    ),
    batch,
  );
}
function reviewOne(id) {
  const m = row('mistakes', id);
  show(
    '核对答案',
    `<h3>${subjects[m.skill]} · ${esc(m.question)}</h3><p>${esc(m.source)}</p><div class="mistake-answers"><span>上次答案　${esc(m.answer)}</span><span>正确答案　<b>${esc(m.correct)}</b></span></div><p>错误原因　${esc(m.reason)}</p><div class="actions">${btn('incorrect', '仍需复习', 'rotate', id) + btn('correct', '本次答对', 'check', id, 'primary')}</div>`,
  );
}
async function markReviewed(id, correct) {
  const m = row('mistakes', id);
  if (m.mastered) return;
  const next = advance(m, correct, today(), state.profile.intervals);
  next.history = [...(m.history || []), { date: today(), correct }];
  const complete = row('tasks', activeTask)?.skill === 'review' && dueItems().every((v) => v.id === id);
  await commit([['mistakes', next], ...(complete ? taskCompletion() : [])]);
  modal.close();
  render();
  toast(next.mastered ? '已掌握，移出复习队列' : '下次复习 · ' + fmt(next.next));
}
function scoreModal(type = 'practice') {
  const official = type === 'official';
  const unit = type === 'practice' ? 'percent' : 'level';
  show(
    '录入' + scoreNames[type],
    form(
      'score',
      field('成绩类型', select('type', scoreNames, type, 'data-change="score-type"')) +
        field(
          official ? '考试日期' : '练习日期',
          input('date', official ? '' : today(), 'date', 'required max="' + today() + '"'),
        ) +
        field(
          '记录单位',
          select(
            'unit',
            official ? { level: '官方等级' } : { level: '等级（1–12）', percent: '正确率（%）' },
            unit,
            'data-change="score-unit"',
          ),
        ) +
        field(
          type === 'mock' ? '模考材料来源' : '来源或备注（选填）',
          input('source', '', 'text', (type === 'mock' ? 'required ' : '') + 'maxlength="180"'),
        ) +
        `<div class="fields wide" id="score-fields">${scoreFields(unit, official)}</div><p class="hint wide">${official ? '请照正式成绩单填写四科等级。保存后不能覆盖或删除。' : '只填写本次练习涉及的科目。此记录不参与达标判定。'}</p>`,
      '保存成绩',
    ),
  );
}
function scoreFields(unit, required = false) {
  return skills
    .map((k) =>
      field(
        subjects[k],
        unit === 'level' ? num(k, '', 1, 12, required ? 'required' : '') : num(k, '', 0, 100, 'step="0.01"'),
      ),
    )
    .join('');
}
function scoreTrend(type, unit) {
  const rows = newest(all('scores').filter((s) => s.type === type && s.unit === unit))
    .slice(0, 12)
    .reverse();
  if (!rows.length) return '';
  const colors = ['#4d83b3', '#c18633', '#9374b6', '#187860'],
    max = unit === 'level' ? 12 : 100;
  const lines = skills
    .map((k, j) => {
      const points = rows.flatMap((r, i) =>
        r.values[k] == null
          ? []
          : [[32 + (i * 218) / Math.max(1, rows.length - 1), 110 - (r.values[k] * 96) / max, r]],
      );
      return points.length
        ? `<polyline fill="none" stroke="${colors[j]}" stroke-width="2" points="${points.map((p) => p.slice(0, 2).join(',')).join(' ')}"/>${points.map(([x, y, v]) => `<circle cx="${x}" cy="${y}" r="3" fill="${colors[j]}"><title>${v.date} ${subjects[k]} ${v.values[k]}</title></circle>`).join('')}`
        : '';
    })
    .join('');
  return `<div class="chart"><small>${unit === 'level' ? '等级' : '正确率 %'} · 最近 ${rows.length} 次</small><svg viewBox="0 0 262 130" role="img" aria-label="${scoreNames[type]}趋势">${[0, 0.5, 1].map((f) => `<line class="gridline" x1="27" x2="255" y1="${110 - f * 96}" y2="${110 - f * 96}"/><text x="1" y="${113 - f * 96}">${max * f}</text>`).join('')}${lines}<text x="25" y="127">${rows[0].date.slice(5)}</text>${rows.length > 1 ? `<text x="221" y="127">${rows.at(-1).date.slice(5)}</text>` : ''}</svg><div class="chart-legend">${skills.map((k, i) => `<small style="color:${colors[i]}">● ${subjects[k]}</small>`).join('')}</div></div>`;
}
function scoreLane(type) {
  const rows = newest(all('scores').filter((s) => s.type === type));
  const list = rows
    .map(
      (s) =>
        `<article class="score-entry"><div class="split"><span>${s.date}</span>${tag(s.unit === 'level' ? '等级' : '正确率')}</div>${s.source ? `<small>${esc(s.source)}</small>` : ''}<div class="score-values">${skills.map((k) => `<span>${subjects[k]}<b>${s.values[k] == null ? '—' : s.values[k] + (s.unit === 'percent' ? '%' : '')}</b></span>`).join('')}</div></article>`,
    )
    .join('');
  return panel(
    scoreNames[type],
    scoreTrend(type, 'level') +
      scoreTrend(type, 'percent') +
      (list || empty('暂无' + scoreNames[type] + '记录', 'scores')),
    btn('add-score', '录入', 'plus', type, 'bare small'),
    'lane ' + type,
  );
}
function scoresView() {
  const t = targets(),
    p = state.profile,
    stage = scoreStage || p.stage;
  const result = dashboard(stage),
    actual = result.official?.values;
  const cells = skills
    .map(
      (k) =>
        `<div class="gap-line ${result.focus === k ? 'focused' : ''}"><div class="split"><b>${subjects[k]}</b>${actual ? tag(result.gap[k] ? '差 ' + result.gap[k] + ' 级' : '已达标', result.gap[k] ? 'amber' : 'good') : tag('待定')}</div><div class="gap-meter"><b style="width:${actual ? Math.min(100, (actual[k] * 100) / t[stage][k]) : 0}%"></b></div><small>目标 ${t[stage][k]} 级 · 实际 ${actual ? actual[k] + ' 级' : '待定'}</small></div>`,
    )
    .join('');
  const note = result.met ? '四科达标' : actual ? '瓶颈科 · ' + subjects[result.focus] : '待录入正式成绩';
  const hint =
    (actual
      ? '依据 ' + result.official.date + ' 正式成绩。同分差时优先关注近 14 天练习最少的一科。'
      : '仅正式成绩参与判定。') + '练习评价不属于移民局认可的正式成绩。';
  return `<div class="toolbar"><div class="segmented">${Object.keys(stages)
    .map((s) => btn('score-stage', stages[s], '', s, stage === s ? 'chosen' : ''))
    .join(
      '',
    )}</div><div class="row">${btn('edit-targets', '目标设置', 'settings') + btn('add-score', '录入成绩', 'plus', 'practice', 'primary')}</div></div>
  <section class="panel">${head(stages[stage] + ' · 四科门槛', tag(note, result.met ? 'good' : 'amber'), hint)}<div class="gap-grid">${cells}</div>
  <div class="split wrap"><small>${esc(t.source)} · 核对日期 ${t.checked}</small>${external(t.url || ruleUrl(stage), '查看规则')}</div>
  ${result.met && stage === 'proficient' && p.stage === stage ? `<div class="note positive">已达到当前目标。${btn('level-up', '切换至 Superior', 'arrow', null, 'soft')}</div>` : ''}</section>
  <div class="three-lanes">${Object.keys(scoreNames).map(scoreLane).join('')}</div>${stage === 'superior' ? writingInsights() : ''}`;
}
function editTargets() {
  const t = targets();
  const levels = (stage) =>
    skills.map((k) => field(subjects[k], num(stage + '_' + k, t[stage][k], 1, 12))).join('');
  show(
    '更新目标配置',
    form(
      'targets',
      field('当前阶段', select('stage', stages, state.profile.stage)) +
        field('规则来源', input('source', t.source, 'text', 'required maxlength="200"')) +
        field(
          '自定义规则链接（选填）',
          input('url', t.url || '', 'url', 'maxlength="400" placeholder="默认链接至澳洲内政部相应阶段页面"'),
          true,
        ) +
        field('核对日期', input('checked', today(), 'date', 'required max="' + today() + '"')) +
        field('生效日期', input('effective', today(), 'date')) +
        Object.entries(stages)
          .map(
            ([k, title]) =>
              `<fieldset class="wide"><legend>${title} · 每科最低等级</legend><div class="fields">${levels(k)}</div></fieldset>`,
          )
          .join(''),
      '保存新版本',
    ),
  );
}
const trackActions = {
  'mistake-tab': (id) => {
    mistakeTab = id;
    mistakeSearch = '';
    render();
  },
  'add-mistake': () => mistakeModal(),
  batch: () => mistakeModal(true),
  'review-mistake': reviewOne,
  correct: (id) => markReviewed(id, true),
  incorrect: (id) => markReviewed(id, false),
  'remove-mistake': async (id) => {
    await put('mistakes', { ...row('mistakes', id), deleted: true });
    render();
    toast('已移至回收站');
  },
  'add-score': (id) => scoreModal(id || 'practice'),
  'edit-targets': editTargets,
  'level-up': async () => {
    await put('profile', { ...state.profile, stage: 'superior' });
    scoreStage = '';
    render();
  },
  'score-stage': (id) => {
    scoreStage = id;
    render();
  },
};
const trackChanges = {
  'mistake-skill': (e) => {
    mistakeSkill = e.value;
    render();
  },
  'mistake-window': (e) => {
    mistakeWindow = +e.value;
    render();
  },
  'reason-skill': (e) => {
    $('#reason-select').innerHTML = options(reasonOptions(e.value));
  },
  'practice-day': (e) => {
    if (e.value) e.form.elements.next.value = addDays(e.value, state.profile.intervals[0]);
  },
  'score-type': (e) => scoreModal(e.value),
  'score-unit': (e) => {
    $('#score-fields').innerHTML = scoreFields(e.value);
  },
};
const trackForms = {
  mistake: async (d) => {
    const { date, next, skill } = d,
      source = d.source.trim(),
      reason = d.customReason.trim() || d.reason;
    const rows =
      d.batch != null
        ? d.batch
            .split(/\r?\n/)
            .filter((r) => r.trim())
            .map((line) => line.split(/[|\t]/).map((s) => s.trim()))
        : [[d.question.trim(), d.answer.trim(), d.correct.trim()]];
    if (!source || !next || !date || !rows.length) throw new Error('请填写日期、材料来源和错题');
    const entries = [],
      choices = new Set(Object.keys(reasonOptions(skill)));
    for (const [i, parts] of rows.entries()) {
      const [question, answer, correct, label] = parts,
        why = label || reason;
      if (!question || !answer || !correct || parts.length > 4 || !why || why.length > 80)
        throw new Error('请检查第 ' + (i + 1) + ' 行的题型、答案和错误原因');
      if (!choices.has(why)) {
        entries.push(['reasons', { skill, label: why }]);
        choices.add(why);
      }
      entries.push([
        'mistakes',
        { date, next, skill, source, question, answer, correct, reason: why, stage: 0, mastered: false },
      ]);
    }
    if (row('tasks', activeTask)?.skill === skill) entries.push(...taskCompletion());
    await commit(entries);
    modal.close();
    mistakeSkill = skill;
    mistakeSearch = '';
    mistakeTab = 'list';
    render();
    toast('已加入 ' + rows.length + ' 道错题');
  },
  score: async (d) => {
    const values = Object.fromEntries(
      skills.filter((k) => d[k] !== '' && d[k] != null).map((k) => [k, +d[k]]),
    );
    const { type, unit, date } = d,
      source = d.source.trim();
    if (!date || date > today() || !Object.keys(values).length)
      throw new Error('请填写实际日期及至少一科数据');
    if (type === 'official' && (unit !== 'level' || Object.keys(values).length !== 4))
      throw new Error('正式成绩需要四科等级');
    if (type === 'mock' && !source) throw new Error('请填写模考材料来源');
    if (
      Object.values(values).some((x) =>
        unit === 'level' ? !Number.isInteger(x) || x < 1 || x > 12 : !(x >= 0 && x <= 100),
      )
    )
      throw new Error('分数不在所选单位的有效范围内');
    const task = row('tasks', activeTask),
      complete =
        task && ((type === 'mock' && task.skill === 'mock') || (type === 'practice' && task.skill in values));
    await commit([
      ['scores', { type, unit, date, values, source, manual: true }],
      ...(complete ? taskCompletion() : []),
    ]);
    modal.close();
    scoreStage = '';
    render();
    toast('已保存' + scoreNames[type]);
  },
  targets: async (d) => {
    if (!d.source.trim() || (d.url && !/^https?:\/\//i.test(d.url)))
      throw new Error('请填写有效规则来源和链接');
    const t = { source: d.source.trim(), url: d.url, checked: d.checked, effective: d.effective };
    for (const stage of Object.keys(stages))
      t[stage] = Object.fromEntries(skills.map((k) => [k, +d[stage + '_' + k]]));
    await commit([
      ['targets', t],
      ['profile', { ...state.profile, stage: d.stage }],
    ]);
    modal.close();
    scoreStage = '';
    render();
    toast('目标已另存为新版本');
  },
};
document.addEventListener('input', (e) => {
  if (e.target.id === 'mistake-search') {
    mistakeSearch = e.target.value;
    $('#mistake-results').innerHTML = mistakeList();
  }
});
