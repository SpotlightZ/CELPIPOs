'use strict';
let bankSkill = 'listening',
  bankQuery = '',
  selectedSet = null,
  answerSheet = null,
  handoff = null;
let narration = null,
  localVoiceURL = null,
  audioParts = [],
  playToken = 0,
  importRows = null;
const inBank = (key) => row('exercises', key) && !row('exercises', key).deleted;
const bankLabel = (v) => (quizSkills.includes(v.skill) ? v.type : typeChoices(v.skill)[v.type]);
function bankHints(skill) {
  const label = subjects[skill];
  const due = dueItems().filter((m) => m.skill === skill).length;
  const relevant = all('resources').filter((r) => r.skills.includes(skill));
  relevant.sort((a, b) => a.skills.length - b.skills.length);
  return `<div class="stack">
    ${panel(
      '练习记录',
      `<div class="row">${btn('subject-score', '录入正确率', 'chart', skill, 'soft') + btn('subject-mistake', '记错题', 'plus', skill)}</div>
    <p class="hint">使用外部材料时，在这里记录结果。练习正确率单独保存。</p>${btn('subject-errors', label + '错题本 · ' + due + ' 道到期', 'mistakes', skill, 'secondary')}`,
    )}
    ${panel(label + '资料', relevant.map((r) => `<div class="bank-link">${external(r.url, r.name)}${tag(r.cost)}</div>`).join('') || empty('可加入自己的资料链接'), btn('subject-resource', '加链接', 'plus', skill, 'bare small'))}
  </div>`;
}
function bankCards(skill, admin) {
  const rows = libraryOf(skill).filter(
    (v) =>
      !admin ||
      [v.title, bankLabel(v), v.material].join(' ').toLowerCase().includes(bankQuery.trim().toLowerCase()),
  );
  const records = newest(all('scores').filter((r) => r.type === 'practice' && r.exerciseId));
  return (
    rows
      .map((v, i) => {
        const mine = inBank(v.id);
        const last = records.find((r) => r.exerciseId === v.id && r.values[skill] != null);
        return `<article class="bank-card ${skill}"><div class="bank-mark">${icon(skill, 22)}</div>
     <div class="grow"><div class="bank-caption">${esc(bankLabel(v))} · ${esc(bankOrigin[v.source])}</div>
      <h3 lang="en">${esc(v.title)}</h3>
      <small>${v.questions.length ? v.questions.length + ' 题　' : ''}${mine ? '我的题库' : '内置练习'}${last ? ' · 上次 ' + esc(last.values[skill]) + '%' : ''}</small>
     </div>
     <div class="row">${admin && mine ? btn('manage-set', '', 'more', v.id, 'bare', '编辑或移除') : ''}
     ${btn('take-set', last ? '再练习' : '开始', 'play', v.id, i === 0 ? 'primary' : 'soft')}</div></article>`;
      })
      .join('') || empty('没有符合条件的题目', 'search')
  );
}
function subjectView() {
  if (selectedSet) return answerSheet ? quizResults() : quizView();
  const list = libraryOf(route);
  return `<div class="toolbar"><div class="row">${tag(list.length + ' 组练习')}${tag(list.reduce((n, v) => n + v.questions.length, 0) + ' 道题')}</div>
    <div class="row">${btn('manage-bank', '管理题库', 'book', route) + btn('create-set', '添加练习', 'plus', route, 'primary')}</div></div>
    <div class="columns wide-left"><section class="panel">
    ${head(subjects[route] + '专项练习', '', route === 'listening' ? '用本机英语语音朗读，也可以选择自己的音频文件。' : '阅读材料后选择答案，提交后查看解析并整理错题。')}
    ${bankCards(route, false)}</section>${bankHints(route)}</div>`;
}
function bankView() {
  const count = all('exercises').length;
  return `<div class="toolbar"><div class="row">${btn('bank-template', '下载模板', 'download') + btn('bank-import', '批量导入', 'upload')}</div>
    ${btn('create-set', '添加练习', 'plus', bankSkill, 'primary')}</div>
    <div class="columns wide-left"><section class="panel">
      <div class="segmented">${skills.map((k) => btn('bank-skill', subjects[k] + ' ' + libraryOf(k).length, '', k, k === bankSkill ? 'chosen' : '')).join('')}</div>
      <div class="filters">${input('query', bankQuery, 'search', 'placeholder="按标题、材料或题型查找" aria-label="搜索练习" id="bank-search"')}</div>
      <div id="bank-list">${bankCards(bankSkill, true)}</div></section>
      <div class="stack">${panel(
        '我的新增练习',
        `<p>共保存 ${count} 组。可导出为 CSV，给另一台设备或练习伙伴导入。</p>
        ${btn('bank-export', '导出我的题目', 'download', null, 'soft')}<p class="hint">仅导出新增的题目、答案与解析，不包含个人作答、成绩和录音。</p>`,
      )}
      ${panel('添加材料', `<p>自编题或 AI 生成的非官方练习可以存入题库。每组听读材料可配多道四选一题。</p><p>官方、付费和第三方材料请保留链接或题号，在原平台作答。</p>${link('resources', '打开资源库')}`)}</div></div>`;
}
function stopNarration() {
  playToken++;
  if (narration) window.speechSynthesis?.cancel();
  narration = null;
  audioParts = [];
  const player = $('#own-audio');
  if (player && !player.paused) player.pause();
  if ($('#narration-status')) $('#narration-status').textContent = '已停止';
}
function resetExercise() {
  stopNarration();
  if (localVoiceURL) URL.revokeObjectURL(localVoiceURL);
  localVoiceURL = null;
  selectedSet = null;
  answerSheet = null;
}
function localVoices() {
  return (
    window.speechSynthesis?.getVoices().filter((v) => v.localService && /^en(?:[-_]|$)/i.test(v.lang)) || []
  );
}
function updateVoices() {
  const picker = $('#english-voice');
  if (!picker) return;
  const voices = localVoices(),
    prev = picker.value;
  const english =
    voices.find((v) => v.voiceURI === prev) ||
    voices.find((v) => /en[-_]CA/i.test(v.lang)) ||
    voices.find((v) => /en[-_]US/i.test(v.lang)) ||
    voices[0];
  picker.innerHTML = voices.length
    ? options(Object.fromEntries(voices.map((v) => [v.voiceURI, v.name + ' · ' + v.lang])), english.voiceURI)
    : '<option>未检测到本机英语语音</option>';
}
window.speechSynthesis?.addEventListener?.('voiceschanged', updateVoices);
function playText() {
  stopNarration();
  const status = $('#narration-status'),
    token = playToken;
  const engine = window.speechSynthesis;
  const voice = localVoices().find((x) => x.voiceURI === $('#english-voice').value) || localVoices()[0];
  if (!engine || !voice || !window.SpeechSynthesisUtterance) {
    status.textContent = '没有可用的本机英语语音。请安装系统英语语音，或选择本机音频。';
    return;
  }
  const rate = +$('#read-rate').value;
  audioParts = selectedSet.material.match(/[^.!?\n]+[.!?]*\s*/g) || [selectedSet.material];
  function next() {
    if (token !== playToken) return;
    if (!audioParts.length) {
      narration = null;
      status.textContent = '播放结束，可再次播放';
      return;
    }
    const t = new SpeechSynthesisUtterance(audioParts.shift().trim());
    t.voice = voice;
    t.lang = voice.lang;
    t.rate = rate;
    t.onend = next;
    t.onerror = () => {
      if (token === playToken) {
        narration = null;
        status.textContent = '朗读中断，请更换本机语音或选择音频文件。';
      }
    };
    narration = t;
    status.textContent = '正在朗读…';
    engine.speak(t);
  }
  next();
}
function listeningPlayer() {
  return `<div class="narration">
    <div class="row">${btn('play-text', '播放听力', 'play', null, 'primary') + btn('stop-text', '停止', 'stop')}
    <span role="status" id="narration-status"></span></div>
    <div class="grid">${field('本机英语语音', '<select id="english-voice"></select>') + field('朗读速度', select('speed', { 0.75: '0.75×', 1: '1×', 1.25: '1.25×' }, 1, 'id="read-rate"'))}</div>
    <details><summary>使用本机音频</summary><p class="hint">音频只保存在本机浏览器，不会上传。</p>
     <input type="file" accept="audio/*" aria-label="选择本机音频" data-change="exercise-audio" data-id="${selectedSet.id}">
     <audio id="own-audio" controls hidden></audio></details>
    <details><summary>查看听力原文</summary><div lang="en" class="passage">${esc(selectedSet.material)}</div></details>
  </div>`;
}
function passage(v) {
  if (v.skill === 'listening') return listeningPlayer();
  return v.material
    .split(/\n\n/)
    .map((part) => {
      const lines = part.split('\n');
      if (lines.length > 1 && lines.every((line) => line.split('|').length === 4)) {
        return `<div class="table-scroll"><table class="reading-table">${lines
          .map(
            (line, i) =>
              `<tr>${line
                .split('|')
                .map((cell) =>
                  i ? '<td>' + esc(cell.trim()) + '</td>' : '<th>' + esc(cell.trim()) + '</th>',
                )
                .join('')}</tr>`,
          )
          .join('')}</table></div>`;
      }
      return `<p class="passage" lang="en">${esc(part)}</p>`;
    })
    .join('');
}
function quizView() {
  const v = selectedSet;
  const questions = v.questions
    .map(
      (q, i) => `<fieldset class="quiz-question" lang="en"><legend>${i + 1}. ${esc(q.prompt)}</legend>
    ${q.options.map((o, j) => `<label><input type="radio" name="a${i}" value="${bankLetters[j]}" required><b>${bankLetters[j]}</b><span>${esc(o)}</span></label>`).join('')}</fieldset>`,
    )
    .join('');
  return `<div class="toolbar">${btn('leave-set', '全部' + subjects[v.skill] + '练习', 'back', null, 'bare')}${tag(bankOrigin[v.source])}</div>
  <div class="quiz-layout"><section class="panel quiz-material">${head(esc(v.title), tag(v.type))}${passage(v)}</section>
    ${panel('选择答案', form('quiz', '<div class="wide">' + questions + '</div>', '提交答案', v.id), tag(v.questions.length + ' 题'))}</div>`;
}
function quizResults() {
  const v = selectedSet,
    r = answerSheet;
  const notes = v.questions
    .map((q, i) => {
      const missed = r.wrong.includes(i);
      const label = (letter) => letter + ' · ' + q.options[bankLetters.indexOf(letter)];
      return `<article class="quiz-check">${tag(missed ? '答错' : '答对', missed ? 'amber' : 'good')}<h3>${i + 1}. ${esc(q.prompt)}</h3>
    ${missed ? '<p>你的答案　' + esc(label(r.answers[i])) + '</p>' : ''}
    <p>正确答案　${esc(label(q.answer))}</p>${q.explanation ? '<p class="hint">' + esc(q.explanation) + '</p>' : ''}
    ${missed && !r.saved ? field('错误原因', select('why' + i, reasonOptions(v.skill), '其他')) : ''}</article>`;
    })
    .join('');
  return `<div class="toolbar">${btn('leave-set', '返回练习列表', 'back', null, 'bare')}${btn('repeat-set', '重新练习', 'refresh')}</div>
  <div class="columns wide-left">${panel('答案与解析', r.wrong.length && !r.saved ? form('quiz-errors', '<div class="wide">' + notes + '</div>', '把 ' + r.wrong.length + ' 道错题加入错题本', v.id) : notes)}
    <div class="stack">${panel(
      esc(v.title),
      `<div class="stats quiz-stats">${stat('答对', r.correct + ' / ' + r.total) + stat('正确率', r.percent + '%')}</div>${r.saved ? '<p class="note positive">错题已加入间隔复习。</p>' : ''}<p class="hint">已保存到日常练习，只统计本组正确率。</p>
    ${btn('subject-errors', '查看错题', 'mistakes', v.skill, 'soft')}`,
    )}${panel(v.skill === 'listening' ? '听力原文' : '阅读材料', '<div class="passage" lang="en">' + esc(v.material) + '</div>')}</div></div>`;
}
function openSet(v) {
  if (!v) throw new Error('找不到这组练习。');
  if (route !== v.skill) {
    handoff = v;
    navigate(v.skill);
    return;
  }
  resetExercise();
  if (quizSkills.includes(v.skill)) selectedSet = v;
  else if (v.skill === 'speaking') {
    speechType = v.type;
    speechPrompt = { source: v.source, prompt: v.material };
    speechTab = 'practice';
  } else {
    writingType = v.type;
    writingPrompt = { source: v.source, prompt: v.material };
    editing = null;
    writingMode = 'start';
  }
  render();
  window.scrollTo(0, 0);
}
const bankActions = {
  'manage-bank': (skill) => {
    bankSkill = skill;
    bankQuery = '';
    navigate('bank');
  },
  'bank-skill': (skill) => {
    bankSkill = skill;
    bankQuery = '';
    render();
  },
  'take-set': (id) => openSet(libraryOf(route === 'bank' ? bankSkill : route).find((v) => v.id === id)),
  'repeat-set': () => openSet(selectedSet),
  'leave-set': () => {
    resetExercise();
    render();
    window.scrollTo(0, 0);
  },
  'play-text': playText,
  'stop-text': stopNarration,
  'subject-errors': (skill) => {
    mistakeSkill = skill;
    mistakeSearch = '';
    mistakeTab = 'list';
    navigate('mistakes');
  },
  'subject-mistake': (skill) => {
    mistakeSkill = skill;
    mistakeModal();
  },
  'subject-score': () => {
    scoreModal('practice');
    const f = modal.querySelector('form');
    f.elements.namedItem(route).focus();
  },
  'subject-resource': (skill) => resourceModal({ skills: [skill] }),
};
const bankForms = {
  quiz: async (d, id) => {
    const v = selectedSet;
    if (!v || v.id !== id || answerSheet) return;
    const answers = v.questions.map((_, i) => d['a' + i]);
    const summary = scoreExercise(v, answers);
    const score = {
      id: uid(),
      type: 'practice',
      date: today(),
      unit: 'percent',
      values: { [v.skill]: summary.percent },
      source: v.title + ' · ' + bankOrigin[v.source],
      exerciseId: v.id,
      answers,
      correct: summary.correct,
      total: summary.total,
    };
    const task = row('tasks', activeTask);
    await commit([['scores', score], ...(task?.skill === v.skill ? taskCompletion() : [])]);
    if (selectedSet !== v) return;
    stopNarration();
    answerSheet = { ...summary, answers, score, saved: false };
    render();
    window.scrollTo(0, 0);
  },
  'quiz-errors': async (d, id) => {
    const v = selectedSet,
      r = answerSheet;
    if (!v || id !== v.id || r.saved) return;
    const date = today();
    await commit(
      r.wrong.map((i) => {
        const q = v.questions[i],
          answer = r.answers[i];
        return [
          'mistakes',
          {
            date,
            skill: v.skill,
            source: r.score.source,
            exerciseId: v.id,
            question: v.type + ' · ' + q.prompt,
            answer: answer + ' · ' + q.options[bankLetters.indexOf(answer)],
            correct: q.answer + ' · ' + q.options[bankLetters.indexOf(q.answer)],
            reason: d['why' + i] || '其他',
            next: addDays(date, state.profile.intervals[0]),
            stage: 0,
            mastered: false,
          },
        ];
      }),
    );
    r.saved = true;
    render();
    toast('已加入错题本');
  },
};
function attachMedia(player, blob) {
  if (!player?.isConnected) return;
  if (localVoiceURL) URL.revokeObjectURL(localVoiceURL);
  localVoiceURL = URL.createObjectURL(blob);
  player.src = localVoiceURL;
  player.hidden = false;
  player.closest('details').open = true;
  player.onplay = () => {
    if (narration) {
      playToken++;
      narration = null;
      audioParts = [];
      window.speechSynthesis?.cancel();
    }
  };
}
async function bindBankMedia() {
  if (selectedSet?.skill !== 'listening' || answerSheet) return;
  updateVoices();
  const el = $('#own-audio'),
    v = selectedSet;
  try {
    const blob = await readLocal('exerciseMedia', v.id);
    if (blob && v === selectedSet && el === document.querySelector('#own-audio')) attachMedia(el, blob);
  } catch (e) {
    showError(e);
  }
}
const bankChanges = {
  'exercise-audio': async (e) => {
    const file = e.files?.[0],
      id = e.dataset.id;
    if (!file || id !== selectedSet?.id) return;
    if (!file.type.startsWith('audio/') || !file.size) throw new Error('请选择可播放的音频文件。');
    const player = $('#own-audio');
    stopNarration();
    await writeLocal([['exerciseMedia', id, file.slice(0, file.size, file.type)]]);
    attachMedia(player, file);
    toast('题目音频已保存在本机浏览器');
  },
};
document.addEventListener('input', (e) => {
  if (e.target.id === 'bank-search') {
    bankQuery = e.target.value;
    $('#bank-list').innerHTML = bankCards(bankSkill, true);
  }
});
