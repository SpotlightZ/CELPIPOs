// Generate a readable, offline catalog from the same defaults used at first launch.
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';
const source = (name) => readFileSync(new URL('../src/' + name + '.js', import.meta.url), 'utf8');
const storage = source('storage');
const resourceFunction = storage.slice(
  storage.indexOf('function starterResources()'),
  storage.indexOf('async function startSpace('),
);
const catalog = vm.runInNewContext(
  source('domain') +
    '\n' +
    source('exercises') +
    '\n' +
    resourceFunction +
    '\n({p:defaults(),prompts,weeks,subjects,resources:starterResources(),reasons,samples})',
);
const { p, prompts, weeks, subjects, resources, reasons } = catalog;
const lines = [
  '# PrepOS 自带练习与资料清单',
  '',
  '这里展示首次打开时的默认内容。你自己的练习和使用记录可在「设置与备份 → 下载 JSON 数据备份」中查看。编辑这份清单不会修改应用。',
  '',
  '## 怎么补充',
  '',
  '| 想加什么 | 操作 |',
  '| --- | --- |',
  '| 口语或写作题 | 选题型 → 换题 → 自编练习 → 填写内容 → 使用此题。录完或保存作文后，题目跟随该次记录保存 |',
  '| 官方或付费练习 | 换题时选对应引用，填材料名和题号。也可以在资源库保存链接 |',
  '| 课程、视频和文章 | 资源库 → 添加资源链接，填写费用和适用科目 |',
  '| 听力与阅读 | 选择「听力练习」或「阅读练习」直接答题。提交后选原因，加入错题本 |',
  '| 个人题库 | 我的题库 → 选择科目 → 添加练习。也可以下载模板，用 UTF-8 CSV 批量导入 |',
  '| 交换练习 | 我的题库 → 导出我的题目。将 CSV 发给练习伙伴，对方通过批量导入加入自己的题库 |',
  '| 新任务 | 今日概览或学习计划 → 添加任务 |',
  '',
  '## 听力与阅读',
  '',
  '以下为 AI 生成的非官方练习，每组 3 题。听力使用本机英文语音，也可在答题页选用自有音频。',
  '',
  ...catalog.samples.map((v) => '- ' + subjects[v.skill] + ' · ' + v.type + ' · ' + v.title),
  '',
  '## 口语练习',
  '',
  '以下题目为 AI 生成的非官方练习。',
];
for (const [i, [name, en, prep, answer, extra]] of p.speaking.entries()) {
  lines.push(
    '',
    '### Task ' + (i + 1) + ' · ' + name + ' · ' + en,
    '',
    '准备 ' + prep + (extra ? ' + ' + extra : '') + ' 秒，作答 ' + answer + ' 秒。',
    '',
    prompts[i + 1],
  );
  if ([2, 3, 7].includes(i)) lines.push('', '![练习场景](assets/' + (i === 7 ? 'cafe' : 'camp') + '.svg)');
}
lines.push('', '## 写作练习', '', '以下题目为 AI 生成的非官方练习。');
for (const [type, name] of [
  ['email', '写邮件'],
  ['survey', '回应问卷'],
])
  lines.push('', '### ' + name + ' · ' + p.writing[type] + ' 分钟', '', prompts[type]);
lines.push(
  '',
  '## 官方资料入口',
  '',
  '只保存外部链接。网页由原发布者维护。',
  '',
  '| 资料 | 适用科目 |',
  '| --- | --- |',
);
for (const r of resources)
  lines.push('| [' + r.name + '](' + r.url + ') | ' + r.skills.map((s) => subjects[s]).join('、') + ' |');
lines.push('', '## 初始错题归因', '');
for (const [skill, items] of Object.entries(reasons))
  lines.push('- ' + subjects[skill] + '　' + items.join('、'));
lines.push('', '## 13 周学习重点', '', ...weeks.map((t, i) => i + 1 + '. ' + t), '');
writeFileSync(new URL('../练习与资料清单.md', import.meta.url), lines.join('\n'));
const helpers = vm.runInNewContext(
  [
    source('domain'),
    source('exercises'),
    source('exports'),
    source('bank-editor'),
    '({template:bankCSV(templateExercises)})',
  ].join('\n'),
  { trackActions: {}, bankActions: {}, bankForms: {}, bankChanges: {} },
);
writeFileSync(new URL('../PrepOS-题库模板.csv', import.meta.url), helpers.template);
console.log(
  catalog.samples.length +
    ' listening/reading sets, ' +
    p.speaking.length +
    ' speaking, ' +
    Object.keys(p.writing).length +
    ' writing, ' +
    resources.length +
    ' resources',
);
