function resourceView() {
  const list = all('resources').sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));

  return `<div class="toolbar"><p class="hint">只保存资源链接与使用记录，不复制官方或付费题目正文。</p>${btn('add-resource', '添加资源链接', 'plus', null, 'primary')}</div><div class="columns wide-left">
    ${panel(
      '我的资料',
      list
        .map((r) => {
          const uses = all('uses').filter((u) => u.resource === r.id);
          return `<article class="resource"><div class="split"><div class="grow"><h3>${esc(r.name)}</h3><p>${esc(r.origin)} · ${esc(r.cost)} · ${r.skills.map((k) => subjects[k]).join('、')}</p></div>${tag(uses.length ? '已使用 · ' + uses.length + ' 次' : '尚未使用', uses.length ? 'good' : '')}</div>
      <small class="url">${esc(r.url)}</small><div class="split">${external(r.url, '打开原始来源')}<div class="row">${btn('use-resource', '记录使用', 'check', r.id, 'soft small')}${btn('edit-resource', '', 'edit', r.id, 'bare small', '编辑链接') + btn('remove-resource', '', 'trash', r.id, 'bare small', '移除链接')}</div></div>
      ${newest(uses)
        .map((u) => `<small>${u.date} · ${esc(u.note || '已使用')}</small>`)
        .join('')}</article>`;
        })
        .join('') || empty('添加第一条链接资源', 'resources'),
    )}
    ${panel('按科目统计', skills.map((k) => tag(subjects[k] + ' · ' + list.filter((r) => r.skills.includes(k)).length)).join(' ') + `<p class="hint">官方免费与付费内容都从来源链接打开；PrepOS 不抓取题目内容。</p>`)}</div>`;
}
const resourcesView = resourceView;
function resourceModal(prior) {
  const r = prior || {};
  show(
    prior?.id ? '编辑资源链接' : '添加资源链接',
    form(
      'resource',
      field(
        '资源名称',
        input('name', r.name || '', 'text', 'required maxlength="140" placeholder="例如 CELPIP 免费模拟题"'),
        true,
      ) +
        field(
          '链接',
          input('url', r.url || '', 'url', 'required maxlength="500" placeholder="https://"'),
          true,
        ) +
        field('添加者', select('origin', { 官方: '官方', 个人添加: '个人添加' }, r.origin || '个人添加')) +
        field('费用', select('cost', { 免费: '免费', 付费: '付费' }, r.cost || '免费')) +
        `<fieldset class="wide"><legend>适用科目</legend>${skills.map((k) => `<label class="check"><input type="checkbox" name="skill" value="${k}" ${r.skills?.includes(k) ? 'checked' : ''}>${subjects[k]}</label>`).join('')}</fieldset>`,
      prior?.id ? '保存修改' : '保存链接',
      prior?.id,
    ),
  );
}
trackActions['add-resource'] = () => resourceModal();
trackActions['edit-resource'] = (id) => resourceModal(row('resources', id));
trackActions['remove-resource'] = async (id) => {
  await put('resources', { ...row('resources', id), deleted: true });
  render();
  toast('链接已从个人列表移除');
};
trackActions['use-resource'] = (id) =>
  show(
    '记录资源使用',
    form(
      'use',
      field('使用日期', input('date', today(), 'date')) +
        field(
          '使用笔记',
          input('note', '', 'text', 'maxlength="180" placeholder="例如，完成 Practice A · Listening"'),
          true,
        ),
      '记录使用',
      id,
    ),
  );
trackForms.resource = async (d, id, f) => {
  const prior = row('resources', id),
    skillsList = [...f.querySelectorAll('input[name=skill]:checked')].map((x) => x.value);
  if (!skillsList.length) throw new Error('请至少选择一个适用科目');
  if (!d.name.trim()) throw new Error('请填写资料名称');
  const url = new URL(d.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('资源链接须以 http 或 https 开头');
  await put('resources', {
    ...prior,
    name: d.name.trim(),
    url: url.href,
    origin: d.origin,
    cost: d.cost,
    skills: skillsList,
  });
  modal.close();
  render();
  toast('只保存了链接与使用记录');
};
trackForms.use = async (d, id) => {
  await put('uses', { resource: id, date: d.date, note: d.note || '' });
  modal.close();
  render();
  toast('已记录资源使用');
};
