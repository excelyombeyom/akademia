'use strict';

/* ============ helpers ============ */
const KEY = 'academy.v1';
const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const ar = (n) => String(n ?? '');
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
  return { v: 1, name: '', lessons: {}, ayahs: {}, surahs: {}, scores: {}, exams: {}, games: {}, notes: [], log: [], lastBackup: null, reciter: RECITERS[0].id };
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
const examsData = () => getData('exams');
const reviewsData = () => getData('reviews');
const gamesData = () => getData('games');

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
const scState = (sid, lid) => (S.scores || {})[lkey(sid, lid)] || {};
function avgScore() {
  const vals = Object.values(S.scores || {}).map((x) => x.best).filter((n) => typeof n === 'number');
  if (!vals.length) return null;
  return Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
}
function lastActivity() {
  const l = (S.log || [])[S.log.length - 1];
  return l ? l.t : null;
}
function agoText(iso) {
  if (!iso) return 'لسه مفيش نشاط';
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'دلوقتي';
  if (mins < 60) return `من ${ar(mins)} دقيقة`;
  const h = Math.round(mins / 60);
  if (h < 24) return `من ${ar(h)} ساعة`;
  const d = Math.round(h / 24);
  return `من ${ar(d)} يوم`;
}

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
  books: viewBooks,
  book: viewBook,
  notes: viewNotes,
  parent: viewParent,
  settings: viewSettings,
  exams: viewExams,
  exam: viewExam,
  review: viewReview,
  fun: viewFun,
  funquick: viewQuick,
  funmem: viewMemory
};

function currentRoute() {
  const h = (location.hash || '#/home').replace(/^#\/?/, '');
  const parts = h.split('/').filter(Boolean);
  return { name: parts[0] || 'home', params: parts.slice(1) };
}

async function render() {
  const { name, params } = currentRoute();
  if (name !== 'exam' && EX) { if (EX.timer) clearInterval(EX.timer); EX = null; }
  const fn = name === 'fun' && params[0] === 'quick' ? viewQuick
    : name === 'fun' && params[0] === 'memory' ? viewMemory
    : routes[name] || viewHome;
  app.innerHTML = `<div class="empty"><div class="big">…</div><div class="small">لحظة</div></div>`;
  try {
    app.innerHTML = await fn(params);
  } catch (e) {
    app.innerHTML = `<div class="card"><h2>حصلت مشكلة</h2><p class="muted">${esc(e.message || e)}</p>
      <button class="btn ghost" data-act="reload">حاول تاني</button></div>`;
  }
  document.querySelectorAll('#nav a').forEach((a) => {
    a.classList.toggle('active', a.dataset.route === name || (name === 'subject' || name === 'lesson') && a.dataset.route === 'curriculum' || (name === 'surah') && a.dataset.route === 'quran' || (name === 'book') && a.dataset.route === 'books' || (name === 'exam' || name === 'review') && a.dataset.route === 'exams' || (name === 'fun' || name === 'funquick' || name === 'funmem') && a.dataset.route === 'home');
  });
  if (name === 'book' && pendingBook) initViewer(pendingBook);
  window.scrollTo(0, 0);
  markPlaying();
}

window.addEventListener('hashchange', render);
window.addEventListener('DOMContentLoaded', () => { render(); });

/* ============ shared partials ============ */
function topbar(title, sub, back) {
  return `<div class="topbar ${back ? 'with-back' : ''}">
    ${back ? `<button class="back-btn" data-act="back">›</button>` : ''}
    ${!back ? `<div class="logo">أ</div>` : ''}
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


const TYPE_SVG = {
  'استماع': '<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="2.5" y="14" width="4" height="6" rx="2"/><rect x="17.5" y="14" width="4" height="6" rx="2"/>',
  'قراءة': '<path d="M4 5.5h6a2 2 0 0 1 2 2V19a2 2 0 0 0-2-2H4z"/><path d="M20 5.5h-4a2 2 0 0 0-2 2V19a2 2 0 0 1 2-2h4z"/>',
  'نحو': '<path d="M4 19.5h16"/><path d="M7 19.5V9"/><path d="M12 19.5V5"/><path d="M17 19.5v-7"/>',
  'إملاء': '<path d="M4 20l4-1 10-10a2.1 2.1 0 0 0-3-3L5 16l-1 4z"/><path d="M14.5 6.5l3 3"/>',
  'شعر': '<path d="M20 4c-6 1-11 4.5-13 9l-1.5 4.5L10 16c4.5-2 8-7 10-12z"/><path d="M6.5 17.5 4 20"/>',
  'كتابة': '<path d="M6 3.5h9l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 20V5A1.5 1.5 0 0 1 6.5 3.5z"/><path d="M8.5 9h7"/><path d="M8.5 13h7"/><path d="M8.5 17h4"/>',
  'تحدث': '<path d="M20.5 12.5c0 4-3.8 7-8.5 7-1 0-2-.15-2.9-.4L4.5 21l1.2-3.6A6.7 6.7 0 0 1 3.5 12.5c0-4 3.8-7 8.5-7s8.5 3 8.5 7z"/>'
};
function typeIcon(l) {
  const p = TYPE_SVG[l.type] || '<path d="M4 5.5h6a2 2 0 0 1 2 2V19a2 2 0 0 0-2-2H4z"/><path d="M20 5.5h-4a2 2 0 0 0-2 2V19a2 2 0 0 1 2-2h4z"/>';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
}

/* ============ home ============ */

/* ---------- subject icons (line style) ---------- */
const SUB_ICONS = {
  book: '<path d="M4 5.5h6a2 2 0 0 1 2 2V19a2 2 0 0 0-2-2H4z"/><path d="M20 5.5h-4a2 2 0 0 0-2 2V19a2 2 0 0 1 2-2h4z"/>',
  language: '<path d="M4 6h9"/><path d="M8.5 6v1.5c0 4-2 7-4.5 8.5"/><path d="M6 11c1.2 2.4 3 4 5.5 5"/><path d="M13 19l3.5-9 3.5 9"/><path d="M14.4 16h4.2"/>',
  math: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h3"/><path d="M9.5 6.5v3"/><path d="M14 8h2.5"/><path d="M8 15l2.5 2.5"/><path d="M10.5 15L8 17.5"/><path d="M14 15h2.5"/><path d="M14 17.5h2.5"/>',
  science: '<path d="M9.5 3.5h5"/><path d="M10.5 3.5v5.2L5.8 17a2.2 2.2 0 0 0 1.9 3.4h8.6a2.2 2.2 0 0 0 1.9-3.4l-4.7-8.3V3.5"/><path d="M7.6 14.5h8.8"/>',
  map: '<path d="M9 4.5 4 6.5v13l5-2 6 2 5-2v-13l-5 2-6-2z"/><path d="M9 4.5v13"/><path d="M15 6.5v13"/>',
  faith: '<path d="M12 3.5c1.8 1.6 2.8 3.4 2.8 5.2 0 1.6-1 2.9-2.8 3.9-1.8-1-2.8-2.3-2.8-3.9 0-1.8 1-3.6 2.8-5.2z"/><path d="M5 20.5c0-3.3 3.1-5.5 7-5.5s7 2.2 7 5.5"/>',
  tech: '<rect x="3" y="4.5" width="18" height="12" rx="2.5"/><path d="M8.5 20.5h7"/><path d="M12 16.5v4"/>',
  pen: '<path d="M4 20l4-1 10-10a2.1 2.1 0 0 0-3-3L5 16l-1 4z"/><path d="M14.5 6.5l3 3"/>',
  bag: '<rect x="3" y="7.5" width="18" height="12" rx="2.5"/><path d="M9 7.5V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.5"/><path d="M3 13h18"/>',
  leaf: '<path d="M20 4c0 9-4.5 13-9.5 13A5.5 5.5 0 0 1 5 11.5C5 6.5 11 4 20 4z"/><path d="M4 20c1.5-4 4.5-7 8-8.5"/>'
};
function subIcon(sub) {
  const key = SUB_ICONS[sub.icon] ? sub.icon : 'book';
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${SUB_ICONS[key]}</svg>`;
}

async function viewHome() {
  const cur = await curriculum();
  const q = await quran();
  const ls = allLessons(cur);
  const doneRead = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const doneRev = ls.filter((x) => lstate(x.sub.id, x.lesson.id).review).length;
  const qs = quranStats(q);
  const today = dayKey();
  const todayItems = (S.log || []).filter((e) => dayKey(new Date(e.t)) === today);

  const hour = new Date().getHours();
  const greetWord = hour < 12 ? 'صباحك جميل' : (hour < 18 ? 'نهارك جميل' : 'مساؤك جميل');
  const who = S.name ? `يا ${esc(S.name)}` : 'يا بطلة';

  const subjects = (cur.subjects || []).slice(0, 4).map((sub, i) => subjectCard(sub, i)).join('');

  return `
  ${topbar('أكاديمية', `${cur.meta?.grade || ''} — ${cur.meta?.term || ''}`)}
  <div class="card hero">
    <div class="greet"><span class="spark">✦</span> أهلاً يا بطلة</div>
    <h2>${greetWord} ${who}!</h2>
    <p class="lede">مستعدة نكتشف حاجة جديدة النهاردة؟ كل محاولة منك نجاح يستاهل نجمة.</p>
    <div class="cta-row">
      <button class="btn" data-act="go" data-to="#/curriculum">يلا نبدأ نتعلم
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 6l-6 6 6 6"/></svg></button>
      <span class="note"><span class="star">★</span> أنتِ قادرة</span>
    </div>
  </div>

  <div class="section-head">
    <div class="head-row">
      <div>
        <div class="eyebrow">عالم من المعرفة</div>
        <h2>نبدأ بأي مادة المفضلة؟</h2>
        <div class="hint">اختاري مادة وابدئي مغامرة تعليمية جديدة.</div>
      </div>
      <a class="link" href="#/curriculum">عرض كل المواد ‹</a>
    </div>
  </div>
  ${subjects || '<div class="empty"><div class="big">▤</div>مفيش مواد لسه</div>'}

  <div class="section-head"><div class="eyebrow">إنجاز النهاردة</div><h2>خطواتك الصغيرة</h2></div>
  <div class="stats">
    <div class="stat t-pink"><div class="n">${ar(todayItems.filter((e) => e.k === 'lesson').length)}</div><div class="l">درس خلصتيه</div></div>
    <div class="stat t-lav"><div class="n">${ar(todayItems.filter((e) => e.k === 'review').length)}</div><div class="l">مراجعة</div></div>
    <div class="stat t-mint"><div class="n">${ar(todayItems.filter((e) => e.k === 'ayah').length)}</div><div class="l">آية حفظتيها</div></div>
    <div class="stat t-gold"><div class="n">${ar(streak())}</div><div class="l">أيام متتالية</div></div>
  </div>

  <div class="section-head"><div class="eyebrow">نور قلبي</div><h2>المصحف</h2>
    <div class="hint">${ar(qs.ayahsMem)} آية محفوظة · ${ar(qs.surahsDone)} سورة كاملة</div></div>
  <div class="card tight">
    <div class="bar-row">${bar(q.ayahCount ? (qs.ayahsMem / q.ayahCount) * 100 : 0, true)}
      <div class="pct">${ar(qs.ayahsMem)}/${ar(q.ayahCount)}</div></div>
    <div class="btn-row" style="margin-top:12px">
      <button class="btn sm" data-act="go" data-to="#/quran">افتحي المصحف</button>
      <button class="btn ghost sm" data-act="go" data-to="#/progress">تقدّمي</button>
    </div>
  </div>

  <div class="card tight" style="margin-top:14px">
    <div class="row-item" style="border:0;padding:0">
      <div class="avatar gold">✎</div>
      <div class="txt"><div class="t">امتحانات ومراجعات</div><div class="s">امتحان لكل مادة بنموذجين ومراجعة قبل الامتحان</div></div>
      <button class="btn sm" data-act="go" data-to="#/exams">افتحي</button>
    </div>
    <div class="row-item" style="border:0;padding:10px 0 0">
      <div class="avatar">⚡</div>
      <div class="txt"><div class="t">ترفيه</div><div class="s">ألعاب سريعة وشارات من المنهج</div></div>
      <button class="btn ghost sm" data-act="go" data-to="#/fun">العب</button>
    </div>
  </div>

  <div class="btn-row" style="margin-top:14px">
    <button class="btn soft sm" data-act="go" data-to="#/notes">دفتر المذكرات</button>
    <button class="btn ghost sm" data-act="go" data-to="#/parent">لوحة ولي الأمر</button>
  </div>

  ${needsBackup() ? backupBanner() : ''}
  ${installBanner()}
  `;
}

function subjectCard(sub, idx) {
  const st = subjectStats(sub);
  const count = st.total ? `خلصتي ${ar(st.read)} من ${ar(st.total)} درس` : '';
  const desc = sub.desc ? (count ? `${sub.desc} · ${count}` : sub.desc) : count;
  return `<a class="subject-card" href="#/subject/${sub.id}">
    <div class="ico t${idx % 6}">${subIcon(sub)}</div>
    <div class="txt">
      <div class="t">${esc(sub.name)}</div>
      <div class="d">${esc(desc)}</div>
    </div>
    <div class="n">${ar(idx + 1)}</div>
    <div class="chev">‹</div>
  </a>`;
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

  const cards = (cur.subjects || []).map((sub, i) => subjectCard(sub, i)).join('');

  return `
  ${topbar('المنهج', cur.meta?.grade || '')}
  <div class="card tight">
    <div class="bar-row">${bar(ls.length ? (doneRead / ls.length) * 100 : 0)}
      <div class="pct">${ar(doneRead)}/${ar(ls.length)}</div></div>
    <div class="muted small" style="margin-top:8px">${ar(doneRead)} درس خلصتيه من ${ar(ls.length)} — كل درس فيه صفحته في الكتاب الرسمي.</div>
  </div>
  <div class="btn-row" style="margin-bottom:14px">
    <button class="btn soft sm" data-act="go" data-to="#/exams">امتحانات ومراجعات</button>
    <button class="btn ghost sm" data-act="go" data-to="#/books">كتب الوزارة</button>
    <button class="btn ghost sm" data-act="go" data-to="#/fun">ترفيه</button>
  </div>
  ${cur.meta?.note ? `<div class="banner"><div class="grow">${iso(cur.meta.note)}</div></div>` : ''}
  <div class="section-head"><div class="eyebrow">عالم من المعرفة</div><h2>كل المواد</h2>
    <div class="hint">اختاري مادة وابدئي من أول درس.</div></div>
  ${cards || '<div class="empty"><div class="big">▤</div>مفيش مواد لسه</div>'}
  <div class="muted small center" style="margin-top:16px">الشرح المبسط وأسئلة المراجعة الإضافية من أكاديمية، ومتوسمة في كل درس.</div>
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
      const sc = scState(sub.id, l.id);
      const chips = [
        s.read ? '<span class="chip ok">شرح ✓</span>' : '<span class="chip">شرح</span>',
        s.review ? '<span class="chip ok">مراجعة ✓</span>' : '<span class="chip">مراجعة</span>',
        sc.best ? `<span class="chip gold">أفضل ${ar(sc.best)}٪</span>` : ''
      ].join('');
      return `<a class="row-item" href="#/lesson/${sub.id}/${l.id}" style="color:inherit">
        <div class="avatar ${s.read ? '' : 'gold'}">${typeIcon(l)}</div>
        <div class="txt">
          <div class="t">${ltrTitle(l.title)}</div>
          <div class="s">${l.pages ? 'الكتاب ' + pageRef(l.pages) : ''}${sc.best ? ' · نتيجة ' + ar(sc.best) + '٪' : ''}</div>
          <div class="chip-row" style="margin-top:5px">${chips}</div>
        </div>
        <div class="chev">›</div>
      </a>`;
    }).join('');
    return `<div class="card">
      <h2>${esc(u.name)}</h2>
      ${u.intro ? `<div class="muted small" style="margin-bottom:6px">${iso(u.intro).replace(PGR_RE, PGR_REPL)}</div>` : ''}
      ${rows}
    </div>`;
  }).join('');

  return `
  ${topbar(sub.name, `خلصتي ${ar(st.read)} من ${ar(st.total)} درس`, true)}
  <div class="btn-row" style="margin-bottom:12px">
    <button class="btn soft sm" data-act="go" data-to="#/exam/ex-${sub.id}-a">امتحان المادة</button>
    <button class="btn ghost sm" data-act="go" data-to="#/review/${sub.id}">مراجعة المادة</button>
  </div>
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
  const sc = scState(sub.id, lesson.id);
  const blocks = (lesson.content || []).map(renderBlock).join('');
  const extra = (lesson.extra || []).length
    ? `<div class="block-ours"><div class="block-head">شرح إضافي مبسط — من أكاديمية</div>
        ${lesson.extra.map((x) => `<p>${glossy(x)}</p>`).join('')}</div>`
    : '';
  const exAll = lesson.exercises || [];
  const hasOurs = exAll.some((q) => q.ours);
  const allOurs = exAll.length > 0 && exAll.every((q) => q.ours);
  const exNote = allOurs
    ? 'أسئلة على الدرس: كلها إضافة من أكاديمية على شرح الدرس، وكل سؤال جنبه صفحته في الكتاب ترجع لها.'
    : hasOurs
      ? 'أسئلة على الدرس: أغلبها من تدريبات الكتاب، واللي جنبه «من أكاديمية» إضافة مننا.'
      : 'أسئلة من تدريبات الكتاب.';
  const ex = (lesson.exercises || []).map((q, i) => renderExercise(q, lesson.id, 'ex', i)).join('');
  const rev = (lesson.review || []).map((q, i) => renderExercise(q, lesson.id, 'rev', i)).join('');

  return `
  ${topbar(lesson.title, `${sub.name}${lesson.type ? ' · ' + lesson.type : ''}`, true)}
  <div class="card">
    <div class="chip-row" style="margin-bottom:8px">
      ${lesson.pages ? `<span class="chip book">الكتاب ${pageRef(lesson.pages)}</span>` : ''}
      ${lesson.minutes ? `<span class="chip">${ar(lesson.minutes)} دقيقة</span>` : ''}
      ${s.read ? '<span class="chip ok">شرح ✓</span>' : ''}
      ${s.review ? '<span class="chip ok">مراجعة ✓</span>' : ''}
      <span class="chip" data-score-chip>${sc.best ? `نتيجة المحاولة ${ar(sc.last)}٪ · أفضل ${ar(sc.best)}٪` : 'لسه مفيش نتيجة'}</span>
    </div>
    ${(lesson.objectives || []).length ? `<div class="small muted" style="margin-bottom:6px">في نهاية الدرس تقدر:</div>
      <ul class="small" style="margin:0 0 4px;padding-inline-start:18px">${lesson.objectives.map((o) => `<li${dirAttr(o)}>${iso(o)}</li>`).join('')}</ul>` : ''}
  </div>

  <div class="card lesson-body">
    <h2>الشرح</h2>
    ${blocks || '<div class="muted">الشرح لسه مش متسجل.</div>'}
    ${extra}
  </div>

  ${ex ? `<div class="card"><h2>تمرين</h2><div class="muted small" style="margin-bottom:10px">${exNote}</div>${ex}</div>` : ''}
  ${rev ? `<div class="card"><h2>مراجعة</h2><div class="muted small" style="margin-bottom:10px"><span class="chip ours">إضافة من أكاديمية</span> أسئلة مراجعة على نفس الدرس.</div>${rev}</div>` : ''}

  <div class="sticky-spacer" aria-hidden="true"></div>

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

function isLatin(s) {
  s = String(s || '');
  if (!/[A-Za-z]/.test(s)) return false;
  return !/[\u0600-\u06FF]/.test(s);
}
function dirAttr(s) { return isLatin(s) ? ' dir="ltr" class="ltr"' : ''; }
function dirOnly(s) { return isLatin(s) ? ' dir="ltr"' : ''; }

/* Wrap every Latin run (with its trailing punctuation) in a Unicode LTR isolate,
   so an English sentence inside Arabic prose keeps ". ! ?" at its own right end. */
const LTR_RUN_RE = /[\u00ab\u201c"]?[A-Za-z][A-Za-z0-9 .,!?'\u2019"\u00bb\u201d\u00ab\u201c\/&%\-\u2013\u2014]*/g;
// a title that is pure English gets an explicit LTR box so trailing ? or . stay put
function ltrTitle(s) {
  const t = String(s == null ? '' : s);
  if (/[A-Za-z]/.test(t) && !/[\u0600-\u06FF]/.test(t)) return '<span dir="ltr" style="display:inline-block">' + esc(t) + '</span>';
  return esc(t);
}

function iso(s, plain, forceBlock) {
  const t = String(s == null ? '' : s);
  if (!/[A-Za-z]/.test(t) || !/[\u0600-\u06FF]/.test(t)) return esc(t);
  let out = '', last = 0, m;
  LTR_RUN_RE.lastIndex = 0;
  while ((m = LTR_RUN_RE.exec(t))) {
    const run = m[0].replace(/[ ]+$/, '');
    if (!run) continue;
    out += esc(t.slice(last, m.index));
    const spaces = (run.match(/ /g) || []).length;
    if (!plain && (forceBlock ? spaces >= 1 : (run.length >= 26 && spaces >= 2))) {
      out += '<span class="ltrb" dir="ltr">' + esc(run) + '</span>';
    } else {
      out += '\u2066' + esc(run) + '\u2069';
    }
    last = m.index + run.length;
  }
  out += esc(t.slice(last));
  return out;
}


/* page refs: keep the numbers after "ص" as ONE LTR block so RTL can't reverse their order */
function pageRef(s) {
  const t = String(s == null ? '' : s).trim();
  const m = t.match(/^ص\s*(.+)$/);
  if (!m) return esc(t);
  return 'ص <span class="pgr" dir="ltr">' + esc(m[1]) + '</span>';
}
const PGR_RE = /ص\s+(\d+(?: (?:إلى|و) \d+)*)/g;
const PGR_REPL = 'ص <span class="pgr" dir="ltr">$1</span>';

const GLOSS_RE = /([A-Za-z][A-Za-z0-9 .'’\/&\-]{0,28}?)\s*=\s*([^\u00b7=<>\n]*[\u0600-\u06FF][^\u00b7=<>]*)/g;
function glossy(s) {
  let t = String(s == null ? '' : s);
  t = t.replace(/(^|[\u00b7\n]\s*)(\d{1,2})\)/g, (m, pre, n) => pre + '\u2066' + n + ')\u2069');
  if (t.indexOf('=') < 0 || !/[\u0600-\u06FF]/.test(t)) return iso(t);
  let out = '', last = 0, m;
  GLOSS_RE.lastIndex = 0;
  while ((m = GLOSS_RE.exec(t))) {
    out += iso(t.slice(last, m.index));
    const pair = iso(m[1].trim(), true) + ' = ' + iso(m[2].trim(), true);
    out += m[0].length <= 36 ? '<span class="gloss">' + pair + '</span>' : pair;
    last = m.index + m[0].length;
  }
  out += iso(t.slice(last));
  return out;
}

function renderBlock(b) {
  if (typeof b === 'string') return `<p>${glossy(b)}</p>`;
  const t = b.t || 'p';
  if (t === 'h') {
    const raw = String(b.x == null ? '' : b.x);
    const parts = raw.split(/\s+[—–]\s+/);
    if (parts.length === 2 && /[A-Za-z]/.test(parts[1]) && /[\u0600-\u06FF]/.test(parts[0])) {
      return `<h3>${iso(parts[0])}<span class="ltrb" dir="ltr">${esc(parts[1])}</span></h3>`;
    }
    return `<h3>${iso(b.x, false, true)}</h3>`;
  }
  if (t === 'list') return `<ul>${(b.items || []).map((i) => `<li${dirAttr(i)}>${glossy(i)}</li>`).join('')}</ul>`;
  if (t === 'tip') return `<div class="block-tip"><div class="block-head">فكرة تساعدك</div><div${dirAttr(b.x)}>${iso(b.x)}</div></div>`;
  if (t === 'book') return `<div class="block-book"><div class="block-head">من الكتاب${b.page ? ' · ' + esc(b.page) : ''}</div><div class="quote"${dirAttr(b.x)}>${iso(b.x)}</div></div>`;
  if (t === 'poem') return `<div class="block-book"><div class="block-head">من الكتاب${b.page ? ' · ' + esc(b.page) : ''}</div><div class="poem">${(b.lines || []).map((l) => iso(l)).join('<br>')}</div></div>`;
  return `<p>${glossy(b.x || '')}</p>`;
}

let attemptKey = null, attemptAnswered = 0, attemptCorrect = 0;
function recordAnswer(correct) {
  const r = currentRoute();
  if (r.name !== 'lesson') return;
  const key = lkey(r.params[0], r.params[1]);
  const prev = S.scores[key] || { best: 0, attempts: 0, last: 0 };
  if (attemptKey !== key) {
    attemptKey = key; attemptAnswered = 0; attemptCorrect = 0;
    prev.attempts = (prev.attempts || 0) + 1;
  }
  attemptAnswered++;
  if (correct) attemptCorrect++;
  const pct = Math.round((attemptCorrect / attemptAnswered) * 100);
  prev.last = pct;
  prev.best = Math.max(prev.best || 0, pct);
  prev.updated = nowISO();
  S.scores[key] = prev;
  save();
  const chip = document.querySelector('[data-score-chip]');
  if (chip) chip.textContent = `نتيجة المحاولة ${ar(pct)}٪ · أفضل ${ar(prev.best)}٪`;
  if (attemptAnswered > 1) log('quiz', `تمرين: ${pct}%`, key);
}

let answers = {};

function splitQ(q) {
  const t = String(q == null ? '' : q);
  if (!/[\u0600-\u06FF]/.test(t) || !/[A-Za-z]/.test(t)) return { main: t, ar: '' };
  const ar = [];
  let main = t.replace(/\(([^()]*[\u0600-\u06FF][^()]*)\)/g, (m, inner) => { ar.push(inner.trim()); return ' '; });
  main = main.replace(/\s+/g, ' ').replace(/\s+([.?!,])/g, '$1').trim();
  if (!/[A-Za-z]/.test(main) || /[\u0600-\u06FF]/.test(main)) return { main: t, ar: '' };
  return { main: main, ar: ar.join(' · ') };
}
function qLine(q, i) {
  const s = splitQ(q.q);
  const latin = isLatin(s.main);
  const body = latin ? '<span dir="ltr" class="ltr">' + glossy(s.main) + '</span>' : glossy(s.main);
  const hint = s.ar ? '<div class="qar" dir="rtl">' + iso(s.ar) + '</div>' : '';
  return '<div class="q"' + (latin ? ' dir="ltr" style="text-align:left"' : '') +
    '><span class="qn">' + ar(i + 1) + '.</span> ' + body + hint + '</div>';
}

function renderExercise(q, lid, group, i) {
  const id = `${lid}-${group}-${i}`;
  if (q.t === 'mcq') {
    const opts = (q.options || []).map((o, oi) =>
      `<button class="opt" data-act="opt" data-id="${id}" data-i="${oi}" data-ans="${q.answer}" data-why="${esc(q.why || '')}"${dirOnly(o)}>${iso(o)}</button>`).join('');
    return `<div class="ex" data-ex="${id}">
      ${qLine(q, i)}
      ${q.ours ? '<span class="chip ours" style="margin:2px 0 8px">من أكاديمية</span>' : ''}
      <div class="opts">${opts}</div>
      <div class="why" data-why-for="${id}">${glossy(q.why || '')}</div>
    </div>`;
  }
  if (q.t === 'tf') {
    return `<div class="ex" data-ex="${id}">
      ${qLine(q, i)}
      ${q.ours ? '<span class="chip ours" style="margin:2px 0 8px">من أكاديمية</span>' : ''}
      <div class="opts" style="grid-template-columns:1fr 1fr">
        <button class="opt" data-act="opt" data-id="${id}" data-i="1" data-ans="${q.answer ? 1 : 0}" data-why="${esc(q.why || '')}">صح</button>
        <button class="opt" data-act="opt" data-id="${id}" data-i="0" data-ans="${q.answer ? 1 : 0}" data-why="${esc(q.why || '')}">غلط</button>
      </div>
      <div class="why" data-why-for="${id}">${glossy(q.why || '')}</div>
    </div>`;
  }
  return `<div class="ex" data-ex="${id}">
    ${qLine(q, i)}
    <button class="btn ghost sm reveal-btn" data-act="reveal" data-id="${id}">شوفي الإجابة</button>
    <div class="answer" data-ans-for="${id}">${glossy(q.answer || '')}</div>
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

  const exd = await examsData();
  const examRows = (exd.exams || []).filter((e) => (S.exams || {})[e.id]).map((e) => {
    const st = S.exams[e.id];
    return `<a class="row-item" href="#/exam/${e.id}" style="color:inherit">
      <div class="avatar ${st.best >= 50 ? '' : 'gold'}">${ar(st.best)}٪</div>
      <div class="txt"><div class="t">${esc(e.title)}</div>
        <div class="s">آخر نتيجة ${ar(st.last)}٪ · أفضل ${ar(st.best)}٪ · ${ar(st.attempts)} محاولة</div></div>
      <div class="chev">›</div>
    </a>`;
  }).join('');

  return `
  ${topbar('تقدّمي')}
  <div class="stats">
    <div class="stat"><div class="n">${ar(read)}</div><div class="l">درس خلصتيه</div></div>
    <div class="stat"><div class="n">${ar(rev)}</div><div class="l">مراجعة</div></div>
    <div class="stat gold"><div class="n">${ar(qs.ayahsMem)}</div><div class="l">آية محفوظة</div></div>
    <div class="stat"><div class="n">${ar(qs.surahsDone)}</div><div class="l">سورة كاملة</div></div>
  </div>

  <div class="btn-row" style="margin-bottom:14px">
    <button class="btn soft sm" data-act="go" data-to="#/notes">دفتر المذكرات</button>
    <button class="btn ghost sm" data-act="go" data-to="#/parent">لوحة ولي الأمر</button>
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
    <h2>الامتحانات</h2>
    ${examRows || '<div class="muted small">لسه مفيش امتحان متسجل. <a class="link" href="#/exams">افتحي الامتحانات ‹</a></div>'}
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


/* ============ notes journal ============ */
async function viewNotes() {
  const notes = (S.notes || []).slice().sort((a, b) => (a.t < b.t ? 1 : -1));
  const items = notes.map((n) => `
    <div class="note-item">
      <div class="note-head">
        <div class="note-date">${esc(new Date(n.t).toLocaleDateString('ar-EG', { day: 'numeric', month: 'long' }))}</div>
        <button class="icon-btn del" data-act="note-del" data-id="${esc(n.id)}" aria-label="مسح">✕</button>
      </div>
      <div class="note-title">${esc(n.title)}</div>
      <div class="note-body">${esc(n.text).replace(/\n/g, '<br>')}</div>
    </div>`).join('');

  return `
  ${topbar('دفتر المذكرات', `${ar(notes.length)} مذكرة`, true)}
  <div class="card">
    <h2>اكتبي مذكرة جديدة</h2>
    <label class="field"><span>عنوان</span><input type="text" id="note-title" placeholder="مثال: حاجة عجبتني في درس العلوم" maxlength="80"></label>
    <label class="field"><span>الكلام</span><textarea id="note-text" rows="4" placeholder="اكتبي اللي في بالك…" maxlength="2000"></textarea></label>
    <button class="btn block" data-act="note-save">احفظي المذكرة</button>
  </div>
  <div class="card">
    <h2>المذكرات السابقة</h2>
    ${items || '<div class="muted small">لسه مفيش مذكرات. أول مذكرة بتاعتك هتظهر هنا.</div>'}
  </div>
  `;
}

/* ============ parent dashboard ============ */
async function viewParent() {
  const cur = await curriculum();
  const q = await quran();
  const ls = allLessons(cur);
  const read = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const rev = ls.filter((x) => lstate(x.sub.id, x.lesson.id).review).length;
  const qs = quranStats(q);
  const avg = avgScore();
  const scored = Object.keys(S.scores || {}).length;
  const days = last7();
  const weekActs = days.reduce((a, d) => a + d.items.length, 0);

  const perSubject = (cur.subjects || []).map((sub) => {
    const st = subjectStats(sub);
    const subScores = (sub.units || []).flatMap((u) => (u.lessons || []).map((l) => scState(sub.id, l.id).best)).filter((n) => typeof n === 'number');
    const subAvg = subScores.length ? Math.round(subScores.reduce((a, b) => a + b, 0) / subScores.length) : null;
    return `<div style="margin-bottom:14px">
      <div class="bar-row" style="margin-bottom:5px">
        <div class="small" style="flex:1;font-weight:600">${esc(sub.name)}</div>
        <div class="pct">${ar(st.read)}/${ar(st.total)}${subAvg !== null ? ' · ' + ar(subAvg) + '٪' : ''}</div>
      </div>
      ${bar(st.total ? (st.read / st.total) * 100 : 0)}
    </div>`;
  }).join('');

  return `
  ${topbar('لوحة ولي الأمر', 'ملخص سريع لمستوى البطلة', true)}
  <div class="stats">
    <div class="stat t-pink"><div class="n">${ar(read)}</div><div class="l">درس اتشرح</div></div>
    <div class="stat t-lav"><div class="n">${avg === null ? '—' : ar(avg) + '٪'}</div><div class="l">متوسط الدرجات</div></div>
    <div class="stat t-mint"><div class="n">${ar(qs.ayahsMem)}</div><div class="l">آية محفوظة</div></div>
    <div class="stat t-gold"><div class="n">${ar(streak())}</div><div class="l">أيام متتالية</div></div>
  </div>

  <div class="card">
    <h2>آخر نشاط</h2>
    <div class="row-item">
      <div class="avatar">${ar(weekActs)}</div>
      <div class="txt"><div class="t">نشاط الأسبوع</div><div class="s">${ar(weekActs)} نشاط في آخر ٧ أيام</div></div>
    </div>
    <div class="row-item">
      <div class="avatar gold">⏱</div>
      <div class="txt"><div class="t">آخر نشاط مسجل</div><div class="s">${esc(agoText(lastActivity()))}</div></div>
    </div>
    <div class="row-item">
      <div class="avatar">✓</div>
      <div class="txt"><div class="t">تمارين ومراجعات</div><div class="s">${ar(scored)} درس فيه نتيجة محفوظة · ${ar(rev)} مراجعة خلصت</div></div>
    </div>
  </div>

  <div class="card">
    <h2>المنهج بالمادة</h2>
    ${perSubject || '<div class="muted small">مفيش مواد</div>'}
  </div>

  <div class="card">
    <h2>المصحف</h2>
    <div class="muted small">${ar(qs.ayahsMem)} آية محفوظة · ${ar(qs.surahsDone)} سورة كاملة · ${ar(qs.surahsReviewed)} سورة اتراجعت</div>
    <div class="spacer"></div>
    ${bar(q.ayahCount ? (qs.ayahsMem / q.ayahCount) * 100 : 0, true)}
  </div>
  `;
}

/* ============ books ============ */
let pendingBook = null;
let pdfState = { doc: null, page: 1, pages: 0, id: null };

async function viewBooks() {
  const books = await getData('books');
  const cards = books.map((b) => `
    <div class="card tight" style="margin-bottom:12px">
      <div class="row-item" style="border:0;padding:0">
        <div class="avatar">${subIcon({ icon: b.icon })}</div>
        <div class="txt">
          <div class="t">${esc(b.title)}</div>
          <div class="s">${esc(b.sub)} · ${ar(b.pages)} صفحة · ${ar(b.mb)} ميجا</div>
        </div>
      </div>
      <div class="btn-row" style="margin-top:10px">
        <button class="btn sm" data-act="go" data-to="#/book/${b.id}">افتح الكتاب</button>
        <a class="btn ghost sm" href="${esc(b.local)}" download>نزّل PDF</a>
      </div>
    </div>`).join('');

  return `
  ${topbar('الكتب', 'كتب الوزارة — الترم الأول')}
  <div class="banner"><div class="grow">الكتب دي نسخ رسمية من سيرفر وزارة التربية والتعليم. أول ما تفتحي كتاب بيتخزن على الموبايل ويشتغل بعد كده أوفلاين.</div></div>
  ${cards || '<div class="empty"><div class="big">▤</div>مفيش كتب لسه</div>'}
  `;
}

async function viewBook(params) {
  const books = await getData('books');
  const b = books.find((x) => x.id === params[0]);
  if (!b) return `${topbar('مش موجود', '', true)}<div class="empty">الكتاب مش موجود</div>`;
  pendingBook = b.id;
  pdfState = { doc: null, page: 1, pages: b.pages || 0, id: b.id };
  return `
  ${topbar(b.title, `${ar(b.pages)} صفحة · ${ar(b.mb)} ميجا`, true)}
  <div class="card tight" id="pdf-toolbar">
    <div class="btn-row" style="align-items:center">
      <button class="btn ghost sm" data-act="pdf-prev">السابق</button>
      <span class="small" id="pdf-pageinfo" style="flex:1;text-align:center">…</span>
      <button class="btn ghost sm" data-act="pdf-next">التالي</button>
    </div>
    <div class="btn-row" style="margin-top:8px">
      <a class="btn ghost sm" href="${esc(b.local)}" download>نزّل PDF</a>
      <a class="btn ghost sm" href="${esc(b.official)}" target="_blank" rel="noopener">الأصل الرسمي</a>
    </div>
  </div>
  <div id="pdf-viewer" style="background:#fff;border-radius:20px;padding:8px;box-shadow:var(--shadow);min-height:320px">
    <div class="empty small" id="pdf-status">بنفتح الكتاب…</div>
    <canvas id="pdf-canvas" style="width:100%;display:none;border-radius:14px"></canvas>
  </div>
  `;
}

async function initViewer(bookId, attempt) {
  attempt = attempt || 1;
  const books = await getData('books');
  const b = books.find((x) => x.id === bookId);
  if (!b) return;
  const status = $('#pdf-status');
  const canvas = $('#pdf-canvas');
  try {
    if (!window.pdfjsLib) throw new Error('pdfjs not loaded');
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdf.worker.min.js';
    const doc = await window.pdfjsLib.getDocument({
      url: b.local,
      disableFontFace: true,
      useSystemFonts: false,
      isEvalSupported: false
    }).promise;
    pdfState.doc = doc;
    pdfState.pages = doc.numPages;
    if (status) status.style.display = 'none';
    if (canvas) canvas.style.display = 'block';
    await renderPdfPage(1);
    setTimeout(() => cacheBookForOffline(b.local), 3000);
  } catch (e) {
    window.__pdfErr = String((e && e.message) || e);
    if (pdfState.id !== bookId) return;
    if (attempt < 3) {
      if (status) status.textContent = 'بنفتح الكتاب…';
      setTimeout(() => { if (pdfState.id === bookId && !pdfState.doc) initViewer(bookId, attempt + 1); }, 1200);
      return;
    }
    if (status) status.innerHTML = 'الملف مش متاح على السيرفر دلوقتي.<br><span class="small">جرّبي زر «الأصل الرسمي».</span>';
  }
}

async function renderPdfPage(num) {
  const doc = pdfState.doc;
  if (!doc) return;
  const page = await doc.getPage(num);
  const canvas = $('#pdf-canvas');
  if (!canvas) return;
  const wrapW = canvas.parentElement.clientWidth - 16;
  const base = page.getViewport({ scale: 1 });
  const scale = wrapW / base.width;
  const viewport = page.getViewport({ scale });
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  pdfState.page = num;
  const info = $('#pdf-pageinfo');
  if (info) info.textContent = `صفحة ${ar(num)} من ${ar(pdfState.pages)}`;
  preloadPage(num + 1);
}

// يحفظ نسخة من الكتاب على الجهاز بعد أول فتح عشان يشتغل أوفلاين
async function cacheBookForOffline(url) {
  try {
    if (!('caches' in window)) return;
    const c = await caches.open('academy-books');
    if (await c.match(url)) return;
    const res = await fetch(url);
    if (res && res.ok) await c.put(url, res.clone());
  } catch (e) { /* offline copy is best effort */ }
}

function preloadPage(num) {
  const doc = pdfState.doc;
  if (!doc || num > pdfState.pages) return;
  if (!pdfState.preloaded) pdfState.preloaded = {};
  if (pdfState.preloaded[num]) return;
  pdfState.preloaded[num] = true;
  doc.getPage(num).catch(() => {});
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

/* ============ exams & reviews ============ */
let EX = null; // {exam, i, picks, left, submitted, result, timer}

const exAnswerIndex = (q) => (q.t === 'tf' ? (q.answer ? 1 : 0) : q.answer);
function exClock(sec) {
  const s = Math.max(0, sec | 0);
  return '<span dir="ltr">' + String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0') + '</span>';
}
function exFresh(exam) {
  return { exam, i: 0, picks: new Array(exam.qs.length).fill(-1), left: exam.minutes * 60, submitted: false, result: null, timer: null };
}
function exTick() {
  if (!EX || EX.timer) return;
  EX.timer = setInterval(() => {
    if (!EX || EX.submitted) { clearInterval(EX.timer); return; }
    EX.left -= 1;
    const t = document.querySelector('#ex-time');
    if (t) t.innerHTML = exClock(EX.left);
    if (EX.left <= 0) { clearInterval(EX.timer); EX.timer = null; exFinish(); }
  }, 1000);
}
function exFinish() {
  if (!EX || EX.submitted) return;
  if (EX.timer) { clearInterval(EX.timer); EX.timer = null; }
  const qs = EX.exam.qs;
  let right = 0;
  const rows = qs.map((q, i) => {
    const pick = EX.picks[i];
    const ok = pick === exAnswerIndex(q);
    if (ok) right++;
    return { q, i, pick, ok };
  });
  const pct = Math.round((right / qs.length) * 100);
  EX.submitted = true;
  EX.result = { right, total: qs.length, pct, rows };
  const prev = S.exams[EX.exam.id] || { best: 0, attempts: 0, last: 0 };
  prev.attempts = (prev.attempts || 0) + 1;
  prev.last = pct;
  prev.best = Math.max(prev.best || 0, pct);
  prev.updated = nowISO();
  S.exams[EX.exam.id] = prev;
  save();
  log('exam', `امتحان: ${EX.exam.title} — ${pct}%`, EX.exam.id);
  render();
}

async function viewExams() {
  const d = await examsData();
  const ex = d.exams || [];
  const groups = [];
  ex.forEach((e) => {
    if (!e.subject) return;
    let g = groups.find((x) => x.id === e.subject);
    if (!g) { g = { id: e.subject, name: e.subjectName, items: [] }; groups.push(g); }
    g.items.push(e);
  });
  const all = ex.find((e) => !e.subject);
  const taken = Object.keys(S.exams || {}).length;
  const bests = Object.values(S.exams || {}).map((x) => x.best || 0);
  const avg = bests.length ? Math.round(bests.reduce((a, b) => a + b, 0) / bests.length) : null;

  const examRow = (e, label) => {
    const st = (S.exams || {})[e.id];
    return `<a class="row-item" href="#/exam/${e.id}" style="color:inherit">
      <div class="avatar ${st ? '' : 'gold'}">${st ? '✓' : '✎'}</div>
      <div class="txt">
        <div class="t">${esc(label || e.title)}</div>
        <div class="s">${ar(e.qs.length)} سؤال · ${ar(e.minutes)} دقيقة${st ? ' · أفضل ' + ar(st.best) + '٪' : ''}</div>
      </div>
      <div class="chev">›</div>
    </a>`;
  };

  const cards = groups.map((g) => `<div class="card">
    <h2>${esc(g.name)}</h2>
    ${g.items.map((e) => examRow(e, 'نموذج ' + e.model)).join('')}
    <div class="btn-row" style="margin-top:10px">
      <button class="btn ghost sm" data-act="go" data-to="#/review/${g.id}">مراجعة المادة قبل الامتحان</button>
    </div>
  </div>`).join('');

  return `
  ${topbar('امتحانات ومراجعات', `${ar(ex.length)} امتحان · ${ar(ex.reduce((a, e) => a + e.qs.length, 0))} سؤال من الكتاب`)}
  <div class="card tight">
    <div class="muted small">كل سؤال في الامتحانات دي مأخوذ من تدريبات ومراجعات الدروس نفسها، وكل سؤال في التصحيح جنبه صفحته في كتاب الوزارة.</div>
    <div class="spacer"></div>
    <div class="bar-row">
      <div class="small" style="flex:1">خدتيه: <b>${ar(taken)}</b> امتحان${avg === null ? '' : ' · متوسط أفضل نتيجة <b>' + ar(avg) + '٪</b>'}</div>
      <a class="link" href="#/progress">تقدّمي ‹</a>
    </div>
  </div>
  ${all ? `<div class="card">
    <h2>امتحان شامل</h2>
    <div class="muted small" style="margin-bottom:6px">أسئلة من كل المواد</div>
    ${examRow(all, 'كل المواد')}
  </div>` : ''}
  ${cards || '<div class="empty">مفيش امتحانات لسه</div>'}
  <div class="muted small center" style="margin-top:14px">الامتحان محدد بوقت، والنتيجة بتتحفظ في تقدّمي.</div>`;
}

async function viewExam(params) {
  const d = await examsData();
  const exam = (d.exams || []).find((e) => e.id === params[0]);
  if (!exam) return `${topbar('مش موجود', '', true)}<div class="empty">الامتحان مش موجود</div>`;
  if (!EX || EX.exam.id !== exam.id) {
    EX = exFresh(exam);
    exTick();
  }
  if (EX.submitted) return exResultView();

  const q = exam.qs[EX.i];
  const pick = EX.picks[EX.i];
  const opts = q.t === 'mcq'
    ? (q.options || []).map((o, oi) => `<button class="opt${pick === oi ? ' sel' : ''}" data-act="ex-opt" data-i="${oi}"${dirOnly(o)}>${iso(o)}</button>`).join('')
    : `<button class="opt${pick === 1 ? ' sel' : ''}" data-act="ex-opt" data-i="1">صح</button><button class="opt${pick === 0 ? ' sel' : ''}" data-act="ex-opt" data-i="0">غلط</button>`;
  const last = EX.i === exam.qs.length - 1;

  return `
  ${topbar(exam.title, `سؤال ${ar(EX.i + 1)} من ${ar(exam.qs.length)}`, true)}
  <div class="card tight">
    <div class="bar-row">
      <div class="chip gold" id="ex-time">${exClock(EX.left)}</div>
      <div class="pct">${ar(EX.i + 1)}/${ar(exam.qs.length)}</div>
    </div>
    <div style="margin-top:9px">${bar(((EX.i + 1) / exam.qs.length) * 100)}</div>
  </div>
  <div class="card">
    ${qLine(q, EX.i)}
    ${q.ours ? '<span class="chip ours" style="margin:2px 0 8px">من أكاديمية</span>' : ''}
    <div class="opts">${opts}</div>
    ${q.pages ? `<div class="muted small" style="margin-top:10px">السؤال من درس: ${ltrTitle(q.lesTitle)} · الكتاب ${pageRef(q.pages)}</div>` : ''}
  </div>
  <div class="sticky-spacer" aria-hidden="true"></div>
  <div class="sticky-actions">
    <button class="btn" data-act="ex-next" ${pick < 0 ? 'disabled' : ''}>${last ? 'سلّمي الامتحان' : 'السؤال اللي بعده'}</button>
    <button class="btn ghost" data-act="ex-quit">خروج</button>
  </div>`;
}

function exResultView() {
  const r = EX.result, exam = EX.exam;
  const st = (S.exams || {})[exam.id] || {};
  const good = r.pct >= 50;
  const rows = r.rows.map(({ q, i, pick, ok }) => {
    const mine = pick < 0 ? 'ماسبتيش إجابة'
      : q.t === 'tf' ? (pick === 1 ? 'صح' : 'غلط')
      : iso((q.options || [])[pick] || '');
    const right = q.t === 'tf' ? (q.answer ? 'صح' : 'غلط') : iso((q.options || [])[exAnswerIndex(q)] || '');
    return `<div class="ex res ${ok ? 'ok' : 'bad'}">
      ${qLine(q, i)}
      ${ok
        ? '<span class="chip ok">إجابة صح ✓</span>'
        : `<div class="chip-row"><span class="chip">إجابتك: ${mine}</span><span class="chip ok">الصح: ${right}</span></div>`}
      ${q.why ? `<div class="why show">${glossy(q.why)}</div>` : ''}
      <div class="chip-row" style="margin-top:8px">
        ${q.pages ? `<span class="chip book">الكتاب ${pageRef(q.pages)}</span>` : ''}
        ${exam.subject ? `<a class="chip" href="#/lesson/${exam.subject}/${q.les}">الدرس: ${ltrTitle(q.lesTitle)}</a>` : `<span class="chip">${ltrTitle(q.lesTitle)}</span>`}
      </div>
    </div>`;
  }).join('');

  return `
  ${topbar('نتيجة الامتحان', exam.title, true)}
  <div class="card hero">
    <div class="greet"><span class="spark">✦</span> ${good ? 'ما شاء الله عليك' : 'محاولة كويسة، شوفي التصحيح'}</div>
    <h2>${ar(r.pct)}٪</h2>
    <p class="lede">${ar(r.right)} صح من ${ar(r.total)} · أفضل نتيجة ${ar(st.best || 0)}٪ · عدد المحاولات ${ar(st.attempts || 0)}</p>
    <div class="spacer"></div>
    ${bar(r.pct, true)}
  </div>
  <div class="btn-row" style="margin-bottom:12px">
    <button class="btn" data-act="ex-retry">حاولي تاني</button>
    <button class="btn ghost" data-act="go" data-to="#/exams">امتحانات تانية</button>
  </div>
  <div class="card"><h2>تصحيح الأسئلة</h2>${rows}</div>`;
}

async function viewReview(params) {
  const d = await reviewsData();
  const sub = (d.subjects || []).find((s) => s.id === params[0]);
  if (!sub) return `${topbar('مش موجود', '', true)}<div class="empty">المراجعة مش موجودة</div>`;

  const units = (sub.units || []).map((u) => {
    const rows = (u.lessons || []).map((l) => {
      const gs = (l.groups || []).map((g) => `${g.h ? `<div class="rev-h">${iso(g.h)}</div>` : ''}${(g.items || []).length ? `<ul class="rev-ul">${g.items.map((x) => `<li${dirAttr(x)}>${glossy(x)}</li>`).join('')}</ul>` : ''}`).join('');
      return `<details class="rev">
        <summary><span class="rev-t">${ltrTitle(l.title)}</span><span class="rev-p">${l.pages ? pageRef(l.pages) : ''}</span></summary>
        <div class="rev-body">
          ${gs || '<div class="muted small">مفيش نقاط ملخصة للدرس ده — افتحي الدرس من المنهج.</div>'}
          <a class="btn ghost sm" href="#/lesson/${sub.id}/${l.id}">افتحي الدرس كامل</a>
        </div>
      </details>`;
    }).join('');
    return `<div class="card"><h2>${esc(u.name)}</h2>${rows}</div>`;
  }).join('');

  return `
  ${topbar('مراجعة ' + sub.name, 'نقاط الدرس من الكتاب', true)}
  <div class="card tight"><div class="muted small">دي نقاط ملخّصة من كتاب الوزارة لكل درس، وصفحات الدرس مكتوبة جنب كل عنوان. للشرح الكامل والأسئلة افتحي الدرس نفسه.</div></div>
  ${units}
  <div class="btn-row" style="margin-top:6px">
    <button class="btn" data-act="go" data-to="#/exams">امتحان المادة</button>
    <button class="btn ghost" data-act="go" data-to="#/curriculum">المنهج</button>
  </div>`;
}

/* ============ fun ============ */
let QK = null; // quick game: {qs, i, score, left, done, timer}
let MM = null; // memory game: {cards, open, moves, done}

const shuffleArr = (a) => {
  const x = a.slice();
  for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; }
  return x;
};

function badges() {
  const cur = (window.__cur || null);
  const ls = cur ? allLessons(cur) : [];
  const read = ls.filter((x) => lstate(x.sub.id, x.lesson.id).read).length;
  const examsTaken = Object.keys(S.exams || {}).length;
  const examBest = Math.max(0, ...Object.values(S.exams || {}).map((x) => x.best || 0));
  const ayahs = Object.keys(S.ayahs || {}).length;
  const surahs = Object.keys(S.surahs || {}).filter((k) => (S.surahs[k] || {}).done).length;
  const g = S.games || {};
  return [
    { id: 'l1', name: 'أول درس', icon: '★', ok: read >= 1, hint: 'خلصي أول درس شرح' },
    { id: 'l10', name: '١٠ دروس', icon: '✎', ok: read >= 10, hint: '١٠ دروس شرح' },
    { id: 'l50', name: '٥٠ درس', icon: '✚', ok: read >= 50, hint: '٥٠ درس شرح' },
    { id: 'l100', name: '١٠٠ درس', icon: '◆', ok: read >= 100, hint: '١٠٠ درس شرح' },
    { id: 'e1', name: 'أول امتحان', icon: '✓', ok: examsTaken >= 1, hint: 'امتحان واحد على الأقل' },
    { id: 'e90', name: '٩٠٪ في امتحان', icon: '✧', ok: examBest >= 90, hint: 'نتيجة ٩٠٪ أو أكتر' },
    { id: 'q8', name: 'تحدي ٨/١٠', icon: '⚡', ok: (g.quickBest || 0) >= 8, hint: '٨ صح في تحدي السريع' },
    { id: 'm1', name: 'ذاكرة قوية', icon: '◈', ok: (g.memoryBest || 99) <= 12, hint: 'خلصي لعبة الذاكرة في ١٢ حركة' },
    { id: 'a10', name: '١٠ آيات', icon: '☾', ok: ayahs >= 10, hint: '١٠ آيات محفوظة' },
    { id: 's1', name: 'سورة كاملة', icon: '❁', ok: surahs >= 1, hint: 'سورة كاملة' },
    { id: 'st3', name: '٣ أيام متتالية', icon: '▲', ok: streak() >= 3, hint: '٣ أيام متتالية' },
    { id: 'st7', name: 'أسبوع كامل', icon: '♛', ok: streak() >= 7, hint: '٧ أيام متتالية' },
  ];
}

async function viewFun() {
  const cur = await curriculum();
  window.__cur = cur;
  const g = S.games || {};
  const bs = badges();
  const unlocked = bs.filter((b) => b.ok).length;
  const cards = `
  <a class="subject-card" href="#/fun/quick">
    <div class="ico t0" style="font-size:22px">⚡</div>
    <div class="txt"><div class="t">تحدي السريع</div><div class="d">١٠ أسئلة صح وغلط في ٦٠ ثانية${g.quickBest ? ' · أفضل ' + ar(g.quickBest) + '/١٠' : ''}</div></div>
    <div class="chev">‹</div>
  </a>
  <a class="subject-card" href="#/fun/memory">
    <div class="ico t1" style="font-size:22px">◈</div>
    <div class="txt"><div class="t">لعبة الذاكرة</div><div class="d">اقلب الكروت ووصل الكلمة بمعناها${g.memoryBest ? ' · أفضل ' + ar(g.memoryBest) + ' حركة' : ''}</div></div>
    <div class="chev">‹</div>
  </a>`;

  const badgeGrid = bs.map((b) => `<div class="badge ${b.ok ? 'on' : ''}">
      <div class="bi">${b.icon}</div>
      <div class="bn">${esc(b.name)}</div>
      <div class="bh">${b.ok ? 'مفتوحة' : esc(b.hint)}</div>
    </div>`).join('');

  return `
  ${topbar('ترفيه', `${ar(unlocked)} من ${ar(bs.length)} شارة مفتوحة`)}
  <div class="card tight"><div class="muted small">ألعاب سريعة من المنهج نفسه — من غير نت، ومن غير أي حاجة برّه الكتاب.</div></div>
  ${cards}
  <div class="section-head"><div class="eyebrow">حاجات كسبتيها</div><h2>شاراتك</h2></div>
  <div class="badge-grid">${badgeGrid}</div>`;
}

async function viewQuick() {
  const d = await gamesData();
  if (!QK) { QK = { qs: shuffleArr(d.quick).slice(0, 10), i: 0, score: 0, left: 60, done: false, timer: null }; qkTick(); }
  if (QK.done) {
    const best = (S.games || {}).quickBest || 0;
    const pct = QK.score * 10;
    return `
    ${topbar('تحدي السريع', 'خلصت التحدي', true)}
    <div class="card hero">
      <div class="greet"><span class="spark">✦</span> ${QK.score >= 8 ? 'سرعة بديهة!' : 'محاولة حلوة'}</div>
      <h2>${ar(QK.score)} / ١٠</h2>
      <p class="lede">أفضل نتيجة ${ar(best)} من ١٠</p>
      <div class="spacer"></div>
      ${bar(pct, true)}
    </div>
    <div class="btn-row">
      <button class="btn" data-act="qk-again">العب تاني</button>
      <button class="btn ghost" data-act="go" data-to="#/fun">رجوع للترفيه</button>
    </div>`;
  }
  const q = QK.qs[QK.i];
  return `
  ${topbar('تحدي السريع', `سؤال ${ar(QK.i + 1)} من ١٠`, true)}
  <div class="card tight">
    <div class="bar-row">
      <div class="chip gold" id="qk-time">${exClock(QK.left)}</div>
      <div class="pct">${ar(QK.score)} صح</div>
    </div>
    <div style="margin-top:9px">${bar(((QK.i + 1) / 10) * 100)}</div>
  </div>
  <div class="card">
    ${qLine({ q: q.q }, QK.i)}
    <div class="chip-row" style="margin:2px 0 8px"><span class="chip">${esc(q.sub)}</span></div>
    <div class="opts" style="grid-template-columns:1fr 1fr">
      <button class="btn gold" data-act="qk-ans" data-a="1">صح</button>
      <button class="btn soft" data-act="qk-ans" data-a="0">غلط</button>
    </div>
  </div>
  <div class="sticky-spacer" aria-hidden="true"></div>
  <div class="sticky-actions"><button class="btn ghost" data-act="qk-quit">خروج</button></div>`;
}

function qkTick() {
  if (!QK || QK.timer) return;
  QK.timer = setInterval(() => {
    if (!QK || QK.done) { clearInterval(QK.timer); return; }
    QK.left -= 1;
    const el = document.querySelector('#qk-time');
    if (el) el.innerHTML = exClock(QK.left);
    if (QK.left <= 0) { clearInterval(QK.timer); QK.timer = null; qkEnd(); }
  }, 1000);
}

function qkEnd() {
  if (!QK || QK.done) return;
  if (QK.timer) { clearInterval(QK.timer); QK.timer = null; }
  QK.done = true;
  S.games = S.games || {};
  S.games.quickBest = Math.max(S.games.quickBest || 0, QK.score);
  S.games.plays = (S.games.plays || 0) + 1;
  save();
  log('game', `تحدي السريع: ${QK.score} من 10`, 'quick');
  render();
}

async function viewMemory() {
  const d = await gamesData();
  if (!MM) {
    const picked = shuffleArr(d.pairs).slice(0, 6);
    const cards = [];
    picked.forEach((p, i) => {
      cards.push({ k: i, text: p.en, kind: 'en' });
      cards.push({ k: i, text: p.ar, kind: 'ar' });
    });
    MM = { cards: shuffleArr(cards), open: [], moves: 0, done: false };
  }
  const doneCount = MM.cards.filter((c) => c.done).length;
  if (doneCount === MM.cards.length) {
    const best = (S.games || {}).memoryBest || 0;
    S.games = S.games || {};
    S.games.memoryBest = Math.min(best || 999, MM.moves);
    save();
    log('game', `لعبة الذاكرة: ${MM.moves} حركة`, 'memory');
    const shown = S.games.memoryBest;
    MM = null;
    return `
    ${topbar('لعبة الذاكرة', 'خلصت اللعبة', true)}
    <div class="card hero">
      <div class="greet"><span class="spark">✦</span> ذاكرة حديدية</div>
      <h2>${ar(shown)} حركة</h2>
      <p class="lede">أقل عدد حركات وصلت له</p>
    </div>
    <div class="btn-row">
      <button class="btn" data-act="mm-again">العب تاني</button>
      <button class="btn ghost" data-act="go" data-to="#/fun">رجوع للترفيه</button>
    </div>`;
  }
  const grid = MM.cards.map((c, i) => {
    const open = c.done || MM.open.indexOf(i) >= 0;
    return `<button class="mem-card${open ? ' open' : ''}${c.done ? ' done' : ''}" data-act="mm-flip" data-i="${i}">
      <span class="${open ? (c.kind === 'en' ? 'ltr' : '') : 'hidden'}">${open ? esc(c.text) : '؟'}</span>
    </button>`;
  }).join('');
  return `
  ${topbar('لعبة الذاكرة', `${ar(MM.moves)} حركة · ${ar(doneCount / 2)} من ٦ أزواج`, true)}
  <div class="card tight"><div class="muted small">اقلب كرتين: لو الكلمة الإنجليزية ومعناها العربي يبقوا زوج، بيفضلوا مفتوحين.</div></div>
  <div class="mem-grid">${grid}</div>
  <div class="sticky-spacer" aria-hidden="true"></div>
  <div class="sticky-actions"><button class="btn ghost" data-act="mm-quit">خروج</button></div>`;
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

  if (act === 'pdf-next') { if (pdfState.doc && pdfState.page < pdfState.pages) renderPdfPage(pdfState.page + 1); return; }
  if (act === 'pdf-prev') { if (pdfState.doc && pdfState.page > 1) renderPdfPage(pdfState.page - 1); return; }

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

  if (act === 'ex-opt') {
    if (!EX || EX.submitted) return;
    const i = +el.dataset.i;
    EX.picks[EX.i] = i;
    const box = el.closest('.opts');
    if (box) box.querySelectorAll('.opt').forEach((b) => b.classList.toggle('sel', b === el));
    const nx = document.querySelector('[data-act="ex-next"]');
    if (nx) nx.disabled = false;
    return;
  }
  if (act === 'ex-next') {
    if (!EX || EX.submitted) return;
    if (EX.picks[EX.i] < 0) { toast('اختاري إجابة الأول'); return; }
    if (EX.i < EX.exam.qs.length - 1) { EX.i += 1; render(); } else { exFinish(); }
    return;
  }
  if (act === 'ex-quit') {
    if (EX && EX.timer) clearInterval(EX.timer);
    EX = null;
    if (location.hash === '#/exams') render(); else location.hash = '#/exams';
    return;
  }
  if (act === 'ex-retry') {
    if (!EX) return;
    const exam = EX.exam;
    EX = exFresh(exam);
    exTick();
    render();
    return;
  }

  if (act === 'qk-ans') {
    if (!QK || QK.done) return;
    const pick = +el.dataset.a;
    if (pick === QK.qs[QK.i].a) QK.score += 1;
    QK.i += 1;
    if (QK.i >= QK.qs.length) { qkEnd(); return; }
    render();
    return;
  }
  if (act === 'qk-quit') { if (QK && QK.timer) clearInterval(QK.timer); QK = null; location.hash = '#/fun'; return; }
  if (act === 'qk-again') { QK = null; render(); return; }
  if (act === 'mm-flip') {
    if (!MM) return;
    const i = +el.dataset.i;
    const c = MM.cards[i];
    if (!c || c.done || MM.open.indexOf(i) >= 0 || MM.open.length >= 2) return;
    MM.open.push(i);
    el.classList.add('open');
    const sp = el.querySelector('span');
    if (sp) { sp.textContent = c.text; sp.className = c.kind === 'en' ? 'ltr' : ''; }
    if (MM.open.length === 2) {
      MM.moves += 1;
      const [a, b] = MM.open;
      const sub = document.querySelector('.topbar .sub');
      const elA = document.querySelector(`.mem-card[data-i="${a}"]`);
      const elB = document.querySelector(`.mem-card[data-i="${b}"]`);
      if (MM.cards[a].k === MM.cards[b].k) {
        MM.cards[a].done = true; MM.cards[b].done = true;
        MM.open = [];
        if (elA) elA.classList.add('done');
        if (elB) elB.classList.add('done');
        const nowDone = MM.cards.filter((x) => x.done).length;
        if (sub) sub.textContent = `${ar(MM.moves)} حركة · ${ar(nowDone / 2)} من ٦ أزواج`;
        if (nowDone === MM.cards.length) setTimeout(() => render(), 500);
        return;
      }
      if (sub) sub.textContent = `${ar(MM.moves)} حركة · ${ar(MM.cards.filter((x) => x.done).length / 2)} من ٦ أزواج`;
      setTimeout(() => {
        [elA, elB].forEach((node) => {
          if (!node) return;
          node.classList.remove('open');
          const sp2 = node.querySelector('span');
          if (sp2) { sp2.textContent = '؟'; sp2.className = 'hidden'; }
        });
        if (MM) MM.open = [];
      }, 800);
      return;
    }
    return;
  }
  if (act === 'mm-quit') { MM = null; location.hash = '#/fun'; return; }
  if (act === 'mm-again') { MM = null; render(); return; }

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
    recordAnswer(correct);
    return;
  }

  if (act === 'note-save') {
    const t = ($('#note-title') || {}).value || '';
    const x = ($('#note-text') || {}).value || '';
    if (!x.trim()) { toast('اكتبي الكلام الأول'); return; }
    S.notes = S.notes || [];
    S.notes.push({ id: 'n' + Date.now().toString(36), t: nowISO(), title: t.trim() || 'مذكرة', text: x.trim() });
    save();
    log('note', 'مذكرة جديدة: ' + (t.trim() || 'مذكرة'), '');
    toast('اتحفظت المذكرة');
    render();
    return;
  }
  if (act === 'note-del') {
    S.notes = (S.notes || []).filter((n) => n.id !== el.dataset.id);
    save();
    render();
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
    `امتحانات خدتها: ${Object.keys(S.exams || {}).length}\n` +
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
