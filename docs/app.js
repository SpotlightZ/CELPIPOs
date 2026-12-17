'use strict';
const $ = (s) => document.querySelector(s),
  $$ = (s) => Array.from(document.querySelectorAll(s));
const root = $('#app'),
  modal = $('#modal');
const pages = {
  home: '今日概览',
  plan: '学习计划',
  listening: '听力练习',
  reading: '阅读练习',
  speaking: '口语练习室',
  writing: '写作工作台',
  mistakes: '听读错题本',
  scores: '成绩看板',
  review: '每周复盘',
  bank: '我的题库',
  resources: '资源库',
  settings: '设置与备份',
};
let openMock = false,
  route = 'home',
  activeTask = null,
  toastTimeout,
  selectedDay,
  selectedWeek,
  reviewWeek;
const esc = (x = '') =>
  String(x ?? '').replace(
    /[<>"'&]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const attr = (key, value) => (value == null ? '' : ` data-${key}="${esc(value)}"`);
const btn = (action, label, ico = '', id = null, cls = 'secondary', title = label) =>
  `<button type="button" class="btn ${cls}" data-action="${action}"${attr('id', id)} title="${esc(title)}" aria-label="${esc(title)}">${ico ? icon(ico, cls.includes('tiny') ? 15 : 17) : ''}${label ? `<span>${esc(label)}</span>` : ''}</button>`;
const link = (k, name = pages[k], cls = 'link') =>
  `<a href="#${k}" class="${cls}">${esc(name)}${icon('chevron', 15)}</a>`;
const external = (href, text) =>
  /^https?:\/\//i.test(href)
    ? `<a href="${esc(href)}" class="link" target="_blank" rel="noopener noreferrer">${esc(text)}${icon('external', 15)}</a>`
    : '';
const tag = (text, cls = '') => `<span class="tag ${cls}">${esc(text)}</span>`;
const empty = (msg, ico = 'folder') => `<div class="empty">${icon(ico, 25)}<span>${esc(msg)}</span></div>`;
const stat = (key, value, sub = '') =>
  `<div class="stat"><span>${esc(key)}</span><strong>${esc(value)}</strong><small>${esc(sub)}</small></div>`;
const head = (title, actions = '', note = '') =>
  `<div class="section-head"><div><h2>${title}</h2>${note ? `<p>${esc(note)}</p>` : ''}</div>${actions}</div>`;
const panel = (title, body, actions = '', cls = '') =>
  `<section class="panel ${cls}">${head(title, actions)}${body}</section>`;
const field = (label, control, wide = false) =>
  `<label class="field ${wide ? 'wide' : ''}"><span>${esc(label)}</span>${control}</label>`;
const input = (name, value = '', type = 'text', extra = 'required') =>
  `<input type="${type}" name="${name}" value="${esc(value)}" ${extra}>`;
const num = (name, n, min = 1, max = 1440, extra = 'required') =>
  input(name, n, 'number', `min="${min}" max="${max}" ${extra}`);
const options = (obj, val) =>
  Object.entries(obj)
    .map(([v, n]) => `<option value="${esc(v)}" ${String(val) === v ? 'selected' : ''}>${esc(n)}</option>`)
    .join('');
const select = (name, obj, val, extra = '') =>
  `<select name="${name}" ${extra}>${options(obj, val)}</select>`;
const area = (name, value = '', hint = '', extra = '') =>
  `<textarea name="${name}" placeholder="${esc(hint)}" ${extra}>${esc(value)}</textarea>`;
const actions = (label = '保存', extra = '') =>
  `<div class="actions">${extra}<button class="btn primary" type="submit">${esc(label)}</button></div>`;
const form = (name, body, label = '保存', id = null, extra = '') =>
  `<form data-form="${name}"${attr('id', id)}><div class="grid">${body}</div><div class="error" role="alert"></div>${actions(label, extra)}</form>`;
const byLabels = (xs) => Object.fromEntries(xs.map((x) => [x, x]));
function show(title, html, wide = false) {
  modal.className = wide ? 'big' : '';
  modal.innerHTML = `<div class="modal-head"><h2 id="modal-heading">${esc(title)}</h2>${btn('close', '', 'close', null, 'bare', '关闭')}</div><div class="modal-content">${html}</div>`;
  if (!modal.open) modal.showModal();
}
function toast(text, keep = false) {
  const node = $('#toast');
  node.textContent = text;
  node.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => node.classList.remove('visible'), keep ? 7500 : 3000);
}
function navigation(key) {
  return `<a class="nav-item ${route === key ? 'current' : ''}" href="#${key}" ${route === key ? 'aria-current="page"' : ''}>${icon(key === 'bank' ? 'book' : key, 19)}<span>${pages[key]}</span></a>`;
}
function renderNavigation() {
  const p = state.profile,
    date = today();
  const greeting = Number(
    new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: p.timezone }).format(
      new Date(),
    ),
  );
  const name = esc(p.name);
  $('#sidebar').innerHTML =
    `<a class="brand" href="#home"><img src="icon.svg" width="38" height="38" alt=""><span>PrepOS<small>CELPIP GENERAL</small></span></a>
  <nav aria-label="主导航"><small>学习空间</small>${['home', 'plan'].map(navigation).join('')}<small>专项练习</small>${['listening', 'reading', 'speaking', 'writing'].map(navigation).join('')}<small>回顾与资料</small>${['bank', 'mistakes', 'scores', 'review', 'resources'].map(navigation).join('')}</nav>
  <div class="side-bottom">${navigation('settings')}<a class="profile" href="#settings"><b class="avatar">${esc(p.name.slice(0, 1).toUpperCase())}</b><span>${name}<small>${state.account ? esc(state.account.email) : '个人学习空间'}</small></span>${icon('chevron', 16)}</a></div>`;
  const title =
    route === 'home'
      ? `${greeting < 6 ? '夜深了' : greeting < 12 ? '早上好' : greeting < 18 ? '下午好' : '晚上好'}，${name}${icon(greeting < 6 || greeting >= 18 ? 'moon' : 'sun', 24)}`
      : pages[route];
  $('#top').innerHTML =
    `<div class="top-left"><a class="phone-brand" href="#home"><img width="34" height="34" src="icon.svg" alt="PrepOS"></a><h1>${title}</h1><span class="top-date">${date.slice(0, 4)} 年 ${fmt(date)}　${weekday(date)}</span></div><div class="top-tools"><button id="sync-label" data-action="sync" class="link" aria-label="存储与同步状态"></button>${route === 'home' ? btn('add-task', '添加任务', 'plus', null, 'primary add-top') : ''}<a class="phone-brand avatar" href="#settings">${esc(p.name.slice(0, 1))}</a></div>`;
  const tabs = ['home', 'listening', 'reading', 'speaking', 'writing', 'more'];
  $('#mobile').innerHTML = tabs
    .map((key, i) => {
      const more = key === 'more',
        on = more ? !tabs.includes(route) : key === route;
      return `<a class="${on ? 'current' : ''}" href="#${key}" ${more ? 'data-action="more"' : ''}>${icon(more ? 'menu' : key, 21)}${['今日', '听力', '阅读', '口语', '写作', '更多'][i]}</a>`;
    })
    .join('');
  document.title = pages[route] + ' · PrepOS';
  syncLabel();
}
function render() {
  if (!state.ready) return;
  renderNavigation();
  const views = {
    home: homeView,
    plan: planView,
    listening: subjectView,
    reading: subjectView,
    bank: bankView,
    speaking: speechView,
    writing: writingView,
    mistakes: mistakesView,
    scores: scoresView,
    resources: resourcesView,
    review: reviewView,
    settings: settingsView,
  };
  root.innerHTML = views[route]();
  if (route === 'writing') bindEditor();
  if (route === 'speaking') bindSpeaking();
  if (quizSkills.includes(route) && selectedSet) bindBankMedia();
}
function navigate(key) {
  if (modal.open) modal.close();
  if (location.hash !== '#' + key) location.hash = key;
  else changeRoute();
}
async function changeRoute() {
  if (!state.ready) return;
  const key = location.hash.slice(1);
  if (recording && key !== 'speaking') {
    history.replaceState(null, '', '#speaking');
    toast('请先结束录音或取消准备。');
    return;
  }
  if (route === 'writing') {
    await flushEditor();
    editing = null;
  }
  if (route === 'speaking') stopPreview();
  if (quizSkills.includes(route)) resetExercise();
  clearInterval(editorTimer);
  const old = route;
  route = Object.hasOwn(pages, key) ? key : 'home';
  const task = row('tasks', activeTask);
  if (
    task &&
    !(
      {
        speaking: ['speaking'],
        writing: ['writing'],
        reading: ['reading', 'mistakes', 'resources', 'bank'],
        listening: ['listening', 'mistakes', 'resources', 'bank'],
        review: ['mistakes', 'review'],
        mock: ['scores', 'resources'],
      }[task.skill] || []
    ).includes(route)
  )
    activeTask = null;
  if (route === 'speaking' && old !== 'speaking') {
    speechTab = 'practice';
    speechSelection = null;
    compareIds = [];
  }
  if (route === 'home') {
    selectedDay = today();
    activeTask = null;
  }
  if (route === 'plan') selectedWeek = monday(selectedDay || today());
  if (route === 'review') reviewWeek = monday(today());
  if (old !== route && route === 'writing' && !handoff) restoreDraftSelection();
  if (handoff) {
    const v = handoff;
    handoff = null;
    if (v.skill === route) {
      if (modal.open) modal.close();
      return openSet(v);
    }
  }
  if (modal.open) modal.close();
  render();
  window.scrollTo(0, 0);
  if (route === 'scores' && openMock) {
    openMock = false;
    scoreModal('mock');
  }
}
window.addEventListener('hashchange', () => changeRoute().catch(showError));
function showError(e) {
  console.warn('prepos', e.name, e.status || '');
  toast(e.message || '操作失败，请重试。', true);
}
const commonActions = {
  close: () => modal.close(),
  more: () => show('更多功能', Object.keys(pages).map(navigation).join('')),
  sync: async () => {
    if (recording) return toast('请先完成这次录音');
    await flushEditor();
    if (!hosted) return navigate('settings');
    if (!state.account || state.expired) return accountModal();
    if (!navigator.onLine) return toast('当前离线，已保存在此设备，联网后会自动重试。');
    await syncNow();
    toast(state.failed ? '同步失败，已保留本机副本并将继续重试。' : '已检查同步状态');
  },
  'open-settings': () => navigate('settings'),
  'go-scores': () => navigate('scores'),
};
document.addEventListener('click', async (e) => {
  const link = e.target.closest('a[href^="#"]');
  if (link && recording) {
    e.preventDefault();
    toast('请先结束录音或取消准备。');
    return;
  }
  if (link && modal.open && !link.dataset.action) modal.close();
  const b = e.target.closest('[data-action]');
  if (!b) return;
  e.preventDefault();
  if (recording && !['answer', 'stop-speech', 'choose-option', 'next-choice'].includes(b.dataset.action)) {
    toast('请先结束录音或取消准备。');
    return;
  }
  const fn = {
    ...commonActions,
    ...bankActions,
    ...planActions,
    ...writingActions,
    ...speechActions,
    ...trackActions,
    ...settingsActions,
  }[b.dataset.action];
  if (!fn) return;
  b.disabled = true;
  try {
    await fn(b.dataset.id, b);
  } catch (error) {
    showError(error);
  } finally {
    b.disabled = false;
  }
});
document.addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;
  const fn = { ...bankForms, ...planForms, ...writingForms, ...speechForms, ...trackForms, ...settingsForms }[
    f.dataset.form
  ];
  if (!fn || f.dataset.busy) return;
  const data = Object.fromEntries(new FormData(f));
  f.dataset.busy = '1';
  const submit = f.querySelector('[type=submit]');
  if (submit) submit.disabled = true;
  try {
    await fn(data, f.dataset.id, f);
  } catch (error) {
    const el = f.querySelector('.error');
    if (el) el.textContent = error.message;
    else showError(error);
  } finally {
    delete f.dataset.busy;
    if (submit) submit.disabled = false;
  }
});
document.addEventListener('change', async (e) => {
  const fn = {
    ...bankChanges,
    ...planChanges,
    ...writingChanges,
    ...speechChanges,
    ...trackChanges,
    ...settingsChanges,
  }[e.target.dataset.change];
  if (fn)
    try {
      await fn(e.target);
    } catch (error) {
      showError(error);
    }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    flushEditor().catch(showError);
    return;
  }
  if (state.ready) {
    scheduleSync(0);
    refreshDate();
  }
});
window.addEventListener('pagehide', () => flushEditor().catch(() => {}));
let renderedDate;
function refreshDate() {
  if (!state.ready || renderedDate === today()) return;
  renderedDate = today();
  autoReview().catch(showError);
  if (route === 'home' && !modal.open) {
    selectedDay = renderedDate;
    render();
  }
}
setInterval(refreshDate, 60000);
async function boot() {
  if (location.protocol !== 'file:' && 'serviceWorker' in navigator)
    navigator.serviceWorker.register('./sw.js').catch((e) => console.warn('cache', e.name));
  const owner = hosted ? JSON.parse(localStorage.preposAccount || 'null') : null;
  await startSpace(owner);
  selectedDay = renderedDate = today();
  await changeRoute();
}
boot().catch((err) => {
  root.innerHTML = `<section class="panel"><h2>无法打开本机学习空间</h2><p>请允许浏览器使用本地存储，或通过「启动 PrepOS.command」打开。</p><small>${esc(err.message)}</small></section>`;
});
