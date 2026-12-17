'use strict';
let accountMode = 'login';
function accountModal(mode = 'login') {
  accountMode = mode;
  show(
    mode === 'register' ? '创建个人账号' : '登录并同步',
    (!hosted
      ? '<div class="note warn">当前用 file:// 本机预览。关闭后通过启动程序打开，即可创建同步账号。</div>'
      : '') +
      '<div class="note">' +
      icon('lock') +
      '单人账号用于跨设备同步。密码以不可逆摘要保存在此服务器。作品、成绩和录音不会发给第三方 AI。</div>' +
      form(
        'account',
        field('邮箱地址', input('email', '', 'email', 'required autocomplete="email" maxlength="254"')) +
          field(
            '密码',
            input(
              'password',
              '',
              'password',
              'required minlength="10" autocomplete="current-password" maxlength="512"',
            ),
          ),
        '登录',
        null,
        '',
      ),
    false,
  );
  const f = $('[data-form="account"]');
  f.dataset.mode = mode;
  const address = f.elements.namedItem('email');
  f.elements.namedItem('password').autocomplete = mode === 'register' ? 'new-password' : 'current-password';
  if (state.account) {
    address.value = state.account.email;
    address.readOnly = true;
  }
  f.querySelector('[type=submit]').textContent = mode === 'register' ? '创建账号并同步' : '登录并同步';
  const sub = document.createElement('div');
  sub.className = 'split auth-switch';
  sub.innerHTML =
    '<span>' +
    (mode === 'register' ? '已有账号？' : '首次使用同步？') +
    '</span>' +
    btn(
      mode === 'register' ? 'show-login' : 'show-register',
      mode === 'register' ? '登录' : '创建个人账号',
      '',
      null,
      'bare small',
    );
  if (!state.account) f.after(sub);
  if (state.account) {
    const note = document.createElement('div');
    note.className = 'note warn';
    note.textContent =
      '当前账号 ' +
      state.account.email +
      ' · ' +
      (state.pending.size ? state.pending.size + ' 条等待同步' : '资料已同步');
    f.after(note);
  }
  if (!hosted) f.querySelector('[type=submit]').disabled = true;
}
function settingsView() {
  const p = state.profile,
    t = targets(),
    count = kinds.reduce((n, k) => n + all(k).length, 0),
    audio = all('speaking').length;
  const sync = state.account ? (state.expired ? '登录已过期' : state.pending.size + ' 条待同步') : '尚未设置';
  const timingRows = p.speaking
    .map(
      (r, i) =>
        '<tr><td>' +
        (i + 1) +
        '. ' +
        esc(r[0]) +
        '</td><td><input name="prep' +
        i +
        '" aria-label="题型 ' +
        (i + 1) +
        ' 准备时间" type="number" min="1" required max="300" value="' +
        r[2] +
        '"></td><td>' +
        (r[4]
          ? '<input name="second' +
            i +
            '" aria-label="题型 ' +
            (i + 1) +
            ' 第二段准备时间" type="number" min="1" required max="300" value="' +
            r[4] +
            '">'
          : '—') +
        '</td><td><input name="answer' +
        i +
        '" aria-label="题型 ' +
        (i + 1) +
        ' 作答时间" type="number" min="1" max="300" value="' +
        r[3] +
        '"></td></tr>',
    )
    .join('');
  const accountText = state.account
    ? '<span>账号 <b>' +
      esc(state.account.email) +
      '</b><br>' +
      esc(sync) +
      (state.failed ? ' · 重试中' : '') +
      '</span>'
    : '<span>创建单人账号后，可将本机数据同步到多台设备。</span>';
  return (
    '<div class="settings-grid"><div class="stack">' +
    panel(
      '个人与考试安排',
      form(
        'profile',
        field('称呼', input('name', p.name, 'text', 'required maxlength="40"')) +
          field('考试日期', input('exam', p.exam, 'date')) +
          field('当前目标阶段', select('stage', stages, p.stage)) +
          field('每周可投入时间（小时）', num('hours', p.minutes / 60, 2, 80, 'required step="0.5"')) +
          field(
            '时区',
            input('timezone', p.timezone, 'text', 'required maxlength="80" placeholder="Australia/Perth"'),
          ) +
          field('每科基础权重（%）', num('weight', p.baseWeight, 0, 25)) +
          field(
            '13 周计划起点（按周一对齐）',
            input('start', p.start, 'date', 'required min="2025-01-01" max="2035-12-31"'),
          ) +
          '<p class="hint wide">调整计划起点或周时数时，只重排尚未修改的待做任务。已完成、改期和手动添加的任务保留。</p>',
        '保存个人设置',
      ),
    ) +
    panel(
      '练习时长与复习间隔',
      '<p>口语以秒计时，写作以分钟计时。比较与说服任务包含选项准备和说服准备两段。写作时长可按个人需要调整。</p>' +
        '<p class="hint">官方时长核对 2026-12-16 · 个人设置 ' +
        esc(p.timingChecked || '未录入') +
        ' · ' +
        external(timingSources.speaking, '口语指南') +
        '　' +
        external(timingSources.writing, '写作指南') +
        '</p>' +
        '<form data-form="timings"><table class="timings"><thead><tr><th>口语题型</th><th>准备</th><th>第二段准备</th><th>作答</th></tr></thead><tbody>' +
        timingRows +
        '</tbody>' +
        '<tfoot><tr><td>写作 · 邮件（分钟）</td><td><input name="email" required aria-label="邮件时长" type="number" min="1" max="120" value="' +
        p.writing.email +
        '"></td><td></td><td>分钟</td></tr>' +
        '<tr><td>写作 · 问卷（分钟）</td><td><input name="survey" aria-label="问卷时长" type="number" min="1" max="120" value="' +
        p.writing.survey +
        '"></td><td></td><td>分钟</td></tr></tfoot></table><div class="error" role="alert"></div>' +
        '<h3>错题复习间隔（天）</h3><div class="intervals">' +
        p.intervals
          .map((v, i) => num('interval' + i, v, 1, 365, 'required aria-label="阶段 ' + (i + 1) + '"'))
          .join('') +
        '</div><div class="actions">' +
        btn('reset-times', '恢复初始时长', 'rotate', null, 'bare small') +
        '<button class="btn primary">保存时长设置</button></div></form>',
    ) +
    panel(
      '官方规则来源与核对日期',
      '<p>' +
        esc(t.source) +
        ' · 最近核对 ' +
        esc(t.checked) +
        '</p><div class="stack">' +
        external(ruleUrl('proficient'), 'Proficient English 官方要求') +
        external(ruleUrl('superior'), 'Superior English 官方要求') +
        external('https://www.celpip.ca/test-format-scoring/', 'CELPIP-General 官方题型与时间') +
        '</div>' +
        '<p class="hint">CELPIP 等级只用于记录官方考试。移民签证资格由澳洲内政部及其认可考试规则决定，请在递交前确认。</p>',
      btn('edit-targets', '更新各科门槛', 'edit', null, 'secondary'),
    ) +
    historyPanels() +
    panel(
      'AI 与隐私',
      '<div class="row">' +
        icon('shield') +
        '<strong>AI 默认关闭</strong>' +
        tag('没有第三方 AI 接口') +
        '</div>' +
        '<p>此版本不会把作文、录音或成绩发送给 AI。反馈由本人或老师手动添加。</p>',
    ) +
    '</div><div class="stack">' +
    (!hosted
      ? panel(
          '本机学习空间',
          '<p>当前为' +
            (staticSite ? 'GitHub Pages 公开版' : '文件版') +
            '，学习数据只保存在此浏览器。更换设备前请导出备份。</p><p>内置练习所有人可用。两人各自新增题目后，可以用 CSV 导出和导入方式交换题库。</p>' +
            link('bank', '管理与分享题目'),
        )
      : panel(
          '同步与账号',
          '<div class="note">' +
            icon('cloud') +
            accountText +
            '</div>' +
            '<div class="stack">' +
            (state.account
              ? state.expired
                ? btn('show-login', '重新登录', 'user', null, 'primary')
                : btn('sync-now', '立即同步', 'refresh', null, 'primary')
              : btn('show-register', '创建账号并同步', 'cloud', null, 'primary') +
                btn('show-login', '已有账号登录', 'user', null, 'secondary')) +
            '</div>' +
            '<p class="hint">首次注册会把本机资料同步到账户。跨设备同步需要可信 HTTPS 域名或内网 HTTPS 代理。</p>' +
            (state.account ? btn('logout', '退出本机账号', 'back', null, 'secondary') : '') +
            (state.account
              ? '<div class="divider"></div>' +
                btn('delete-account', '删除账号和全部资料', 'trash', null, 'danger')
              : '') +
            '<p class="hint">本机无账号时，记录只存于当前浏览器。</p>',
        )) +
    panel(
      '备份与迁移',
      '<p>JSON 备份包含自建题库、作文各版本、反馈、成绩与任务。听力附件请另外保存。录音采用独立文件下载，导入时可同时选择 JSON 和配套录音。</p>' +
        '<div class="stack">' +
        btn('export-backup', '下载 JSON 数据备份', 'download', null, 'primary') +
        btn('import-backup', '从 JSON 备份导入', 'upload') +
        btn('export-score-csv', '导出成绩 CSV', 'files') +
        btn('export-mistake-csv', '导出错题 CSV', 'files') +
        btn('export-tasks', '导出练习任务 CSV', 'files') +
        btn('export-speaking', '导出口语记录 CSV', 'files') +
        btn('export-markdown', '导出作文 Markdown', 'file') +
        '</div>' +
        '<p class="hint">本机 ' +
        count +
        ' 条记录 · ' +
        audio +
        ' 条录音' +
        (state.account ? ' · 服务器每天备份，保留至少 14 天' : '') +
        '</p>',
    ) +
    panel(
      '本机存储与设备检查',
      '<p>持久存储：' +
        (state.persisted ? '已启用' : '由系统管理') +
        '</p><p>录音确认同步前保留在本机。请定期下载归档。</p><p>JSON 导入会合并新记录，原始版本不会被覆盖。</p>' +
        '<div class="stack">' +
        btn('device-check', '检查离线和录音支持', 'shield') +
        (state.account ? '' : btn('clear-local', '清除这台设备的数据', 'trash', null, 'danger')) +
        '</div>',
    ) +
    '</div></div>'
  );
}
function historyPanels() {
  const entries = [...state.records.values()].filter(
    (r) =>
      r.data.deleted && !r.data.retired && ['tasks', 'mistakes', 'resources', 'exercises'].includes(r.kind),
  );
  const history = all('targets')
    .sort((a, b) => b.created - a.created)
    .map(
      (t) =>
        `<div class="feedback"><b>${t.effective} 起生效</b><p>${esc(t.source)} · 核对 ${t.checked}</p>${Object.keys(
          stages,
        )
          .map(
            (stage) =>
              `<p>${stages[stage]}　${skills.map((k) => subjects[k][0] + t[stage][k]).join(' / ')}</p>`,
          )
          .join('')}</div>`,
    )
    .join('');
  return (
    panel('目标版本', history) +
    panel(
      '回收站',
      entries
        .map(
          ({ kind, data: r }) =>
            `<div class="entry"><span class="grow">${esc(r.name || r.title || r.question)}</span>${btn('undelete', '恢复', 'rotate', keyOf(kind, r.id), 'soft small')}</div>`,
        )
        .join('') || '<p>暂无已移除记录</p>',
    )
  );
}
async function saveProfile(d) {
  const minutes = Math.round(+d.hours * 60),
    weight = +d.weight;
  if (!Number.isFinite(minutes) || minutes < 120 || minutes > 4800 || weight < 0 || weight > 25)
    throw new Error('请填写有效的每周时数与最低科目权重。');
  try {
    new Intl.DateTimeFormat('en', { timeZone: d.timezone });
  } catch {
    throw new Error('请使用有效的时区名称，如 Australia/Perth。');
  }
  const p = {
    ...state.profile,
    name: d.name.trim(),
    exam: d.exam,
    stage: d.stage,
    minutes,
    timezone: d.timezone,
    baseWeight: weight,
    start: monday(d.start),
  };
  if (!p.name) throw new Error('请输入称呼');
  const changes = [['profile', p]];
  if (p.start !== state.profile.start || minutes !== state.profile.minutes) {
    const plan = generatePlan(p),
      old = generatePlan(state.profile);
    for (const [i, t] of old.entries()) {
      const current = row('tasks', t.id);
      if (
        !current ||
        current.deleted ||
        current.status !== 'todo' ||
        current.edited ||
        current.date !== t.date
      )
        continue;
      const next = plan[i];
      const occupied = row('tasks', next.id);
      if (next.id !== current.id && occupied && !occupied.retired) continue;
      if (next.id !== current.id) changes.push(['tasks', { ...current, deleted: true, retired: true }]);
      changes.push(['tasks', next]);
    }
  }
  await commit(changes);
}
async function checkDevice() {
  const storage = navigator.storage;
  const volume = await storage?.estimate?.().catch(() => null);
  const persistent = await storage?.persisted?.().catch(() => false);
  const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
  const cacheReady = !!(location.protocol !== 'file:' && navigator.serviceWorker?.controller);
  const line = (name, value, ok) =>
    `<div class="entry"><span class="grow">${esc(name)}</span>${tag(value, ok ? 'good' : 'amber')}</div>`;
  const summary =
    line('本机数据库', database ? '已连接' : '未连接', !!database) +
    line(
      '离线应用缓存',
      cacheReady ? '已接管页面' : location.protocol !== 'file:' ? '待激活' : '文件模式',
      cacheReady,
    ) +
    line('持久存储', persistent ? '已授权' : '系统管理', persistent) +
    line('麦克风接口', canRecord ? '可用' : '未提供', canRecord) +
    line('首选格式', canRecord ? speechMime() || '由浏览器选择' : '暂不可用', canRecord) +
    line('屏幕常亮', navigator.wakeLock ? '支持' : '不支持', !!navigator.wakeLock) +
    (volume?.quota
      ? line(
          '站点存储用量',
          Math.round(volume.usage / 1048576) + ' / ' + Math.round(volume.quota / 1048576) + ' MB',
          volume.usage < volume.quota * 0.85,
        )
      : '');
  show(
    '设备检查',
    summary +
      `<p>以上为接口可用性检查。打开练习室后再授权麦克风，录制一段短音频，确认能听到自己的声音。</p>
  ${location.protocol !== 'file:' ? '' : '<p>要启用离线应用缓存，请通过启动程序打开。</p>'}
  <div class="actions">${link('speaking', '打开口语练习室')}</div>`,
  );
}
const settingsActions = {
  'device-check': checkDevice,
  'show-register': () => accountModal('register'),
  'show-login': () => accountModal('login'),
  'sync-now': () => commonActions.sync(),
  logout: () =>
    show(
      '退出此设备',
      '<p>已同步的资料仍保留在账号中。退出时会清除该设备缓存。</p>' +
        form('logout', '', '退出并清除本机缓存'),
    ),
  'delete-account': () =>
    show(
      '删除个人账号和数据',
      '<p>此操作会删除服务器上的作文、成绩、任务、录音及账号，无法撤销。</p>' +
        form(
          'delete-account',
          field(
            '输入当前账号密码确认删除',
            input('password', '', 'password', 'required autocomplete="current-password"'),
          ),
          '永久删除账号和全部资料',
        ),
    ),
  'clear-local': () =>
    show(
      '清除此设备的数据',
      '<p>如果账号资料已同步，可以在登录后重新下载。本机独有的记录和录音会永久丢失。</p>' +
        btn('confirm-clear', '清除本机数据', 'trash', null, 'danger'),
    ),
  'export-score-csv': () => exportCSV('scores'),
  'export-mistake-csv': () => exportCSV('mistakes'),
  'export-backup': () => exportBackup(),
  'import-backup': () => $('#import').click(),
  'export-markdown': exportEssays,
  'export-speaking': () => exportCSV('speaking'),
  'export-tasks': () => exportCSV('tasks'),
  undelete: async (key) => {
    const { kind, data } = state.records.get(key);
    await put(kind, { ...data, deleted: false });
    render();
    toast('已恢复');
  },
  'reset-times': async () => {
    await put('profile', {
      ...state.profile,
      ...{ speaking: defaults().speaking, writing: defaults().writing },
      intervals: defaults().intervals,
      timingChecked: defaults().timingChecked,
    });
    render();
    toast('已恢复练习时长和间隔初始值。');
  },
  'confirm-clear': async () => {
    if (state.account || state.pending.size || state.busy) throw new Error('请先完成同步并退出。');
    database.close();
    const req = indexedDB.deleteDatabase('prepos-' + dbName);
    req.onblocked = req.onerror = () => toast('清理失败，请关闭其他 PrepOS 标签页后重试。', true);
    req.onsuccess = () => {
      localStorage.localSpace = uid();
      modal.close();
      location.reload();
    };
  },
};
const settingsForms = {
  account: async (d, id, f) => authenticate(f),
  profile: async (d) => {
    await saveProfile(d);
    render();
    toast('个人设置已保存');
  },
  timings: async (d, id, f) => {
    const rows = state.profile.speaking.map((r, i) => [
      r[0],
      r[1],
      +d['prep' + i],
      +d['answer' + i],
      r[4] ? +d['second' + i] : undefined,
    ]);
    if (rows.some((r) => !r[2] || !r[3] || r[2] > 300 || r[3] > 300 || r[4] === 0))
      throw new Error('准备和作答时间须为 1 至 300 秒。');
    if (!+d.email || !+d.survey) throw new Error('写作时间须大于 0 分钟。');
    await put('profile', {
      ...state.profile,
      speaking: rows,
      intervals: state.profile.intervals.map((_, i) => +d['interval' + i]),
      writing: { email: +d.email, survey: +d.survey },
      timingChecked: today(),
    });
    render();
    toast('题型时长已更新');
  },
  logout: () => leaveAccount(),
  'delete-account': async (d) => deleteAccount(d.password),
  targets: (d) => trackForms.targets(d),
};
document.addEventListener('change', (e) => {
  if (e.target.id === 'import' && e.target.files?.[0])
    importBackup(e.target.files)
      .catch(showError)
      .finally(() => (e.target.value = ''));
});

const settingsChanges = {};
