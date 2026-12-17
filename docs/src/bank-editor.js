'use strict';
function questionForm(q = {}) {
  const control = (name, value, max, required = true) =>
    input(name, value ?? '', 'text', (required ? 'required ' : '') + 'maxlength="' + max + '"');
  return `<fieldset class="bank-question"><legend>选择题</legend><div class="grid">
  ${field('问题', control('question', q.prompt, 500), true)}
  ${Array.from(bankLetters, (l, i) => field('选项 ' + l, control('choice' + l, q.options?.[i], 300))).join('')}
  ${field('正确选项', select('answer', { '': '请选择', A: 'A', B: 'B', C: 'C', D: 'D' }, q.answer || '', 'required'))}
  ${field('解析（选填）', control('explanation', q.explanation, 1500, false))}
  </div>${btn('drop-question', '移除本题', 'trash', null, 'bare small')}</fieldset>`;
}
function exerciseForm(skill, v) {
  const quiz = quizSkills.includes(skill),
    types = typeChoices(skill);
  if (v && !Object.hasOwn(types, v.type)) types[v.type] = v.type;
  const body =
    field(
      '标题',
      input('title', v?.title || '', 'text', 'required maxlength="120" placeholder="例如，周末市集通知"'),
      true,
    ) +
    field('题型', select('type', types, v?.type)) +
    field('题目来源', select('source', bankOrigin, v?.source || 'self')) +
    field(
      quiz ? (skill === 'listening' ? '英文听力稿（本机朗读）' : '阅读材料') : '题目',
      area(
        'material',
        v?.material || '',
        '请填写自编内容或 AI 生成的非官方材料',
        'rows="5" required maxlength="12000"',
      ),
      true,
    ) +
    (quiz
      ? `<div class="wide" id="questions">${(v?.questions || [{}]).map(questionForm).join('')}</div><div class="wide">${btn('more-question', '再加一道题', 'plus')}</div>`
      : '') +
    '<p class="hint wide">官方或付费材料请在资源库登记链接，不要复制题目正文。仅可添加自己编写、获准使用的内容。</p>';
  show((v ? '编辑' : '添加') + subjects[skill] + '练习', form('exercise', body, '保存到题库', v?.id), true);
  modal.querySelector('form').dataset.skill = skill;
}
function uniqueSets(list, exclude = null) {
  const known = new Set([...samples, ...all('exercises')].filter((v) => v.id !== exclude).map(exerciseKey));
  return list.filter((v) => {
    const key = exerciseKey(v);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  });
}
const bankHeader = [
  '科目',
  '标题',
  '题型',
  '来源',
  '材料或题目',
  '问题',
  '选项A',
  '选项B',
  '选项C',
  '选项D',
  '答案',
  '解析',
];
function bankCSV(sets) {
  return csvDocument([
    bankHeader,
    ...sets.flatMap((v) => {
      const meta = [subjects[v.skill], v.title, v.type, v.source === 'self' ? '自编' : 'AI', v.material];
      return v.questions.length
        ? v.questions.map((q) => [...meta, q.prompt, ...q.options, q.answer, q.explanation])
        : [[...meta, ...Array(7).fill('')]];
    }),
  ]);
}
function tableRows(raw) {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n'),
    separator = text.split('\n')[0].includes('\t') ? '\t' : ',';
  const rows = [];
  let line = [],
    field = '',
    quoted = false,
    closed = false;
  for (let i = 0; i <= text.length; i++) {
    const ch = text[i] ?? '\n';
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
        closed = true;
      } else field += ch;
    } else if (ch === separator || ch === '\n') {
      line.push(field.trim().replace(/^'(?=[=+@-])/, ''));
      if (ch === '\n') {
        if (line.some(Boolean)) rows.push(line);
        line = [];
      }
      field = '';
      closed = false;
    } else if (ch === '"' && !field && !closed) quoted = true;
    else if (closed) {
      if (!/\s/.test(ch)) throw new Error('CSV 的引号后应是分隔符或换行。');
    } else field += ch;
  }
  if (quoted) throw new Error('有未闭合的引号，请检查文件。');
  return rows;
}
function parseExercises(raw) {
  const rows = tableRows(raw);
  if (!rows.length || JSON.stringify(rows.shift()) !== JSON.stringify(bankHeader))
    throw new Error('首行列名不匹配，请保留下载模板的标题行。');
  const group = new Map();
  for (const [i, line] of rows.entries()) {
    const fail = (msg) => {
      throw new Error('第 ' + (i + 2) + ' 行，' + msg);
    };
    if (line.length > bankHeader.length) fail('列数超过模板。');
    const [name, title, category, origin, material, prompt, a, b, c, d, answer, explanation = ''] = line;
    const skill = skills.find((k) => name === subjects[k] || name === k);
    if (!skill) fail('科目应为听力、阅读、口语或写作。');
    if (!title || !material || !category) fail('请检查标题、材料和题型。');
    const source = ['自编', 'self', '自编练习'].includes(origin)
      ? 'self'
      : String(origin).toLowerCase() === 'ai'
        ? 'ai'
        : null;
    if (!source) fail('来源请填自编或 AI。仅在获准时添加自有材料。');
    const type =
      skill === 'speaking'
        ? Number(category)
        : skill === 'writing'
          ? { 写邮件: 'email', 问卷回应: 'survey', 回应问卷: 'survey' }[category] || category
          : category;
    const key = JSON.stringify([skill, title, type, source, material]);
    const v = group.get(key) || { skill, title, type, source, material, questions: [] };
    if (quizSkills.includes(skill)) {
      const q = { prompt, options: [a, b, c, d], answer: answer?.toUpperCase(), explanation };
      if (!v.questions.some((x) => JSON.stringify(x) === JSON.stringify(q))) v.questions.push(q);
    } else if (line.slice(5).some(Boolean)) fail('口语和写作只填前五列。');
    if (!validExercise(v)) fail('请检查题型、问题、四个不同的选项和 A–D 答案，每组限 50 题。');
    group.set(key, v);
  }
  if (!group.size) throw new Error('没有练习内容。');
  return [...group.values()];
}
const templateExercises = [
  {
    skill: 'listening',
    title: 'Book Club',
    source: 'ai',
    type: '信息获取',
    material:
      'Our book club will meet in the garden at noon. If it rains, we will meet in the café next door.',
    questions: [
      {
        prompt: 'When does the club meet?',
        options: ['At noon', 'At sunrise', 'At sunset', 'At midnight'],
        answer: 'A',
        explanation: 'noon 表示正午。',
      },
      {
        prompt: 'Where will the members go if it rains?',
        options: ['The park', 'The café', 'The station', 'The hotel'],
        answer: 'B',
        explanation: '听清 if 引导的条件。',
      },
    ],
  },
  {
    skill: 'reading',
    title: 'Museum Entry',
    source: 'ai',
    type: '信息匹配',
    material:
      'On Sundays, museum admission is free before 11 a.m. A ticket is still required for the special exhibition.',
    questions: [
      {
        prompt: 'What still requires a ticket?',
        options: ['The lobby', 'The shop', 'The exhibition', 'The garden'],
        answer: 'C',
        explanation: '留意 still required。',
      },
    ],
  },
  {
    skill: 'writing',
    title: 'Time off',
    type: 'email',
    source: 'ai',
    material: 'Ask your supervisor for a day off, explain why, and offer a plan to cover your work.',
    questions: [],
  },
  {
    skill: 'speaking',
    title: 'Cycling to work',
    type: 1,
    source: 'ai',
    material: 'Give a friend advice about cycling to work in the winter.',
    questions: [],
  },
];
function bankTemplateButton() {
  return btn('bank-template', '下载 CSV 模板', 'download', null, 'soft small');
}
Object.assign(bankActions, {
  'create-set': (skill) => exerciseForm(skill || bankSkill),
  'more-question': () => {
    if ($$('#questions fieldset').length >= 50) {
      $('#modal .error').textContent = '每组最多 50 题，请拆为两组。';
      return;
    }
    $('#questions').insertAdjacentHTML('beforeend', questionForm());
    $('#questions fieldset:last-child input').focus();
  },
  'drop-question': (_, button) => {
    if ($$('#questions fieldset').length === 1) {
      $('#modal .error').textContent = '每组听读练习至少保留一道题。';
      return;
    }
    button.closest('fieldset').remove();
  },
  'manage-set': (id) => {
    const v = row('exercises', id);
    show(
      v.title,
      `<div class="stack">${btn('edit-set', '编辑题目', 'edit', id)}${btn('remove-set', '移到回收站', 'trash', id, 'danger')}</div>`,
    );
  },
  'edit-set': (id) => {
    const v = row('exercises', id);
    exerciseForm(v.skill, v);
  },
  'remove-set': async (id) => {
    await put('exercises', { ...row('exercises', id), deleted: true });
    modal.close();
    render();
    toast('已移至回收站，原有练习记录保留');
  },
  'bank-template': () =>
    downloadText(bankCSV(templateExercises), 'PrepOS-题库模板.csv', 'text/csv;charset=utf-8'),
  'bank-export': () => {
    const rows = all('exercises');
    if (!rows.length) throw new Error('尚未添加自编练习，请先添加或下载模板。');
    downloadText(bankCSV(rows), 'PrepOS-我的题库.csv', 'text/csv;charset=utf-8');
  },
  'bank-import': () => {
    importRows = null;
    show(
      '批量导入练习',
      `<p>用 Excel 或 Numbers 填好模板并另存为 UTF-8 CSV，或连同表头一起粘贴。相同的前五列会合并为一组。</p>
      <p>听读每行一道选择题。口语题型填 1–8，写作填 email 或 survey，后两科只填前五列。来源填「自编」或「AI」。</p>
      ${bankTemplateButton()}
      ${form('preview-bank', field('选择文件', '<input name="csv" type="file" accept=".csv,.tsv,text/csv">', true) + field('或粘贴表格', area('paste', '', '含标题行的 12 列', 'rows="5"'), true), '预览导入')}`,
    );
  },
  'confirm-bank': async () => {
    if (!importRows) return;
    const incoming = uniqueSets(importRows);
    if (incoming.length) await commit(incoming.map((v) => ['exercises', v]));
    bankQuery = '';
    bankSkill = importRows[0].skill;
    importRows = null;
    modal.close();
    render();
    toast('已新增 ' + incoming.length + ' 组练习');
  },
  'choose-library': (skill) => openBankPicker(skill),
  'choose-bank-set': (id) => {
    const v = libraryOf(route).find((item) => item.id === id);
    modal.close();
    openSet(v);
  },
});
bankForms.exercise = async (d, id, formEl) => {
  const skill = formEl.dataset.skill;
  const questions = [...formEl.querySelectorAll('.bank-question')].map((el) => {
    const value = (k) => el.querySelector('[name="' + k + '"]').value.trim();
    return {
      prompt: value('question'),
      options: Array.from(bankLetters, (l) => value('choice' + l)),
      answer: value('answer'),
      explanation: value('explanation'),
    };
  });
  const v = {
    skill,
    title: d.title.trim(),
    material: d.material.trim(),
    source: d.source,
    type: skill === 'speaking' ? +d.type : d.type,
    questions,
  };
  if (!validExercise(v)) throw new Error('请填写有效的题型、来源、标题和题目。');
  if (!uniqueSets([v], id).length) throw new Error('此题已在题库中。');
  await put('exercises', { ...v, id });
  modal.close();
  render();
  toast('已保存到' + subjects[skill] + '题库');
};
bankForms['preview-bank'] = async (d, id, formEl) => {
  const file = formEl.elements.csv.files?.[0],
    sets = parseExercises(file ? await file.text() : d.paste);
  importRows = uniqueSets(sets);
  if (!importRows.length) throw new Error('这些题目都已在题库中。');
  const rows = importRows;
  show(
    '确认导入',
    `<p>将新增 ${rows.length} 组，共 ${rows.reduce((n, v) => n + (v.questions.length || 1), 0)} 题。重复题目会跳过。</p>
    ${rows
      .slice(0, 10)
      .map(
        (v) =>
          `<div class="entry"><span class="tile ${v.skill}">${subjects[v.skill]}</span><span class="grow">${esc(v.title)}</span><small>${v.questions.length || 1} 题</small></div>`,
      )
      .join('')}
    <div class="actions">${btn('close', '取消') + btn('confirm-bank', '确认导入', 'upload', null, 'primary')}</div>`,
  );
};
function openBankPicker(skill) {
  const sets = libraryOf(skill);
  show(
    '从' + subjects[skill] + '题库选题',
    `<p>题目来自内置练习或你已添加的内容。</p>
    ${sets.map((v) => `<button class="entry full" data-action="choose-bank-set" data-id="${esc(v.id)}"><span class="tile ${v.skill}">${icon(v.skill, 19)}</span><span class="grow"><b>${esc(v.title)}</b><small>${esc(bankLabel(v))} · ${esc(bankOrigin[v.source])}</small></span>${icon('chevron')}</button>`).join('')}
    <div class="actions">${btn('manage-bank', '管理与添加题目', 'book', skill, 'secondary')}</div>`,
  );
}
