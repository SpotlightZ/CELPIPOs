'use strict';
function weekIndex(d) {
  return Math.floor(span(d, state.profile.start) / 7);
}
function weekName(d) {
  const n = weekIndex(d);
  return n >= 0 && n < 13 ? '第 ' + (n + 1) + ' / 13 周' : n < 0 ? '准备期' : '自主练习';
}
function weekGoal(d) {
  return row('reviews', 'week-' + monday(d))?.focus || weeks[weekIndex(d)] || '自由安排四科练习';
}
function tasksAt(date) {
  return all('tasks')
    .filter((t) => t.date === date)
    .sort((a, b) => a.order - b.order || a.created - b.created);
}
function taskRows(date) {
  const list = tasksAt(date);
  if (!list.length) return empty('当天没有任务，可添加一项练习。', 'calendar');
  return (
    list
      .map((t) => {
        const todo = t.status === 'todo',
          skill = t.skill;
        const label =
          skill === 'speaking' && t.type
            ? 'Task ' + t.type + ' · ' + state.profile.speaking[t.type - 1][0]
            : subjects[skill];
        const moved = t.original !== date ? ' · 改自 ' + fmt(t.original) : '';
        return `<article class="task ${todo ? '' : t.status}">
      <button class="task-icon ${skill}" data-action="toggle-task" data-id="${t.id}" aria-label="${todo ? '标记完成' : '撤销'} ${esc(t.title)}" title="${todo ? '标记完成' : '撤销'}">${icon(t.status === 'done' ? 'check' : skill, 23)}</button>
      <div class="grow"><h3>${esc(t.title)}</h3><div class="task-meta">${esc(label)}<span>·</span>${icon('clock', 13)} ${t.minutes} 分钟${moved}</div></div>
      ${todo ? btn('start-task', '开始', 'play', t.id, 'soft start') : btn('toggle-task', t.status === 'done' ? '已完成' : '已跳过', 'rotate', t.id, 'bare small')}
      ${btn('task-menu', '', 'more', t.id, 'bare dots', '调整任务')}</article>`;
      })
      .join('') +
    (list.every((t) => t.status === 'done')
      ? `<div class="note positive">${icon('done')} 今日练习已完成，共 ${list.reduce((a, t) => a + t.minutes, 0)} 分钟。</div>`
      : '')
  );
}
function progressBars(stats, full = false) {
  return stats.by
    .map(
      ({ k, count, minutes, plan }) =>
        `<div class="skill-line ${k}"><span><i></i>${subjects[k]}</span><div class="track"><b style="width:${Math.min(100, (100 * minutes) / (plan || 1))}%"></b></div><small>${minutes} / ${plan} 分</small>${full ? tag(count + ' 次' + (minutes < plan / 2 ? ' · 少于一半' : ''), minutes < plan / 2 ? 'amber' : '') : ''}</div>`,
    )
    .join('');
}
function dayStrip(start, day) {
  return `<div class="day-strip">${Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i),
      rows = tasksAt(date),
      current = date === today();
    return `<button type="button" class="${date === day ? 'chosen' : ''} ${current ? 'today' : ''}" data-action="day" data-id="${date}" aria-label="${fmt(date)} ${weekday(date)}" aria-pressed="${day === date}"><small>${current ? '今天' : weekday(date)}</small><b>${Number(date.slice(8))}</b><i class="${rows.length ? (rows.every((t) => t.status === 'done') ? 'all' : 'some') : ''}"></i></button>`;
  }).join('')}</div>`;
}
function focusText(result) {
  if (!result.official) return ['口语', '根据备考前自评，优先练习发音和流畅度。正式成绩差距待定。'];
  if (result.met) return ['四科达标', '最近一次正式成绩已达到四科门槛。'];
  const k = result.focus;
  return [
    subjects[k],
    '距目标还差 ' + result.gap[k] + ' 级，近 14 天已练习 ' + result.minutes[k] + ' 分钟。',
  ];
}
function homeView() {
  const p = state.profile,
    d = today(),
    day = selectedDay || d,
    start = monday(d),
    stats = totals(all('tasks'), start);
  const left = span(p.exam, d),
    date = p.exam.replace(/-/g, '.');
  const tasks = tasksAt(day),
    done = tasks.filter((t) => t.status === 'done').length,
    gap = dashboard();
  const [focus, why] = focusText(gap),
    due = dueItems().length;
  return `<section class="hero">
    <div class="hero-top">${icon('flag', 16)}${stages[p.stage]}<i></i>${weekName(d)}</div>
    <div class="countdown">${left >= 0 ? '距离考试还有' : '距离考试已过'}<strong>${Math.abs(left)}</strong>天</div>
    <button class="exam-date" data-action="exam">${icon('calendar', 15)}目标考试日　${date} ${icon('edit', 14)}</button>
  </section>
  <div class="phone-summary"><span>本周完成 <b>${stats.done.length}/${stats.rows.length}</b></span><span>本周重点 <b>${focus}</b></span></div>
  <div class="home-grid"><div class="stack">
  <section class="panel tasks-panel">
    ${head(`${day === d ? '今日任务' : fmt(day) + '任务'} ${tag(done + ' / ' + tasks.length)}`, link('plan', '查看计划'))}
    ${dayStrip(start, day)}
    <div class="tasks">${taskRows(day)}</div>
    <div class="add-mobile">${btn('add-task', '添加任务', 'plus', null, 'bare')}</div>
  </section>
  <nav class="subject-strip" aria-label="四科快捷练习">${skills.map((k) => `<a class="${k}" href="#${k}">${icon(k, 19)}${subjects[k]}</a>`).join('')}</nav>
  <a class="strip-link" data-action="due"  href="#mistakes"><span class="tile listening">${icon('mistakes', 21)}</span><div class="grow"><h3>到期复习</h3><p>${due ? due + ' 道听读错题等待复习' : '暂无到期错题'}</p></div>${icon('chevron')}</a>
  </div><div class="stack">
  <section class="panel progress">
    ${head('本周进度', link('review', '周复盘'))}
    <div class="progress-main"><div class="ring" style="--pct:${stats.rate}%"><b>${stats.rate}<small>%</small></b></div>
    <div><h3>${stats.done.length} <small>/ ${stats.rows.length} 项任务</small></h3><p>已完成 ${+(stats.spent / 60).toFixed(1)} / ${+(stats.planned / 60).toFixed(1)} 小时</p></div></div>
    <div class="skill-bars">${progressBars(stats)}</div>
  </section>
  <section class="panel focus"><div class="row"><span class="tile reading">${icon('target', 22)}</span><div class="grow"><h3>本周重点 · ${focus}</h3></div>${link('scores', '看板')}</div><p>${why}</p></section>
  </div></div>`;
}
function planView() {
  const start = selectedWeek || monday(today()),
    day = selectedDay >= start && selectedDay <= addDays(start, 6) ? selectedDay : start;
  return `<div class="toolbar"><div class="row">${btn('prev-week', '', 'prev', null, 'secondary', '上一周')}${select('week', Object.fromEntries([...new Set([start, ...weeks.map((_, i) => addDays(state.profile.start, i * 7))])].sort().map((d) => [d, weekName(d) + ' · ' + fmt(d)])), start, 'data-change="week"')}${btn('next-week', '', 'chevron', null, 'secondary', '下一周')}</div>
  <div class="row">${btn('this-week', '回到今天') + btn('add-task', '添加任务', 'plus', null, 'primary')}</div></div>
  <section class="panel">${head(esc(weekGoal(start)), btn('week-focus', '编辑重点', 'edit', start, 'bare small'))}
  ${dayStrip(start, day)}${head(fmt(day) + ' · ' + weekday(day), tag(tasksAt(day).reduce((a, t) => a + t.minutes, 0) + ' 分钟'))}${taskRows(day)}</section>
  ${panel('四科投入', progressBars(totals(all('tasks'), start), true) + '<p class="hint">用时按已完成任务的分钟数统计，可在任务中修改时长。模考和复盘另计。</p>', link('review', '每周复盘'))}`;
}
function taskTypeField(skill, type) {
  const options = {
    listening: {
      '': '从听力列表选择',
      ...Object.fromEntries(libraryOf('listening').map((v) => [v.id, v.title])),
    },
    reading: {
      '': '从阅读列表选择',
      ...Object.fromEntries(libraryOf('reading').map((v) => [v.id, v.title])),
    },
    speaking: speechNames(),
    writing: writingNames,
    review: { '': '错题复习', week: '周复盘' },
  };
  return options[skill]
    ? field('练习类型', select('type', options[skill], type || Object.keys(options[skill])[0]))
    : '';
}
function editTask(t) {
  const d = t?.date || selectedDay || today();
  show(
    t ? '调整任务' : '添加任务',
    form(
      'task',
      field(
        '任务名称',
        input('title', t?.title || '', 'text', 'required maxlength="100" placeholder="例如，给朋友提建议"'),
        true,
      ) +
        field('科目', select('skill', subjects, t?.skill || 'speaking', 'data-change="task-skill"')) +
        field('计划日期', input('date', d, 'date')) +
        `<div class="wide" id="task-type">${taskTypeField(t?.skill || 'speaking', t?.type)}</div>` +
        field('用时（分钟）', num('minutes', t?.minutes || 30)) +
        field('状态', select('status', { todo: '待做', done: '已完成', skipped: '跳过' }, t?.status)),
      t ? '保存修改' : '添加任务',
      t?.id,
      t ? btn('remove-task', '移除任务', 'trash', t.id, 'bare danger') : '',
    ),
  );
}
function taskCompletion(id = activeTask) {
  const t = row('tasks', id);
  if (!t || t.deleted || t.status !== 'todo') return [];
  return [['tasks', { ...t, status: 'done', completed: today() }]];
}
function reviewData(start) {
  const end = addDays(start, 6),
    stats = totals(all('tasks'), start),
    until = end > today() ? today() : end;
  const gap = dashboard(state.profile.stage, until);
  const errors = recentMistakes(all('mistakes'), '', 7, end);
  const [focus, why] = focusText(gap);
  const suggestion = gap.met
    ? '保持四科均衡，复习高频错误。'
    : '下周优先安排' + focus + '。' + why + (errors[0] ? ' 复习「' + errors[0][0] + '」相关错题。' : '');
  return { gap, errors, stats, suggestion, focus, why };
}
async function autoReview() {
  const d = today(),
    start = monday(d);
  for (let w = state.profile.start; w <= start; w = addDays(w, 7)) {
    if (addDays(w, 6) > d || row('reviews', 'week-' + w)?.generated) continue;
    const { suggestion, stats, errors } = reviewData(w);
    await put('reviews', {
      ...row('reviews', 'week-' + w),
      id: 'week-' + w,
      week: w,
      suggestion,
      rate: stats.rate,
      errors,
      generated: d,
    });
  }
}
function reviewView() {
  const start = reviewWeek || monday(today()),
    { stats, gap, errors, focus, suggestion, why } = reviewData(start);
  const note = row('reviews', 'week-' + start);
  return `<div class="toolbar"><div class="row">${btn('review-prev', '', 'prev', null, 'secondary', '上一周')}<b>${fmt(start)} 至 ${fmt(addDays(start, 6))}</b>${btn('review-next', '', 'chevron', null, 'secondary', '下一周')}</div>${tag(note?.generated ? '已生成周报' : '实时复盘')}</div>
  <div class="stats">${stat('完成率', stats.rate + '%', stats.done.length + ' / ' + stats.rows.length + ' 项') + stat('投入时间', stats.spent + ' 分钟', '本周计划 ' + stats.planned + ' 分钟') + stat('瓶颈科', gap.official ? focus : '待定', gap.official ? why : '暂无正式成绩')}</div>
  <div class="columns"><div class="stack">${panel('各科练习', progressBars(stats, true))}${panel('本周高频错误', reasonChart(errors) + grammarSummary(start, addDays(start, 6)))}</div>
  <div class="stack">${panel(
    '下周重点建议',
    `<p>${esc(suggestion)}</p>${gap.official ? skills.map((k) => `<div class="split"><span>${subjects[k]}</span><b>权重 ${+(gap.weights[k] / 100).toFixed(2)}</b></div>`).join('') + '<small>权重仅供下周练习参考。确认重点后，可在学习计划中调整任务。</small>' : ''}
   ${form('review', field('我的复盘结论', area('note', note?.note ?? suggestion, '复盘结论', 'required'), true) + field('下周计划重点', input('focus', weekGoal(addDays(start, 7))), true), '保存复盘并更新下周重点', start)}`,
  )}</div></div>`;
}
function goWeek(d) {
  selectedWeek = monday(d);
  selectedDay = d;
  render();
}
const planChanges = {
  'task-skill': (e) => {
    $('#task-type').innerHTML = taskTypeField(e.value);
  },
  week: (e) => goWeek(e.value),
};
const planActions = {
  day: (d) => {
    selectedDay = d;
    render();
  },
  'prev-week': () => goWeek(addDays(selectedWeek, -7)),
  'next-week': () => goWeek(addDays(selectedWeek, 7)),
  'this-week': () => goWeek(today()),
  'review-prev': () => {
    reviewWeek = addDays(reviewWeek, -7);
    render();
  },
  'review-next': () => {
    reviewWeek = addDays(reviewWeek, 7);
    render();
  },
  'add-task': () => editTask(),
  due: () => {
    mistakeTab = 'due';
    mistakeSearch = mistakeSkill = '';
    navigate('mistakes');
  },
  'remove-task': async (id) => {
    await put('tasks', { ...row('tasks', id), deleted: true });
    modal.close();
    render();
    toast('已移入设置中的回收站');
  },
  'task-edit': (id) => editTask(row('tasks', id)),
  'task-menu': (id) => {
    const t = row('tasks', id);
    show(
      t.title,
      `<div class="stack">${btn('toggle-task', t.status === 'todo' ? '标记完成' : '恢复待做', 'done', id, 'primary')}${btn('task-edit', '编辑任务或改期', 'calendar', id)}${t.status === 'todo' ? btn('skip', '跳过本次', 'arrow', id) : ''}</div>`,
    );
  },
  'toggle-task': async (id) => {
    const t = row('tasks', id);
    await put('tasks', {
      ...t,
      status: t.status === 'todo' ? 'done' : 'todo',
      completed: t.status === 'todo' ? today() : null,
    });
    modal.close();
    render();
  },
  skip: async (id) => {
    await put('tasks', { ...row('tasks', id), status: 'skipped' });
    modal.close();
    render();
  },
  'start-task': (id) => {
    activeTask = id;
    const t = row('tasks', id);
    if (t.skill === 'speaking') {
      speechType = +t.type || 1;
      speechTab = 'practice';
      speechPrompt = null;
      navigate('speaking');
    } else if (t.skill === 'writing') {
      writingType = t.type || 'email';
      writingMode = 'start';
      navigate('writing');
    } else if (t.skill === 'review' && t.type === 'week') navigate('review');
    else if (t.skill === 'mock') {
      openMock = true;
      navigate('scores');
    } else if (t.skill === 'review') {
      mistakeTab = 'due';
      mistakeSkill = '';
      navigate('mistakes');
    } else if (t.skill === 'listening' || t.skill === 'reading') {
      const set = libraryOf(t.skill).find((v) => v.id === t.type);
      if (set) openSet(set);
      else navigate(t.skill);
    } else {
      navigate(t.skill);
    }
  },
  'week-focus': (d) =>
    show('编辑本周重点', form('focus', field('重点', input('focus', weekGoal(d)), true), '保存重点', d)),
  exam: () =>
    show(
      '调整考试安排',
      form(
        'exam',
        field('考试日期', input('exam', state.profile.exam, 'date')) +
          field('当前阶段', select('stage', stages, state.profile.stage)),
      ),
    ),
};
const planForms = {
  task: async (d, id) => {
    d.title = d.title.trim();
    if (!d.title) throw new Error('请输入任务名称。');
    const prev = row('tasks', id);
    await put('tasks', {
      ...prev,
      ...d,
      edited: true,
      minutes: +d.minutes,
      order: prev?.order ?? 9,
      original: prev?.original || d.date,
      type: d.skill === 'speaking' ? Number(d.type) : d.type || '',
      completed: d.status === 'done' ? prev?.completed || today() : null,
    });
    modal.close();
    if (route === 'plan' || monday(d.date) === monday(today())) goWeek(d.date);
    else render();
    toast('已保存到 ' + fmt(d.date));
  },
  exam: async (d) => {
    await put('profile', { ...state.profile, ...d });
    modal.close();
    render();
  },
  focus: async (d, week) => {
    await put('reviews', { ...row('reviews', 'week-' + week), id: 'week-' + week, week, ...d });
    modal.close();
    render();
  },
  review: async (d, week) => {
    const next = addDays(week, 7);
    await commit([
      [
        'reviews',
        { ...row('reviews', 'week-' + week), id: 'week-' + week, week, note: d.note, generated: today() },
      ],
      ['reviews', { ...row('reviews', 'week-' + next), id: 'week-' + next, week: next, focus: d.focus }],
      ...(row('tasks', activeTask)?.skill === 'review' ? taskCompletion() : []),
    ]);
    render();
    toast('复盘已保存，下周重点已更新');
  },
};
