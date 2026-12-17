'use strict';
let writingMode = 'start',
  writingType = 'email',
  writingPrompt = null,
  editing = null,
  editorTimer,
  writeAttempt,
  writeVersion,
  filterType = '',
  filterDay = '',
  filterDim = '';
const writingNames = { email: '写邮件', survey: '回应问卷' };
const promptFor = (type) => ({ source: 'ai', prompt: prompts[type] });
function promptForm(kind, type, prev) {
  const v = prev || promptFor(type);
  show(
    '选择练习材料',
    form(
      'prompt',
      field('题目来源', select('source', promptSources, v.source, 'data-change="prompt-source"'), true) +
        `<div class="wide" id="prompt-field">${promptControl(v.source, v.prompt)}</div>` +
        `<p class="hint wide">官方与第三方材料只填写题号或链接，请在原平台查看题目。</p>`,
      '使用此题',
      kind,
      btn('choose-library', '从题库选择', 'book', kind),
    ),
  );
}
function promptControl(source, text) {
  return source.endsWith('_ref')
    ? field(
        '定位引用',
        input('prompt', text, 'text', 'required maxlength="240" placeholder="如 Practice A · Task 1"'),
      )
    : field('练习题目', area('prompt', text, '输入练习提示…', 'required rows="7"'));
}
function promptCard(v, edit = null, extra = '') {
  return `<div class="prompt"><div class="split">${tag(promptSources[v.source], v.source === 'ai' ? 'amber' : '')}${edit ? btn(edit, '换题', 'edit', null, 'bare small') : ''}</div><div class="prompt-text" lang="en">${esc(v.prompt)}</div>${extra}</div>`;
}
const versionsFor = (id) =>
  all('versions')
    .filter((v) => v.attempt === id)
    .sort((a, b) => a.number - b.number);
const essays = () => newest(all('versions').filter((v) => v.number === 0));
function restoreDraftSelection() {
  const drafts = newest(all('drafts'));
  const d = activeTask
    ? drafts.find((v) => v.task === activeTask)
    : drafts.sort((a, b) => b.updated - a.updated)[0];
  editing = d || null;
  writingMode = d ? 'edit' : 'start';
  if (d) writingType = d.type;
  else writingPrompt = null;
}
function writingHistory() {
  const drafts = newest(all('drafts'));
  const rows = essays().filter(
    (v) =>
      (!filterType || v.type === filterType) &&
      (!filterDay || v.date === filterDay) &&
      (!filterDim || all('feedback').some((f) => f.attempt === v.attempt && f.dimension === filterDim)),
  );
  const controls = `<div class="filters">${select('type', { '': '全部题型', ...writingNames }, filterType, 'aria-label="题型筛选" data-change="filter-type"')}${select('dimension', { '': '反馈维度', ...byLabels(dimensions) }, filterDim, 'aria-label="反馈筛选" data-change="filter-dim"')}${input('date', filterDay, 'date', 'aria-label="按日期筛选" data-change="filter-date"')}${filterDay || filterDim || filterType ? btn('clear-writing', '重置', '', '', 'bare small') : ''}</div>`;
  const draftList = drafts
    .map(
      (d) =>
        `<div class="entry"><div class="grow"><h3>${writingNames[d.type]} ${tag('草稿', 'amber')}</h3><p>${d.date} · ${wordCount(d.text)} 词</p></div>${btn('resume', '继续', 'edit', d.id, 'soft small')}</div>`,
    )
    .join('');
  const items = rows
    .map(
      (v) =>
        `<button class="entry full" data-action="essay" data-id="${v.attempt}"><div class="grow"><h3>${writingNames[v.type]} · ${v.date}</h3><p class="truncate">${esc(v.text.slice(0, 55))}</p><small>${versionsFor(v.attempt).length} 个版本 · ${wordCount(v.text)} 词</small></div>${icon('chevron')}</button>`,
    )
    .join('');
  const copies = newest(all('recovery'))
    .map(
      (v) =>
        `<div class="entry"><div class="grow"><h3>草稿副本</h3><small>${v.date} · ${wordCount(v.text)} 词</small></div>${btn('recover-draft', '找回', 'copy', v.id, 'soft small')}</div>`,
    )
    .join('');
  return panel(
    '写作记录',
    draftList + copies + controls + (items || empty('暂无匹配的已提交作文', 'file')),
    tag(rows.length + ' 篇'),
  );
}
function writingView() {
  if (writingMode === 'read') return essayView();
  if (writingMode === 'edit' && editing) {
    return `<div class="toolbar">${btn('new-writing', '返回工作台', 'back', null, 'bare')}<div class="row">${tag(writingNames[editing.type])}<strong id="write-clock" class="timer"></strong></div></div>
    <div class="columns writing-layout">${panel('题目', promptCard(editing))}<section class="panel">
    <div class="split"><h2>限时写作</h2><small id="saved">草稿已保存至本机</small></div>
    <textarea id="editor" class="editor" lang="en" aria-label="写作正文" placeholder="Start writing here…" spellcheck="false">${esc(editing.text)}</textarea>
    <div class="split"><span id="words"></span>${btn('submit-essay', '提交原稿', 'lock', null, 'primary')}</div>
    <p class="hint">提交后原稿永久只读。超时仍可继续写作。</p></section></div>`;
  }
  const p = writingPrompt || promptFor(writingType);
  return `<div class="columns wide-left"><div class="stack">${panel(
    '开始限时写作',
    `<div class="segmented">${Object.entries(writingNames)
      .map(([v, n], i) =>
        btn('write-type', 'Task ' + (i + 1) + ' · ' + n, '', v, v === writingType ? 'chosen' : ''),
      )
      .join('')}</div>
    ${promptCard(p, 'writing-prompt')}<div class="split"><span class="row">${icon('timer')} ${state.profile.writing[writingType]} 分钟</span>${btn('start-writing', '开始写作', 'play', null, 'primary')}</div>`,
  )}</div>${writingHistory()}</div>`;
}
function essayView() {
  const list = versionsFor(writeAttempt),
    v = list.find((x) => x.id === writeVersion) || list.at(-1),
    first = list[0];
  if (!v) {
    writingMode = 'start';
    return writingView();
  }
  writeVersion = v.id;
  const feedback = all('feedback').filter((f) => f.version === v.id);
  const versions = list
    .map((x) =>
      btn(
        'version',
        x.number ? '修改稿 v' + x.number : '原稿 v0',
        x.number ? '' : 'lock',
        x.id,
        'small ' + (x === v ? 'primary' : 'secondary'),
      ),
    )
    .join('');
  return `<div class="toolbar">${btn('new-writing', '全部作文', 'back', null, 'bare')}<div class="row">${btn('export-one', '导出', 'download', v.attempt)}${btn('revise', '另存修改稿', 'edit', v.id, 'primary')}</div></div>
   <div class="columns wide-left"><div class="stack">${panel(
     writingNames[v.type] + ' · ' + v.date,
     `<div class="row wrap">${versions}</div><p>${wordCount(v.text)} 词 · 原稿用时 ${timeStr(first.used)} ${first.overtime ? tag('超时', 'amber') : ''}</p>
   <details><summary>查看题目 · ${promptSources[v.source]}</summary>${promptCard(v)}</details>
   <div class="essay" lang="en">${esc(v.text)}</div>`,
     tag('只读'),
   )}
   ${
     v.number
       ? panel(
           '与原稿对比',
           `<div class="essay">${diffWords(first.text, v.text)
             .map(([k, t]) => (k === 'same' ? esc(t) : `<${k}>${esc(t)}</${k}>`))
             .join('')}</div>`,
           tag('红色删除 · 绿色新增'),
         )
       : ''
   }</div>
   <div>${panel('当前版本反馈', feedback.map((f) => `<div class="feedback">${tag(feedbackSources[f.source], f.source === 'ai' ? 'amber' : f.source === 'teacher' ? 'blue' : '')}<h3>${esc(f.dimension)}</h3><p class="pre">${esc(f.text)}</p></div>`).join('') || empty('可按六个维度整理反馈', 'notebook'), btn('feedback', '添加反馈', 'plus', v.id, 'soft small'))}</div></div>`;
}
let lastWrite = Promise.resolve(),
  lastSaved = 0;
function flushEditor() {
  const editor = $('#editor'),
    d = editing;
  if (!d || !editor || editor.value === d.text) return lastWrite;
  const text = editor.value;
  lastWrite = lastWrite
    .catch(() => {})
    .then(async () => {
      if (text === d.text) return;
      const latest = row('drafts', d.id);
      // A remote revision can arrive between typing and the next autosave.
      // Preserve the newer draft as well, even if the server already knows its revision.
      if (latest?.deleted) {
        const alternate = { ...d, id: uid(), text, created: Date.now(), task: null };
        const saved = await put('drafts', alternate);
        Object.assign(d, saved);
        toast('另一台设备已经提交，当前文本保存在新草稿中。', true);
        return;
      }
      const conflicts =
        latest && latest.updated !== d.updated && latest.text !== d.text && latest.text !== text
          ? [['recovery', { ...latest, id: uid(), original: d.id }]]
          : [];
      const [saved] = await commit([['drafts', { ...d, text }], ...conflicts]);
      if (conflicts.length) toast('另一设备的草稿已保留在写作记录的副本中。', true);
      Object.assign(d, saved);
      lastSaved = Date.now();
      if ($('#saved'))
        $('#saved').textContent = '本机已保存 · ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    });
  return lastWrite;
}
function bindEditor() {
  clearInterval(editorTimer);
  const editor = $('#editor');
  if (!editor) return;
  const count = () => ($('#words').textContent = wordCount(editor.value) + ' 词');
  editor.oninput = () => {
    count();
    $('#saved').textContent = '正在编辑…';
  };
  function tick() {
    if (!editing || !$('#write-clock')) return;
    const left = editing.limit - Math.floor((Date.now() - editing.started) / 1000);
    $('#write-clock').textContent = (left < 0 ? '已超时 +' : '') + timeStr(left);
    $('#write-clock').classList.toggle('danger', left < 60);
    if (Date.now() - lastSaved >= 2000) {
      lastSaved = Date.now();
      flushEditor().catch(showError);
    }
  }
  count();
  tick();
  editorTimer = setInterval(tick, 200);
}
function grammarSummary(start, end) {
  const ids = new Set(
    essays()
      .filter((e) => e.date >= start && e.date <= end)
      .map((e) => e.attempt),
  );
  const rows = aggregate(
    all('feedback').filter((f) => ids.has(f.attempt) && f.dimension === dimensions[4]),
    (x) => x.text.trim().toLowerCase(),
  );
  return rows.length ? '<h3>写作语法问题</h3>' + reasonChart(rows) : '';
}
function writingInsights() {
  const originals = essays().slice(0, 10),
    feedback = all('feedback').filter((f) => originals.some((o) => o.attempt === f.attempt));
  const mods = originals
    .map((v) => {
      const last = versionsFor(v.attempt).at(-1);
      if (last === v) return '';
      const edits = diffWords(v.text, last.text).reduce(
        (n, [k, v]) => n + (k === 'same' ? 0 : wordCount(v)),
        0,
      );
      return `<p>${v.date} · ${writingNames[v.type]} · 增删 ${edits} 词</p>`;
    })
    .join('');
  return panel(
    '写作进阶 · 最近 10 篇',
    reasonChart(aggregate(feedback, (f) => f.dimension)) +
      grammarSummary(originals.at(-1)?.date || today(), today()) +
      mods,
  );
}
const writingActions = {
  'new-writing': async () => {
    await flushEditor();
    editing = null;
    writingMode = 'start';
    writingPrompt = null;
    render();
  },
  'write-type': (id) => {
    writingType = id;
    writingPrompt = null;
    render();
  },
  'writing-prompt': () => promptForm('writing', writingType, writingPrompt),
  'start-writing': async () => {
    editing = await put('drafts', {
      ...(writingPrompt || promptFor(writingType)),
      date: today(),
      text: '',
      type: writingType,
      limit: state.profile.writing[writingType] * 60,
      started: Date.now(),
      task: activeTask,
    });
    writingMode = 'edit';
    render();
    $('#editor').focus();
  },
  resume: (id) => {
    editing = { ...row('drafts', id) };
    writingMode = 'edit';
    render();
  },
  'recover-draft': async (id) => {
    const v = row('recovery', id);
    editing = await put('drafts', {
      type: v.type,
      date: today(),
      source: v.source,
      prompt: v.prompt,
      text: v.text,
      started: Date.now(),
      limit: state.profile.writing[v.type] * 60,
    });
    writingMode = 'edit';
    render();
  },
  'submit-essay': async () => {
    await flushEditor();
    if (!editing.text.trim()) throw new Error('请先输入正文');
    const d = editing;
    if (versionsFor(d.id).length || row('drafts', d.id)?.deleted) {
      const saved = await put('drafts', { ...d, id: uid(), task: null, created: Date.now() });
      editing = saved;
      throw new Error('其他设备已提交该作文。本机内容已另存为新草稿，确认后可独立提交。');
    }
    const used = Math.floor((Date.now() - d.started) / 1000);
    const original = {
      ...d,
      attempt: d.id,
      id: uid(),
      number: 0,
      used,
      overtime: used > d.limit,
      created: Date.now(),
      date: today(),
    };
    const changes = [
      ['versions', original],
      ['drafts', { ...d, text: '', deleted: true }],
      ...taskCompletion(d.task),
    ];
    await commit(changes, [['meta', 'original:' + d.id, original.id, true]]);
    editing = null;
    activeTask = null;
    writeAttempt = d.id;
    writeVersion = original.id;
    writingMode = 'read';
    render();
    toast('原稿已锁定保存');
  },
  essay: (id) => {
    writeAttempt = id;
    writeVersion = null;
    writingMode = 'read';
    render();
  },
  version: (id) => {
    writeVersion = id;
    render();
  },
  revise: async (id) => {
    const draft = await readLocal('meta', 'revision:' + id);
    show(
      '另存修改稿',
      form(
        'revision',
        field(
          draft == null ? '每次保存都会生成新版本' : '已找回本机尚未提交的修改稿',
          area('text', draft ?? row('versions', id).text, '', 'required class="editor" lang="en"'),
          true,
        ),
        '保存新版本',
        id,
      ),
      true,
    );
    const editor = modal.querySelector('textarea');
    editor.oninput = () => writeLocal([['meta', 'revision:' + id, editor.value]]).catch(showError);
  },
  feedback: (id) =>
    show(
      '添加结构化反馈',
      form(
        'feedback',
        field('来源', select('source', feedbackSources, 'self'), true) +
          dimensions.map((dim, i) => field(dim, area('d' + i, '', '选填', 'rows="2"'), true)).join(''),
        '保存反馈',
        id,
      ),
    ),
  'clear-writing': () => {
    filterDay = filterDim = filterType = '';
    render();
  },
};
const writingForms = {
  prompt: (d, which) => {
    if (!d.prompt.trim()) throw new Error('请输入题目或定位引用');
    if (which === 'writing') writingPrompt = d;
    else speechPrompt = d;
    modal.close();
    render();
  },
  revision: async (d, id) => {
    if (!d.text.trim()) throw new Error('正文不能为空');
    const prior = row('versions', id);
    const v = await put('versions', {
      ...prior,
      id: uid(),
      created: Date.now(),
      number: versionsFor(prior.attempt).at(-1).number + 1,
      text: d.text,
    });
    await writeLocal([['meta', 'revision:' + id]]);
    writeVersion = v.id;
    modal.close();
    render();
    toast('修改稿已另存');
  },
  feedback: async (d, id) => {
    const entries = dimensions.flatMap((dimension, i) =>
      d['d' + i].trim()
        ? [
            [
              'feedback',
              {
                version: id,
                attempt: row('versions', id).attempt,
                source: d.source,
                dimension,
                text: d['d' + i].trim(),
              },
            ],
          ]
        : [],
    );
    if (!entries.length) throw new Error('请至少填写一个维度');
    await commit(entries);
    modal.close();
    render();
  },
};
const writingChanges = {
  'prompt-source': (e) =>
    ($('#prompt-field').innerHTML = promptControl(
      e.value,
      e.value === 'ai' ? prompts[route === 'writing' ? writingType : speechType] : '',
    )),
  'filter-type': (e) => {
    filterType = e.value;
    render();
  },
  'filter-dim': (e) => {
    filterDim = e.value;
    render();
  },
  'filter-date': (e) => {
    filterDay = e.value;
    render();
  },
};
