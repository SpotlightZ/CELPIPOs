'use strict';
let speechType = 1,
  speechTab = 'practice',
  speechPrompt = null,
  speechSelection = null,
  compareIds = [],
  speechSearch = '',
  historyType = '';
let mic = null,
  recording = null,
  meterFrame,
  mediaContext,
  analyser,
  playbackUrls = [],
  wakeLock,
  requestSerial = 0;
const speechNames = () =>
  Object.fromEntries(state.profile.speaking.map(([n], i) => [i + 1, 'Task ' + (i + 1) + ' · ' + n]));
const speechMime = () =>
  ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'].find((m) =>
    MediaRecorder.isTypeSupported(m),
  );
const speechFile = (v) =>
  'PrepOS-' +
  v.date +
  '-T' +
  v.type +
  '-' +
  v.id.slice(0, 8) +
  '.' +
  (v.mime.includes('mp4') ? 'm4a' : v.mime.includes('ogg') ? 'ogg' : v.mime.includes('wav') ? 'wav' : 'webm');
const ratingOf = (id) => row('ratings', id) || { stars: [], note: '', phrases: [] };
function clearPlayers() {
  for (const url of playbackUrls) URL.revokeObjectURL(url);
  playbackUrls = [];
}
function stopPreview() {
  requestSerial++;
  if (!recording) {
    cancelAnimationFrame(meterFrame);
    mic?.getTracks().forEach((t) => t.stop());
    mic = null;
    mediaContext?.close().catch(() => {});
    mediaContext = analyser = null;
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  }
  clearPlayers();
}
function meter() {
  if (!analyser) return;
  const samples = new Uint8Array(analyser.fftSize);
  let peak = 0;
  function refreshLevel() {
    if (!analyser) return;
    analyser.getByteTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) sum += ((value - 128) / 128) ** 2;
    const value = Math.min(100, Math.sqrt(sum / samples.length) * 550);
    peak = Math.max(peak, value);
    if ($('#meter')) $('#meter').style.width = value + '%';
    if ($('#level-message'))
      $('#level-message').textContent = peak > 3 ? '已检测到声音' : '请说几句话，检查输入音量';
    meterFrame = requestAnimationFrame(refreshLevel);
  }
  cancelAnimationFrame(meterFrame);
  refreshLevel();
}
async function checkMic() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)
    throw new Error('浏览器无法录音。请用 Chrome 或 Safari 通过本机服务或 HTTPS 访问。');
  const current = ++requestSerial;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    mediaContext = new Ctx();
    mediaContext.resume().catch(() => {});
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    });
    if (current !== requestSerial || route !== 'speaking') {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    mic = stream;
    analyser = mediaContext.createAnalyser();
    analyser.fftSize = 512;
    mediaContext.createMediaStreamSource(stream).connect(analyser);
    mic.getAudioTracks()[0].onended = () => {
      if (recording) finishRecording();
      else {
        stopPreview();
        render();
      }
    };
    render();
    meter();
  } catch (error) {
    console.warn('microphone', error.name);
    stopPreview();
    show(
      '麦克风暂时不可用',
      `<p>${error.name === 'NotAllowedError' ? '在地址栏的网站设置中允许麦克风访问，再到系统隐私设置中允许浏览器访问麦克风。' : '请连接可用的麦克风，退出占用麦克风的其他应用，再重试。'}</p><p>iPhone 请检查 Safari 的网站设置。通过手机访问时需要受信任的 HTTPS 连接。</p>${btn('close', '返回练习', 'back', null, 'primary')}`,
    );
  }
}
function metaForRecording() {
  const p = speechPrompt || promptFor(speechType);
  return { ...p, id: uid(), date: today(), type: speechType, task: activeTask, created: Date.now() };
}
async function keepAwake() {
  try {
    if (navigator.wakeLock && recording && !wakeLock) {
      const lock = await navigator.wakeLock.request('screen');
      if (!recording) {
        lock.release();
        return;
      }
      wakeLock = lock;
      lock.onrelease = () => {
        if (wakeLock === lock) wakeLock = null;
      };
    }
  } catch {
    /* Wake Lock can be disabled by the operating system. */
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && recording) keepAwake();
});
function startSession(skip = false) {
  if (recording) return;
  if (!mic?.active) throw new Error('请先检测麦克风');
  const [, , prep, answer, second] = state.profile.speaking[speechType - 1];
  const mimeType = speechMime();
  const rec = new MediaRecorder(mic, { ...(mimeType ? { mimeType } : {}), audioBitsPerSecond: 64000 });
  const session = (recording = {
    meta: metaForRecording(),
    phase: second ? 'choose' : 'prepare',
    choice: 'A',
    rec,
    answer,
    second,
    parts: [],
    writes: [],
    until: Date.now() + prep * 1000,
  });
  rec.ondataavailable = (event) => {
    if (!event.data.size) return;
    const n = session.parts.length,
      id = session.meta.id + '-' + n;
    const chunk = {
      id,
      meta: session.meta,
      n,
      data: event.data,
      time: Date.now(),
      start: session.start,
      mime: rec.mimeType || event.data.type || mimeType || 'audio/webm',
    };
    session.parts.push(chunk);
    session.writes.push(
      writeLocal([['chunks', id, chunk]]).catch((e) => {
        console.warn('audio_chunk', id, e.name);
      }),
    );
  };
  rec.onstop = () => saveRecording(session).catch(showError);
  rec.onerror = (event) => {
    console.warn('recording', session.meta.id, event.error?.name);
    finishRecording();
  };
  keepAwake();
  render();
  if (skip) beginAnswer();
  if (recording) {
    session.timer = setInterval(updateClock, 100);
    updateClock();
  }
}
function beginAnswer() {
  const s = recording;
  if (!s || s.phase === 'record' || s.phase === 'saving') return;
  try {
    if (s.meta.type === 5 && s.meta.prompt === prompts[5]) {
      s.meta.choice = s.choice;
      s.meta.prompt = choicePrompt(s.choice);
    }
    s.start = Date.now();
    s.phase = 'record';
    s.until = s.start + s.answer * 1000;
    s.rec.start(1000);
    render();
    updateClock();
  } catch (e) {
    clearInterval(s.timer);
    recording = null;
    stopPreview();
    render();
    console.warn('capture', e.name);
    toast('录音启动失败，请重新检测麦克风。', true);
  }
}
function updateClock() {
  const s = recording;
  if (!s || s.phase === 'saving') return;
  const left = Math.ceil((s.until - Date.now()) / 1000);
  if (left <= 0) {
    if (s.phase === 'choose') {
      s.phase = 'prepare';
      s.until += s.second * 1000;
      render();
      updateClock();
    } else if (s.phase === 'prepare') beginAnswer();
    else finishRecording();
    return;
  }
  if ($('#speech-clock')) $('#speech-clock').textContent = timeStr(left);
}
function finishRecording() {
  const s = recording;
  if (!s || s.phase === 'saving') return;
  clearInterval(s.timer);
  if (s.phase !== 'record') {
    recording = null;
    stopPreview();
    render();
    return;
  }
  s.end = Date.now();
  s.phase = 'saving';
  if (s.rec.state !== 'inactive') s.rec.stop();
  render();
}
async function storeParts(parts, seconds, partial = false) {
  const first = parts[0],
    v = first.meta;
  const blob = new Blob(
    parts.map((p) => p.data),
    { type: first.mime },
  );
  const original = { ...v, seconds, partial, mime: blob.type, bytes: blob.size };
  if (crypto.subtle) original.sha256 = await audioHash(blob);
  // Durable audio, metadata and pending sync are written before removing the temporary parts.
  await commit(
    [['speaking', original], ...(partial ? [] : taskCompletion(v.task))],
    [['audio', v.id, blob, true], ...parts.map((p) => ['chunks', p.id])],
  );
  return original;
}
async function saveRecording(s) {
  clearInterval(s.timer);
  await Promise.all(s.writes);
  recording = null;
  stopPreview();
  try {
    if (!s.parts.length) throw new Error('没有采集到录音，请检查麦克风后重试。');
    const v = await storeParts(s.parts, Math.max(1, Math.round(((s.end || Date.now()) - s.start) / 1000)));
    speechSelection = v.id;
    speechTab = 'listen';
    activeTask = null;
    toast('原始录音已保存至本机');
  } catch (e) {
    if (s.parts.length)
      downloadBlob(
        new Blob(
          s.parts.map((p) => p.data),
          { type: s.parts[0].mime },
        ),
        speechFile({ ...s.meta, mime: s.parts[0].mime }),
      );
    throw e;
  } finally {
    render();
  }
}
async function restoreAudio() {
  const groups = new Map();
  for (const chunk of await readLocal('chunks')) {
    const id = chunk.meta.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(chunk);
  }
  for (const [id, parts] of groups) {
    parts.sort((a, b) => a.n - b.n);
    const end = parts.at(-1);
    if (row('speaking', id) || recording?.meta.id === id) continue;
    if (Date.now() - end.time < 4000) {
      setTimeout(() => restoreAudio().catch(showError), 4500);
      continue;
    }
    await storeParts(parts, Math.max(1, Math.round((end.time - end.start) / 1000)), true);
    toast('已找回中断录音的分片，请在录音历史中检查。', true);
  }
}
function uploadStatus(id) {
  return state.pending.has(keyOf('speaking', id))
    ? state.failed
      ? '上传失败'
      : state.busy
        ? '上传中'
        : '待同步'
    : state.account
      ? '已同步'
      : '本机已保存';
}
function audioPlayer(v) {
  return `<div class="player" data-record="${v.id}">
    <div class="split"><small>${v.date} · ${timeStr(v.seconds)} · <span class="audio-status">${uploadStatus(v.id)}</span>${v.partial ? ' · 中断恢复' : ''}</small>${btn('audio-download', '下载', 'download', v.id, 'bare small')}</div>
    <audio controls preload="metadata" aria-label="Task ${v.type} 录音"></audio>
    <div class="speeds">${[0.75, 1, 1.25].map((x) => btn('speed', x + '×', '', x, 'tiny ' + (x === 1 ? 'chosen' : ''))).join('')}</div>
    <small class="player-error"></small></div>`;
}
async function loadPlayer(element) {
  const v = row('speaking', element.dataset.record);
  const audio = element.querySelector('audio'),
    message = element.querySelector('.player-error');
  try {
    const blob = await audioFor(v);
    if (!element.isConnected) return;
    let fallback = false;
    audio.onerror = async () => {
      if (!fallback && state.account && navigator.onLine && !state.pending.has(keyOf('speaking', v.id))) {
        fallback = true;
        try {
          const { url } = await request('/api/audio/' + v.id + '/playback', {});
          const wav = await request(url);
          if (!element.isConnected) return;
          audio.src = URL.createObjectURL(wav);
          playbackUrls.push(audio.src);
          return;
        } catch {
          /* Keep the original file available for download. */
        }
      }
      message.textContent = '当前浏览器无法解码，请下载原文件播放。';
    };
    audio.src = URL.createObjectURL(blob);
    playbackUrls.push(audio.src);
  } catch {
    message.textContent = '此录音尚未缓存，请联网后重新打开。';
  }
}
function bindSpeaking() {
  clearPlayers();
  $$('.player').forEach(loadPlayer);
  const search = $('#speech-search');
  if (search)
    search.oninput = () => {
      speechSearch = search.value;
      $('#speech-results').innerHTML = historyRows();
    };
}
function issues() {
  const list = all('ratings').flatMap((r) => r.phrases);
  const rows = aggregate(list, (s) => s.trim().toLowerCase());
  return panel(
    '表达改进库',
    rows.length
      ? rows
          .map(
            ([text, n]) =>
              `<div class="entry"><span class="grow">${esc(text)}</span>${tag(n + ' 次', n >= 3 ? 'amber' : '')}</div>`,
          )
          .join('')
      : empty('自评时记录需要改进的发音和表达', 'audio'),
    tag(rows.length + ' 项'),
  );
}
function speechHistory() {
  return `<div class="columns wide-left">${panel('录音历史', `<div class="filters">${select('type', { '': '全部题型', ...speechNames() }, historyType, 'aria-label="题型" data-change="history-type"')}${input('search', speechSearch, 'search', 'id="speech-search" aria-label="搜索" placeholder="搜索题目、备注或表达"')}</div><div id="speech-results">${historyRows()}</div>`)}${issues()}</div>`;
}
function historyRows() {
  const rows = newest(all('speaking')).filter((v) => {
    const r = ratingOf(v.id);
    return (
      (!historyType || +historyType === v.type) &&
      [v.prompt, r.note, ...r.phrases].join(' ').toLowerCase().includes(speechSearch.toLowerCase())
    );
  });
  return (
    rows
      .map(
        (v) =>
          `<button class="entry full" data-action="listen" data-id="${v.id}"><span class="tile speaking">${icon('audio')}</span><div class="grow"><h3>${speechNames()[v.type]} ${v.partial ? tag('中断恢复', 'amber') : ''}</h3><p>${v.date} · ${timeStr(v.seconds)} · ${ratingOf(v.id).stars.length ? '已自评' : '待自评'}</p><small class="truncate">${esc(ratingOf(v.id).note || v.prompt)}</small></div>${icon('chevron')}</button>`,
      )
      .join('') || empty('暂无匹配录音', 'speaking')
  );
}
function listenView() {
  const v = row('speaking', speechSelection);
  if (!v) return speechHistory();
  const r = ratingOf(v.id);
  return `<div class="columns"><div class="stack">${panel(speechNames()[v.type], audioPlayer(v) + promptCard(v), btn('rerecord', '再练一次', 'refresh', v.id, 'soft small'))}${issues()}</div>
    ${panel(
      '回听与自评',
      `<p>回答是否完整？关键词是否清晰？留意找词停顿与反复出现的发音问题。</p>` +
        form(
          'rating',
          speakDims
            .map((d, i) =>
              field(
                d,
                select(
                  's' + i,
                  { '': '选择评分', 1: '1 分', 2: '2 分', 3: '3 分', 4: '4 分', 5: '5 分' },
                  r.stars[i] || '',
                  'required',
                ),
              ),
            )
            .join('') +
            field('自评备注', area('note', r.note, '哪些地方可以说得更好？'), true) +
            field(
              '待改进表达 · 每行一项',
              area('phrases', r.phrases.join('\n'), '例如，第三人称单数词尾'),
              true,
            ),
          '保存自评',
          v.id,
        ),
    )}</div>`;
}
function compareView() {
  const rows = newest(all('speaking').filter((v) => v.type === speechType));
  const selectType = select(
    'type',
    speechNames(),
    speechType,
    'aria-label="同题型录音" data-change="speech-type"',
  );
  if (rows.length < 2) return panel('同题型对比', empty('同一题型至少需要两条录音', 'audio'), selectType);
  if (!compareIds.length) {
    const earlier = rows
      .slice(1)
      .sort(
        (a, b) => Math.abs(span(rows[0].date, a.date) - 14) - Math.abs(span(rows[0].date, b.date) - 14),
      )[0];
    compareIds = [earlier.id, rows[0].id];
  }
  const opts = Object.fromEntries(
    rows.map((r, i) => [
      r.id,
      r.date + ' · ' + new Date(r.created).toLocaleTimeString('zh-CN') + ' · #' + (rows.length - i),
    ]),
  );
  return panel(
    '同题型对比',
    `<div class="columns">${compareIds
      .map((id, i) => {
        const v = row('speaking', id),
          r = ratingOf(id);
        return `<div class="comparison">${field(i ? '最近一次' : '较早一次', select('clip', opts, id, 'data-change="compare" data-slot="' + i + '"'))}${audioPlayer(v)}${speakDims.map((d, j) => `<div class="split"><span>${d}</span>${tag(r.stars[j] ? r.stars[j] + ' / 5' : '待自评')}</div>`).join('')}<p class="pre">${esc(r.note)}</p><p>改进表达 · ${esc(r.phrases.join(' · ') || '暂无')}</p></div>`;
      })
      .join('')}</div>`,
    selectType,
  );
}

function choicePrompt(choice) {
  return (
    prompts[5] +
    '\n\nYour friend prefers a free outdoor movie night. Persuade your friend that Option ' +
    choice +
    ' is better.'
  );
}
function speechView() {
  const config = state.profile.speaking[speechType - 1],
    p = speechPrompt || promptFor(speechType),
    s = recording;
  const nav = s
    ? ''
    : `<div class="toolbar"><div class="segmented">${Object.entries({
        practice: '限时练习',
        history: '录音历史',
        compare: '对比回听',
      })
        .map(([k, t]) =>
          btn('speech-tab', t, '', k, (speechTab === 'listen' ? 'history' : speechTab) === k ? 'chosen' : ''),
        )
        .join('')}</div>${link('settings', '题型时长')}</div>`;
  if (!s && speechTab !== 'practice')
    return nav + { history: speechHistory, listen: listenView, compare: compareView }[speechTab]();
  const second = s && speechType === 5 && s.phase !== 'choose' && p.prompt === prompts[5];
  const prompt = second ? { ...p, prompt: choicePrompt(s.choice) } : p;
  const scene =
    p.prompt !== prompts[speechType]
      ? ''
      : [3, 4].includes(speechType)
        ? '<img class="scene" src="assets/camp.svg" alt="湖边营地场景">'
        : speechType === 8
          ? '<img class="scene" src="assets/cafe.svg" alt="海港旁的移动咖啡店">'
          : '';
  const status = s
    ? { choose: '比较选项', prepare: '准备中', record: '正在录音', saving: '正在保存' }[s.phase]
    : mic
      ? '麦克风检测'
      : '准备练习';
  const choices =
    s?.phase === 'choose' && p.prompt === prompts[5]
      ? '<div class="row">' +
        ['A', 'B']
          .map((x) => btn('choose-option', 'Option ' + x, '', x, s.choice === x ? 'chosen' : 'secondary'))
          .join('') +
        '</div>'
      : '';
  const controls = s
    ? s.phase === 'saving'
      ? ''
      : s.phase === 'record'
        ? btn('stop-speech', '结束录音', 'stop', null, 'primary red')
        : (s.phase === 'choose'
            ? btn('next-choice', '进入第二段准备', 'arrow', null, 'primary')
            : btn('answer', '立即作答', 'speaking', null, 'primary')) +
          btn('stop-speech', '取消准备', '', '', 'bare')
    : mic
      ? btn('prepare', '开始倒计时', 'timer', null, 'primary') + btn('instant', '直接录音', 'speaking')
      : btn('mic', '检测麦克风', 'speaking', null, 'primary');
  return (
    nav +
    `<div class="columns wide-left speech-stage"><section class="panel">
    ${s ? head(speechNames()[speechType]) : field('口语题型', select('type', speechNames(), speechType, 'data-change="speech-type"'))}
    <h2 class="english">${esc(config[1])}</h2>${promptCard(prompt, s ? null : 'speech-prompt', scene)}
    <small>准备 ${config[2]}${config[4] ? ' + ' + config[4] : ''} 秒　·　作答 ${config[3]} 秒</small></section>
    <div class="stack"><section class="panel recorder ${s?.phase === 'record' ? 'live' : ''}">
      <div class="tile speaking">${icon(s?.phase === 'record' ? 'audio' : 'speaking', 25)}</div><h3>${status}</h3>
      <div id="speech-clock">${timeStr(s ? Math.max(0, Math.ceil((s.until - Date.now()) / 1000)) : config[2])}</div>
      ${mic ? '<div class="track"><b id="meter"></b></div><p id="level-message">请对着麦克风说话</p>' : '<p>请允许浏览器使用麦克风，检测音量后再开始计时。</p>'}
      ${choices}<div class="stack">${controls}</div></section>${s ? '' : issues()}</div></div>`
  );
}
const speechActions = {
  mic: checkMic,
  prepare: () => startSession(),
  instant: () => startSession(true),
  answer: beginAnswer,
  'stop-speech': finishRecording,
  'next-choice': () => {
    if (recording?.phase === 'choose') {
      recording.until = Date.now();
      updateClock();
    }
  },
  'choose-option': (id) => {
    if (recording?.phase === 'choose') {
      recording.choice = id;
      render();
    }
  },
  'speech-prompt': () => promptForm('speaking', speechType, speechPrompt),
  'speech-tab': (key) => {
    stopPreview();
    speechTab = key;
    compareIds = [];
    render();
  },
  listen: (id) => {
    speechSelection = id;
    speechType = row('speaking', id).type;
    speechTab = 'listen';
    render();
  },
  rerecord: (id) => {
    const { type, prompt, source } = row('speaking', id);
    speechType = type;
    speechPrompt = { source, prompt: type === 5 && row('speaking', id).choice ? prompts[5] : prompt };
    speechTab = 'practice';
    render();
  },
  'audio-download': async (id) => {
    const v = row('speaking', id);
    downloadBlob(await audioFor(v), speechFile(v));
  },
  speed: (id, b) => {
    const el = b.closest('.player');
    el.querySelector('audio').playbackRate = +id;
    el.querySelectorAll('.speeds button').forEach((x) => x.classList.toggle('chosen', x === b));
  },
};
const speechChanges = {
  'speech-type': (e) => {
    speechType = +e.value;
    speechPrompt = null;
    compareIds = [];
    render();
  },
  'history-type': (e) => {
    historyType = e.value;
    render();
  },
  compare: (e) => {
    const i = +e.dataset.slot;
    if (compareIds[1 - i] === e.value) compareIds[1 - i] = compareIds[i];
    compareIds[i] = e.value;
    render();
  },
};
const speechForms = {
  rating: async (d, id) => {
    const phrases = [
      ...new Set(
        d.phrases
          .split('\n')
          .map((x) => x.trim())
          .filter(Boolean),
      ),
    ];
    await put('ratings', { id, stars: speakDims.map((_, i) => +d['s' + i]), phrases, note: d.note });
    render();
    toast('自评已保存');
  },
};
