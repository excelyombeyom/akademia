'use strict';

/* ============ helpers ============ */
const KEY = 'academy.v1';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ar = (n) => String(n ?? '').replace(/[0-9]/g, (d) => AR_DIGITS[+d]);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (sel, root = document) => root.querySelector(sel);
const pad3 = (n) => String(n).padStart(3, '0');
const DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const nowISO = () => new Date().toISOString();
const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const RECITERS = [
  { id: 'Alafasy_128kbps', name: 'مشاري راشد العفاسي' },
  { id: 'Husary_128kbps', name: 'محمود خليل الحصري' },
  { id: 'Minshawy_Murattal_128kbps', name: 'محمد صديق المنشاوي' },
  { id: 'Abdul_Basit_Murattal_192kbps', name: 'عبد الباسط عبد الصمد' }
];

/* ============ state ============ */
function defaults() {
  return { v: 1, name: '', lessons: {}, ayahs: {}, surahs: {}, log: [], lastBackup: null, reciter: RECITERS[0].id };
}
let S = (() => {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaults();
    return Object.assign(defaults(), JSON.parse(raw));
  } catch (e) {
    return defaults();
  }
})();
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
  } catch (e) {
    toast('مساحة التخزين على الجهاز اتملّت');
  }
}
function log(kind, label, ref) {
  S.log.push({ t: nowISO(), k: kind, l: label, r: ref || '' });
  if (S.log.length > 4000) S.log = S.log.slice(-3000);
  save();
}

/* ============ data ============ */
const cache = {};
async function getData(name) {
  if (cache[name]) return cache[name];
  const res = await fetch('data/' + name + '.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('data ' + name);
  cache[name] = await res.json();
  return cache[name];
}
const curriculum = () => getData('curriculum');
const quran = () => getData('quran');

/* ============ progress helpers ============ */
function allLessons(cur) {
  const out = [];
  (cur.subjects || []).forEach((sub) => {
    (sub.units || []).forEach((u) => {
      (u.lessons || []).forEach((l) => out.push({ sub, unit: u, lesson: l }));
    });
  });
  return out;
}
const lkey = (sid, lid) => sid + '/' + lid;
const lstate = (sid, lid) => S.lessons[lkey(sid, lid)] || {};

function subjectStats(sub) {
  let total = 0, read = 0, reviewed = 0;
  (sub.units || []).forEach((u) => (u.lessons || []).forEach((l) => {
    total++;
    const st = lstate(sub.id, l.id);
    if (st.read) read++;
    if (st.review) reviewed++;
  }));
  return { total, read, reviewed };
}

function quranStats(q) {
  let ayahsMem = 0, surahsDone = 0, surahsReviewed = 0;
  (q.surahs || []).forEach((s) => {
    const done = s.ayahs.filter((_, i) => S.ayahs[s.n + ':' + (i + 1)]).length;
    ayahsMem += done;
    if (done === s.count) surahsDone++;
    if (S.surahs[s.n] && S.surahs[s.n].review) surahsReviewed++;
  });
  return { ayahsMem, surahsDone, surahsReviewed };
}

function last7() {
  const days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ key: dayKey(d), date: d, items: [] });
  }
  const map = new Map(days.map((d) => [d.key, d]));
  (S.log || []).forEach((e) => {
    const k = dayKey(new Date(e.t));
    if (map.has(k)) map.get(k).items.push(e);
  });
  return days;
}

function streak() {
  const keys = new Set((S.log || []).map((e) => dayKey(new Date(e.t))));
  let n = 0;
  const d = new Date();
  if (!keys.has(dayKey(d))) d.setDate(d.getDate() - 1);
  while (keys.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

function needsBackup() {
  const has = Object.keys(S.lessons).length || Object.keys(S.ayahs).length || Object.keys(S.surahs).length;
  if (!has) return false;
  if (!S.lastBackup) return true;
  return (Date.now() - new Date(S.lastBackup).getTime()) > 7 * 864e5;
}

/* ============ audio ============ */
const audio = new Audio();
audio.preload = 'none';
let playing = null; // {s, a}
let autoNext = false;
let repeatLeft = 0;

function ayahUrl(s, a) {
  return `https://everyayah.com/data/${S.reciter}/${pad3(s)}${pad3(a)}.mp3`;
}

function playAyah(s, a, opts = {}) {
  playing = { s, a };
  repeatLeft = opts.repeat || 0;
  autoNext = !!opts.autoNext;
  audio.src = ayahUrl(s, a);
  audio.play().catch(() => toast('مش قادر أشغّل الصوت — اتأكد من النت'));
  markPlaying();
}

audio.addEventListener('ended', () => {
  if (!playing) return;
  if (repeatLeft > 1) {
    repeatLeft--;
    audio.currentTime = 0;
    audio.play().catch(() => {});
    return;
  }
  if (autoNext) {
    const surah = (cache.quran || { surahs: [] }).surahs.find((x) => x.n === playing.s);
    if (surah && playing.a < surah.count) {
      playAyah(playing.s, playing.a + 1, { autoNext: true });
      return;
    }
  }
  stopAudio();
});

audio.addEventListener('error', () => {
  if (audio.src) toast('السماع محتاج إنترنت — النص والمنهج شغالين أوفلاين');
  stopAudio();
});

function stopAudio() {
  audio.pause();
  audio.removeAttribute('src');
  playing = null;
  autoNext = false;
  repeatLeft = 0;
  markPlaying();
}

function markPlaying() {
  document.querySelectorAll('.ayah-card').forEach((el) => {
    const on = playing && el.dataset.s == playing.s && el.dataset.a == playing.a;
    el.classList.toggle('playing', !!on);
    const btn = el.querySelector('.icon-btn.play');
    if (btn) btn.classList.toggle('on', !!on);
  });
  document.body.classList.toggle('audio-on', !!playing);
  const bar = $('#player-bar');
  if (bar) {
    if (playing) {
      bar.hidden = false;
      const info = bar.querySelector('.info');
      if (info) info.innerHTML = `<b>سورة ${esc(surahName(playing.s))}</b> — آية ${ar(playing.a)}`;
    } else {
      bar.hidden = true;
    }
  }
}

function surahName(n) {
  const q = cache.quran;
  if (!q) return ar(n);
  const s = q.surahs.find((x) => x.n === n);
  return s ? s.name : ar(n);
}

/* ============ toast ============ */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ============ router ============ */
const app = $('#app');
const routes = {
  home: viewHome,
  curriculum: viewCurriculum,
  subject: viewSubject,
  lesson: viewLesson,
  quran: viewQuran,
  surah: viewSurah,
  progress: viewProgress,
  settings: viewSettings
};

function currentRoute() {
  const h = (location.hash || '#/home').replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  return { name: parts[0] || 'home', params: parts.slice(1) };
}

async function render() {
  const { name, params } = currentRoute();
  const fn = routes[name] || viewHome;
  app.innerHTML = `<div class="empty"><div class="big">…</div><div class="small">لحظة</div></div>`;
  try {
    app.innerHTML = await fn(params);
  } catch (e) {
    app.innerHTML = `<div class="card"><h2>حصلت مشكلة</h2><p class="muted">${esc(e.message || e)}</p>
      <button class="btn ghost" data-act="reload">حاول تاني</button></div>`;
  }
  document.querySelectorAll('#nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.route === name || (name === 'subject' || name === 'lesson') && a.dataset.route === 'curriculum' || (name === 'surah') && a.dataset.route === 'quran');
  });
  window.scrollTo(0, 0);
  markPlaying();
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', () => { render(); });

/* ============ shared partials ============ */
function topbar(title, sub, back) {
  return `<div class="topbar ${back ? 'with-back' : ''}">
    ${back ? `<button class="back-btn" data-act="back">›</button>` : ''}
    <div style="flex:1">
      <h1>${esc(title)}</h1>
      ${sub ? `<div class="sub">${esc(sub)}</div>` : ''}
    </div>
    ${!back ? `<button class="ghost-btn" data-act="go" data-to="#/settings">⚙</button>` : ''}
  </div>`;
}

function bar(pct, gold) {
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  return `<div class="bar ${gold ? 'gold' : ''}"><i style="width:${p}%"></i></div>`;
}


const TYPE_ICON = { 'استماع': '🎧', 'قراءة': '📖', 'نحو': '✎', 'إملاء': '✍', 'شعر': '✒' };
function typeIcon(l) { return TYPE_ICON[l.type] || '•'; }

/* ============ home ============ */
async function viewHome() {
  const cur = await curriculum();
  const q = await quran();
  const ls = allLessons(cur);
  const doneRead = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const doneRev = ls.filter((x) => lstate(x.sub.id, x.lesson.id).review).length;
  const qs = quranStats(q);
  const today = dayKey();
  const todayItems = (S.log || []).filter((e) => dayKey(new Date(e.t)) === today);
  const last = (S.log || []).slice(-1)[0];

  const greet = S.name ? `أهلاً يا ${esc(S.name)}` : 'أهلاً بيكي';
  const dateLine = `${DAYS[new Date().getDay()]} ${ar(new Date().getDate())} ${monthName(new Date().getMonth())}`;

  return `
  ${topbar('أكاديمية', `${cur.meta?.grade || ''} — ${cur.meta?.term || ''}`)}
  <div class="card hero">
    <div class="greet">${greet}</div>
    <div class="muted small">${dateLine}</div>
    <div class="spacer"></div>
    ${
      last
        ? `<div class="row-item" style="border:0;padding:0">
             <div class="avatar gold">↺</div>
             <div class="txt"><div class="t">كمّلي من حيث وقفتي</div><div class="s">${esc(last.l)}</div></div>
           </div>`
        : `<div class="muted">أول خطوة: افتحي المنهج أو المصحف وابدأي.</div>`
    }
    <div class="spacer"></div>
    <div class="btn-row">
      <button class="btn" data-act="go" data-to="#/curriculum">المنهج</button>
      <button class="btn gold" data-act="go" data-to="#/quran">المصحف</button>
    </div>
  </div>

  <div class="section-title">إنجاز النهاردة</div>
  <div class="stats">
    <div class="stat"><div class="n">${ar(todayItems.filter((e) => e.k === 'lesson').length)}</div><div class="l">درس خلصتيه</div></div>
    <div class="stat"><div class="n">${ar(todayItems.filter((e) => e.k === 'review').length)}</div><div class="l">مراجعة</div></div>
    <div class="stat gold"><div class="n">${ar(todayItems.filter((e) => e.k === 'ayah').length)}</div><div class="l">آية حفظتيها</div></div>
    <div class="stat"><div class="n">${ar(streak())}</div><div class="l">أيام متتالية</div></div>
  </div>

  <div class="section-title">الجملة كلها</div>
  <div class="card">
    <div class="row-item" style="border:0;padding:0 0 10px">
      <div class="avatar">▤</div>
      <div class="txt"><div class="t">المنهج</div><div class="s">${ar(doneRead)} من ${ar(ls.length)} درس · ${ar(doneRev)} مراجعة</div></div>
      <div class="chev">›</div>
    </div>
    ${bar(ls.length ? (doneRead / ls.length) * 100 : 0)}
    <div class="spacer"></div>
    <div class="row-item" style="border:0;padding:10px 0 10px">
      <div class="avatar gold">۩</div>
      <div class="txt"><div class="t">المصحف</div><div class="s">${ar(qs.ayahsMem)} آية محفوظة · ${ar(qs.surahsDone)} سورة كاملة</div></div>
      <div class="chev">›</div>
    </div>
    ${bar(q.ayahCount ? (qs.ayahsMem / q.ayahCount) * 100 : 0, true)}
  </div>

  ${needsBackup() ? backupBanner() : ''}
  ${installBanner()}
  `;
}

function monthName(m) {
  return ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'][m];
}

function backupBanner() {
  return `<div class="banner"><div class="grow">خدي نسخة احتياطية عشان بياناتك متضيعش لو التطبيق اتشال من الموبايل.</div>
    <button class="btn sm" data-act="backup">نسخة</button></div>`;
}

let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
function installBanner() {
  if (!installEvt) return '';
  return `<div class="banner"><div class="grow">ثبّتي التطبيق على الشاشة الرئيسية من كروم.</div>
    <button class="btn sm" data-act="install">ثبّت</button></div>`;
}

/* ============ curriculum ============ */
async function viewCurriculum() {
  const cur = await curriculum();
  const ls = allLessons(cur);
  const doneRead = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;

  const cards = (cur.subjects || []).map((sub) => {
    const st = subjectStats(sub);
    const pct = st.total ? (st.read / st.total) * 100 : 0;
    return `<a class="card" href="#/subject/${sub.id}" style="display:block;color:inherit">
      <div class="row-item" style="border:0;padding:0 0 10px">
        <div class="avatar ${sub.emoji ? '' : 'gold'}">${esc(sub.emoji || '▤')}</div>
        <div class="txt">
          <div class="t">${esc(sub.name)}</div>
          <div class="s">${ar(st.read)} من ${ar(st.total)} درس · ${ar(st.reviewed)} مراجعة</div>
        </div>
        <div class="chev">›</div>
      </div>
      ${bar(pct)}
    </a>`;
  }).join('');

  return `
  ${topbar('المنهج', cur.meta?.grade || '')}
  ${cur.meta?.note ? `<div class="banner"><div class="grow">${esc(cur.meta.note)}</div></div>` : ''}
  <div class="card tight">
    <div class="bar-row">${bar(ls.length ? (doneRead / ls.length) * 100 : 0)}
      <div class="pct">${ar(doneRead)}/${ar(ls.length)}</div></div>
  </div>
  ${cards || '<div class="empty"><div class="big">▤</div>مفيش مواد لسه</div>'}
  <div class="muted small center" style="margin-top:14px">كل درس فيه صفحته في الكتاب الرسمي، والشرح المبسط والأسئلة الإضافية متوسمة إنها من أكاديمية.</div>
  `;
}

async function viewSubject(params) {
  const cur = await curriculum();
  const sub = (cur.subjects || []).find((s) => s.id === params[0]);
  if (!sub) return `${topbar('مش موجود', '', true)}<div class="empty">المادة مش موجودة</div>`;
  const st = subjectStats(sub);

  const units = (sub.units || []).map((u) => {
    const rows = (u.lessons || []).map((l) => {
      const s = lstate(sub.id, l.id);
      const chips = [
        s.read ? '<span class="chip ok">شرح ✓</span>' : '<span class="chip">شرح</span>',
        s.review ? '<span class="chip ok">مراجعة ✓</span>' : '<span class="chip">مراجعة</span>'
      ].join('');
      return `<a class="row-item" href="#/lesson/${sub.id}/${l.id}" style="color:inherit">
        <div class="avatar ${s.read ? '' : 'gold'}">${esc(typeIcon(l))}</div>
        <div class="txt">
          <div class="t">${esc(l.title)}</div>
          <div class="s">${l.pages ? 'الكتاب ' + esc(l.pages) : ''}</div>
          <div class="chip-row" style="margin-top:5px">${chips}</div>
        </div>
        <div class="chev">›</div>
      </a>`;
    }).join('');
    return `<div class="card">
      <h2>${esc(u.name)}</h2>
      ${u.intro ? `<div class="muted small" style="margin-bottom:6px">${esc(u.intro)}</div>` : ''}
      ${rows}
    </div>`;
  }).join('');

  return `
  ${topbar(sub.name, `${ar(st.read)} من ${ar(st.total)} درس`, true)}
  ${sub.source ? `<div class="card tight"><div class="muted small">المصدر: ${esc(sub.source)}</div></div>` : ''}
  ${units || '<div class="empty">مفيش دروس في المادة دي لسه</div>'}
  `;
}

/* ============ lesson ============ */
async function viewLesson(params) {
  const cur = await curriculum();
  const sub = (cur.subjects || []).find((s) => s.id === params[0]);
  if (!sub) return `${topbar('مش موجود', '', true)}<div class="empty">الدرس مش موجود</div>`;
  let lesson = null, unit = null;
  (sub.units || []).forEach((u) => (u.lessons || []).forEach((l) => {
    if (l.id === params[1]) { lesson = l; unit = u; }
  }));
  if (!lesson) return `${topbar('مش موجود', '', true)}<div class="empty">الدرس مش موجود</div>`;

  const s = lstate(sub.id, lesson.id);
  const blocks = (lesson.content || []).map(renderBlock).join('');
  const extra = (lesson.extra || []).length
    ? `<div class="block-ours"><div class="block-head">شرح إضافي مبسط — من أكاديمية</div>
        ${lesson.extra.map((x) => `<p>${esc(x)}</p>`).join('')}</div>`
    : '';
  const ex = (lesson.exercises || []).map((q, i) => renderExercise(q, lesson.id, 'ex', i)).join('');
  const rev = (lesson.review || []).map((q, i) => renderExercise(q, lesson.id, 'rev', i)).join('');

  return `
  ${topbar(lesson.title, `${sub.name}${lesson.type ? ' · ' + lesson.type : ''}`, true)}
  <div class="card">
    <div class="chip-row" style="margin-bottom:8px">
      ${lesson.pages ? `<span class="chip book">📖 الكتاب ${esc(lesson.pages)}</span>` : ''}
      ${lesson.minutes ? `<span class="chip">⏱ ${ar(lesson.minutes)} دقيقة</span>` : ''}
      ${s.read ? '<span class="chip ok">شرح ✓</span>' : ''}
      ${s.review ? '<span class="chip ok">مراجعة ✓</span>' : ''}
    </div>
    ${(lesson.objectives || []).length ? `<div class="small muted" style="margin-bottom:6px">في نهاية الدرس تقدر:</div>
      <ul class="small" style="margin:0 0 4px;padding-inline-start:18px">${lesson.objectives.map((o) => `<li>${esc(o)}</li>`).join('')}</ul>` : ''}
  </div>

  <div class="card lesson-body">
    <h2>الشرح</h2>
    ${blocks || '<div class="muted">الشرح لسه مش متسجل.</div>'}
    ${extra}
  </div>

  ${ex ? `<div class="card"><h2>تمرين</h2><div class="muted small" style="margin-bottom:10px">أسئلة من تدريبات الكتاب.</div>${ex}</div>` : ''}
  ${rev ? `<div class="card"><h2>مراجعة</h2><div class="muted small" style="margin-bottom:10px"><span class="chip ours">إضافة من أكاديمية</span> أسئلة مراجعة على نفس الدرس.</div>${rev}</div>` : ''}

  <div class="sticky-actions">
    <button class="btn ${s.read ? 'soft' : ''}" data-act="mark-lesson" data-sub="${sub.id}" data-les="${lesson.id}" data-kind="read">
      ${s.read ? 'خلصت الشرح ✓' : 'خلصت الشرح'}
    </button>
    <button class="btn gold ${s.review ? 'soft' : ''}" data-act="mark-lesson" data-sub="${sub.id}" data-les="${lesson.id}" data-kind="review">
      ${s.review ? 'خلصت المراجعة ✓' : 'خلصت المراجعة'}
    </button>
  </div>
  `;
}

function renderBlock(b) {
  if (typeof b === 'string') return `<p>${esc(b)}</p>`;
  const t = b.t || 'p';
  if (t === 'h') return `<h3>${esc(b.x)}</h3>`;
  if (t === 'list') return `<ul>${(b.items || []).map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
  if (t === 'tip') return `<div class="block-tip"><div class="block-head">فكرة تساعدك</div>${esc(b.x)}</div>`;
  if (t === 'book') return `<div class="block-book"><div class="block-head">من الكتاب${b.page ? ' — ' + esc(b.page) : ''}</div><div class="quote">${esc(b.x)}</div></div>`;
  if (t === 'poem') return `<div class="block-book"><div class="block-head">من الكتاب${b.page ? ' — ' + esc(b.page) : ''}</div><div class="poem">${(b.lines || []).map((l) => esc(l)).join('<br>')}</div></div>`;
  return `<p>${esc(b.x || '')}</p>`;
}

let answers = {};
function renderExercise(q, lid, group, i) {
  const id = `${lid}-${group}-${i}`;
  if (q.t === 'mcq') {
    const opts = (q.options || []).map((o, oi) =>
      `<button class="opt" data-act="opt" data-id="${id}" data-i="${oi}" data-ans="${q.answer}" data-why="${esc(q.why || '')}">${esc(o)}</button>`).join('');
    return `<div class="ex" data-ex="${id}">
      <div class="q">${ar(i + 1)}. ${esc(q.q)}</div>
      <div class="opts">${opts}</div>
      <div class="why" data-why-for="${id}">${esc(q.why || '')}</div>
    </div>`;
  }
  if (q.t === 'tf') {
    return `<div class="ex" data-ex="${id}">
      <div class="q">${ar(i + 1)}. ${esc(q.q)}</div>
      <div class="opts" style="grid-template-columns:1fr 1fr">
        <button class="opt" data-act="opt" data-id="${id}" data-i="1" data-ans="${q.answer ? 1 : 0}" data-why="${esc(q.why || '')}">صح</button>
        <button class="opt" data-act="opt" data-id="${id}" data-i="0" data-ans="${q.answer ? 1 : 0}" data-why="${esc(q.why || '')}">غلط</button>
      </div>
      <div class="why" data-why-for="${id}">${esc(q.why || '')}</div>
    </div>`;
  }
  return `<div class="ex" data-ex="${id}">
    <div class="q">${ar(i + 1)}. ${esc(q.q)}</div>
    <button class="btn ghost sm reveal-btn" data-act="reveal" data-id="${id}">شوفي الإجابة</button>
    <div class="answer" data-ans-for="${id}">${esc(q.answer || '')}</div>
  </div>`;
}

/* ============ quran list ============ */
async function viewQuran() {
  const q = await quran();
  const st = quranStats(q);
  window.__quranFilter = window.__quranFilter || '';
  return `
  ${topbar('المصحف', `${ar(q.surahCount || q.surahs.length)} سورة · ${ar(q.ayahCount)} آية`)}
  <div class="stats">
    <div class="stat"><div class="n">${ar(st.ayahsMem)}</div><div class="l">آية محفوظة</div></div>
    <div class="stat gold"><div class="n">${ar(st.surahsDone)}</div><div class="l">سورة كاملة</div></div>
    <div class="stat"><div class="n">${ar(st.surahsReviewed)}</div><div class="l">سورة مراجعة</div></div>
    <div class="stat"><div class="n">${ar(q.surahs.length - st.surahsDone)}</div><div class="l">سورة فاضلة</div></div>
  </div>
  <div class="spacer"></div>
  <input class="search" id="surah-search" placeholder="دوري باسم السورة أو رقمها" value="${esc(window.__quranFilter)}">
  <div class="muted small" style="margin:8px 4px">السماع (تلاوة آية آية) محتاج إنترنت. النص والمنهج والمراجعة شغالين أوفلاين.</div>
  <div class="card" id="surah-list">${surahRows(q, window.__quranFilter)}</div>
  `;
}

function surahRows(q, filter) {
  const f = (filter || '').trim();
  const norm = (s) => s.replace(/[إأآا]/g, 'ا').replace(/ة/g, 'ه').replace(/[ًٌٍَُِّْـ]/g, '');
  const rows = q.surahs.filter((s) => {
    if (!f) return true;
    if (/^\d+$/.test(f)) return String(s.n) === f || s.n === +f;
    return norm(s.name).includes(norm(f)) || (s.en || '').toLowerCase().includes(f.toLowerCase());
  }).map((s) => {
    const done = s.ayahs.filter((_, i) => S.ayahs[s.n + ':' + (i + 1)]).length;
    const pct = (done / s.count) * 100;
    const rev = S.surahs[s.n] && S.surahs[s.n].review;
    return `<a class="row-item" href="#/surah/${s.n}" style="color:inherit">
      <div class="num-badge">${ar(s.n)}</div>
      <div class="txt">
        <div class="t">سورة ${esc(s.name)}</div>
        <div class="s">${esc(s.place)} · ${ar(s.count)} آية${done ? ` · محفوظ ${ar(done)}` : ''}${rev ? ' · مراجعة ✓' : ''}</div>
        <div style="margin-top:6px">${bar(pct, done === s.count && done > 0)}</div>
      </div>
      <div class="chev">›</div>
    </a>`;
  }).join('');
  return rows || '<div class="empty">مفيش سورة بالاسم ده</div>';
}

/* ============ surah view ============ */
let surahMode = 'read';
async function viewSurah(params) {
  const q = await quran();
  const n = +params[0];
  const s = q.surahs.find((x) => x.n === n);
  if (!s) return `${topbar('مش موجود', '', true)}<div class="empty">السورة مش موجودة</div>`;

  const mem = s.ayahs.filter((_, i) => S.ayahs[n + ':' + (i + 1)]).length;
  const basmala = q.surahs[0].ayahs[0];
  const showBasmala = n !== 1 && n !== 9;
  const revInfo = S.surahs[n];

  const ayahs = s.ayahs.map((text, i) => {
    const a = i + 1;
    const isMem = !!S.ayahs[n + ':' + a];
    const tools = [];
    tools.push(`<button class="icon-btn play" data-act="play" data-s="${n}" data-a="${a}" aria-label="سماع">▶</button>`);
    if (surahMode === 'memorize') {
      tools.push(`<button class="icon-btn ${isMem ? 'on' : ''}" data-act="toggle-mem" data-s="${n}" data-a="${a}" aria-label="محفوظة">✓</button>`);
      tools.push(`<button class="icon-btn" data-act="hide-ayah" data-a="${a}" aria-label="اخفاء">◌</button>`);
    }
    return `<div class="ayah-card ${isMem ? 'mem' : ''}" data-s="${n}" data-a="${a}">
      <div class="ayah-text" data-text="${a}">${esc(text)}</div>
      <div class="ayah-foot">
        <span class="ayah-no">${ar(a)}</span>
        <div class="ayah-tools">${tools.join('')}</div>
      </div>
    </div>`;
  }).join('');

  return `
  ${topbar(`سورة ${s.name}`, `${s.place} · ${ar(s.count)} آية · محفوظ ${ar(mem)}`, true)}
  <div class="mode-tabs">
    <button data-act="mode" data-mode="read" class="${surahMode === 'read' ? 'active' : ''}">قراءة</button>
    <button data-act="mode" data-mode="listen" class="${surahMode === 'listen' ? 'active' : ''}">سماع</button>
    <button data-act="mode" data-mode="memorize" class="${surahMode === 'memorize' ? 'active' : ''}">حفظ</button>
  </div>

  ${surahMode === 'listen' ? `<div class="card tight">
    <div class="bar-row">
      <div class="txt" style="flex:1">
        <div class="small muted">القارئ</div>
        <select id="reciter-select">
          ${RECITERS.map((r) => `<option value="${r.id}" ${S.reciter === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
        </select>
      </div>
    </div>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn sm" data-act="play-surah" data-s="${n}">▶ اسمعي السورة كلها</button>
      <button class="btn ghost sm" data-act="stop">إيقاف</button>
    </div>
    <div class="muted small" style="margin-top:8px">التلاوة من everyayah.com — آية آية، تشغيل تلقائي ورا بعضه.</div>
  </div>` : ''}

  ${surahMode === 'memorize' ? `<div class="card tight">
    <div class="bar-row"><div class="bar">${bar((mem / s.count) * 100)}</div><div class="pct">${ar(mem)}/${ar(s.count)}</div></div>
    <div class="btn-row" style="margin-top:10px">
      <button class="btn sm" data-act="surah-done" data-s="${n}">خلصت حفظ السورة</button>
      <button class="btn ghost sm" data-act="blur-all">اختبري نفسك (اخفاء النص)</button>
    </div>
    <div class="muted small" style="margin-top:8px">دوسي على ✓ جنب الآية لما تحفظيها. الاختبار بيخفي النص — دوسي على الآية تظهر.</div>
  </div>` : ''}

  ${showBasmala ? `<div class="basmala">${esc(basmala)}</div>` : ''}
  ${ayahs}
  <div class="card" style="display:flex;gap:8px;flex-wrap:wrap">
    <button class="btn ${revInfo && revInfo.review ? 'soft' : ''}" style="flex:1" data-act="surah-review" data-s="${n}">${revInfo && revInfo.review ? 'مراجعة ✓' : 'خلصت مراجعة السورة'}</button>
    <button class="btn gold" style="flex:1" data-act="go" data-to="#/quran">قائمة السور</button>
  </div>
  <div class="player-bar" id="player-bar" hidden>
    <div class="info"></div>
    <button class="btn ghost sm" data-act="stop">إيقاف</button>
  </div>
  `;
}

/* ============ progress ============ */
async function viewProgress() {
  const cur = await curriculum();
  const q = await quran();
  const ls = allLessons(cur);
  const read = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const rev = ls.filter((x) => lstate(x.sub.id, x.lesson.id).review).length;
  const qs = quranStats(q);
  const days = last7();
  const max = Math.max(1, ...days.map((d) => d.items.length));

  const chart = days.map((d) => {
    const h = Math.round((d.items.length / max) * 100);
    const isToday = d.key === dayKey();
    return `<div class="col ${isToday ? 'today' : ''}">
      <div class="b" style="height:${Math.max(4, h)}%"></div>
      <div class="d">${DAYS[d.date.getDay()].replace('ال', '')}</div>
    </div>`;
  }).join('');

  const weekItems = days.slice().reverse().filter((d) => d.items.length).map((d) => {
    const kinds = {};
    d.items.forEach((e) => { kinds[e.k] = (kinds[e.k] || 0) + 1; });
    const label = [];
    if (kinds.lesson) label.push(`${ar(kinds.lesson)} درس`);
    if (kinds.review) label.push(`${ar(kinds.review)} مراجعة`);
    if (kinds.ayah) label.push(`${ar(kinds.ayah)} آية`);
    if (kinds.surah_review) label.push(`${ar(kinds.surah_review)} مراجعة سورة`);
    return `<div class="row-item">
      <div class="avatar">${ar(d.date.getDate())}</div>
      <div class="txt"><div class="t">${DAYS[d.date.getDay()]}</div><div class="s">${label.join(' · ')}</div></div>
    </div>`;
  }).join('') || '<div class="muted small">لسه مفيش نشاط الأسبوع ده.</div>';

  const perSubject = (cur.subjects || []).map((sub) => {
    const st = subjectStats(sub);
    return `<div style="margin-bottom:12px">
      <div class="bar-row" style="margin-bottom:5px">
        <div class="small" style="flex:1;font-weight:600">${esc(sub.name)}</div>
        <div class="pct">${ar(st.read)}/${ar(st.total)}</div>
      </div>
      ${bar(st.total ? (st.read / st.total) * 100 : 0)}
    </div>`;
  }).join('');

  return `
  ${topbar('تقدّمي')}
  <div class="stats">
    <div class="stat"><div class="n">${ar(read)}</div><div class="l">درس خلصتيه</div></div>
    <div class="stat"><div class="n">${ar(rev)}</div><div class="l">مراجعة</div></div>
    <div class="stat gold"><div class="n">${ar(qs.ayahsMem)}</div><div class="l">آية محفوظة</div></div>
    <div class="stat"><div class="n">${ar(qs.surahsDone)}</div><div class="l">سورة كاملة</div></div>
  </div>

  <div class="card">
    <h2>تقرير الأسبوع</h2>
    <div class="chart">${chart}</div>
    <div class="muted small center">عدد الأنشطة في آخر ٧ أيام</div>
    <hr class="sep">
    ${weekItems}
    <div class="spacer"></div>
    <button class="btn block" data-act="share-report">شاركي التقرير</button>
  </div>

  <div class="card">
    <h2>المنهج بالمادة</h2>
    ${perSubject || '<div class="muted small">مفيش مواد</div>'}
  </div>

  <div class="card">
    <h2>المصحف</h2>
    <div class="muted small">${ar(qs.ayahsMem)} آية محفوظة من ${ar(q.ayahCount)} · ${ar(qs.surahsReviewed)} سورة اتراجعت</div>
    <div class="spacer"></div>
    ${bar((qs.ayahsMem / q.ayahCount) * 100, true)}
  </div>

  <div class="card">
    <h2>النسخة الاحتياطية</h2>
    <div class="muted small">${S.lastBackup ? 'آخر نسخة: ' + esc(new Date(S.lastBackup).toLocaleDateString('ar-EG')) : 'لسه معملتيش نسخة'}</div>
    <div class="spacer"></div>
    <div class="btn-row">
      <button class="btn sm" data-act="backup">نزّلي نسخة</button>
      <button class="btn ghost sm" data-act="restore">استرجاع من ملف</button>
    </div>
    <input type="file" id="restore-file" accept="application/json,.json" hidden>
  </div>
  `;
}

/* ============ settings ============ */
async function viewSettings() {
  return `
  ${topbar('الإعدادات', '', true)}
  <div class="card">
    <h2>اسمك</h2>
    <label class="field"><span>هيظهر في الرئيسية</span>
      <input type="text" id="name-input" value="${esc(S.name)}" placeholder="اكتبي اسمك">
    </label>
    <button class="btn sm" data-act="save-name">حفظ</button>
  </div>

  <div class="card">
    <h2>القارئ في السماع</h2>
    <select id="reciter-select-settings">
      ${RECITERS.map((r) => `<option value="${r.id}" ${S.reciter === r.id ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}
    </select>
    <div class="muted small" style="margin-top:8px">التلاوة من everyayah.com — محتاجة إنترنت وقت السماع فقط.</div>
  </div>

  <div class="card">
    <h2>النسخة الاحتياطية</h2>
    <div class="muted small">بياناتك كلها على الموبايل. لو مسحتي بيانات كروم أو شيلتي التطبيق، بترجع من ملف النسخة.</div>
    <div class="spacer"></div>
    <div class="btn-row">
      <button class="btn sm" data-act="backup">نزّلي نسخة</button>
      <button class="btn ghost sm" data-act="restore">استرجاع</button>
    </div>
    <input type="file" id="restore-file" accept="application/json,.json" hidden>
  </div>

  <div class="card">
    <h2>التطبيق</h2>
    <div class="muted small">أكاديمية — نسخة ١. لو في تحديث ومش ظاهر، اضغطي هنا.</div>
    <div class="spacer"></div>
    <div class="btn-row">
      <button class="btn ghost sm" data-act="update-sw">تحديث التطبيق</button>
      <button class="btn danger sm" data-act="reset">مسح كل البيانات</button>
    </div>
  </div>

  <div class="card">
    <h2>مصادر المحتوى</h2>
    <div class="muted small">المنهج من كتب وزارة التربية والتعليم المصرية (PDF) لكل مادة، والنص القرآني من نسخة عثمانية معتمدة. الشرح المبسط وأسئلة المراجعة الإضافية من أكاديمية.</div>
  </div>
  `;
}

/* ============ actions ============ */
document.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;

  if (act === 'go') { location.hash = el.dataset.to; return; }
  if (act === 'back') { history.length > 1 ? history.back() : (location.hash = '#/home'); return; }
  if (act === 'reload') { render(); return; }

  if (act === 'mode') { surahMode = el.dataset.mode; render(); return; }

  if (act === 'play') {
    const s = +el.dataset.s, a = +el.dataset.a;
    if (playing && playing.s === s && playing.a === a && !audio.paused) { stopAudio(); return; }
    playAyah(s, a);
    return;
  }
  if (act === 'play-surah') { playAyah(+el.dataset.s, 1, { autoNext: true }); return; }
  if (act === 'stop') { stopAudio(); return; }

  if (act === 'toggle-mem') {
    const s = +el.dataset.s, a = +el.dataset.a, k = s + ':' + a;
    const card = el.closest('.ayah-card');
    if (S.ayahs[k]) {
      delete S.ayahs[k];
      el.classList.remove('on');
      card.classList.remove('mem');
    } else {
      S.ayahs[k] = nowISO();
      el.classList.add('on');
      card.classList.add('mem');
      log('ayah', `حفظت آية ${ar(a)} من سورة ${surahName(s)}`, k);
    }
    save();
    return;
  }

  if (act === 'surah-done') {
    const n = +el.dataset.s;
    const q = await quran();
    const s = q.surahs.find((x) => x.n === n);
    s.ayahs.forEach((_, i) => { S.ayahs[n + ':' + (i + 1)] = S.ayahs[n + ':' + (i + 1)] || nowISO(); });
    S.surahs[n] = Object.assign({}, S.surahs[n], { done: nowISO() });
    log('ayah', `خلصت حفظ سورة ${s.name}`, 'surah:' + n);
    save();
    toast(`ما شاء الله — سورة ${s.name} كاملة`);
    render();
    return;
  }

  if (act === 'surah-review') {
    const n = +el.dataset.s;
    const q = await quran();
    const s = q.surahs.find((x) => x.n === n);
    S.surahs[n] = Object.assign({}, S.surahs[n], { review: nowISO() });
    log('surah_review', `راجعت سورة ${s.name}`, 'surah:' + n);
    save();
    toast('تم تسجيل المراجعة');
    render();
    return;
  }

  if (act === 'blur-all') {
    document.querySelectorAll('.ayah-text').forEach((t) => t.classList.add('blurred'));
    return;
  }
  if (act === 'hide-ayah') {
    const a = el.dataset.a;
    const t = document.querySelector(`.ayah-text[data-text="${a}"]`);
    if (t) t.classList.toggle('blurred');
    return;
  }

  if (act === 'opt') {
    const id = el.dataset.id, i = +el.dataset.i, ans = +el.dataset.ans;
    const box = document.querySelector(`[data-ex="${id}"]`);
    box.querySelectorAll('.opt').forEach((b) => b.classList.remove('correct', 'wrong'));
    const correct = i === ans;
    el.classList.add(correct ? 'correct' : 'wrong');
    if (!correct) {
      const right = box.querySelector(`.opt[data-i="${ans}"]`);
      if (right) right.classList.add('correct');
    }
    const why = box.querySelector(`[data-why-for="${id}"]`);
    if (why) { why.classList.add('show'); }
    return;
  }

  if (act === 'reveal') {
    const id = el.dataset.id;
    const a = document.querySelector(`[data-ans-for="${id}"]`);
    if (a) a.classList.toggle('show');
    return;
  }

  if (act === 'mark-lesson') {
    const sub = el.dataset.sub, les = el.dataset.les, kind = el.dataset.kind;
    const k = lkey(sub, les);
    const cur = S.lessons[k] || {};
    const field = kind === 'read' ? 'read' : 'review';
    if (cur[field]) {
      delete cur[field];
    } else {
      cur[field] = nowISO();
      const cur_ = await curriculum();
      let title = les;
      (cur_.subjects || []).forEach((s) => (s.units || []).forEach((u) => (u.lessons || []).forEach((l) => { if (l.id === les) title = l.title; })));
      log(kind, `${kind === 'read' ? 'خلصت شرح' : 'خلصت مراجعة'}: ${title}`, k);
    }
    S.lessons[k] = cur;
    save();
    render();
    return;
  }

  if (act === 'save-name') {
    S.name = ($('#name-input').value || '').trim();
    save();
    toast('تم الحفظ');
    return;
  }

  if (act === 'backup') { doBackup(); return; }
  if (act === 'restore') {
    const input = $('#restore-file');
    if (input) input.click();
    return;
  }
  if (act === 'share-report') { shareReport(); return; }
  if (act === 'install') {
    if (installEvt) { installEvt.prompt(); installEvt = null; }
    return;
  }
  if (act === 'update-sw') {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) { await reg.update(); if (reg.waiting) reg.waiting.postMessage('skip-waiting'); }
    setTimeout(() => location.reload(), 600);
    return;
  }
  if (act === 'reset') {
    if (confirm('هيتمسح كل التقدم على الجهاز. متأكدة؟')) {
      S = defaults();
      save();
      toast('تم المسح');
      location.hash = '#/home';
      render();
    }
    return;
  }
});

document.addEventListener('change', async (e) => {
  if (e.target.id === 'reciter-select' || e.target.id === 'reciter-select-settings') {
    S.reciter = e.target.value;
    save();
    toast('تم اختيار القارئ');
  }
  if (e.target.id === 'restore-file') {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const text = await f.text();
      const obj = JSON.parse(text);
      if (!obj || typeof obj !== 'object' || !('lessons' in obj || 'ayahs' in obj || 'log' in obj)) throw new Error('ملف مش مناسب');
      S = Object.assign(defaults(), obj);
      save();
      toast('تم الاسترجاع');
      render();
    } catch (err) {
      toast('الملف مش نسخة احتياطية صحيحة');
    }
  }
});

document.addEventListener('input', (e) => {
  if (e.target.id === 'surah-search') {
    const q = cache.quran;
    if (!q) return;
    window.__quranFilter = e.target.value;
    const list = $('#surah-list');
    if (list) list.innerHTML = surahRows(q, e.target.value);
  }
});

/* ============ backup / share ============ */
function doBackup() {
  const data = Object.assign({}, S, { exportedAt: nowISO(), app: 'akademia' });
  const blob = new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `akademia-backup-${dayKey()}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
  S.lastBackup = nowISO();
  save();
  toast('نزلت النسخة الاحتياطية');
}

async function shareReport() {
  const cur = await curriculum();
  const q = await quran();
  const ls = allLessons(cur);
  const read = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const rev = ls.filter((x) => lstate(x.sub.id, x.lesson.id).review).length;
  const qs = quranStats(q);
  const days = last7();
  const weekCount = days.reduce((n, d) => n + d.items.length, 0);
  const text = `تقرير أكاديمية — الأسبوع\n` +
    `دروس خلصتها: ${read} من ${ls.length}\n` +
    `مراجعات: ${rev}\n` +
    `آيات محفوظة: ${qs.ayahsMem} من ${q.ayahCount}\n` +
    `سور كاملة: ${qs.surahsDone}\n` +
    `أنشطة الأسبوع: ${weekCount}\n` +
    `أيام متتالية: ${streak()}`;
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { /* fall through */ }
  }
  try {
    await navigator.clipboard.writeText(text);
    toast('اتنسخ التقرير');
  } catch (e) {
    toast('مش قادر أنسخ');
  }
}

/* ============ service worker ============ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('sw.js');
      if (reg.waiting) showUpdateBanner(reg);
      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        nw && nw.addEventListener('statechange', () => {
          if (nw.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(reg);
        });
      });
    } catch (e) { /* offline first run */ }
  });
}
function showUpdateBanner(reg) {
  if ($('#update-banner')) return;
  const div = document.createElement('div');
  div.id = 'update-banner';
  div.className = 'banner';
  div.innerHTML = '<div class="grow">في نسخة جديدة من التطبيق.</div><button class="btn sm" data-act="update-sw">تحديث</button>';
  app.prepend(div);
}

/* expose for debugging */
window.__akademia = { S, render };
