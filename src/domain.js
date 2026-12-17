'use strict';
const skills = ['listening', 'reading', 'writing', 'speaking'];
const subjects = {
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  speaking: '口语',
  review: '复盘',
  mock: '模考',
};
const scoreNames = { practice: '日常练习', mock: '模考结果', official: '正式成绩' };
const stages = { proficient: 'Proficient', superior: 'Superior' };
const speakDims = ['切题', '完整', '清晰', '流畅'];
const dimensions = ['答全要求', '内容与段落', '语气与场景', '词汇与句式', '反复语法问题', '用时'];
const feedbackSources = { self: '自评', teacher: '老师', ai: 'AI 辅助意见，非官方评分' };
const promptSources = {
  ai: 'AI 生成 · 非官方题',
  self: '自编练习',
  official_free_ref: '官方免费材料 · 仅引用',
  official_paid_ref: '官方付费材料 · 仅引用',
  third_party_ref: '第三方材料 · 仅引用',
};
const reasons = {
  listening: ['词没听懂', '连读没识别', '漏掉转折', '观点判断错误', '注意力中断', '时间问题', '其他'],
  reading: ['定位错误', '词汇不懂', '理解偏差', '推断错误', '时间不足', '其他'],
};
const rules = 'Australian Department of Home Affairs';
const ruleUrl = (s) => 'https://immi.homeaffairs.gov.au/supporting/Pages/' + s + '-english.aspx';
const timingSources = {
  speaking:
    'https://www.celpip.ca/wp-content/uploads/2026/10/Speaking-Pro-Target-9-Study-Pack-2026.pdf#page=5',
  writing: 'https://www.celpip.ca/wp-content/uploads/2026/10/Writing-Pro-Target-9-Study-Pack-2026.pdf#page=8',
};
const prompts = {
  1: 'Your friend is moving into a small apartment and working from home for the first time. Give your friend advice on how to set up a comfortable workspace on a budget.',
  2: 'Talk about a time when you learned a practical skill from someone. Explain how they taught you, what you found difficult, and why the experience was memorable.',
  3: 'Describe the scene at the lakeside campsite to a friend who cannot see the picture. Describe the people, their activities, and the location of nearby objects.',
  4: 'Look at the lakeside campsite. Explain what you think will happen next. Give details from the scene to support your predictions.',
  5: 'Your neighbourhood club is choosing a weekend activity. Option A is a guided forest walk ($12 each, 2 hours, outdoors). Option B is a cooking class ($35 each, 3 hours, indoors). Choose an option.',
  6: 'You offered to help a friend move this Saturday. Your manager now needs someone to cover a shift that day. Choose whom to speak to, explain the situation, and offer a solution.',
  7: 'Should local libraries lend useful items such as tools and musical instruments as well as books? Explain your opinion with specific reasons and examples.',
  8: 'You spot an unusual mobile café on a walk by the harbour. Call a friend, describe what makes it different from other cafés, and explain where to meet you.',
  email: `You borrowed a camera from your community centre for a weekend event. The camera stopped working halfway through the day. Write an email to the centre manager.

• Describe the event and what went wrong.
• Explain what you did when the camera stopped working.
• Suggest what the centre could do to help.

Write about 150–200 words.`,
  survey: `Your neighbourhood has funding to improve a public space. The council is considering two proposals.

Option A — Build a shaded outdoor reading garden.
Option B — Build a small covered sports court.

Choose one option and explain why it would be better for the neighbourhood. Write about 150–200 words.`,
};
const weeks = [
  '四科摸底，熟悉题型',
  '练习发音与听力细节',
  '掌握邮件结构与阅读定位',
  '练习场景描述与预测',
  '集中练习观点表达',
  '第一次完整模考',
  '复盘模考，补齐弱项',
  '练习说服与处理分歧',
  '写作精修与时间控制',
  '第二次完整模考',
  '考前模拟与限时训练',
  '整理高频错误，查漏补缺',
  '稳定节奏，准备考试',
];
const today = () => {
  const tz = typeof state !== 'undefined' && state?.profile?.timezone;
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    ...(tz ? { timeZone: tz } : {}),
  }).formatToParts(new Date());
  return ['year', 'month', 'day'].map((k) => parts.find((p) => p.type === k).value).join('-');
};
const addDays = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const span = (a, b) => Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
const monday = (d) => addDays(d, -((new Date(d).getUTCDay() + 6) % 7));
const fmt = (d) => (d ? Number(d.slice(5, 7)) + ' 月 ' + Number(d.slice(8, 10)) + ' 日' : '—');
const weekday = (d) => '周' + '日一二三四五六'[new Date(d).getUTCDay()];
const timeStr = (s) =>
  [Math.floor(Math.abs(s) / 60), Math.floor(Math.abs(s) % 60)]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
const wordCount = (t) => (t.match(/[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu) || []).length;
const uid = () =>
  crypto.randomUUID?.() ||
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, '0')).join('');
function defaults() {
  return {
    id: 'profile',
    name: '学习者',
    stage: 'proficient',
    exam: '2027-03-15',
    start: monday(today()),
    minutes: 630,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Australia/Perth',
    intervals: [1, 3, 7, 14, 30],
    baseWeight: 10,
    timingChecked: '2026-12-16',
    speaking: [
      ['给建议', 'Giving Advice', 30, 90],
      ['讲述个人经历', 'Talking about a Personal Experience', 30, 60],
      ['描述场景', 'Describing a Scene', 30, 60],
      ['做预测', 'Making Predictions', 30, 60],
      ['比较与说服', 'Comparing and Persuading', 60, 60, 60],
      ['处理困难情境', 'Dealing with a Difficult Situation', 60, 60],
      ['表达观点', 'Expressing Opinions', 30, 90],
      ['描述不寻常情境', 'Describing an Unusual Situation', 30, 60],
    ],
    writing: { email: 27, survey: 26 },
  };
}
function initialTargets() {
  return {
    id: 'targets-initial',
    effective: '2026-12-16',
    checked: '2026-12-16',
    source: rules,
    proficient: { listening: 9, reading: 8, writing: 10, speaking: 8 },
    superior: { listening: 10, reading: 10, writing: 12, speaking: 10 },
  };
}
function generatePlan(p) {
  const result = [];
  for (let w = 0; w < 13; w++) {
    const type = 1 + ((w * 2) % 8);
    const daily = [
      [
        ['speaking', '口语限时练习', 30, type],
        ['listening', '听力细节与关键词', 30],
        ['reading', '阅读定位练习', 20],
      ],
      [
        ['writing', '限时写作 · 写邮件', 40, 'email'],
        ['reading', '阅读推断与词汇', 30],
        ['review', '复习到期错题', 10],
      ],
      [
        ['speaking', '口语限时练习', 30, (type % 8) + 1],
        ['listening', '听力理解与错题归因', 25],
        ['writing', '限时写作 · 问卷回应', 30, 'survey'],
      ],
      [
        ['reading', '阅读理解与错题归因', 30],
        ['speaking', '口语限时练习', 30, ((type + 1) % 8) + 1],
        ['listening', '听力精听与跟读', 20],
      ],
      [
        ['writing', '写作反馈与修改', 35, 'email'],
        ['speaking', '口语回听与自评', 25, ((type + 2) % 8) + 1],
        ['review', '复习到期错题', 15],
      ],
      [
        ['reading', '阅读综合练习', 55],
        ['listening', '听力综合练习', 50],
        ['speaking', '口语限时练习', 35, ((type + 3) % 8) + 1],
      ],
      [
        ['writing', '写作原稿与修改稿对比', 35, 'survey'],
        ['speaking', '本周录音对比', 25, type],
        ['review', '周复盘与下周计划', 30, 'week'],
      ],
    ];
    if ([0, 5, 9, 10, 11].includes(w))
      daily[5] = [
        ['mock', w === 0 ? '官方免费练习第一套 · 摸底' : w === 11 ? '考前模考 · 第二套练习' : weeks[w], 140],
      ];
    let used = 0,
      full = 0;
    daily.forEach((rows, d) =>
      rows.forEach(([skill, title, mins, type], i) => {
        full += mins;
        const target = Math.round((full * p.minutes) / 630);
        const date = addDays(p.start, 7 * w + d);
        result.push({
          id: 'plan-' + p.start + '-' + w + '-' + d + '-' + i,
          date,
          original: date,
          skill,
          title,
          minutes: target - used,
          type: type || '',
          status: 'todo',
          order: i,
          week: w,
          template: true,
        });
        used = target;
      }),
    );
  }
  return result;
}
function totals(tasks, start) {
  const rows = tasks.filter((t) => t.date >= start && t.date < addDays(start, 7));
  const done = rows.filter((t) => t.status === 'done');
  const sum = (rs) => rs.reduce((a, t) => a + t.minutes, 0);
  return {
    rows,
    done,
    planned: sum(rows),
    spent: sum(done),
    rate: Math.round((100 * done.length) / (rows.length || 1)),
    by: skills.map((k) => ({
      k,
      plan: sum(rows.filter((t) => t.skill === k)),
      minutes: sum(done.filter((t) => t.skill === k)),
      count: done.filter((t) => t.skill === k).length,
    })),
  };
}
function outcome(scores, tasks, targets, now, base = 10) {
  const official = scores
    .filter((x) => x.type === 'official' && x.date <= now)
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created)[0];
  const gap = {},
    minutes = {},
    weights = {};
  let total = 0;
  for (const k of skills) {
    gap[k] = official ? Math.max(0, targets[k] - official.values[k]) : null;
    total += gap[k] || 0;
    minutes[k] = tasks
      .filter(
        (t) =>
          t.skill === k &&
          t.status === 'done' &&
          (t.completed || t.date) >= addDays(now, -13) &&
          (t.completed || t.date) <= now,
      )
      .reduce((a, t) => a + t.minutes, 0);
  }
  for (const k of skills) weights[k] = total ? base + ((100 - base) * gap[k]) / total : 25;
  const focus = total ? [...skills].sort((a, b) => gap[b] - gap[a] || minutes[a] - minutes[b])[0] : null;
  return { official, gap, focus, weights, minutes, met: !!official && !total };
}
function advance(m, correct, day, intervals) {
  const stage = correct ? m.stage + 1 : 0;
  return {
    ...m,
    stage,
    mastered: stage >= intervals.length,
    next: stage >= intervals.length ? null : addDays(day, intervals[stage]),
    reviewed: day,
  };
}
function aggregate(rows, key) {
  const counts = new Map();
  for (const row of rows) {
    const val = key(row);
    if (val) counts.set(val, (counts.get(val) || 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]);
}
function recentMistakes(rows, skill, days, end) {
  return aggregate(
    rows.filter((m) => (!skill || m.skill === skill) && m.date >= addDays(end, 1 - days) && m.date <= end),
    (m) => m.reason,
  );
}
function diffWords(left, right) {
  const tokens = (t) => t.match(/\s+|[\p{L}\p{N}'’-]+|[^\s]/gu) || [];
  const a = tokens(left),
    b = tokens(right),
    n = a.length,
    m = b.length;
  // Guard memory for long imported essays, preserving both texts.
  if (n * m > 4000000 || n + m > 30000)
    return [
      ['del', left],
      ['ins', right],
    ];
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i][j] = a[i] === b[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
  let i = 0,
    j = 0;
  const parts = [];
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      parts.push(['same', a[i++]]);
      j++;
    } else if (j === m || (i < n && table[i + 1][j] >= table[i][j + 1])) parts.push(['del', a[i++]]);
    else parts.push(['ins', b[j++]]);
  }
  return parts;
}
