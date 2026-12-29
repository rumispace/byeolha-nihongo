/* 별하 일본어 — 레슨 엔진과 화면 */
'use strict';

const app = document.getElementById('app');
const KEY = 'bn_state_v1';
const DEF = {
  xp: 0, streak: 0, lastDay: null,
  done: {},            // 레슨 id → 완료 횟수
  srs: {},             // 항목 id → { box, due }
  days: [],            // 공부한 날짜들(출석 표시용)
  set: { pron: true, slow: false, sfx: true, motion: true },
  tab: 'learn', track: 'kana',
};
const SRS_DAYS = [1, 3, 7, 14, 30];

let S = loadState();
if (!S.days || (!S.days.length && S.lastDay && S.streak)) {
  S.days = [];
  const base = S.lastDay ? new Date(S.lastDay + 'T12:00:00') : null;
  for (let i = (S.streak || 0) - 1; base && i >= 0; i--) {
    const d = new Date(base); d.setDate(d.getDate() - i);
    S.days.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  }
}

/* 선으로 그린 아이콘. 글자색을 따라간다 */
const svgIcon = d => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  today: svgIcon('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20"/><path d="M9 8h7"/>'),
  review: svgIcon('<path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/>'),
  record: svgIcon('<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>'),
  gear: svgIcon('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.2 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  spk: svgIcon('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.5 5.5a9 9 0 0 1 0 13"/>'),
  play: svgIcon('<path d="M7 4v16l13-8z" fill="currentColor"/>'),
  check: svgIcon('<path d="M4 12.5 9.5 18 20 6.5"/>'),
  lock: svgIcon('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  chev: svgIcon('<path d="m9 5 7 7-7 7"/>'),
};
/* 모션 줄이기: 설정에서 끄면 화면 전환·효과를 쓰지 않는다 */
function applyMotion() { document.documentElement.setAttribute('data-motion', S.set.motion === false ? 'off' : 'on'); }
applyMotion();
let sess = null;       // 진행 중인 레슨

/* ───────── 저장 ───────── */
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) return Object.assign({}, DEF, s, { set: Object.assign({}, DEF.set, s.set) });
  } catch (e) { /* 저장소를 못 쓰는 환경에서는 새로 시작 */ }
  return JSON.parse(JSON.stringify(DEF));
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* 무시 */ }
}

/* ───────── 날짜 ───────── */
function dayStr(off) {
  const d = new Date();
  d.setDate(d.getDate() + (off || 0));
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
/* 공부한 날로 기록한다. 오늘 처음이면 true */
function markStudied() {
  const t = dayStr(), first = S.lastDay !== t;
  if (first) { S.streak = S.lastDay === dayStr(-1) ? S.streak + 1 : 1; S.lastDay = t; }
  S.days = (S.days || []).filter(d => d !== t).concat(t).slice(-120);
  return first;
}
/* 이번 주(월~일) 출석 표시 */
function weekStrip() {
  const now = new Date(), dow = (now.getDay() + 6) % 7, t = dayStr();
  const done = new Set(S.days || []);
  return '<div class="week">' + ['월', '화', '수', '목', '금', '토', '일'].map((nm, i) => {
    const d = dayStr(i - dow);
    const cls = done.has(d) ? 'on' : d === t ? 'now' : i < dow ? 'miss' : '';
    return `<span class="${cls}"><i>${done.has(d) ? ICON.check : ''}</i>${nm}</span>`;
  }).join('') + '</div>';
}
function curStreak() {
  return (S.lastDay === dayStr() || S.lastDay === dayStr(-1)) ? S.streak : 0;
}
const doneToday = () => S.lastDay === dayStr();

/* ───────── 도우미 ───────── */
const rnd = n => Math.floor(Math.random() * n);
const pick = a => a[rnd(a.length)];
function shuffle(a) {
  a = a.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const won = n => n.toLocaleString('ko-KR') + '원';

/* ───────── 소리 ───────── */
let jaVoice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices().filter(v => v.lang && v.lang.replace('_', '-').toLowerCase().startsWith('ja'));
  jaVoice = vs.find(v => /Kyoko|O-ren|Otoya|Hattori/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}
/* 미리 만들어 둔 음성 파일을 먼저 쓰고, 없는 문장만 기기 내장 음성으로 읽는다 */
const VOICE_FILES = typeof AUDIO === 'object' ? AUDIO : {};
const player = new Audio();
let soundTurn = 0;
function stopSound() {
  soundTurn++;
  try { player.pause(); } catch (e) { /* 무시 */ }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
}
function speak(text) {
  if (!text) return;
  stopSound();
  const f = VOICE_FILES[text];
  if (!f) return speakTTS(text);
  player.src = 'audio/' + f;
  player.playbackRate = S.set.slow ? 0.75 : 1;
  const p = player.play();
  if (p && p.catch) p.catch(e => { if (e && e.name !== 'AbortError') speakTTS(text); });
}
/* 효과음과 겹치지 않게 조금 뒤에 읽는다. 그사이 다른 소리가 나거나 화면이 넘어가면 읽지 않는다 */
function speakSoon(text, ms) { const t = soundTurn; setTimeout(() => { if (t === soundTurn) speak(text); }, ms); }
function speakTTS(text) {
  if (!('speechSynthesis' in window)) return;
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'ja-JP';
    if (jaVoice) u.voice = jaVoice;
    u.rate = S.set.slow ? 0.65 : 0.9;
    speechSynthesis.speak(u);
  } catch (e) { /* 무시 */ }
}

/* 효과음: 실제 악기 녹음으로 만든 파일(sfx/, tools/make_sfx.py). 미리 풀어 두어 누르는 즉시 난다 */
const SFX = ['ok1', 'ok2', 'ok3', 'ok4', 'pop', 'no', 'door', 'win'];
let actx = null, combo = 0;
const sfxBuf = {};
function loadSfx() {
  if (actx) return;
  try {
    actx = new (window.AudioContext || window.webkitAudioContext)();
    SFX.forEach(k => fetch('sfx/' + k + '.mp3').then(r => r.arrayBuffer())
      .then(b => new Promise((ok, no) => actx.decodeAudioData(b, ok, no))).then(b => { sfxBuf[k] = b; }).catch(() => { }));
  } catch (e) { /* 소리 없이도 학습은 된다 */ }
}
document.addEventListener('pointerdown', () => { loadSfx(); if (actx && actx.state !== 'running') actx.resume().catch(() => { }); }, true);
function sfx(kind) {
  // 연속으로 맞히면 음이 한 단계씩 올라간다
  if (kind === 'ok') kind = 'ok' + Math.min(++combo, 4);
  else if (kind === 'no') combo = 0;
  if (!S.set.sfx || !actx || !sfxBuf[kind]) return;
  try {
    const n = actx.createBufferSource(), g = actx.createGain();
    n.buffer = sfxBuf[kind]; g.gain.value = 0.7;
    n.connect(g); g.connect(actx.destination); n.start();
  } catch (e) { /* 무시 */ }
}

/* ───────── 숫자 읽기 ───────── */
const D = ['', 'いち', 'に', 'さん', 'よん', 'ご', 'ろく', 'なな', 'はち', 'きゅう'];
const DK = ['', '이치', '니', '산', '욘', '고', '로쿠', '나나', '하치', '큐-'];
function under10k(n) {
  const s = Math.floor(n / 1000), h = Math.floor(n / 100) % 10, j = Math.floor(n / 10) % 10, o = n % 10;
  let k = ''; const p = [];
  if (s) {
    const m = { 1: ['せん', '센'], 3: ['さんぜん', '산젠'], 8: ['はっせん', '핫센'] }[s] || [D[s] + 'せん', DK[s] + '센'];
    k += m[0]; p.push(m[1]);
  }
  if (h) {
    const m = { 1: ['ひゃく', '햐쿠'], 3: ['さんびゃく', '산뱌쿠'], 6: ['ろっぴゃく', '롭퍄쿠'], 8: ['はっぴゃく', '합퍄쿠'] }[h] || [D[h] + 'ひゃく', DK[h] + '햐쿠'];
    k += m[0]; p.push(m[1]);
  }
  if (j) {
    const m = j === 1 ? ['じゅう', '쥬-'] : [D[j] + 'じゅう', DK[j] + '쥬-'];
    k += m[0]; p.push(m[1]);
  }
  if (o) { k += D[o]; p.push(DK[o]); }
  return { k, p: p.join(' ') };
}
function numRead(n) {
  const man = Math.floor(n / 10000), rest = n % 10000;
  let k = ''; const p = [];
  if (man) { const a = under10k(man); k += a.k + 'まん'; p.push(a.p.replace(/ /g, '') + '만'); }
  if (rest) { const a = under10k(rest); k += a.k; p.push(a.p); }
  return { kana: k, pron: p.join(' ') };
}

/* ───────── 진도 ───────── */
const trackLessons = t => LESSONS.filter(l => l.track === t);
function unlocked(L) {
  const ls = trackLessons(L.track), i = ls.indexOf(L);
  if (i === 0) return true;
  // 단원의 첫 레슨은 언제나 열려 있다: 필요한 단원부터 골라 배울 수 있게
  if (L.unit && L.unit !== ls[i - 1].unit) return true;
  // 단어 읽기 레슨은 선택 과정이다. 건너뛰어도 다음 글자 줄이 열린다
  let j = i - 1;
  while (j > 0 && ls[j].type === 'word' && L.type !== 'word') j--;
  return !!S.done[ls[j].id] || !!S.done[ls[i - 1].id];
}
const nextIn = t => trackLessons(t).find(l => !S.done[l.id]) || null;
function dueItems() {
  const t = dayStr();
  return Object.keys(S.srs).filter(id => ITEMS[id] && S.srs[id].due <= t);
}
function grade(id, ok) {
  if (!id || !ITEMS[id]) return;
  const r = S.srs[id] || { box: -1, due: dayStr() };
  r.box = ok ? Math.min(r.box + 1, SRS_DAYS.length - 1) : 0;
  r.due = dayStr(ok ? SRS_DAYS[r.box] : 1);
  S.srs[id] = r;
}

/* ───────── 문제 만들기 ───────── */
function face(it, f) {
  switch (f) {
    case 'jponly': return `<span class="jp xl ${it.jp.length > 3 ? 'long' : ''}">${it.jp}</span>`;
    case 'jp': return `<span class="jp">${it.jp}</span>` + (S.set.pron ? `<small>${it.pron}</small>` : '');
    case 'pron': return `<span>${it.pron}</span>`;
    case 'pronko': return `<span>${it.em ? it.em + ' ' : ''}${it.pron}</span><small>${it.ko}</small>`;
    case 'read': return `<span>${it.pron}</span><small class="jp">${it.kana}</small>`;
    default: return `<span>${it.em ? `<i class="em">${it.em}</i>` : ''}${it.ko}</span>`;
  }
}
/* 종류별로 "듣고 고르기"와 "보고 고르기"에 쓸 얼굴 */
const FACES = {
  kana: { listen: 'jponly', show: 'pron', label: '이 글자는 어떻게 읽을까요?' },
  word: { listen: 'jponly', show: 'pronko', label: '이 단어는 어떻게 읽을까요?' },
  num: { listen: 'ko', show: 'read', label: '일본어로 어떻게 읽을까요?' },
  phrase: { listen: 'ko', show: 'jp', label: '일본어로 뭐라고 할까요?' },
  kanji: { listen: 'ko', show: 'ko', label: '이 한자의 뜻과 음은?' },
};

let curMates = [];   // 지금 푸는 레슨의 항목들
function distract(it, known, n) {
  // 문장 문제의 보기에는 문장만, 단어·손님 말 문제의 보기에는 그런 것만 섞는다
  const kind = id => (ITEMS[id].cust || /^[vj]_/.test(id)) ? 'word' : 'sentence';
  const same = id => id !== it.id && ITEMS[id].g === it.g && (it.g !== 'phrase' || kind(id) === kind(it.id));
  // 글자·단어 읽기는 같은 레슨의 것을 먼저 보기로 쓴다.
  // 가타카나 문제에 히라가나만 섞이면 모양만 보고 답을 알 수 있기 때문이다
  const mates = (it.g === 'word' || it.g === 'kana' || it.g === 'kanji') ? shuffle(curMates.filter(same)) : [];
  let pool = mates.concat(shuffle(known.filter(id => same(id) && !mates.includes(id))));
  if (pool.length < n + 2) pool = pool.concat(shuffle(Object.keys(ITEMS).filter(id => same(id) && !pool.includes(id))));
  // 뜻이나 소리가 같은 보기가 둘이면 정답이 둘이 되거나 같은 보기가 두 번 나온다 (お·を, こ·コ)
  const out = [], seenP = new Set([it.pron]), seenK = new Set([it.ko]);
  for (const id of pool) {
    const o = ITEMS[id];
    if (seenP.has(o.pron) || seenK.has(o.ko)) continue;
    seenP.add(o.pron); seenK.add(o.ko);
    out.push(o);
    if (out.length === n) break;
  }
  return out;
}
function options(it, known, f) {
  return shuffle([it].concat(distract(it, known, 3))).map(o => ({ id: o.id, html: face(o, f) }));
}
function answerLine(it) {
  if (it.g === 'kana') return `<b class="jp">${it.jp}</b> = ${it.pron}`;
  return `<b class="jp">${it.jp}</b> · ${it.pron}` + (it.g === 'num' ? '' : ` · ${it.ko}`);
}

function qListen(it, known) {
  return {
    t: 'choice', item: it.id, label: '듣고 알맞은 것을 고르세요', audio: it.say,
    opts: options(it, known, FACES[it.g].listen), ans: it.id, ansHtml: answerLine(it),
  };
}
function qShow(it, known) {
  const F = FACES[it.g];
  const big = it.g === 'phrase'
    ? `<div class="prompt-ko">${it.em ? `<i class="em">${it.em}</i>` : ''}${it.ko}</div>`
    : `<div class="prompt-big jp ${it.jp.length > 5 ? 'sm' : it.jp.length > 3 ? 'md' : ''}">${it.jp}</div>`;
  return {
    t: 'choice', item: it.id, label: F.label, promptHtml: big,
    opts: options(it, known, F.show), ans: it.id, ansHtml: answerLine(it), sayAfter: it.say,
  };
}
function qTiles(it, known) {
  const mine = it.parts.map(p => p[0]);
  const others = [];
  // 헷갈리게 섞는 조각은 이미 배운 문장에서 먼저 고르고, 모자랄 때만 뒤 레슨에서 빌린다
  const collect = ids => ids.forEach(id => {
    const o = ITEMS[id];
    if (o.g !== 'phrase' || !o.parts || o.id === it.id) return;
    o.parts.forEach(p => { if (!mine.includes(p[0]) && !others.some(x => x[0] === p[0])) others.push(p); });
  });
  collect(shuffle(known));
  if (others.length < 3) collect(shuffle(Object.keys(ITEMS)));
  const pool = shuffle(it.parts.concat(others.slice(0, 3)));
  return {
    t: 'tiles', item: it.id, label: '순서대로 눌러 문장을 만드세요', ko: (it.em ? `<i class="em">${it.em}</i>` : '') + it.ko,
    pool, correct: mine, ansHtml: answerLine(it), sayAfter: it.say,
  };
}
function qRole(r, known) {
  const it = ITEMS[r.ans];
  // 손님 대사가 있으면 그림을 말풍선 안에 넣는다. 따로 두면 보기가 화면 밖으로 밀린다
  let html = r.em && !r.cust ? `<div class="scene">${r.em}</div>` : '';
  if (r.sit) html += `<div class="sit">${r.sit}</div>`;
  if (r.cust) {
    html += `<div class="bubble">${r.em ? `<i class="bem">${r.em}</i>` : ''}<span class="who">손님</span><span class="jp">${r.cust.jp}</span>` +
      (S.set.pron ? `<small>${r.cust.pron}</small>` : '') + `<small class="mean">${r.cust.ko}</small></div>`;
  }
  return {
    t: 'choice', item: it.id, label: '이럴 때 뭐라고 할까요?', promptHtml: html,
    audio: r.cust ? r.cust.jp : null,
    opts: options(it, known, 'jp'), ans: it.id, ansHtml: answerLine(it), sayAfter: it.say, role: true,
  };
}
function qMatch(items) {
  const f = items[0].g === 'kana' || items[0].g === 'num' ? 'pron' : 'ko';
  return { t: 'match', label: f === 'pron' ? '글자와 발음을 짝지으세요' : '단어와 뜻을 짝지으세요', pairs: shuffle(items).filter((x, i, r) => r.findIndex(y => y[f] === x[f]) === i).slice(0, 5).map(it => ({ id: it.id, l: it.jp, r: it[f], say: it.say })) };
}
function qPrice(range, listen) {
  const gen = () => range === 'sen'
    ? (1 + rnd(9)) * 1000 + (Math.random() < 0.4 ? 500 : 0)
    : (1 + rnd(9)) * 10000 + rnd(10) * 1000;
  const n = gen();
  const set = new Set([n]);
  // 헷갈리기 쉬운 값부터 보기로 넣는다
  const near = range === 'sen'
    ? [n + 1000, n - 1000, n % 1000 ? n - 500 : n + 500]
    : [Math.floor(n % 10000 / 1000) * 10000 + Math.floor(n / 10000) * 1000, n + 1000, n - 10000];
  shuffle(near).forEach(v => { if (set.size < 3 && v >= 1000 && v < 100000) set.add(v); });
  while (set.size < 4) set.add(gen());
  const r = numRead(n);
  const q = {
    t: 'choice', item: null, ans: n,
    ansHtml: `<b>${won(n)}</b> · ${r.pron} 원데스 <span class="jp">(${r.kana}ウォンです)</span>`,
  };
  if (listen) {
    q.label = '가격을 듣고 고르세요';
    q.audio = r.kana + 'ウォンです';
    q.opts = shuffle([...set]).map(v => ({ id: v, html: `<span>${won(v)}</span>` }));
  } else {
    q.label = '일본어로 어떻게 읽을까요?';
    q.promptHtml = `<div class="scene">🏷️</div><div class="prompt-big">${won(n)}</div>`;
    q.sayAfter = r.kana + 'ウォンです';
    q.opts = shuffle([...set]).map(v => { const x = numRead(v); return { id: v, html: `<span>${x.pron}</span><small class="jp">${x.kana}</small>` }; });
  }
  return q;
}

/* 레슨 하나를 문제 묶음으로 */
/* 문형 레슨: 설명 → 단어 → 예문 → 빈칸 */
function qBlank(q) {
  const text = q.text.replace(/\(.*?\)/g, ''), full = text.replace('＿', q.opts[0]);
  return {
    t: 'choice', item: null, label: '빈칸에 들어갈 말은?',
    promptHtml: `<div class="prompt-ko blank"><span class="jp">${q.text.replace('＿', '<u></u>')}</span><small>${q.ko}</small></div>`,
    opts: shuffle(q.opts.map((o, i) => ({ id: i, html: `<span class="jp">${o}</span>` }))), ans: 0,
    ansHtml: `<b class="jp">${full}</b> · ${q.ko}`, sayAfter: full,
  };
}
/* 한자 읽기: 보기는 탁음·긴 소리·작은 っ 만 살짝 다른 읽기로 만든다(JLPT 문제와 같은 함정). 읽는 소리는 고른 뒤에만 들려준다 */
function misread(k) {
  const V = 'かきくけこさしすせそたちつてとはひふへほ', D = 'がぎぐげござじずぜぞだぢづでどばびぶべぼ', out = new Set(), far = new Set();
  const ROWS = ['あいうえお', 'かきくけこ', 'がぎぐげご', 'さしすせそ', 'ざじずぜぞ', 'たちつてと', 'だでど', 'なにぬねの', 'はひふへほ', 'ばびぶべぼ', 'まみむめも', 'やゆよ', 'ゃゅょ', 'らりるれろ'];
  [...k].forEach((c, i) => {
    const pre = k.slice(0, i), post = k.slice(i + 1), n = post[0] || '';
    if (c === 'ん' || (c === 'い' && k[i - 1] === 'い')) out.add(pre + post);
    const row = ROWS.find(r => r.includes(c));                       // 모자랄 때만: 같은 줄의 옆 소리로
    if (row) far.add(pre + row[(row.indexOf(c) + 1) % row.length] + post);
    if (V.includes(c)) out.add(pre + D[V.indexOf(c)] + post);
    if (D.includes(c)) out.add(pre + V[D.indexOf(c)] + post);
    if (c === 'う' && i) out.add(pre + post);
    if (c === 'っ') { out.add(pre + 'つ' + post); out.add(pre + post); }
    if (/[おこごそぞとどのほぼぽもよろゅょ]/.test(c) && n !== 'う' && n !== 'お') out.add(pre + c + 'う' + post);
  });
  const ok = x => x !== k && x.length > 0 && !/^[んっゃゅょ]|っ$/.test(x);
  return [...new Set(shuffle([...out].filter(ok)).concat(shuffle([...far].filter(ok))))];
}
function qRead(w, item) {
  const near = misread(w.kana).slice(0, 3);
  const more = shuffle(Object.keys(ITEMS).filter(id => /^j_/.test(id) && ITEMS[id].jp !== w.jp && Math.abs(ITEMS[id].kana.length - w.kana.length) < 2)).map(id => ITEMS[id].kana).filter(k => k !== w.kana && !near.includes(k));
  const all = [w.kana].concat(near, [...new Set(more)].slice(0, 3 - near.length));
  return {
    t: 'choice', item, label: '이 한자는 어떻게 읽을까요?',
    promptHtml: `<div class="prompt-big jp ${w.jp.length > 4 ? 'sm' : w.jp.length > 2 ? 'md' : ''}">${w.jp}<small>${w.ko}</small></div>`,
    opts: shuffle(all.map((k, i) => ({ id: i, html: `<span class="jp">${k}</span>` }))), ans: 0, ansHtml: answerLine(w), sayAfter: w.say,
  };
}
function kanjiSteps(L, known) {
  const chars = L.chars.map(id => ITEMS[id]), steps = [{ t: 'title', no: `한자 · ${L.title}`, h: '오늘의 한자', sub: '뜻과 음을 알면 절반은 읽은 거예요', chips: chars.map(c => c.jp) }];
  chars.forEach((c, i) => {
    steps.push({ t: 'kcard', item: c.id });
    if (i % 2 === 1) shuffle(chars.slice(i - 1, i + 1)).forEach(x => steps.push(qShow(x, known)));
  });
  steps.push(...shuffle(chars).map((c, i) => { const w = c.words[i % 2]; return qRead(ITEMS[w], w); }));
  steps.push(qMatch(chars.map((c, i) => ITEMS[c.words[(i + 1) % 2]])));
  return steps;
}
function themeSteps(L, items, known) {
  const words = items.filter(it => !it.parts), sents = items.filter(it => it.parts);
  const steps = [{ t: 'title', no: `${L.level} 단어`, h: `${L.em} ${L.title}`, sub: `단어 ${words.length}개와 예문 ${sents.length}개`, chips: words.map(w => w.jp) }];
  words.forEach((it, i) => {
    steps.push({ t: 'intro', item: it.id });
    if (i % 2 === 1 || i === words.length - 1) shuffle(words.slice(i % 2 === 1 ? i - 1 : i, i + 1)).forEach(x => steps.push(qListen(x, known)));
  });
  steps.push(qMatch(words.slice(0, 4)), qMatch(words.slice(4)));
  sents.forEach(it => steps.push({ t: 'intro', item: it.id }));
  steps.push(...shuffle(sents).map(it => qTiles(it, known)));
  return steps;
}
function gramSteps(L, items, known) {
  const words = items.filter(it => !it.parts), sents = items.filter(it => it.parts);
  const steps = [{ t: 'gram', L }];
  words.forEach((it, i) => {
    steps.push({ t: 'intro', item: it.id });
    if (i % 2 === 1 || i === words.length - 1) shuffle(words.slice(i % 2 === 1 ? i - 1 : i, i + 1)).forEach(x => steps.push(qListen(x, known)));
  });
  steps.push(qMatch(words));
  sents.forEach(it => steps.push({ t: 'intro', item: it.id }));
  const tail = shuffle(sents);
  steps.push(...shuffle([qTiles(tail[0], known), qTiles(tail[1], known), qListen(tail[2], known)]));
  steps.push(...shuffle(L.quiz).map(qBlank));
  return steps;
}

function buildLesson(L) {
  if (L.type === 'price') {
    const steps = [];
    for (let i = 0; i < 10; i++) steps.push(qPrice(L.range, i < 6));
    return shuffle(steps);
  }
  const ls = trackLessons(L.track);
  const known = [];
  ls.slice(0, ls.indexOf(L) + 1).forEach(l => (l.items || []).forEach(id => known.push(id)));
  const items = L.items.map(id => ITEMS[id]);
  const steps = [];
  if (L.type === 'gram') return gramSteps(L, items, known);
  if (L.type === 'theme') return themeSteps(L, items, known);
  if (L.type === 'kanji') return kanjiSteps(L, known);

  // 두 개 소개하고 바로 귀로 확인
  items.forEach((it, i) => {
    steps.push({ t: 'intro', item: it.id });
    if (i % 2 === 1 || i === items.length - 1) {
      const fresh = items.slice(i % 2 === 1 ? i - 1 : i, i + 1);
      shuffle(fresh).forEach(x => steps.push(qListen(x, known)));
    }
  });

  const tail = [];
  if (L.type === 'vocab') {
    shuffle(items).slice(0, 3).forEach(it => tail.push(qShow(it, known)));
  } else if (L.type === 'phrase') {
    const withParts = shuffle(items.filter(it => it.parts)).slice(0, 2);
    withParts.forEach(it => tail.push(qTiles(it, known)));
    shuffle(items.filter(it => !withParts.includes(it))).slice(0, 2).forEach(it => tail.push(qShow(it, known)));
    (L.role || []).forEach(r => tail.push(qRole(r, known)));
  } else {
    shuffle(items).slice(0, 3).forEach(it => tail.push(qShow(it, known)));
  }
  steps.push(...shuffle(tail));
  if (L.type !== 'phrase') steps.push(qMatch(items));
  return steps;
}

const learnedIds = () => Object.keys(S.srs).filter(id => ITEMS[id]);
const doneRoles = () => LESSONS.filter(l => S.done[l.id]).reduce((a, l) => a.concat(l.role || []), []);
function qAny(it, known) {
  if (it.g === 'kanji') return Math.random() < 0.5 ? qShow(it, known) : qRead(ITEMS[pick(it.words)], it.id);
  if (it.g === 'phrase' && it.parts && Math.random() < 0.35) return qTiles(it, known);
  return Math.random() < 0.5 ? qListen(it, known) : qShow(it, known);
}
/* ───────── 오늘의 학습 ─────────
 * 글자 한 줄 → 그 글자가 들어간 약국 말 → 오늘의 한 문장. data.js 의 DAILY 가 날짜별 내용이다. */
const dailyLessons = () => LESSONS.filter(l => l.track === 'kana' && l.type === 'kana' && DAILY[l.id]);
function todayPlan() {
  const k = dailyLessons().find(l => !S.done[l.id]);
  if (k) return { kind: 'daily', L: k, D: DAILY[k.id], day: dailyLessons().indexOf(k) + 1 };
  // 글자를 뗀 뒤에는 문형, 단어·한자, 약국 회화를 돌아가며 한다. 덜 나간 과정부터 골라 함께 끝나게 한다
  const cnt = t => trackLessons(t).filter(l => S.done[l.id]).length;
  const ts = ['jlpt', 'voca', 'pharm'], rate = t => cnt(t) / trackLessons(t).length;
  const t = ts.filter(nextIn).sort((a, b) => rate(a) - rate(b))[0];
  if (t) return { kind: 'lesson', L: nextIn(t), day: dailyLessons().length + ts.reduce((n, x) => n + cnt(x), 0) + 1 };
  return { kind: 'practice' };
}
/* 하루 학습량: 새로 배우기 전에 지난 것을 몇 개나 다시 볼지 */
const AMOUNTS = { light: ['가볍게', 0, '새 내용만'], normal: ['보통', 4, '복습 4개 + 새 내용'], big: ['넉넉하게', 10, '복습 10개 + 새 내용'] };
const amount = () => AMOUNTS[S.amount] ? S.amount : 'normal';
function warmup() {
  const known = learnedIds(), n = AMOUNTS[amount()][1];
  if (!n || known.length < 5) return [];
  const today = dayStr();
  // 복습 날짜가 된 것부터, 그다음은 덜 익은 것부터
  const ids = shuffle(known).sort((a, b) => (S.srs[a].due > today) - (S.srs[b].due > today) || S.srs[a].box - S.srs[b].box).slice(0, n);
  return [{ t: 'title', no: '몸풀기', h: '지난번에 배운 것', sub: `${ids.length}개만 다시 만나요` }].concat(shuffle(ids).map(id => qAny(ITEMS[id], known)));
}
function planMinutes(plan) {
  const base = plan.kind === 'daily' ? 6 : plan.kind === 'lesson' ? { gram: 7, theme: 7, kanji: 6 }[plan.L.type] || 5 : 5;
  return base + (plan.kind !== 'practice' && learnedIds().length >= 5 ? { light: 0, normal: 1, big: 3 }[amount()] : 0);
}
function nextTease() {
  const n = todayPlan();
  if (n.kind === 'daily') return `<br>다음에 배울 글자 <b class="jp">${n.L.sub}</b>`;
  if (n.kind === 'lesson') return `<br>다음 레슨 <b>${n.L.title}</b>`;
  return '';
}
function buildDaily(L, D) {
  const ls = trackLessons('kana'), known = [];
  ls.slice(0, ls.indexOf(L) + 1).forEach(l => (l.items || []).forEach(id => known.push(id)));
  const chars = L.items.map(id => ITEMS[id]), words = D.words.map(id => ITEMS[id]), ph = ITEMS[D.phrase];
  const hl = chars.map(c => c.jp);
  const steps = [{ t: 'title', no: '1 / 3', h: '오늘의 글자', sub: '소리를 듣고 모양을 익혀요', chips: hl }];
  chars.forEach((it, i) => {
    steps.push({ t: 'intro', item: it.id });
    if (i % 2 === 1 || i === chars.length - 1) shuffle(chars.slice(i % 2 === 1 ? i - 1 : i, i + 1)).forEach(x => steps.push(qListen(x, known)));
  });
  shuffle(chars).slice(0, 2).forEach(it => steps.push(qShow(it, known)));
  steps.push(qMatch(chars));

  const wordKnown = known.concat(Object.keys(ITEMS).filter(id => ITEMS[id].g === 'word'));
  steps.push({ t: 'title', no: '2 / 3', h: '약국에서 쓰는 말', sub: '방금 배운 글자가 들어 있어요', chips: words.map(w => w.jp) });
  words.forEach(w => steps.push({ t: 'intro', item: w.id, hl }));
  shuffle(words).forEach(w => steps.push(qShow(w, wordKnown)));

  steps.push({ t: 'title', no: '3 / 3', h: '오늘의 한 문장', sub: '이 문장은 통째로 외워요' });
  steps.push({ t: 'intro', item: ph.id });
  steps.push(qListen(ph, Object.keys(ITEMS)));
  if (ph.parts) steps.push(qTiles(ph, Object.keys(ITEMS)));
  return steps;
}
function startToday() {
  const plan = todayPlan();
  if (plan.kind === 'practice') return startLesson(MODES.practice);
  const L = plan.L, D = plan.D;
  startLesson({
    id: 'daily', base: L, title: L.title, doneTitle: '오늘의 미션 완료!', today: D ? D.phrase : L.today || (L.level ? L.items.find(id => ITEMS[id].parts) : null),
    items: D ? L.items.concat(D.words, [D.phrase]) : L.items || [],
    build: () => warmup().concat(D ? buildDaily(L, D) : buildLesson(L)),
  });
}

function buildReview() {
  const known = learnedIds();
  return shuffle(dueItems()).slice(0, 12).map(id => qAny(ITEMS[id], known));
}
/* 오늘의 연습: 배운 것 전체에서 매번 다르게 뽑는다. 덜 익은 것(상자 번호가 낮은 것)일수록 자주 나온다 */
function buildPractice() {
  const known = learnedIds();
  const key = id => Math.pow(Math.random(), (1 + (S.srs[id].box || 0)) * (ITEMS[id].must ? 0.6 : 1));   // 꼭 외울 문장은 더 자주
  const ids = known.map(id => [key(id), id]).sort((a, b) => b[0] - a[0]).slice(0, 8).map(x => x[1]);
  const steps = ids.map(id => qAny(ITEMS[id], known));
  shuffle(doneRoles()).slice(0, 2).forEach(r => steps.push(qRole(r, known)));
  if (S.done.n4) steps.push(qPrice('sen', true));
  if (S.done.n5) steps.push(qPrice('man', Math.random() < 0.6));
  return shuffle(steps);
}
/* 상황극 연습: 끝낸 레슨의 상황만 모아서 */
function buildRoles() {
  const known = learnedIds();
  return shuffle(doneRoles()).slice(0, 8).map(r => qRole(r, known));
}
const MODES = {
  review: { id: 'review', title: '복습', doneTitle: '복습 끝!', build: buildReview },
  practice: { id: 'practice', title: '오늘의 연습', doneTitle: '연습 끝!', build: buildPractice },
  roles: { id: 'roles', title: '상황극 연습', doneTitle: '상황극 끝!', build: buildRoles },
};
const canPractice = () => learnedIds().length >= 5;

/* ───────── 레슨 진행 ───────── */
function startLesson(L) {
  curMates = L.items || [];
  const steps = L.build ? L.build() : buildLesson(L);
  if (!steps.length) return;
  combo = 0;
  sess = { L, steps, i: 0, total: steps.length, cleared: 0, wrong: 0, graded: {} };
  renderStep();
}
function quitLesson() {
  if (sess && sess.i > 0 && !confirm('레슨을 그만둘까요? 여기까지 한 내용은 저장되지 않습니다.')) return;
  stopSound();
  sess = null;
  renderHome();
}
function shell(body, footer) {
  const pct = Math.round(sess.cleared / sess.total * 100);
  app.innerHTML = `
    <div class="lesson">
      <header class="lbar">
        <button class="x" id="quit" aria-label="그만두기">✕</button>
        <div class="prog"><i style="width:${pct}%"></i></div>
      </header>
      <main class="lbody">${body}</main>
      <footer class="lfoot" id="foot">${footer}</footer>
    </div>`;
  document.getElementById('quit').onclick = quitLesson;
}
function advance(ok, step) {
  if (ok) sess.cleared++;
  else {
    sess.wrong++;
    sess.steps.push(Object.assign({}, step, { retry: true }));   // 틀린 문제는 끝에 다시
  }
  if (step.item && !(step.item in sess.graded)) sess.graded[step.item] = ok;
  sess.i++;
  if (sess.i >= sess.steps.length) finishLesson(); else renderStep();
}
function feedback(ok, step) {
  sfx(ok ? 'ok' : 'no');
  stopSound();
  if (step.sayAfter) speakSoon(step.sayAfter, 380);
  const foot = document.getElementById('foot');
  foot.className = 'lfoot ' + (ok ? 'good' : 'bad');
  foot.innerHTML = `
    <div class="fb">
      <strong><i class="react">${pick(ok ? REACT.ok : REACT.no)}</i> ${ok ? '정답이에요!' : '아쉬워요'}</strong>
      ${ok && !step.sayAfter ? '' : `<div class="fb-ans">${step.ansHtml || ''}</div>`}
    </div>
    <button class="btn ${ok ? 'ok' : 'no'}" id="go">계속</button>`;
  document.getElementById('go').onclick = () => advance(ok, step);
}

function renderStep() {
  const step = sess.steps[sess.i];
  stopSound();
  if (step.t === 'title') return renderTitle(step);
  if (step.t === 'gram') return renderGram(step);
  if (step.t === 'kcard') return renderKanji(step);
  if (step.t === 'intro') return renderIntro(step);
  if (step.t === 'choice') return renderChoice(step);
  if (step.t === 'tiles') return renderTiles(step);
  if (step.t === 'match') return renderMatch(step);
}

function renderKanji(step) {
  const k = ITEMS[step.item], ws = k.words.map(id => ITEMS[id]);
  const row = (nm, v) => v === '-' ? '' : `<span><i>${nm}</i><b class="jp">${v}</b></span>`;
  shell(`
    <p class="qlabel">오늘의 한자</p>
    <div class="kjcard">
      <span class="jp big">${k.jp}</span>
      <p class="hun">${k.ko}</p>
      <div class="yomi">${row('음독', k.on)}${row('훈독', k.kun)}</div>
    </div>
    <div class="kjwords">${ws.map((w, i) => `<button data-i="${i}"><span class="jp">${[...w.jp].map(c => c === k.jp ? `<mark>${c}</mark>` : c).join('')}</span><small class="jp">${w.kana} · ${w.pron}</small><small class="mean">${w.ko}</small>${ICON.spk}</button>`).join('')}</div>`, `<button class="btn" id="go">알겠어요</button>`);
  app.querySelectorAll('.kjwords button').forEach(b => b.onclick = () => speak(ws[+b.dataset.i].say));
  document.getElementById('go').onclick = () => { sess.cleared++; sess.i++; renderStep(); };
  speak(ws[0].say);
}

/* 문형 제목은 '/' 자리에서만 줄을 바꾼다 */
const gramTitle = L => L.type === 'gram' ? L.title.split(' / ').map((x, i, r) => `<span class="nw">${x}${i < r.length - 1 ? ' /' : ''}</span>`).join(' ') : L.title;
function renderGram(step) {
  const L = step.L, ex = ITEMS[L.items.find(id => ITEMS[id].parts)];
  shell(`
    <p class="qlabel">오늘의 문형</p>
    <div class="gramcard">
      <i class="lv">${L.level}</i>
      <h2 class="jp">${gramTitle(L)}</h2>
      <p class="gsub">${L.sub}</p>
      <p class="gnote">${L.note}</p>
      <div class="gex"><span class="jp">${ex.jp}</span><small>${ex.pron}</small><small class="mean">${ex.ko}</small></div>
    </div>`, `<button class="btn" id="go">알겠어요</button>`);
  document.getElementById('go').onclick = () => { sess.cleared++; sess.i++; renderStep(); };
}

function renderTitle(step) {
  shell(`
    <div class="chapter">
      <p class="eyebrow">${step.no}</p>
      <h2>${step.h}</h2>
      <p>${step.sub}</p>
      ${step.chips ? `<div class="chipsrow jp">${step.chips.map(c => `<span>${c}</span>`).join('')}</div>` : ''}
    </div>`, `<button class="btn" id="go">시작</button>`);
  document.getElementById('go').onclick = () => { sess.cleared++; sess.i++; renderStep(); };
}

function renderIntro(step) {
  const it = ITEMS[step.item];
  // 오늘 배운 글자는 단어 안에서 색으로 짚어 준다
  const jpHtml = step.hl ? [...it.jp].map(ch => step.hl.includes(ch) ? `<mark>${ch}</mark>` : ch).join('') : it.jp;
  const isKana = it.g === 'kana';
  const ribbons = [];
  if (it.must) ribbons.push(['must', '⭐ 꼭 외우세요!']);
  if (it.sales) ribbons.push(['sales', '💰 판매 꿀팁 표현!']);
  if (it.cust) ribbons.push(['cust', '👂 손님이 하는 말']);
  const kind = ribbons.length ? ribbons[0][0] : '';
  const body = `
    <p class="qlabel">${it.must ? '이 문장은 꼭 외우세요' : it.sales ? '매출을 올리는 한마디' : it.cust ? '알아듣기만 하면 돼요' : '새로 배워요'}</p>
    <button class="card intro ${isKana ? 'kana' : ''} ${kind}" id="play">
      ${ribbons.length ? `<span class="ribbons">${ribbons.map(r => `<i class="ribbon ${r[0]}">${r[1]}</i>`).join('')}</span>` : ''}
      ${it.em ? `<span class="pic">${it.em}</span>` : ''}
      <span class="jp ${isKana ? 'huge' : it.g !== 'phrase' ? (it.jp.length > 6 ? 'lg' : it.jp.length > 4 ? 'xl2' : 'xxl') : it.jp.length > 13 ? 'lg sm' : it.jp.length > 9 ? 'lg md' : 'lg'}">${jpHtml}</span>
      ${!isKana && it.kana !== it.jp ? `<span class="jp furi">${it.kana}</span>` : ''}
      <span class="pron">${it.pron}</span>
      ${isKana ? '' : `<span class="mean">${it.g === 'num' ? '' : it.ko}</span>`}
      <span class="spk">${ICON.spk} 눌러서 다시 듣기</span>
    </button>
    ${it.sales ? `<p class="tip sales">💰 ${it.sales}</p>` : ''}
    ${it.tip ? `<p class="tip">💡 ${it.tip}</p>` : ''}`;
  shell(body, `<button class="btn" id="go">알겠어요</button>`);
  document.getElementById('play').onclick = () => speak(it.say);
  document.getElementById('go').onclick = () => { sess.cleared++; sess.i++; renderStep(); };
  speak(it.say);
}

function renderChoice(step) {
  const body = `
    <p class="qlabel">${step.retry ? '<em>다시 한 번</em> ' : ''}${step.label}</p>
    ${step.audio && !step.promptHtml ? `<button class="bigspk" id="play" aria-label="듣기">${ICON.spk}</button>` : ''}
    ${step.promptHtml || ''}
    ${step.audio && step.promptHtml ? `<button class="minispk" id="play">${ICON.spk} 손님 말 듣기</button>` : ''}
    <div class="opts ${step.opts.some(o => o.html.includes('xl')) ? 'grid' : ''}">
      ${step.opts.map((o, i) => `<button class="opt" data-i="${i}">${o.html}</button>`).join('')}
    </div>`;
  shell(body, `<button class="btn" id="check" disabled>확인</button>`);
  let sel = null;
  const btns = [...app.querySelectorAll('.opt')];
  btns.forEach(b => b.onclick = () => {
    if (document.getElementById('check') === null) return;
    sel = +b.dataset.i;
    btns.forEach(x => x.classList.toggle('sel', x === b));
    document.getElementById('check').disabled = false;
  });
  const play = document.getElementById('play');
  if (play) play.onclick = () => speak(step.audio);
  if (step.audio) speak(step.audio);
  document.getElementById('check').onclick = () => {
    const ok = step.opts[sel].id === step.ans;
    btns.forEach((b, i) => {
      b.disabled = true;
      if (step.opts[i].id === step.ans) b.classList.add('right');
      else if (i === sel) b.classList.add('wrong');
    });
    feedback(ok, step);
  };
}

function renderTiles(step) {
  const body = `
    <p class="qlabel">${step.retry ? '<em>다시 한 번</em> ' : ''}${step.label}</p>
    <div class="prompt-ko">${step.ko}</div>
    <div class="tray" id="tray"></div>
    <div class="pool" id="pool"></div>`;
  shell(body, `<button class="btn" id="check" disabled>확인</button>`);
  const chosen = [];
  let locked = false;
  const tile = (p, i, used) => `<button class="tile ${used ? 'used' : ''}" data-i="${i}" ${used ? 'disabled' : ''}><span class="jp">${p[0]}</span>${S.set.pron ? `<small>${p[1]}</small>` : ''}</button>`;
  function draw() {
    document.getElementById('tray').innerHTML = chosen.map(i => tile(step.pool[i], i, false)).join('') || '<span class="hint">아래 조각을 순서대로 누르세요</span>';
    document.getElementById('pool').innerHTML = step.pool.map((p, i) => tile(p, i, chosen.includes(i))).join('');
    document.getElementById('check').disabled = !chosen.length;
    if (locked) return;
    document.querySelectorAll('#pool .tile:not(.used)').forEach(b => b.onclick = () => { chosen.push(+b.dataset.i); draw(); });
    document.querySelectorAll('#tray .tile').forEach(b => b.onclick = () => { chosen.splice(chosen.indexOf(+b.dataset.i), 1); draw(); });
  }
  draw();
  document.getElementById('check').onclick = () => {
    locked = true;
    const ok = chosen.map(i => step.pool[i][0]).join('|') === step.correct.join('|');
    document.getElementById('tray').classList.add(ok ? 'right' : 'wrong');
    app.querySelectorAll('.tile').forEach(b => { b.onclick = null; });
    feedback(ok, step);
  };
}

function renderMatch(step) {
  const rights = shuffle(step.pairs);
  const body = `
    <p class="qlabel">${step.label}</p>
    <p class="qhint">맞히면 소리가 나요</p>
    <div class="match">
      <div class="col">${step.pairs.map(p => `<button class="mt jp ${p.l.length > 3 ? 'long' : ''}" data-side="l" data-id="${p.id}">${p.l}</button>`).join('')}</div>
      <div class="col">${rights.map(p => `<button class="mt" data-side="r" data-id="${p.id}">${p.r}</button>`).join('')}</div>
    </div>`;
  shell(body, `<button class="btn" id="go" disabled>계속</button>`);
  let cur = null, left = step.pairs.length;
  app.querySelectorAll('.mt').forEach(b => b.onclick = () => {
    if (b.classList.contains('gone')) return;
    if (!cur || cur.dataset.side === b.dataset.side) {
      if (cur) cur.classList.remove('sel');
      cur = b; b.classList.add('sel');
      return;
    }
    const a = cur; cur = null;
    a.classList.remove('sel');
    if (a.dataset.id === b.dataset.id) {
      // 소리는 맞힌 뒤에만 들려준다. 누를 때 들려주면 발음이 곧 답이라 문제가 되지 않는다
      [a, b].forEach(x => { x.classList.add('hit', 'gone'); setTimeout(() => x.classList.remove('hit'), 600); });
      sfx('pop');
      stopSound();
      speakSoon(step.pairs.find(x => x.id === a.dataset.id).say, 200);
      if (--left === 0) document.getElementById('go').disabled = false;
    } else {
      sfx('no');
      [a, b].forEach(x => { x.classList.add('shake'); setTimeout(() => x.classList.remove('shake'), 400); });
    }
  });
  document.getElementById('go').onclick = () => advance(true, step);
}

function finishLesson() {
  const L = sess.L;
  const isReview = !!L.build && !L.base;   // 복습·연습은 레슨 진도에 넣지 않는다. 오늘의 학습(base 있음)은 넣는다
  Object.keys(sess.graded).forEach(id => grade(id, sess.graded[id]));
  // 소개만 하고 문제로 안 나온 항목도 내일 복습에 올린다
  if (!isReview) (L.items || []).forEach(id => { if (!S.srs[id]) grade(id, true); });

  const gain = 10 + (sess.wrong === 0 ? 5 : 0);
  S.xp += gain;
  if (!isReview) { const id = (L.base || L).id; S.done[id] = (S.done[id] || 0) + 1; }
  const firstToday = markStudied();
  save();
  saveNote();
  if (firstToday) pushRefresh(true);

  const asked = sess.steps.filter(s => !['intro', 'match', 'title', 'gram', 'kcard'].includes(s.t)).length;
  const acc = asked ? Math.round((asked - sess.wrong) / asked * 100) : 100;
  const tp = L.today ? ITEMS[L.today] : null;
  sess = null;
  sfx('win');
  app.innerHTML = `
    <div class="finish">
      <div class="cheer">${chibi(PHARMACIST)}</div>
      <h1>${L.doneTitle || '레슨 완료!'}</h1>
      <div class="stats">
        <div><b>+${gain}</b><span>경험치</span></div>
        <div><b>${acc}%</b><span>정확도</span></div>
        <div><b>${S.streak}일</b><span>연속 학습</span></div>
      </div>
      ${weekStrip()}
      <p class="note">${firstToday ? `오늘 목표 달성 · 연속 ${S.streak}일째` : `연속 ${S.streak}일째`}${nextTease()}</p>
      ${tp ? `
      <div class="todaycard">
        <span class="tag">오늘 카운터에서 한 번 써 보기</span>
        <button class="say" id="tplay"><span class="jp">${tp.jp}</span><small>${tp.pron}</small><small class="mean">${tp.ko} ${ICON.spk}</small></button>
      </div>` : ''}
      ${firstToday && !S.remind ? `<section class="panel" id="rembox">${remindHTML()}</section>` : ''}
      <button class="btn" id="home">계속</button>
    </div>`;
  const rb = document.getElementById('rembox');
  if (rb) bindRemind(rb);
  if (tp) document.getElementById('tplay').onclick = () => speak(tp.say);
  document.getElementById('home').onclick = renderHome;
}

/* ───────── 매일 미션 알림 ─────────
 * 서버(server/worker.js)는 '몇 시에 깨울지'와 '오늘 했는지'만 안다. 알림 글은 이 기기에 적어 둔 것을 sw.js 가 읽어 만든다.
 * push-config.js 의 url 이 비어 있으면 서버가 아직 없는 것이므로 달력 알림만 보여 준다. */
const REMIND = [[8, '오전 8시'], [12, '낮 12시'], [18, '오후 6시'], [21, '밤 9시']];
const PUSH_ON = typeof PUSH === 'object' && !!PUSH.url;
const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const isApp = () => navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);
const pushAble = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const remindHour = () => S.remind && S.remind.h || 18;
const setRemind = o => { S.remind = Object.assign({ h: 18, on: false }, S.remind, o); save(); };

function pushPost(path, body) {
  return fetch(PUSH.url + path, { method: 'POST', body: JSON.stringify(body) }).then(r => { if (!r.ok) throw new Error('server ' + r.status); });
}
async function pushSync(sub) {
  await pushPost('/sub', { endpoint: sub.endpoint, hour: remindHour(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Seoul', done: S.lastDay });
  setRemind({ on: true, synced: dayStr() });
}
/* 켜기. 결과 문구를 돌려준다(빈 문자열이면 성공) */
async function pushStart() {
  if (!pushAble()) return isIOS && !isApp() ? '아이폰은 홈 화면에 추가한 앱에서만 알림을 켤 수 있어요. 홈 화면의 아이콘으로 열어 주세요.' : '이 브라우저는 알림을 지원하지 않아요. 아래 달력 알림을 써 주세요.';
  const ok = await Notification.requestPermission();
  if (ok !== 'granted') return '알림이 막혀 있어요. 휴대폰 설정에서 이 앱의 알림을 허용해 주세요.';
  try {
    const reg = await navigator.serviceWorker.ready;
    const raw = atob(PUSH.key.replace(/-/g, '+').replace(/_/g, '/'));
    const sub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: Uint8Array.from(raw, c => c.charCodeAt(0)) });
    await pushSync(sub);
    // 켜지자마자 하나 띄워서 이 휴대폰에서 알림이 보이는지 바로 알 수 있게 한다
    const nm = REMIND.find(x => x[0] === remindHour());
    reg.showNotification('알림이 켜졌어요!', { body: `매일 ${nm ? nm[1] : ''}에 오늘의 미션을 알려 드릴게요.`, icon: 'icon-192.png', badge: 'icon-192.png', tag: 'mission', lang: 'ko' }).catch(() => { });
    return '';
  } catch (e) { return '알림을 켜지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.'; }
}
async function pushStop() {
  setRemind({ on: false });
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) { await pushPost('/off', { endpoint: sub.endpoint }).catch(() => { }); await sub.unsubscribe(); }
  } catch (e) { /* 이미 꺼진 것과 같다 */ }
}
/* 하루 한 번 등록을 새로 고친다. 오늘 학습을 마쳤으면 바로 알려 그날 알림이 오지 않게 한다 */
async function pushRefresh(force) {
  if (!PUSH_ON || !S.remind || !S.remind.on || !pushAble()) return;
  if (!force && S.remind.synced === dayStr()) return;
  try {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) await pushSync(sub); else setRemind({ on: false });
  } catch (e) { /* 다음에 열 때 다시 */ }
}
/* 알림에 쓸 내용을 서비스워커가 읽을 수 있는 곳에 적어 둔다 */
function saveNote() {
  if (!('caches' in window)) return;
  const p = todayPlan();
  const w = p.kind === 'daily' ? ITEMS[p.D.words[0]] : null;
  const note = {
    last: S.lastDay, streak: S.streak || 0,
    what: p.kind === 'daily' ? `글자 ${p.L.sub.replace(/ /g, '')} + 약국 말 ${w.jp}(${w.ko})` : p.kind === 'lesson' ? p.L.type === 'kanji' ? `한자 ${p.L.sub.replace(/ /g, '')}` : `${{ gram: '문형', theme: '단어' }[p.L.type] || '약국 회화'} 「${p.L.title}」` : '배운 표현 다시 만나기',
  };
  caches.open('bn-note').then(c => c.put('note.json', new Response(JSON.stringify(note)))).catch(() => { });
}
function calendarLink(h) {
  if (isIOS) return `remind/${h}.ics`;
  const d = dayStr(1).replace(/-/g, ''), hh = String(h).padStart(2, '0');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('별하 일본어 오늘의 미션 (6분)')
    + `&dates=${d}T${hh}0000/${d}T${hh}1000&recur=RRULE:FREQ%3DDAILY&details=` + encodeURIComponent('https://rumispace.github.io/byeolha-nihongo/');
}
function remindHTML() {
  const on = PUSH_ON && S.remind && S.remind.on;
  return `
    <div class="remind">
      <b>매일 미션 알림</b>
      <small>${on ? '켜져 있어요. 오늘 미션을 마치면 그날은 울리지 않아요.' : '정한 시각에 오늘의 미션을 알려 드려요.'}</small>
      <div class="times">${REMIND.map(([h, nm]) => `<button data-h="${h}" class="${remindHour() === h ? 'on' : ''}" aria-pressed="${remindHour() === h}">${nm}</button>`).join('')}</div>
      ${PUSH_ON ? `<button class="btn ${on ? 'ghost' : ''}" id="pushbtn">${on ? '알림 끄기' : '알림 켜기'}</button>` : ''}
      <a class="${PUSH_ON ? 'callink' : 'btn'}" id="callink" href="${calendarLink(remindHour())}" target="_blank" rel="noopener">${PUSH_ON ? '휴대폰 달력에 넣기' : '휴대폰 달력에 매일 알림 넣기'}</a>
      <p class="note" id="remsg" role="status"></p>
    </div>`;
}
function bindRemind(box) {
  const draw = () => { box.innerHTML = remindHTML(); bindRemind(box); };
  box.querySelectorAll('[data-h]').forEach(b => b.onclick = async () => { setRemind({ h: +b.dataset.h }); draw(); pushRefresh(true); });
  const pb = box.querySelector('#pushbtn');
  if (pb) pb.onclick = async () => {
    pb.disabled = true;
    const msg = S.remind && S.remind.on ? (await pushStop(), '') : await pushStart();
    draw(); if (msg) box.querySelector('#remsg').textContent = msg;
  };
}

/* ───────── 홈 ───────── */
function renderHome() {
  if (needReload) { const v = needReload; needReload = false; reloadOnce(v); }
  const tabs = { learn: viewLearn, review: viewReview, book: viewBook, set: viewSet };
  const due = dueItems().length;
  const streak = curStreak();
  app.innerHTML = `
    <div class="home">
      <header class="top">
        <div class="brand"><i class="mark"></i>별하 일본어</div>
        <div class="chips">
          <span class="chip ${streak ? 'hot' : ''}">연속 ${streak}일</span>
          <button class="iconbtn ${S.tab === 'set' ? 'on' : ''}" data-tab="set" aria-label="설정">${ICON.gear}</button>
        </div>
      </header>
      <main class="page" id="page"></main>
      <nav class="nav">
        ${[['learn', ICON.today, '오늘 학습'], ['review', ICON.review, '복습'], ['book', ICON.record, '기록']].map(([k, ic, nm]) =>
    `<button class="${S.tab === k ? 'on' : ''}" data-tab="${k}" ${S.tab === k ? 'aria-current="page"' : ''}>${ic}<span>${nm}</span>${k === 'review' && due ? `<b class="dot">${due}</b>` : ''}</button>`).join('')}
      </nav>
    </div>`;
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { S.tab = b.dataset.tab; save(); renderHome(); });
  (tabs[S.tab] || viewLearn)(document.getElementById('page'));
  saveNote();
}

function viewLearn(el) {
  const plan = todayPlan(), streak = curStreak(), done = doneToday();
  let title, sub = '', foot;
  if (plan.kind === 'daily') {
    title = `<div class="kanarow">${plan.L.items.map(id => `<span class="${ITEMS[id].jp.length > 1 ? 'two' : ''}">${ITEMS[id].jp}</span>`).join('')}</div>`;
    sub = `약국에서 쓰는 말<span class="wordrow jp">${plan.D.words.map(id => `<b>${ITEMS[id].jp}</b>`).join('')}</span>`;
    foot = `약 ${planMinutes(plan)}분 · 글자 ${plan.L.items.length}개 + 약국 말 ${plan.D.words.length + 1}개`;
  } else if (plan.kind === 'lesson') {
    const T = plan.L.type;
    title = T === 'kanji' ? `<div class="kanarow">${plan.L.chars.map(id => `<span>${ITEMS[id].jp}</span>`).join('')}</div>` : `<h2 class="${T === 'gram' ? 'jp' : ''}">${T === 'theme' ? plan.L.em + ' ' : ''}${gramTitle(plan.L)}</h2>`;
    sub = T === 'kanji' ? `한자 · ${plan.L.title}` : T === 'theme' ? `단어 · ${plan.L.sub}` : T === 'gram' ? plan.L.sub : `${plan.L.unit} · ${plan.L.sub}`;
    foot = `약 ${planMinutes(plan)}분${{ gram: ' · 문형 하나 + 단어 5개', theme: ' · 단어 8개 + 예문 2개', kanji: ' · 한자 6개 + 단어 12개' }[T] || ''}`;
  } else {
    title = `<h2>오늘의 연습</h2>`;
    sub = '준비된 과정을 모두 마쳤어요. 배운 것에서 매일 다른 문제가 나옵니다.';
    foot = '약 5분';
  }
  const goal = [3, 7, 14, 30, 50, 100, 200, 365].find(m => m > streak);
  const line = done ? `오늘 미션 완료! 연속 ${streak}일째예요`
    : streak ? `오늘 하면 연속 ${streak + 1}일째예요!` : '오늘부터 같이 시작해요!';
  el.innerHTML = `
    <section class="today">
      <div class="coach ${done ? 'happy' : ''}">
        <div class="coachchr">${chibi(PHARMACIST)}</div>
        <div class="coachsay">${line}${goal ? `<small>${goal}일 연속까지 ${goal - streak}일 남았어요</small>` : ''}</div>
      </div>
      ${weekStrip()}
      <div class="todaybox">
        <p class="eyebrow">오늘의 미션${plan.day ? ` · ${plan.day}일차` : ''}${plan.L && plan.L.level ? ` · ${plan.L.level}` : ''}</p>
        ${title}
        <div class="herosub">${sub}</div>
      </div>
      <button class="btn primary" id="go">${done ? '하나 더 학습하기' : '오늘의 학습 시작!'}</button>
      <p class="note">${foot}</p>
    </section>`;
  document.getElementById('go').onclick = startToday;
}

/* 지금 어느 단계인지: 글자 → N5 → N4 */
function stageHTML() {
  const rows = [['글자', dailyLessons()], ['N5 기초', LESSONS.filter(l => l.level === 'N5')], ['N4', LESSONS.filter(l => l.level === 'N4')]];
  return `<div class="stage3">${rows.map(([nm, ls]) => { const d = ls.filter(l => S.done[l.id]).length; return `<div class="${d === ls.length ? 'full' : ''}"><b>${nm}</b><span class="barx"><i style="width:${Math.round(d / ls.length * 100)}%"></i></span><small>${d}/${ls.length}</small></div>`; }).join('')}</div>`;
}
/* 전체 과정: 기록 탭에서 원하는 레슨을 골라 할 수 있다 */
function courseHTML() {
  const ls = trackLessons(S.track);
  let lastUnit = null;
  return `
    <div class="seg" role="tablist">
      ${Object.keys(TRACKS).map(k => `<button class="${S.track === k ? 'on' : ''}" data-track="${k}" role="tab" aria-selected="${S.track === k}">${TRACKS[k].name}</button>`).join('')}
    </div>
    <div class="path">
      ${ls.map((L, i) => {
    const open = unlocked(L), done = !!S.done[L.id];
    const cur = open && !done;
    const head = L.unit && L.unit !== lastUnit ? `<h3 class="unit">${L.unit}</h3>` : '';
    lastUnit = L.unit || lastUnit;
    return `${head}<button class="node ${done ? 'done' : cur ? 'cur' : open ? '' : 'lock'}" data-id="${L.id}" ${open ? '' : 'disabled'}>
          <span class="ball">${done ? ICON.check : open ? (L.type === 'kana' ? `<span class="jp">${L.title[0]}</span>` : i + 1) : ICON.lock}</span>
          <span class="txt"><b>${L.title}</b><small class="${L.type === 'kana' || L.type === 'kanji' ? 'jp' : ''}">${L.sub}</small></span>
        </button>`;
  }).join('')}
      <p class="soon">다음 단원은 준비 중이에요.</p>
    </div>`;
}

function viewReview(el) {
  const due = dueItems().length;
  const total = learnedIds().length;
  const roles = doneRoles().length;
  const card = (ic, name, desc, btn) => `
    <section class="panel mode"><div class="mi">${ic}</div><div class="mb"><h3>${name}</h3><p>${desc}</p>${btn}</div></section>`;
  el.innerHTML = `
    <h2 class="ptitle">복습</h2>
    <p class="note">배운 항목 ${total}개 · 매일 조금씩 다시 만나야 입에 붙어요.</p>
    <button class="shopcard" id="shopgo">
      <span class="st"><b>약국 영업</b><small>손님이 말을 걸어요. 일본어로 응대해 보세요</small></span>
      <span class="sgo">${ICON.chev}</span>
    </button>
    ${card('1', '오늘의 연습', '배운 것 전체에서 매일 다른 문제. 덜 익은 것이 더 자주 나와요.',
    canPractice() ? `<button class="btn" data-mode="practice">시작<small>약 10문제</small></button>` : `<p class="note">레슨을 하나 마치면 열려요.</p>`)}
    ${card('2', '상황극 연습', '이럴 때 뭐라고 할까요? 손님 상황만 모았어요.',
    roles >= 3 ? `<button class="btn" data-mode="roles">시작<small>${Math.min(roles, 8)}문제</small></button>` : `<p class="note">약국 회화 레슨을 2개쯤 마치면 열려요.</p>`)}
    ${card('3', '간격 복습', due ? `오늘 다시 볼 것이 <b>${due}개</b> 있어요.` : '틀린 것은 내일, 맞힌 것은 며칠 뒤에 다시 나와요.',
    due ? `<button class="btn" data-mode="review">시작<small>${Math.min(due, 12)}문제</small></button>` : `<p class="note">오늘 복습할 것은 없어요.</p>`)}`;
  document.getElementById('shopgo').onclick = () => startShop();
  el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => startLesson(MODES[b.dataset.mode]));
}

function viewBook(el) {
  const kanaDone = trackLessons('kana').filter(l => l.type === 'kana' && S.done[l.id]);
  const phDone = trackLessons('pharm').concat(trackLessons('jlpt'), trackLessons('voca')).filter(l => S.done[l.id] && l.type !== 'price');
  const doneN = LESSONS.filter(l => S.done[l.id]).length;
  let html = `<h2 class="ptitle">기록</h2>
    <div class="stats rec"><div><b>${curStreak()}일</b><span>연속 학습</span></div><div><b>${doneN} / ${LESSONS.length}</b><span>마친 레슨</span></div><div><b>${S.xp}</b><span>경험치</span></div></div>
    ${stageHTML()}
    <div class="seg two">
      <button class="${S.rec !== 'book' ? 'on' : ''}" data-rec="course">전체 과정</button>
      <button class="${S.rec === 'book' ? 'on' : ''}" data-rec="book">배운 표현</button>
    </div>`;
  const bindRec = () => el.querySelectorAll('[data-rec]').forEach(b => b.onclick = () => { S.rec = b.dataset.rec; save(); renderHome(); });
  if (S.rec !== 'book') {
    el.innerHTML = html + courseHTML();
    bindRec();
    el.querySelectorAll('[data-track]').forEach(b => b.onclick = () => { S.track = b.dataset.track; save(); renderHome(); });
    el.querySelectorAll('.node').forEach(b => b.onclick = () => startLesson(LESSONS.find(l => l.id === b.dataset.id)));
    return;
  }
  html += `<p class="note">배운 글자와 문장이 여기에 모입니다. 눌러서 다시 들어요.</p>`;
  if (!kanaDone.length && !phDone.length) html += `<section class="panel center"><p>레슨을 마치면 배운 글자와 문장이 여기에 모여요.</p></section>`;
  if (kanaDone.length) {
    html += `<h3 class="unit">글자</h3><div class="kgrid">` +
      kanaDone.map(l => l.items.map(id => `<button class="kcell" data-say="${ITEMS[id].say}"><span class="jp">${ITEMS[id].jp}</span><small>${ITEMS[id].pron}</small></button>`).join('')).join('') + `</div>`;
  }
  const mustDone = phDone.reduce((x, l) => x.concat((l.items || []).filter(id => ITEMS[id].must)), []);
  if (mustDone.length) {
    html += `<h3 class="unit">⭐ 꼭 외울 문장</h3>` + mustDone.map(id => {
      const it = ITEMS[id];
      return `<button class="brow must" data-say="${it.say}"><span class="jp">${it.jp}</span><small>${it.pron}</small><small class="mean">${it.em ? it.em + ' ' : ''}${it.ko}</small></button>`;
    }).join('');
  }
  phDone.forEach(l => {
    html += `<h3 class="unit">${l.unit} · ${l.title}</h3>` + l.items.map(id => {
      const it = ITEMS[id];
      return `<button class="brow" data-say="${it.say}">
        <span class="jp">${it.jp}</span><small>${it.pron}</small><small class="mean">${it.must ? '⭐ ' : ''}${it.sales ? '💰 ' : ''}${it.em ? it.em + ' ' : ''}${it.ko}</small>
        ${it.g === 'phrase' && !it.ok ? '<i class="badge">검수 전</i>' : ''}</button>`;
    }).join('');
  });
  el.innerHTML = html;
  bindRec();
  el.querySelectorAll('[data-say]').forEach(b => b.onclick = () => speak(b.dataset.say));
}

function viewSet(el) {
  const row = (k, name, desc) => `
    <label class="srow"><span><b>${name}</b><small>${desc}</small></span>
      <input type="checkbox" data-k="${k}" ${S.set[k] ? 'checked' : ''}><i class="sw"></i></label>`;
  const noVoice = !('speechSynthesis' in window);
  el.innerHTML = `
    <h2 class="ptitle">설정</h2>
    <section class="panel">
      ${row('pron', '한글 발음 표시', '글자에 익숙해지면 꺼 보세요')}
      ${row('slow', '천천히 듣기', '일본어 음성을 느리게')}
      ${row('sfx', '효과음', '정답·오답 소리')}
      ${row('motion', '화면 효과', '끄면 전환과 움직임을 줄입니다')}
    </section>
    <section class="panel remind">
      <b>하루 학습량</b><small id="amtdesc">${AMOUNTS[amount()][2]}</small>
      <div class="times three">${Object.keys(AMOUNTS).map(k => `<button data-amt="${k}" class="${amount() === k ? 'on' : ''}" aria-pressed="${amount() === k}">${AMOUNTS[k][0]}</button>`).join('')}</div>
    </section>
    <section class="panel" id="rembox">${remindHTML()}</section>
    <section class="panel">
      <button class="btn ghost" id="test">${ICON.spk} 일본어 음성 시험</button>
      ${noVoice ? '<p class="note">이 브라우저는 음성 읽기를 지원하지 않아요.</p>' : '<p class="note">소리가 안 나면 무음 스위치와 음량을 확인하세요.</p>'}
    </section>
    <section class="panel">
      <button class="btn ghost danger" id="reset">진도 초기화</button>
      <p class="note">진도는 이 기기에만 저장돼요.</p>
    </section>`;
  el.querySelectorAll('input[data-k]').forEach(i => i.onchange = () => { S.set[i.dataset.k] = i.checked; save(); applyMotion(); });
  bindRemind(document.getElementById('rembox'));
  el.querySelectorAll('[data-amt]').forEach(b => b.onclick = () => {
    S.amount = b.dataset.amt; save();
    el.querySelectorAll('[data-amt]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    document.getElementById('amtdesc').textContent = AMOUNTS[S.amount][2];
  });
  document.getElementById('test').onclick = () => speak('いらっしゃいませ');
  document.getElementById('reset').onclick = () => {
    if (!confirm('진도와 연속 학습일을 모두 지울까요? 되돌릴 수 없습니다.')) return;
    S = JSON.parse(JSON.stringify(DEF)); save(); applyMotion(); renderHome();
  };
}

/* ───────── 시작 ───────── */
/* ───────── 새 내용 자동 반영 ─────────
 * ver.js 의 APP_VER 는 지금 화면에 올라온 파일의 번호, version.json 은 서버의 최신 번호.
 * 앱을 열 때와 다른 앱에 갔다 돌아올 때 비교해서, 다르면 새로 불러온다.
 * 레슨 중에는 끊지 않고 홈으로 돌아올 때 불러온다. */
let needReload = false;
async function reloadOnce(v) {
  try {
    if (sessionStorage.getItem('bn_reloaded') === String(v)) return;   // 같은 번호로 두 번 돌지 않는다
    sessionStorage.setItem('bn_reloaded', String(v));
  } catch (e) { return; }
  // 브라우저가 기억하는 옛 파일(깃허브 페이지는 10분)을 먼저 새것으로 바꾼다. 그냥 새로고침하면 새 파일과 옛 파일이 섞인다
  const files = ['./', ...[...document.scripts].map(x => x.src), ...[...document.querySelectorAll('link[rel=stylesheet]')].map(x => x.href)].filter(Boolean);
  await Promise.all(files.map(f => fetch(f, { cache: 'reload' }).catch(() => { })));
  if (sess) { needReload = v; try { sessionStorage.removeItem('bn_reloaded'); } catch (e) { /* 무시 */ } return; }   // 그사이 레슨을 시작했으면 끝난 뒤에
  location.reload();
}
async function checkVersion() {
  if (typeof APP_VER === 'undefined') return;
  try {
    const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!r.ok) return;
    const v = (await r.json()).v;
    if (v === APP_VER) return;
    if (sess) needReload = v; else reloadOnce(v);
  } catch (e) { /* 인터넷이 없으면 지금 내용 그대로 */ }
}

renderHome();
checkVersion();
pushRefresh();
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
window.addEventListener('pageshow', e => { if (e.persisted) checkVersion(); });
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => { });
}
