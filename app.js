/* Prana app logic. Content lives in content/*.js (window.PRANA). Nothing leaves the phone
   except an optional store lookup (OpenStreetMap) when the user taps "Use my location". */
(() => {
'use strict';
const P = window.PRANA;
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const S = {
  get(k, d) {
    try {
      const v = localStorage.getItem('prana-' + k); if (v == null) return d;
      const x = JSON.parse(v);
      /* A missing, corrupt or old-format value falls back to the default instead of breaking the app. */
      if (d != null && (x == null || typeof x !== typeof d || Array.isArray(x) !== Array.isArray(d))) return d;
      return x;
    } catch (e) { return d; }
  },
  set(k, v) { try { localStorage.setItem('prana-' + k, JSON.stringify(v)); } catch (e) {} }
};
const savedProgress = (prefix = '') => {
  const entries = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith('prana-' + prefix)) continue;
      try { entries.push([key.slice(6), JSON.parse(localStorage.getItem(key))]); } catch (error) {}
    }
  } catch (error) {}
  return entries;
};
const ALL = [...P.meals, ...(P.homeMeals || [])];
const M = Object.fromEntries(ALL.map(m => [m.id, m]));
const STYLES = [['quick', 'Quick and simple'], ['home', 'Home cooking'], ['mix', 'Mix of both']];
let style = S.get('style', 'quick');
if (!STYLES.some(x => x[0] === style)) style = 'quick';
const SLOTKEY = {b: 'Breakfast', l: 'Lunch', s: 'Snack & evening', d: 'Dinner', e: 'Snack & evening'};
/* The day's menu: the plan for the chosen cooking style, plus any meals the user swapped. */
function basePlan(day) {
  const home = P.weekHome && (style === 'home' || (style === 'mix' && (day === 'Sat' || day === 'Sun')));
  const menu = home ? P.weekHome : P.week;
  return menu[day === 'Mon' && !S.get('monday-light', false) ? 'Tue' : day];
}
function planFor(day) {
  const sw = (S.get('swaps', {})[day]) || {};
  const plan = {...basePlan(day)};
  for (const k in sw) if (M[sw[k]]) plan[k] = sw[k];
  return plan;
}
function setStyle(v) { style = v; S.set('style', v); renderMeals(); renderShop(); renderToday(); }
const PR = Object.fromEntries(P.practices.map(p => [p.id, p]));
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(navigator.userAgent);
const isSamsung = /SamsungBrowser/i.test(navigator.userAgent);
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

/* ---------------- routing ---------------- */
const views = ['today', 'shop', 'meals', 'practice', 'chakra', 'learn'];
function show(v) {
  resetActiveDemos(document);
  pauseRestAudio(document);
  if (!views.includes(v)) v = 'today';
  if (v === 'chakra') {
    const origin = history.state?.chakraOrigin ?? ($('v-practice').hidden ? 'today' : 'practice');
    const fromPractice = origin === 'practice';
    if (location.hash === '#chakra' && history.state?.chakraOrigin !== origin) {
      history.replaceState({...history.state, chakraOrigin:origin}, '');
    }
    const back = $('chakra-back');
    back.href = fromPractice ? '#practice' : '#today';
    back.textContent = fromPractice ? '← Back to Practice' : '← Back to Today';
  }
  if (v !== 'today') hideCheer(true);
  for (const x of views) $('v-' + x).hidden = x !== v;
  for (const a of document.querySelectorAll('nav a')) {
    if (a.dataset.v === (v === 'chakra' ? 'practice' : v)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (v === 'today') renderToday();
  if (v === 'practice') renderPractice();
  if (v === 'chakra') {
    const highlight = nextChakraLight;
    const celebrate = nextChakraCelebrationDay === dayKey();
    nextChakraLight = '';
    nextChakraCelebrationDay = '';
    renderChakras(highlight, celebrate);
    const figure = celebrate ? $('chakra-map').querySelector('.chakra-figure') : null;
    (figure || $('chakra-title')).focus({preventScroll: true});
    $('chakra-status').textContent = celebrate ? 'All seven chakras lit today.' :
      highlight ? `${chakraById[highlight].name} lit up.` : '';
    if (figure) {
      figure.scrollIntoView({block:'start', behavior:'instant'});
      return;
    }
  }
  window.scrollTo(0, 0);
  if (v === 'today' && focusPostSit) {
    focusPostSit = false;
    $('check-in-title').focus({preventScroll: true});
  }
}
window.addEventListener('hashchange', () => show(location.hash.slice(1)));

/* ---------------- time helpers ---------------- */
const toMin = s => { if (!s) return null; const [h, m] = s.split(':').map(Number); return h * 60 + m; };
const fmt = m => { m = ((m % 1440) + 1440) % 1440; let h = Math.floor(m / 60), mm = m % 60, ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + String(mm).padStart(2, '0') + ' ' + ap; };
/* The app's "today" begins 3 hours before wake time, not at midnight, so a late night or a night shift stays one day. */
const logicalNow = () => { const w = toMin(S.get('wake', '07:00')) ?? 420; return new Date(Date.now() - Math.max(0, w - 180) * 60000); };
const dayKey = (d = logicalNow()) => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
const calendarDay = (date = logicalNow()) => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5;
const dateForDay = day => {
  const date = new Date(day * 864e5);
  return [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()].join('-');
};
const todayName = () => P.days[(logicalNow().getDay() + 6) % 7];
const dayOfYear = () => { const d = logicalNow(); return Math.round((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 864e5); };
const mmss = s => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
const timerLen = t => t.once ? t.phases.reduce((a, p) => a + p[1], 0) : t.minutes * 60;

/* ---------------- shared bits ---------------- */
const mealBtn = id => `<button type="button" class="mlink" data-open="${id}">${esc(M[id].name)}</button>`;
const pracBtn = (id, label) => {
  const name = esc(label || PR[id].name);
  return `<button type="button" class="mlink" data-p="${id}">${name}</button>`;
};
/* Breathing timers have in/out phases; those get "Follow along", the rest "Start timer". */
const isPaced = t => t.phases.some(ph => /^(breathe in|in through)/i.test(ph[0]));
const durationText = t => {
  const seconds = timerLen(t);
  const minutes = Math.floor(seconds / 60);
  return [minutes && minutes + ' min', seconds % 60 && seconds % 60 + ' sec'].filter(Boolean).join(' ');
};
const startBtn = (id, k) => {
  const timer = PR[id]?.timer;
  if (!timer) return '';
  const label = timer.label || (isPaced(timer) ? 'Follow along' : 'Start timer');
  return `<button type="button" class="tbtn" data-t="${id}"${k ? ` data-k="${k}"` : ''}>▶ ${esc(label)} · ${durationText(timer)}</button>`;
};
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const figureHTML = (id, readOnly = false) => {
  const photo = P.photos?.[id], drawing = P.figures?.[id], demo = readOnly ? null : P.videos?.[id];
  if (!photo && !drawing) return '';
  const caption = photo ? photo.cap : (drawing.match(/aria-label="([^"]+)"/) || [])[1] || '';
  const image = (file, alt) => `<img src="img/poses/${file}.webp" alt="${esc(alt)}" width="960" height="540" loading="lazy" decoding="async">`;
  const still = photo?.frames ? `<div class="pose-pair">${photo.frames.map(([file, label, alt]) => `<div>${image(file, alt)}<span>${esc(label)}</span></div>`).join('')}</div>`
    : photo ? image(photo.f, photo.alt || caption) : drawing;
  const visual = photo?.cue ? `<div class="pose-cue-frame">${still}
    <span class="pose-cue" style="left:${photo.cue.x}%;top:${photo.cue.y}%" aria-hidden="true">${esc(photo.cue.text)} <b>→</b></span>
  </div>` : still;
  return `<figure class="fig${photo ? ' photo' : ''}${demo ? ' motion-guide' : ''}">
    <div class="${demo ? 'motion-guide-frame' : ''}">
      ${demo ? `<span class="motion-guide-badge">${demo.badge || 'Posture guide'}</span>
        <video hidden muted playsinline preload="none" data-demo-src="video/guide-${demo.f}.mp4" aria-label="${esc(demo.cap)}"></video>` : ''}
      <div data-pose-still>${demo ? guideImage('guide-' + demo.f, demo.alt) : visual}</div>
      ${photo && drawing ? `<template data-pose-fallback>${drawing}</template>` : ''}
    </div>
    <figcaption>${esc(demo ? demo.cap : caption)}
      ${demo ? `<p class="demo-control"><button type="button" class="guide-play" data-demo>▶ ${esc(demo.label || 'Play guide')}</button><span data-demo-status role="status"></span></p>
        <div class="demo-options" data-demo-options hidden>
          <button type="button" class="mlink" data-demo-repeat aria-pressed="false">Repeat guide</button>
          <button type="button" class="mlink" data-demo-still>Back to illustration</button>
        </div>` : ''}
    </figcaption></figure>`;
};

function guideImage(file, alt, mirrored = false) {
  return `<img src="img/pose-guides/${file}.webp" alt="${esc(alt)}" width="768" height="432"
    loading="lazy" decoding="async"${mirrored ? ' class="guide-mirror"' : ''}>`;
}

function illustratedPracticeGuide(id) {
  const {intro, steps} = P.poseGuides[id];
  return `<section class="fig photo motion-guide illustrated-guide" data-pose-guide aria-label="Step-by-step guide">
    <div class="motion-guide-frame">
      <span class="motion-guide-badge">Step-by-step guide</span>
      ${steps.map(({file, alt, mirrored}, i) => `<div data-guide-frame${i ? ' hidden' : ''}>${guideImage(file, alt, mirrored)}</div>`).join('')}
    </div>
    <div class="illustrated-guide-body">
      <p class="guide-intro">${esc(intro)}</p>
      <div class="guide-step" aria-live="polite" aria-atomic="true">
        ${steps.map(({title, cue}, i) => `<div data-guide-step${i ? ' hidden' : ''}>
          <span class="guide-step-count">Step ${i + 1} of ${steps.length}</span>
          <strong>${esc(title)}</strong>
          <p>${esc(cue)}</p>
        </div>`).join('')}
      </div>
      <div class="guide-pager">
        <button type="button" data-guide-move="-1" aria-disabled="true">Previous step</button>
        <button type="button" data-guide-move="1" aria-disabled="false">Next step</button>
      </div>
    </div>
  </section>`;
}

function moveIllustratedGuide(button) {
  if (button.getAttribute('aria-disabled') === 'true') return;
  const guide = button.closest('[data-pose-guide]');
  const steps = Array.from(guide.querySelectorAll('[data-guide-step]'));
  const active = steps.findIndex(step => !step.hidden) + Number(button.dataset.guideMove);
  guide.querySelectorAll('[data-guide-frame]').forEach((frame, i) => { frame.hidden = i !== active; });
  steps.forEach((step, i) => { step.hidden = i !== active; });
  guide.querySelector('[data-guide-move="-1"]').setAttribute('aria-disabled', String(active === 0));
  guide.querySelector('[data-guide-move="1"]').setAttribute('aria-disabled', String(active === steps.length - 1));
}

const OIL_MOVES = [
  {id:'arm', label:'Long strokes', alt:'Seated person resting their fingertips on the opposite forearm.',
    cue:'Glide your hand from your wrist toward your elbow with light pressure. Lift your hand and repeat.'},
  {id:'knee', label:'Small circles', alt:'Seated person resting their hand at the edge of their kneecap.',
    cue:'Move your fingertips in a small, gentle circle around your knee. Use that same motion around other joints.'}
];

function oilMassageDemo() {
  return `<section class="oil-demo" data-oil-demo aria-label="Self oil massage demonstration">
    <h4>Start with one forearm</h4>
    <p>Use a little oil that feels comfortably warm. Try the arm stroke first, then see how the movement changes at a joint.</p>
    <div class="oil-choices" role="group" aria-label="Massage movements">
      ${OIL_MOVES.map(({id, label}, i) => `<button type="button" data-oil-move="${id}" aria-pressed="${i === 0}">${label}</button>`).join('')}
    </div>
    ${OIL_MOVES.map(({id, alt, cue}, i) => `<div data-oil-frame="${id}"${i ? ' hidden' : ''}>
      <figure class="oil-visual">
        <img src="img/poses/abhyanga-${id}.webp" width="600" height="460" alt="${esc(alt)}" loading="lazy" decoding="async">
        <span class="oil-path oil-path-${id}" aria-hidden="true"><span class="oil-tracer"></span></span>
      </figure>
      <p>${cue}</p>
    </div>`).join('')}
    <button type="button" class="primary oil-play" data-oil-play>Play movement</button>
  </section>`;
}

function stopOilDemo(demo) {
  demo.classList.remove('is-playing');
  demo.querySelector('[data-oil-play]').textContent = 'Play movement';
}

function resetDemo(video, message = '') {
  const figure = video.closest('figure');
  video.pause();
  video.loop = false;
  if (video.readyState) video.currentTime = 0;
  video.hidden = true;
  const button = figure.querySelector('[data-demo]');
  button.textContent = button.dataset.label;
  figure.querySelector('[data-demo-options]').hidden = true;
  figure.querySelector('[data-demo-repeat]').setAttribute('aria-pressed', 'false');
  figure.querySelector('[data-pose-still]').hidden = false;
  figure.querySelector('[data-demo-status]').textContent = message;
}

function resetActiveDemos(root) {
  root.querySelectorAll('[data-demo-src][src]').forEach(video => {
    if (!video.hidden || !video.paused) resetDemo(video);
  });
  root.querySelectorAll('[data-oil-demo].is-playing').forEach(stopOilDemo);
}

function pauseRestAudio(root) {
  root.querySelectorAll('[data-rest-audio]').forEach(player => player.pause());
}

function restAudioIntro() {
  return `<section class="follow rest-audio" aria-label="Guided rest introduction">
    <h4>Listen and settle in</h4>
    <p>A 34-second introduction to get comfortable before you start the rest timer.</p>
    <audio controls preload="none" src="audio/rest-intro.mp3" data-rest-audio aria-label="Play the guided rest introduction"></audio>
    <p class="small" role="status" data-rest-audio-status></p>
    <details><summary>Read the script</summary><p>Choose a position that feels comfortable and supported. Let your hands rest. Notice what’s holding you up. If it feels right, soften your jaw, then your shoulders. Let your breath come and go at its own pace. Stay here for a few more easy breaths, if you like.</p></details>
  </section>`;
}
document.addEventListener('play', e => {
  if (!e.target.matches?.('[data-rest-audio]')) return;
  e.target.closest('.rest-audio').querySelector('[data-rest-audio-status]').textContent = '';
  document.querySelectorAll('[data-rest-audio]').forEach(player => { if (player !== e.target) player.pause(); });
}, true);
document.addEventListener('error', e => {
  if (!e.target.matches?.('[data-rest-audio]')) return;
  e.target.closest('.rest-audio').querySelector('[data-rest-audio-status]').textContent = 'Audio unavailable. You can read the script below.';
}, true);

async function toggleDemo(button) {
  const figure = button.closest('figure');
  const video = figure.querySelector('video');
  button.dataset.label ||= button.textContent.trim();
  const status = figure.querySelector('[data-demo-status]');
  if (!video.paused) {
    video.pause();
    button.textContent = video.hidden ? button.dataset.label : 'Resume guide';
    status.textContent = '';
    return;
  }
  status.textContent = 'Loading guide…';
  button.textContent = 'Pause guide';
  if (!video.getAttribute('src') || video.error) video.src = video.dataset.demoSrc;
  try {
    await video.play();
    if (video.paused) return;
    video.hidden = false;
    figure.querySelector('[data-pose-still]').hidden = true;
    figure.querySelector('[data-demo-options]').hidden = false;
    figure.querySelector('[data-demo-repeat]').hidden = reduceMotion.matches;
    status.textContent = '';
  } catch (error) {
    if (error.name !== 'AbortError') resetDemo(video, 'Video unavailable. Use the illustration.');
  }
}

document.addEventListener('error', e => {
  if (!(e.target instanceof HTMLImageElement)) return;
  const still = e.target.closest('[data-pose-still]');
  const fallback = still?.parentElement.querySelector('[data-pose-fallback]');
  if (fallback) still.replaceChildren(fallback.content.cloneNode(true));
}, true);
document.addEventListener('animationend', e => {
  if (e.target.matches('.oil-tracer')) stopOilDemo(e.target.closest('[data-oil-demo]'));
});
document.addEventListener('ended', e => {
  if (e.target.matches?.('[data-demo-src]')) resetDemo(e.target);
}, true);
document.addEventListener('error', e => {
  if (e.target.matches?.('[data-demo-src]')) resetDemo(e.target, 'Video unavailable. Use the illustration.');
}, true);
reduceMotion.addEventListener('change', e => {
  if (e.matches) resetActiveDemos(document);
});

/* ---------------- COMMON TRAPS ---------------- */
const TRAP = Object.fromEntries((P.traps || []).map(t => [t.id, t]));
const trapBox = id => { const t = TRAP[id]; return t ? `<div class="trapbox"><b>Common trap: ${esc(t.t)}</b><p>${esc(t.d)}</p><p><b>Instead:</b> ${esc(t.fix)}</p></div>` : ''; };
function openTrap(id) {
  const t = TRAP[id]; if (!t) return;
  $('sbody').innerHTML = `<button type="button" class="close" data-close>Close</button><div class="sk">💡 Common trap</div><h2 style="font-size:28px">${esc(t.t)}</h2><p>${esc(t.d)}</p><div class="trapbox"><b>Instead</b><p>${esc(t.fix)}</p></div><p><button type="button" class="mlink" data-alltraps>See all common traps</button></p>`;
  $('sheet').showModal();
}
/* Which trap belongs to a step on Today, if any. */
function stepTrap(x) {
  const L = P.trapLinks || {}; if (!L.step) return null;
  if (x.k === 'b' && todayName() === 'Mon') return 'fasting';
  if (x.k === 'purif') return (L.practice[x.pid]) || 'onepurify';
  return L.step[x.k] || null;
}
let watch = null; // today's single watch-out: {k, id}

const PRACTICE_BANNERS = {
  water:'practice-editorial',
  tongue:'practice/oral-care',
  teeth:'practice/teeth',
  neti:'practice/neti-pot',
  fast:'practice/light-day',
  bathe:'practice/bath-linen',
  clothes:'practice/clothes',
  eyes:'practice/eye-splash',
  drybrush:'practice/dry-brushing',
  sweat:'practice/sauna-stones',
  bhramari:'practice/singing-bowl',
  nadi:'practice/balanced-lotus',
  kapal:'practice/digest',
  agnisar:'practice/terracotta-embers',
  earth:'practice/daylight-path',
  walk:'practice/evening-walk',
  vajrasana:'practice/wall-mat',
  legsup:'practice/wall-mat',
  catcow:'practice/movement',
  twist:'practice/movement',
  windrelief:'practice/movement',
  habits:'practice/river-stone'
};

function practiceBanner(p) {
  const image = PRACTICE_BANNERS[p.id] || `practice/${p.cat}`;
  return `<img class="practice-art-photo" src="img/${esc(image)}.webp" alt="" width="800" height="400" decoding="async">`;
}

function practiceVisualGuide(p, readOnly) {
  if (!readOnly && P.poseGuides?.[p.id]) return illustratedPracticeGuide(p.id);
  const massage = !readOnly && p.id === 'abhyanga';
  const visual = massage ? oilMassageDemo() : figureHTML(p.id, readOnly);
  if (!visual) return '';
  if (!readOnly && P.videos?.[p.id]) return visual;
  const label = massage ? 'See the massage demonstration' : 'See the practice illustration';
  return `<details class="practice-visual-guide"><summary>${label}</summary>${visual}</details>`;
}

function practiceBody(p, readOnly = false) {
  const directions = p.choices
    ? `<h4>Choose what fits today</h4><ul class="steps">${p.choices.map(([label, text]) => `<li><b>${esc(label)}</b><br>${esc(text)}</li>`).join('')}</ul>`
    : `<h4>How</h4><ol>${p.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>`;
  const when = p.when && p.when !== '—' ? `<p class="small"><b>When:</b> ${esc(p.when)}</p>` : '';
  const caution = p.caution ? `<div class="caution"><b>Take care</b><ul>${p.caution.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>` : '';
  const preparation = p.preparation ? `<h4>Before you start</h4><p>${esc(p.preparation.text)}</p>${readOnly ? '' : `<p>${pracBtn(p.preparation.foundation, 'Learn Full Yogic Breath')}</p>`}${when}${caution}` : '';
  return preparation + `<p>${esc(p.why)}</p>` + (p.preparation ? '' : when) +
    (p.use ? `<p class="small"><b>What to use:</b> ${esc(p.use)}</p>` : '') +
    directions + (p.preparation ? '' : caution) + practiceVisualGuide(p, readOnly) + (!readOnly && p.id === 'rest' ? restAudioIntro() : '') +
    (!readOnly && p.timer ? `<div class="follow">${startBtn(p.id)}<p>${p.timer.hint ? esc(p.timer.hint) : isPaced(p.timer) ? 'Tap <b>▶ Follow along</b> and follow the breath cue and phase countdown. A soft chime marks the end.' : 'Tap <b>▶ Start timer</b> and follow the words on screen. A soft chime marks the end.'}</p></div>` : '') +
    (p.progression ? `<h4>Building up with a teacher</h4><p>${esc(p.progression)}</p>` : '') +
    trapBox(P.trapLinks && P.trapLinks.practice[p.id]) +
    (!readOnly && hiddenSuggestions().includes(p.id) ? `<p class="small">Not suggested on Today. <button type="button" class="mlink" data-unhide="${p.id}">Suggest it again</button></p>` : '') +
    (p.src ? `<p class="src">Source: ${esc(p.src)}</p>` : '');
}
function practiceMeta(p) {
  return `<div class="meta"><span class="badge limb">${esc(p.limb)}</span>` +
    (p.level ? `<span class="badge home">${esc(p.level)}</span>` : '') +
    `<span><b>${esc(p.freq)}</b></span>${p.time && p.time !== '—' ? `<span>${esc(p.time)}</span>` : ''}` + `</div>`;
}
function openPractice(id, {review = false, preview = false} = {}) {
  const p = PR[id]; if (!p) return;
  const sheet = $('sheet'), body = $('sbody');
  resetActiveDemos(body);
  pauseRestAudio(document);
  body.innerHTML = `<button type="button" class="close" data-close>Close</button><h2 class="programmatic-focus" tabindex="-1" style="font-size:28px">${esc(p.name)}</h2>${p.sk ? `<div class="sk">${esc(p.sk)}</div>` : ''}${preview ? unlockBadge() : ''}${practiceMeta(p)}<div class="xb" style="padding:8px 0 0">${practiceBanner(p)}${practiceBody(p, preview)}${review && !preview ? practiceReview(p) : ''}</div>`;
  body.scrollTop = 0;
  if (!sheet.open) sheet.showModal();
  body.querySelector('h2').focus({preventScroll:true});
}

/* ---------------- TODAY ---------------- */
let selDay = todayName();
$('wake').value = S.get('wake', '07:00');
$('prac').value = S.get('prac', '');

/* Practice swaps on Today: each practice step has a pool (PRANA.practiceSlots). A swap lasts for today only;
   "Don't suggest it again" hides a practice from Today's rotation until the person brings it back. */
const hiddenP = () => S.get('notforme', []);
const hiddenSuggestions = () => hiddenP().filter(id => Object.values(P.practiceSlots).some(pool => pool.includes(id)));
function rotatePick(list, start) {
  const hid = hiddenP();
  for (let i = 0; i < list.length; i++) { const id = list[(start + i) % list.length]; if (!hid.includes(id)) return id; }
  return list[start % list.length];
}
const PDEF = {purif: () => P.dailyPurifications[dayOfYear() % P.dailyPurifications.length], breath: () => 'slowbreath', twist: () => 'twist', wind: () => windDown()};
function slotDefault(slot) { const pool = P.practiceSlots[slot]; return rotatePick(pool, Math.max(0, pool.indexOf(PDEF[slot]()))); }
function slotPick(slot) {
  const sw = (S.get('pswap', {})[dayKey()] || {})[slot];
  return sw && PR[sw] && P.practiceSlots[slot].includes(sw) ? sw : slotDefault(slot);
}
function windDown() { return ['sit', 'bhramari', 'bhramari', 'sit', 'legsup', 'bhramari', 'sit'][logicalNow().getDay()]; }

const energy = () => S.get('energy-' + dayKey(), '');
const gentleDayActive = () => S.get('gentle-day-' + dayKey(), energy() === 'low');
const STARTER_GOALS = {
  calm: {label:'A calmer mind', description:'Ease mental clutter with short daily breaths and quiet pauses.',
    dayOne:'Make a little space for a calmer mind.', focus:'calm'},
  energy: {label:'More energy', description:'Wake up naturally with morning light and steady daily anchors.',
    dayOne:'Build steadier morning energy with three small habits.', focus:'morning'},
  meals: {label:'Help with a better diet and meal planning', description:'Nourish your body with simple, balanced Sattvic meals.',
    dayOne:'Make meal planning easier, starting with lunch.', focus:'meals'},
  digestion: {dayOne:'Build a regular mealtime, starting with lunch.', focus:'meals'},
  sleep: {dayOne:'Start with a daytime rhythm you can repeat.', focus:'calm'}
};
const RHYTHM_FOCUS = {
  morning: {label:'Slow mornings', practice:'earth', reason:'Use getting up as your cue to spend a few minutes in daylight, even when it’s cloudy.'},
  meals: {label:'Heavy after meals', practice:'walk', reason:'A light dinner gives you a simpler evening meal to plan. If you’d like to move after lunch, start with an easy stroll.'},
  calm: {label:'Wired or drained', practice:'nadi', reason:'Try a quiet pause with slow, comfortable breaths when you have room in your day.'}
};
// A practice only appears on Today when it has a suitable place in the schedule.
const PRACTICE_OFFSETS = {earth:45, walk:360, nadi:780, fullbreath:20, rest:540, sit:780,
  release:780, bhramari:780, gratitude:780, catcow:300, neti:15, agnisar:15, kapal:15, trataka:780};
const TEACHER_GUIDED = ['agnisar', 'kapal'];
const ANCHOR_TARGET = 12, MEAL_TARGET = 15;
const coreCount = done => Number(done.wake === true || done.lwake === true) +
  Number(done.breath === true || done.lbreath === true) + Number(done.l === true);
const mealCount = done => ['b','l','d'].filter(k => done[k] === true).length;
const starterPlan = () => S.get('starter-plan', {});
const rhythmSettings = () => S.get('rhythm-progress', {});
const fullPlan = (plan = starterPlan()) => plan.started == null || plan.full === true;
const simplifiedToday = () => rhythmSettings().simpleDay === dayKey();
const starterDay = plan => Math.max(1, calendarDay() - plan.started + 1);
function startStarter({goal = 'calm', budget = '3', full = false} = {}) {
  S.set('starter-plan', {goal, budget, started:calendarDay(), full});
}
function rhythmProgress() {
  const plan = starterPlan(), saved = rhythmSettings(), today = calendarDay();
  const progress = {...saved, full:fullPlan(plan), simple:simplifiedToday(),
    focus: Object.hasOwn(RHYTHM_FOCUS, saved.focus) ? saved.focus : STARTER_GOALS[plan.goal]?.focus || 'calm',
    anchors:0, meals:0, mealDays:0, practiceDays:0};
  if (plan.started == null) return progress;
  if (saved.dietSince == null) {
    for (const [key, done] of savedProgress('done-')) {
      if (!/^done-\d{4}-\d{1,2}-\d{1,2}$/.test(key) || !isRecord(done)) continue;
      const [year, month, date] = key.slice(5).split('-').map(Number);
      const day = Date.UTC(year, month - 1, date) / 864e5;
      if (day >= plan.started && day <= today) progress.anchors += coreCount(done);
    }
    if (progress.anchors >= ANCHOR_TARGET) progress.dietSince = today;
  } else progress.anchors = ANCHOR_TARGET;
  if (progress.dietSince != null) {
    progress.mealDays = Math.min(7, Math.max(0, today - progress.dietSince + 1));
    for (let offset = 0; offset < progress.mealDays; offset++) {
      progress.meals += mealCount(S.get('done-' + dateForDay(today - offset), {}));
    }
    if (saved.practiceSince == null && progress.mealDays >= 7 && progress.meals >= MEAL_TARGET) progress.practiceSince = today;
  }
  if (saved.added && saved.addedSince != null && saved.librarySince == null) {
    for (let offset = 0; offset < 7 && today - offset >= saved.addedSince; offset++) {
      const done = S.get('done-' + dateForDay(today - offset), {});
      if (coreCount(done) === 3 && done['added-' + saved.added]) progress.practiceDays++;
    }
  }
  if (progress.practiceSince != null && saved.librarySince == null && (!saved.added || progress.practiceDays >= 5)) {
    progress.librarySince = today;
  }
  if (['dietSince','practiceSince','librarySince'].some(key => progress[key] !== saved[key])) {
    S.set('rhythm-progress', {...saved, dietSince:progress.dietSince, practiceSince:progress.practiceSince, librarySince:progress.librarySince});
  }
  return progress;
}
function addedPractice(W, id) {
  if (!Object.hasOwn(PRACTICE_OFFSETS, id) || !PR[id]) return null;
  return {k:'added-' + id, m:W+PRACTICE_OFFSETS[id], kind:'prac', t:PR[id].name, pid:id};
}
function practiceLibraryReady(rhythm) {
  return rhythm.librarySince != null || (rhythm.full && !starterPlan().graduated);
}
function canSchedulePractice(id, rhythm) {
  return !!PR[id] && Object.hasOwn(PRACTICE_OFFSETS, id) &&
    (practiceLibraryReady(rhythm) || (rhythm.dietSince != null && !rhythm.added && RHYTHM_FOCUS[rhythm.focus].practice === id));
}
function practiceReview(p) {
  const teacher = TEACHER_GUIDED.includes(p.id);
  return `<form class="practice-review" data-confirm-practice="${esc(p.id)}">
    <h3>Make it part of Today</h3>
    <p>${teacher ? 'Only add this if you have learned it with a qualified teacher.' : 'Review the instructions and any cautions above before adding this practice.'}</p>
    <label><input type="checkbox" name="read" required> <span>${p.caution?.length ? 'I’ve read the instructions and cautions.' : 'I’ve read the practice instructions.'}</span></label>
    ${teacher ? '<label><input type="checkbox" name="teacher" required> <span>I’ve learned this practice with a qualified teacher.</span></label>' : ''}
    <button type="submit" class="primary">Add to Today</button>
  </form>`;
}
function buildStarter(W, plan, rhythm) {
  const setup = starterPlan();
  const quick = !rhythm.simple && setup.budget === '1';
  const stillness = !rhythm.simple && setup.budget === '5';
  const it = [
    {k:'wake',m:W,t:'Warm water',d:'Have a few sips when you get up. Let that first glass be your cue to begin.',links:['water'],scheduledPractices:['water']},
    {k:'breath',m:W+(quick ? 1 : 2),t:quick ? 'One-minute breath' : 'Three-minute breath',pid:quick ? 'onemin' : 'slowbreath',
      d:stillness ? 'After three minutes of comfortable breathing, sit quietly for two minutes.' : 'Take a quiet pause before the day gets busy. Keep each breath comfortable.'},
    {k:'l',m:W+330,t:'Lunch',meal:plan.l,d:'Plan your main meal around midday, when it fits your schedule.'}
  ];
  if (!rhythm.simple && rhythm.dietSince != null) {
    it.push({k:'b', m:W+60, t:'Breakfast', meal:plan.b}, {k:'d', m:W+690, t:'Light dinner', meal:plan.d});
    const practice = addedPractice(W, rhythm.added);
    if (practice) it.push(practice);
  }
  return it.sort((a, b) => a.m - b.m);
}
const gentleMealOptions = k => ALL.filter(m => m.slot === SLOTKEY[k] && m.min <= 10 && m.id !== 'd1');
const gentleMealSwaps = () => S.get('gentle-meal-swaps', {})[dayKey()] || {};
/* A pared-back day for low energy: the smallest helpful steps, the easiest meals. */
function buildLowDay(W, plan) {
  // Keep the planned meal if it takes 10 minutes or less; otherwise use the easiest one. The kitchari dinner
  // depends on a kitchari lunch, which is never easy enough for a low day, so it is swapped too.
  const swaps = gentleMealSwaps();
  const easy = (k, id) => {
    const options = gentleMealOptions(k);
    return [swaps[k], id, {b: 'b1', l: 'l2', d: 'd4'}[k]].find(choice => options.some(m => m.id === choice));
  };
  return [
    {k:'lwake',m:W,kind:'prac',t:'Warm water and a little daylight',d:'Drink your warm water by a bright window or outside. If it’s still dark, have your water now and catch the daylight later.',tiny:'A few sips by a window count.',links:['earth','water'],scheduledPractices:['earth','water']},
    {k:'lbreath',m:W+15,kind:'prac',t:'One minute of breathing',pid:'onemin',tiny:'Three slow breaths counts.'},
    {k:'b',m:W+60,kind:'food',t:'Breakfast (warm and easy)',meal:easy('b', plan.b),tiny:'A piece of fruit and a few nuts is fine today.'},
    {k:'l',m:W+330,kind:'food',t:'Lunch (warm and simple)',meal:easy('l', plan.l),tiny:'A few bites of something warm is enough.'},
    {k:'lwalk',m:W+360,kind:'prac',t:'A five-minute walk',d:'An easy stroll after lunch, outside if you can. Gentle movement is one of the quickest ways to shift a heavy feeling.',tiny:'Walking around the room counts.',links:['walk'],scheduledPractices:['walk']},
    {k:'d',m:W+690,kind:'food',t:'Dinner (light and early)',meal:easy('d', plan.d),tiny:'Soup or a mug of warm milk is enough on a low day.'},
    {k:'lrest',m:W+780,kind:'prac',t:'Rest with your legs up',pid:'legsup',tiny:'Lying down for a few minutes counts.'},
    {k:'refl',m:W+840,kind:'prac',t:'One thing that went OK',reflect:'low',scheduledPractices:['reflect']},
    {k:'lbed',m:W+900,kind:'prac',t:'An early night',d:'Sleep is the best reset after a low day. Lights out a little earlier if you can.',links:['sleep'],scheduledPractices:['sleep']}
  ];
}
function buildDay(rhythm = rhythmProgress()) {
  const W = toMin($('wake').value) ?? 420, Pm = toMin($('prac').value);
  const plan = planFor(todayName());
  if (gentleDayActive()) {
    const it = buildLowDay(W, plan);
    for (const x of it) x.part = x.m < W + 270 ? 'm' : x.m < W + 660 ? 'd' : 'e';
    return {it, W, Pm: null, plan};
  }
  if (!rhythm.full || rhythm.simple) return {it:buildStarter(W, plan, rhythm), W, Pm:null, plan};
  const it = [
    {k:'wake',m:W,kind:'prac',t:'Wake: tongue, teeth, warm water',d:'Scrape your tongue, brush, then slowly drink a mug of warm water.',links:['tongue','water','earth'],scheduledPractices:['tongue','water']},
    {k:'purif',m:W+15,kind:'prac',t:'Today\'s purification',pid:slotPick('purif'),slot:'purif'},
    {k:'breath',m:W+30,kind:'prac',t:'Morning breath',pid:slotPick('breath'),slot:'breath'},
    {k:'b',m:W+60,kind:'food',t:'Breakfast (light)',meal:plan.b},
    {k:'twist',m:W+315,kind:'prac',t:'Before lunch: gentle movement',pid:slotPick('twist'),slot:'twist'},
    {k:'l',m:W+330,kind:'food',t:'Lunch (biggest meal)',meal:plan.l},
    {k:'after',m:W+360,kind:'prac',t:'After lunch: sit, then walk',d:'4 minutes in thunderbolt pose, then a 10-minute easy walk.',links:['vajrasana','walk'],timer:'vajrasana',scheduledPractices:['walk']},
    {k:'s',m:W+510,kind:'food',t:'Afternoon snack or tea',meal:plan.s},
    {k:'d',m:W+690,kind:'food',t:'Dinner (light, early)',meal:plan.d,extra:'Then a short walk.'},
    {k:'wind',m:W+780,kind:'prac',t:'Wind-down',pid:slotPick('wind'),slot:'wind'},
    {k:'e',m:W+810,kind:'food',t:'Evening drink',meal:plan.e},
    {k:'refl',m:W+840,kind:'prac',t:'One-line reflection',reflect:true,scheduledPractices:['reflect']},
    {k:'bed',m:W+930,kind:'prac',t:'Lights out',d:'Screens off. At least 3 hours since dinner.',links:['sleep'],scheduledPractices:['sleep']}
  ];
  const practice = addedPractice(W, rhythm.added);
  if (practice) {
    const duplicate = it.findIndex(item => item.pid === practice.pid);
    if (duplicate >= 0) it.splice(duplicate, 1);
    it.push(practice);
  }
  if (Pm != null) {
    const pm = Pm < W - 180 ? Pm + 1440 : Pm;
    it.push({k:'p',m:pm,kind:'prac',t:'Your practice',d:'On an empty stomach, water only in the hour before. Try the awareness sit or alternate nostril breathing.',links:['sit','nadi']});
  }
  it.sort((a, b) => a.m - b.m);
  for (const x of it) x.part = x.m < W + 270 ? 'm' : x.m < W + 660 ? 'd' : 'e';
  return {it, W, Pm, plan};
}

/* A timer can start straight from Today, so any practice with cautions shows the first one beside it. */
const careLine = (id, showUntimed = false) => {
  const p = PR[id];
  return p?.caution?.length && (p.timer || showUntimed)
    ? `<div class="care"><b>Take care:</b> ${esc(p.caution[0])} <button type="button" class="mlink" data-p="${id}">All cautions</button></div>` : '';
};
function guideButton(label, action, id) {
  return `<button type="button" class="guide-button" data-${action}="${esc(id)}">
    <span>${esc(label)}</span>
    <svg class="guide-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>
  </button>`;
}

function itemBody(x, P_) {
  let h = '';
  if (x.meal) h += `${mealBtn(x.meal)}${x.meal !== basePlan(todayName())[x.k] ? ' <span class="badge">swapped</span>' : ''}<div class="d">${esc(M[x.meal].portion)}${x.extra ? '. ' + esc(x.extra) : ''}</div>`;
  else if (x.pid) {
    const p = PR[x.pid];
    h += `${pracBtn(x.pid, p.name === x.t ? 'How and why' : p.name)}${p.sk ? ` <span class="sk">${esc(p.sk)}</span>` : ''}${x.slot && x.pid !== slotDefault(x.slot) ? ' <span class="badge">swapped</span>' : ''}<div class="d">${esc(p.why.split('. ')[0].replace(/\.$/, ''))}.</div>`;
  } else if (x.d) h += `<div class="d">${esc(x.d)}</div>`;
  if (x.k === 'l') h += '<p class="small">Heavy or sleepy afterward? Eat a little less.</p>';
  const acts = [];
  const tid = x.timer || x.pid;
  if (tid) h += careLine(tid, x.k.startsWith('added-'));
  if (tid && PR[tid] && PR[tid].timer) acts.push(startBtn(tid, x.k));
  if (x.meal) acts.push(`<button type="button" class="swap" data-swap="${todayName()}|${x.k}" aria-label="Swap ${esc(x.t.toLowerCase())}">⇄ Swap meal</button>`);
  if (watch && watch.k === x.k && !gentleDayActive()) acts.push(guideButton('Watch-out', 'trap', watch.id));
  if (x.slot) acts.push(`<button type="button" class="swap" data-pswap="${x.slot}" aria-label="Swap ${esc(x.t.toLowerCase())}">⇄ Swap</button>`);
  if (acts.length) h += `<div class="acts">${acts.join('')}</div>`;
  if (x.links?.length) {
    const links = x.links.map(id => guideButton(id === 'water' ? 'Warm water on waking' : PR[id].name, 'p', id));
    h += `<div class="guidance" role="group" aria-label="How &amp; why">
      <div class="guidance-label" aria-hidden="true">How &amp; why</div>
      <div class="guidance-list">${links.join('')}</div>
    </div>`;
  }
  if (x.tiny) h += `<div class="tiny"><b>Smallest version:</b> ${esc(x.tiny)}</div>`;
  if (x.reflect) {
    const note = S.get('note-' + dayKey(), '');
    h += `<div class="d">${x.reflect === 'low' ? 'Name one thing that went OK today, however small. Getting through the day counts.' : 'Where did I feel clear and light today? Where heavy or rushed, and what came just before?'}</div>
      ${energyPulse()}
      <label for="note" class="small" style="margin-top:6px">One line about today (optional)</label>
      <textarea id="note" data-day="${dayKey()}" rows="2" placeholder="One honest line…">${esc(note)}</textarea>${pastNotes()}`;
  }
  if (x.kind === 'food' && P_ != null) {
    const gap = P_ - x.m;
    if (gap > 0 && gap < 120) h += `<span class="warn">Less than 2 hours before practice. Practice first, or have only fruit or tea.</span>`;
    if (gap <= 0 && gap > -30) h += `<span class="warn">Wait 30 minutes after practice before eating.</span>`;
  }
  return h;
}
function pastNotes() {
  const rows = [];
  for (let i = 1; i <= 14 && rows.length < 7; i++) {
    const d = logicalNow(); d.setDate(d.getDate() - i);
    const n = S.get('note-' + dayKey(d), '');
    if (n) rows.push(`<li><b>${d.toLocaleDateString(undefined, {weekday: 'short', month: 'short', day: 'numeric'})}:</b> ${esc(n)}</li>`);
  }
  return rows.length ? `<details style="margin-top:6px"><summary class="small">Past reflections</summary><ul class="small">${rows.join('')}</ul></details>` : '';
}

const PARTS = {m:['Morning','Light food, clear body'], d:['Midday','Main meal, steady energy'], e:['Evening','Light and early, then wind down']};
function todayMinute(wake) {
  const now = new Date();
  const minute = now.getHours() * 60 + now.getMinutes();
  return minute < Math.max(0, wake - 180) ? minute + 1440 : minute;
}

function featuredMeal(items, done, skip, wake) {
  const meals = items.filter(x => x.meal && ['b', 'l', 'd'].includes(x.k) && !done[x.k] && !skip[x.k]);
  const now = todayMinute(wake);
  return meals.find(x => x.m >= now - 45) || meals[meals.length - 1];
}

const mealTitle = meal => meal.shortName || meal.name;
const todayDate = new Intl.DateTimeFormat('en', {weekday:'long', month:'long', day:'numeric'});
const cookBtn = id => M[id].stepTimers ? `<button type="button" class="primary" data-cook="${id}">Start cooking</button>` : '';

function mealPhoto(meal) {
  return meal.photo ? `<img class="meal-photo" src="img/meals/${esc(meal.photo)}.webp" width="850" height="480" alt="${esc(meal.photoAlt || '')}" loading="lazy" decoding="async">` : '';
}

function featuredMealCard(item, extra = '') {
  const meal = M[item.meal];
  const meta = [`${meal.min} min total`, meal.handsOn && `about ${meal.handsOn} min hands-on`, meal.serves && `serves ${meal.serves}`].filter(Boolean).join(' · ');
  return `<article class="featured-meal${meal.photo ? ' has-photo' : ''}">
    ${mealPhoto(meal)}
    <div class="featured-meal-copy">
      <p class="featured-meal-slot">${esc(SLOTKEY[item.k])} · ${fmt(item.m)}</p>
      <h3>${esc(mealTitle(meal))}</h3>
      ${meal.summary ? `<p class="featured-meal-summary">${esc(meal.summary)}</p>` : ''}
      <p class="featured-meal-meta">${esc(meta)}</p>
      ${item.k === 'l' ? '<p class="small">Heavy or sleepy afterward? Eat a little less.</p>' : ''}
      <div class="featured-meal-actions"><button type="button" class="primary" data-open="${meal.id}">View recipe →</button><button type="button" data-gmeal-swap="${item.k}">Swap meal</button></div>
      ${extra}
    </div></article>`;
}

function progressBar(label, count, target) {
  const value = Math.min(count, target);
  return `<progress value="${value}" max="${target}" aria-label="${label}">${value} of ${target}</progress>
    <p class="small progress-count">${value} / ${target} ${label}</p>`;
}
function unlockBadge() {
  return `<span class="badge unlock-badge">Unlocks at ${ANCHOR_TARGET} check-ins</span>`;
}
function renderProgression(rhythm, plan, pickerOpen, openRecipes) {
  const focus = RHYTHM_FOCUS[rhythm.focus], practice = PR[focus.practice], added = PR[rhythm.added];
  const options = `<details class="rhythm-focus" id="rhythm-focus-picker"${pickerOpen ? ' open' : ''}><summary>Choose what you want support with</summary>
    <div class="row">${Object.entries(RHYTHM_FOCUS).map(([id, option]) =>
      `<button type="button" data-rhythm-focus="${id}" aria-pressed="${id === rhythm.focus}">${option.label}</button>`).join('')}</div></details>`;
  if (rhythm.dietSince == null) return `<section class="rhythm-milestone">
    <h4>Next up · Your Sattvic menu</h4>
    <p>Complete ${ANCHOR_TARGET} daily check-ins to unlock more meals. Each habit you check off counts once. Your progress carries forward.</p>
    ${progressBar('daily check-ins', rhythm.anchors, ANCHOR_TARGET)}
    <ul class="rhythm-locked" aria-label="Upcoming meal and practice previews">
      ${[['b', 'Breakfast'], ['d', 'Light dinner']].map(([slot, label]) => `<li>
        <details class="inline-recipe-preview" data-recipe-slot="${slot}"${openRecipes.has(slot) ? ' open' : ''}>
          <summary class="rhythm-preview">
            <span><b>${label}</b><small>${esc(mealTitle(M[plan[slot]]))}</small><span class="sr-only">Recipe preview</span></span>
            <span class="badge preview-label meal-unlock-label">
              <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" aria-hidden="true">
                <rect x="3.25" y="7" width="9.5" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>
              </svg>
              Unlocks soon
            </span>
          </summary>
          <div class="inline-recipe">
            <div class="inline-recipe-top">${unlockBadge()}<button type="button" class="mlink" data-close-recipe-preview>Close preview</button></div>
            ${recipeOverview(M[plan[slot]], true)}
          </div>
        </details>
      </li>`).join('')}
      <li><button type="button" class="rhythm-preview" data-preview-practice="${esc(practice.id)}" aria-haspopup="dialog">
        <span><b>${esc(practice.name)}</b><small>${esc(focus.reason)}</small></span><span class="badge preview-label">Preview</span>
      </button></li>
    </ul>
    ${options}
  </section>`;
  const nextPractice = added
    ? `<p><b>${esc(added.name)}</b> is on Today. <button type="button" class="mlink" data-rhythm-remove>Remove practice</button></p>`
    : `<p>${focus.reason}</p><button type="button" class="mlink" data-review-practice="${focus.practice}">Review and add ${esc(practice.name)}</button>`;
  const mealProgress = rhythm.practiceSince == null
    ? `<p>Log 15 of 21 meals (about 70%) across seven days to reach your next milestone. Missed days are part of the rhythm.</p>
      ${progressBar('meals in the last 7 days', rhythm.meals, MEAL_TARGET)}
      ${rhythm.mealDays < 7 ? `<p class="small">Meal rhythm · Day ${rhythm.mealDays} of 7</p>` : ''}`
    : `<p>Your meal milestone is complete. You can stay here or open the full daily plan.</p>`;
  const library = rhythm.librarySince != null
    ? '<a class="mlink" href="#practice">Choose one practice in Practice</a>'
    : rhythm.practiceSince != null && added
      ? `<p>Finish the three anchors and your added practice on five days within a week to open the broader practice picker.</p>
        ${progressBar('days with your anchors and practice', rhythm.practiceDays, 5)}`
      : '';
  return `<section class="rhythm-milestone is-open">
    <h4>${rhythm.practiceSince == null ? 'Your breakfast and dinner are ready' : 'Your full rhythm is ready'}</h4>
    ${mealProgress}
    ${library || nextPractice}
    ${library && added ? `<p class="small">${esc(added.name)} is on Today. <button type="button" class="mlink" data-rhythm-remove>Remove practice</button></p>` : ''}
    ${!added && !library ? options : ''}
    ${rhythm.practiceSince != null ? '<p><button type="button" class="primary" data-rhythm="graduate">Open the full daily plan</button></p>' : ''}
  </section>`;
}
function renderStarter(items, done, rhythm, plan) {
  const setup = starterPlan(), day = starterDay(setup);
  const section = $('todayStarter');
  const pickerOpen = section.querySelector('#rhythm-focus-picker')?.open;
  const openRecipes = new Set([...section.querySelectorAll('.inline-recipe-preview[open]')].map(recipe => recipe.dataset.recipeSlot));
  const hasMeals = !rhythm.simple && rhythm.dietSince != null;
  const caption = rhythm.simple ? 'Simplified for today' : hasMeals ? 'Full diet rhythm'
    : day <= 7 ? `First week · Day ${day} of 7` : 'Building your rhythm';
  const intro = day === 1 && !hasMeals && !rhythm.simple
    ? `${STARTER_GOALS[setup.goal]?.dayOne || STARTER_GOALS.calm.dayOne} Complete ${ANCHOR_TARGET} daily check-ins to unlock more meals.`
    : hasMeals ? 'Keep the three anchors, with breakfast and a light dinner when they fit.' : 'Start with whichever anchor fits today.';
  section.innerHTML = `<div class="starter-intro">
    <p class="starter-caption">${caption}</p>
    <h3 id="starter-title" class="programmatic-focus" tabindex="-1">${hasMeals ? 'Your daily anchors and meals' : 'Three small anchors'}</h3>
    <p class="starter-intro-note">${intro}</p>
    ${rhythm.simple ? '<p><button type="button" class="mlink rhythm-shortcut" data-rhythm="resume">Return to my usual rhythm</button></p>'
      : '<p><button type="button" class="mlink rhythm-shortcut" data-rhythm="full">Already have a steady rhythm? Switch to the full daily plan.</button></p>'}
  </div>
  <ul class="starter-list">${items.map(x => `<li${done[x.k] ? ' class="done"' : ''}>
    <div><time>${fmt(x.m)}</time><h4>${esc(x.t)}</h4>
    ${x.meal ? `<p>${mealBtn(x.meal)} <span class="small">· ${M[x.meal].min} min</span></p>
      ${x.k === 'l' ? `<p class="small">${esc(x.d)} Heavy or sleepy afterward? Eat a little less.</p>` : ''}
      <div class="row"><button type="button" class="mlink" data-swap="${todayName()}|${x.k}" aria-label="Swap ${x.k === 'l' ? 'lunch' : SLOTKEY[x.k].toLowerCase()}">⇄ Swap meal</button></div>`
      : x.pid ? `${x.d ? `<p>${esc(x.d)}</p>` : ''}${careLine(x.pid, x.k.startsWith('added-'))}
        <div class="row">${startBtn(x.pid, x.k)} ${pracBtn(x.pid, 'Instructions')}</div>`
      : `<p>${esc(x.d)}</p>${pracBtn(x.links[0], 'How & why')}`}
    </div><button type="button" class="tick" data-starter-tick="${x.k}" aria-label="Mark ${esc(x.t)} done" aria-pressed="${!!done[x.k]}">✓</button>
  </li>`).join('')}</ul>
  ${rhythm.simple ? '' : renderProgression(rhythm, plan, pickerOpen, openRecipes)}
  <div class="row starter-links">
    ${hasMeals ? '<a class="mlink" href="#rhythm-menu-title" data-jump-menu>This week’s menu</a>' : ''}
    ${standalone() ? '' : '<button type="button" class="mlink" data-install-help>Add Prana to your phone</button>'}
  </div>`;
}

function renderToday() {
  const prior = rhythmSettings();
  const rhythm = rhythmProgress();
  if (prior.practiceSince == null && rhythm.practiceSince != null) {
    $('rhythm-announcement').textContent = 'You reached the meal milestone. Your full daily plan is ready.';
  } else if (prior.dietSince == null && rhythm.dietSince != null) {
    $('rhythm-announcement').textContent = `You completed ${ANCHOR_TARGET} daily check-ins. Breakfast and dinner are ready.`;
  }
  const low = gentleDayActive();
  const starter = !low && (!rhythm.full || rhythm.simple);
  $('today-date').textContent = todayDate.format(logicalNow());
  $('todayHeading').hidden = low;
  $('todayGentle').hidden = !low; $('todayFull').hidden = low || starter;
  $('todayStarter').hidden = !starter;
  document.body.classList.toggle('gentle-mode', low);
  renderEnergy();
  $('starter-reflection').hidden = !starter;
  $('rhythm-menu').hidden = low || rhythm.simple || (starter && rhythm.dietSince == null);
  if (!$('rhythm-menu').hidden) renderWeek();
  if (starter) {
    $('starter-energy-pulse').innerHTML = energyPulse();
    if ($('history-note').dataset.day !== dayKey()) loadHistoryNote();
  }
  if ($('rhythm-history').open) renderRhythmHistory();
  if (low) { renderGentle(); return; }
  const {it, Pm, W, plan} = buildDay(rhythm);
  const done = S.get('done-' + dayKey(), {});
  if (starter) { renderStarter(it, done, rhythm, plan); return; }
  renderEnergyNudge();
  const pm = Pm == null ? null : (Pm < W - 180 ? Pm + 1440 : Pm);
  const cands = it.map(x => ({k: x.k, id: stepTrap(x)})).filter(c => c.id && TRAP[c.id]);
  watch = cands.length ? cands[dayOfYear() % cands.length] : null;
  const cutoff = todayMinute(W) - 45;
  const next = it.find(x => !done[x.k] && x.m >= cutoff);
  let html = '', part = '';
  for (const x of it) {
    if (x.part !== part) { if (part) html += '</ul>'; part = x.part; html += `<div class="part"><h3>${PARTS[part][0]}</h3><span>${PARTS[part][1]}</span></div><ul class="tl">`; }
    html += `<li class="${done[x.k] ? 'done' : ''}">
      <time>${fmt(x.m)}</time><div><div class="t"><span class="k ${x.kind}">${x.kind === 'food' ? 'FOOD' : 'PRACTICE'}</span>${esc(x.t)}${x === next ? ' <span class="badge limb">Up next</span>' : ''}</div>${itemBody(x, pm)}</div>
      <button type="button" class="tick" data-k="${x.k}" aria-pressed="${!!done[x.k]}" aria-label="Mark ${esc(x.t)} done">✓</button>
    </li>`;
  }
  $('tl').innerHTML = html + '</ul>';
  const note = $('day-note');
  note.hidden = !plan.note;
  note.textContent = plan.note || '';
  const status = $('day-status');
  status.hidden = !!next;
  status.textContent = next ? '' : it.some(x => !done[x.k])
    ? "Today's steps are still available above."
    : 'Day complete. Time to wind down.';
}

/* ---------------- CHECK-IN & CHAKRA PRACTICE ---------------- */
const GENTLE_DAY_LABEL = 'Low energy? Make it a gentle day';
const CHAKRA_LINK_LABEL = 'Chakra healing and alignment';
const checkInSun = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2"/></svg>';
const CHECK_INS = [
  {id:'steady', label:'Balanced', center:'solar', note:'Take a moment to notice what’s on your mind before you move into the rest of your day.'},
  {id:'restless', label:'Restless', center:'crown', note:'You can take one thing at a time. A quiet moment can give you room to notice what you need.'},
  {id:'low', label:'Low energy', center:'root', note:'Take it gently. A small step counts, and you can do the rest at your own pace.'},
  {id:'unsure', label:'Unsure', center:'crown', note:'You don’t have to name what you’re feeling yet. Take a quiet sit and check back in if you’d like.'}
];
const historyDate = new Intl.DateTimeFormat('en', {month:'short', day:'numeric'});
const PULSE_LABELS = {low:'Low / Heavy', steady:'Steady', clear:'Clear & Energized'};
function energyPulse() {
  const selected = S.get('pulse-' + dayKey(), '');
  return `<fieldset class="energy-pulse"><legend>How was your energy today?</legend>
    <div class="row">${Object.entries(PULSE_LABELS).map(([id, label]) =>
      `<button type="button" data-pulse="${id}" aria-pressed="${id === selected}">${esc(label)}</button>`).join('')}</div></fieldset>`;
}
function renderEnergyNudge() {
  const today = calendarDay();
  const first = S.get('pulse-' + dayKey(), '') ? today : today - 1;
  const showNudge = [0,1,2].every(offset => S.get('pulse-' + dateForDay(first - offset), '') === 'low');
  const panel = $('rhythm-nudge');
  panel.hidden = !showNudge;
  panel.innerHTML = showNudge ? `<aside class="card rhythm-nudge">
    <h3>Feeling heavy?</h3><p>Try the three core anchors today or swap dinner for a lighter soup.</p>
    <div class="row"><button type="button" class="mlink" data-rhythm="simple">Simplify today</button>
    <button type="button" class="mlink" data-soup-swap>Choose a soup for dinner</button></div>
  </aside>` : '';
}
function renderRhythmHistory() {
  const today = logicalNow();
  const todayNumber = calendarDay(today);
  let streak = 0, day = todayNumber;
  if (coreCount(S.get('done-' + dateForDay(day), {})) !== 3) day--;
  while (coreCount(S.get('done-' + dateForDay(day - streak), {})) === 3) streak++;
  const days = Array.from({length:30}, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() + index - 29);
    const key = dayKey(date);
    const mood = CHECK_INS.find(choice => choice.id === S.get('energy-' + key, ''));
    const pulse = PULSE_LABELS[S.get('pulse-' + key, '')];
    const note = !!S.get('note-' + key, '');
    const checked = Object.values(S.get('done-' + key, {})).filter(value => value === true).length;
    const logged = Boolean(mood || pulse || note || checked);
    return {label:historyDate.format(date), mood, pulse, note, checked, logged, current:index === 29};
  });
  const loggedDays = days.filter(entry => entry.logged).length;
  const streakText = streak === 1 ? `All three anchors done ${day === todayNumber ? 'today' : 'yesterday'}.` :
    `${streak} days in a row with all three anchors.`;
  $('rhythm-history-body').innerHTML = `<div class="rhythm-history-intro">
    <span class="rhythm-history-sun">${checkInSun}</span>
    <div><p class="rhythm-history-count">${loggedDays ? `${loggedDays} ${loggedDays === 1 ? 'day' : 'days'} logged` : 'Light up your first day'}</p>
      <p class="small">A sun marks a check-in, a completed step, or a reflection saved on this device.</p>
      ${streak ? `<p class="rhythm-history-streak">${streakText}</p>` : ''}
    </div></div>
    <ul class="rhythm-days" role="list" aria-label="Daily activity">${days.map(({label, mood, pulse, note, checked, logged, current}) => `
      <li data-mood="${mood?.id || 'none'}"${logged ? ' class="rhythm-day-logged"' : ''}${current ? ' aria-current="date"' : ''}>
      <div class="rhythm-day-heading"><span class="rhythm-day-date">${label}</span>${logged ? checkInSun : ''}</div>
      ${current ? '<span class="rhythm-day-today">Today</span>' : ''}
      ${mood ? `<b>${mood.id === 'low' ? mood.label : `Feeling ${mood.label.toLowerCase()}`}</b>` : ''}
      ${checked ? `<span class="rhythm-day-steps"><span aria-hidden="true">${checked} ✓</span><span class="sr-only">${checked} ${checked === 1 ? 'step' : 'steps'} completed</span></span>` : ''}
      ${pulse ? `<span class="rhythm-note">Energy · ${esc(pulse)}</span>` : ''}
      ${note ? '<span class="rhythm-note">Reflection</span>' : ''}
      ${logged ? '' : '<span class="sr-only">No activity logged</span>'}</li>`).join('')}</ul>`;
}
function loadHistoryNote() {
  const note = $('history-note');
  note.dataset.day = dayKey();
  note.value = S.get('note-' + note.dataset.day, '');
}
$('rhythm-history').addEventListener('toggle', e => {
  if (!e.target.open) return;
  renderRhythmHistory();
});
$('history-note').addEventListener('input', e => {
  S.set('note-' + e.target.dataset.day, e.target.value.trim());
  renderRhythmHistory();
});
const chakraById = Object.fromEntries(P.chakras.map(center => [center.id, center]));
const chakraDialog = $('chakra-dialog');
const chakraBody = $('chakra-dialog-body');
let editCheckInDay = '', afterSitDay = '', nextChakraLight = '', focusPostSit = false;
let nextChakraCelebrationDay = '';
const afterSit = () => afterSitDay === dayKey();
const pranaName = () => S.get('name', '').trim().slice(0, 40);

function renderEnergy() {
  const day = dayKey();
  const value = energy();
  const mood = CHECK_INS.find(choice => choice.id === value);
  const recheck = afterSit();
  const picking = recheck || editCheckInDay === day || (!mood && value !== 'skipped');
  const name = pranaName(), hour = new Date().getHours();
  const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  $('today-greeting').textContent = name ? `Good ${greeting}, ${name}.` : '';
  $('today-greeting').hidden = !name;
  const center = mood && chakraById[mood.center];
  const title = recheck ? 'How do you feel after your sit?' : picking ? 'How are you feeling today?' : 'Your check-in';
  const gentleAction = !gentleDayActive()
    ? `<div class="check-in-gentle"><button type="button" class="mlink" data-gentle-day="on" aria-describedby="gentle-day-hint">${GENTLE_DAY_LABEL}</button>
      <p class="small" id="gentle-day-hint">Simpler meals and a shorter breath practice.</p></div>` : '';
  const content = `<div class="check-in-top">
    <h3 class="eh programmatic-focus" id="check-in-title" tabindex="-1">${title}</h3>
    <button type="button" class="mlink" data-prana-name>${name ? 'Edit name' : 'Add a name'}</button>
    </div>
    ${gentleAction}
    ${picking ? `<div class="check-in-choices">
      ${CHECK_INS.map(choice => `<button type="button" data-energy="${choice.id}">${checkInSun}<span>${choice.label}</span></button>`).join('')}
      </div>`
    : mood ? `<p class="check-in-mood">${S.get('after-sit-' + day, false) ? 'After your sit · ' : ''}${mood.label}</p>
      <p>${mood.note}</p>
      <button type="button" class="primary" data-chakra-open="${center.id}"${center.id === 'crown' ? ' data-chakra-sit' : ''}>${center.id === 'crown' ? 'Try a quiet sit' : center.practice}</button>` : ''}
    <div class="check-in-links">
      ${picking
        ? `<button type="button" class="mlink" data-check-in-skip>${mood ? 'Keep my earlier check-in' : 'Skip for now'}</button>`
        : `<button type="button" class="mlink" data-check-in-edit>${mood ? 'Change check-in' : 'Check in'}</button>`}
    </div>`;
  const card = $('energy');
  if (card.checkInContent !== content) {
    card.innerHTML = content;
    card.checkInContent = content;
  }
}

function finishCheckIn(value) {
  const day = dayKey();
  if (value) {
    // A saved low check-in from an older release can still imply Gentle Day.
    const gentle = gentleDayActive();
    if (gentle !== (value === 'low')) S.set('gentle-day-' + day, gentle);
    S.set('energy-' + day, value);
    S.set('after-sit-' + day, afterSit());
  } else if (!energy()) S.set('energy-' + day, 'skipped');
  editCheckInDay = afterSitDay = '';
  renderToday();
  $('check-in-title').focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function setGentleDay(active) {
  S.set('gentle-day-' + dayKey(), active);
  renderToday();
  const title = active ? $('gentle-day-title') : null;
  if (title) {
    title.focus({preventScroll: true});
    title.parentElement.scrollIntoView({block:'start', behavior:'instant'});
    return;
  }
  $('check-in-title').focus({preventScroll: true});
  window.scrollTo(0, 0);
}

function chakraDone() {
  const saved = S.get('chakra-progress', {});
  return saved.day === dayKey() && Array.isArray(saved.done) ? saved.done : [];
}

function renderChakras(highlight = '', celebrate = false) {
  const done = chakraDone();
  const total = P.chakras.filter(center => done.includes(center.id)).length;
  const aligned = total === P.chakras.length;
  const map = $('chakra-map');
  map.dataset.day = dayKey();
  map.innerHTML = `<figure class="chakra-figure${aligned ? ' chakra-figure-aligned' : ''} programmatic-focus" tabindex="-1">
    <figcaption>
      <span><strong>${total} of ${P.chakras.length}</strong> lit today</span>
      <span>${aligned ? 'Daily alignment complete' : highlight ? `${chakraById[highlight].name} lit up` : 'Tap a center to explore'}</span>
    </figcaption>
    <div class="chakra-art${aligned ? ' chakra-aligned' : ''}${aligned && celebrate ? ' chakra-celebrating' : ''}">
      <img src="img/chakra-figure.webp" alt="" width="768" height="1152">
      ${aligned ? '<span class="chakra-aura" aria-hidden="true"></span>' : ''}
      ${aligned && celebrate ? '<span class="chakra-energy-pulse" aria-hidden="true"></span>' : ''}
      ${P.chakras.map(({id, name, color, position}, index) => `<button type="button"
        class="chakra-marker${done.includes(id) ? ' lit' : ''}${id === highlight && !celebrate ? ' new-light' : ''}"
        data-chakra-open="${id}" aria-label="${name}, ${done.includes(id) ? 'lit' : 'explore'}"
        style="--center:${color};--position:${position}%;--sequence:${index}"><span class="chakra-halo" aria-hidden="true"></span>
        <span class="chakra-ring" aria-hidden="true"></span><span class="chakra-core" aria-hidden="true"></span></button>`).join('')}
    </div></figure>
    ${afterSit() ? '<button type="button" class="primary chakra-post-sit" data-post-sit>Check in after your sit</button>' : ''}
    <section class="chakra-practices" aria-labelledby="chakra-list-title">
      <h3 id="chakra-list-title">Explore the centers</h3>
      <p class="small">Each light marks a practice you completed today.</p>
      <div class="chakra-list">${P.chakras.map(({id, name, theme, color}) => `<button type="button"
        data-chakra-open="${id}" style="--center:${color}"><span class="chakra-dot${done.includes(id) ? ' lit' : ''}" aria-hidden="true"></span>
        <span><strong>${name}</strong><small>${theme}</small></span>
        <span class="chakra-state${done.includes(id) ? ' lit' : ''}">${done.includes(id) ? 'Lit' : 'Explore'}</span></button>`).join('')}</div>
    </section>`;
}

function openChakra(id, sit) {
  const center = chakraById[id];
  const done = chakraDone().includes(id);
  chakraBody.innerHTML = `<div class="chakra-detail-top">
    <p><span class="chakra-dot${done ? ' lit' : ''}" style="--center:${center.color}" aria-hidden="true"></span>${center.name} · ${center.theme}</p>
    <button type="button" data-close>Close</button></div>
    <p class="chakra-description">${center.description}</p>
    <h2 id="chakra-dialog-title">${center.practice}</h2>
    <p>${center.cue}</p>
    ${center.reflection ? `<p class="small">${esc(center.reflection)}</p>` : ''}
    <button type="button" class="primary chakra-detail-action" data-chakra-complete="${id}"${sit ? ' data-chakra-sit' : ''}>
      ${sit ? 'I finished my sit' : done ? 'Undo completion' : 'Mark done'}</button>`;
  chakraDialog.showModal();
  chakraBody.scrollTop = 0;
}

function postSitCheckIn() {
  focusPostSit = true;
  if (location.hash === '#today' || !location.hash) show('today');
  else location.hash = 'today';
}

function completeChakra(id, sit) {
  const day = dayKey();
  const done = chakraDone(), alreadyLit = done.includes(id);
  if (sit) afterSitDay = day;
  chakraDialog.close();
  if (alreadyLit && sit) { postSitCheckIn(); return; }
  const saved = S.get('chakra-progress', {});
  const updated = alreadyLit ? done.filter(key => key !== id) : [...done, id];
  const celebrated = saved.day === day &&
    (saved.celebrated === true || P.chakras.every(center => done.includes(center.id)));
  const celebrate = !celebrated && P.chakras.every(center => updated.includes(center.id));
  S.set('chakra-progress', {day, done:updated, celebrated:celebrated || celebrate});
  if (alreadyLit) {
    if (!$('v-chakra').hidden) {
      const origin = document.activeElement.closest('.chakra-marker') ? '.chakra-marker' : '.chakra-list button';
      renderChakras();
      $('chakra-map').querySelector(`${origin}[data-chakra-open="${id}"]`)?.focus({preventScroll: true});
    }
    $('chakra-status').textContent = `${chakraById[id].name} completion cleared.`;
    return;
  }
  nextChakraLight = id;
  nextChakraCelebrationDay = celebrate ? day : '';
  if (location.hash === '#chakra') show('chakra');
  else location.hash = 'chakra';
}

function nameField(id) {
  return `<label for="${id}">First name or nickname (optional)
    <input id="${id}" name="prana-name" autocomplete="given-name" maxlength="40" value="${esc(pranaName())}">
    <span class="small">Saved on this device.</span></label>`;
}

function editPranaName() {
  chakraBody.innerHTML = `<h2 id="chakra-dialog-title">What should we call you?</h2>
    <form id="prana-name-form">${nameField('edit-prana-name')}
    <div class="row check-in-actions"><button type="submit" class="primary">Save name</button>
    <button type="button" data-close>Cancel</button></div></form>`;
  chakraDialog.showModal();
}

$('energy').addEventListener('click', e => {
  if (e.target.closest('[data-gentle-day="on"]')) { setGentleDay(true); return; }
  const choice = e.target.closest('[data-energy]');
  if (choice) finishCheckIn(choice.dataset.energy);
  if (e.target.closest('[data-check-in-skip]')) finishCheckIn();
  if (e.target.closest('[data-check-in-edit]')) {
    editCheckInDay = dayKey();
    renderEnergy();
    $('check-in-title').focus({preventScroll: true});
  }
  if (e.target.closest('[data-prana-name]')) editPranaName();
});
document.addEventListener('click', e => {
  const open = e.target.closest('[data-chakra-open]');
  if (open) openChakra(open.dataset.chakraOpen, open.hasAttribute('data-chakra-sit'));
  const complete = e.target.closest('[data-chakra-complete]');
  if (complete) completeChakra(complete.dataset.chakraComplete, complete.hasAttribute('data-chakra-sit'));
  if (e.target.closest('[data-post-sit]')) postSitCheckIn();
});
chakraDialog.addEventListener('submit', e => {
  if (e.target.id !== 'prana-name-form') return;
  e.preventDefault();
  S.set('name', $('edit-prana-name').value.trim().slice(0, 40));
  chakraDialog.close();
  renderEnergy();
  $('energy').querySelector('[data-prana-name]').focus({preventScroll: true});
});

/* The gentle day: its own page, one small step at a time. */
function renderGentle() {
  const {it, W} = buildDay();
  const done = S.get('done-' + dayKey(), {}), skip = S.get('gskip-' + dayKey(), {});
  const n = it.filter(x => done[x.k]).length;
  const next = it.find(x => !done[x.k] && !skip[x.k]);
  const meal = featuredMeal(it, done, skip, W);
  const what = x => x.meal ? `${esc(M[x.meal].name)}` : x.pid ? esc(PR[x.pid].name) : '';
  const desc = x => x.meal ? esc(M[x.meal].portion) : x.pid ? esc(PR[x.pid].why.split('. ')[0].replace(/\.$/, '')) + '.' : esc(x.d || '');
  const howBtn = x => {
    if (x.meal) return guideButton('Recipe', 'open', x.meal);
    const id = x.pid || x.links?.[0];
    return id ? guideButton('How & why', 'p', id) : '';
  };
  const timerBtn = x => { const t = x.pid || x.timer; return t && PR[t] && PR[t].timer ? startBtn(t, x.k) : ''; };
  const sun = `<svg viewBox="0 0 120 70" aria-hidden="true"><circle cx="60" cy="62" r="30" fill="#f6c766"/><circle cx="60" cy="62" r="22" fill="#fbe0a2"/><g stroke="#f0b43a" stroke-width="3" stroke-linecap="round"><path d="M60 18v-10M30 30l-7-7M90 30l7-7M18 56H8M102 56h10"/></g><path d="M0 62h120" stroke="#c9b48a" stroke-width="2"/></svg>`;
  let h = `<div class="ghero">${sun}<h2 id="gentle-day-title" class="programmatic-focus" tabindex="-1">A gentle day</h2>
    <p>Low days happen to everyone. Today, the practice is simply to be kind to yourself. Here are a few small steps. Do any of them, because each one counts, and skip the rest without guilt.</p>
    <p class="gready"><b>You don't have to feel ready.</b> Motivation usually comes after you start, not before. Begin with the smallest step below.</p></div>
    <div class="gprog"><span class="gdots">${it.map(x => `<i class="${done[x.k] ? 'on' : skip[x.k] ? 'sk' : ''}"></i>`).join('')}</span>
    <span>${n ? `${n} of ${it.length} done. That counts.` : 'Nothing done yet, and that\'s OK. Start with the smallest thing.'}</span></div>`;
  if (next && next !== meal) {
    h += `<div class="gnow"><small>Your next small step · around ${fmt(next.m)}</small>
      <h3>${esc(next.t)}</h3>${figureHTML(next.pid || next.links?.[0])}${what(next) ? `<p class="gwhat">${what(next)}</p>` : ''}<p>${desc(next)}</p>${careLine(next.pid || next.timer)}
      ${next.tiny ? `<p class="gtiny"><b>Even smaller:</b> ${esc(next.tiny)}</p>` : ''}
    ${next.reflect ? `${energyPulse()}<label for="note" class="small">One thing that went OK today (stays on this phone)</label><textarea id="note" data-day="${dayKey()}" rows="2" placeholder="However small…">${esc(S.get('note-' + dayKey(), ''))}</textarea>` : ''}
      <div class="row" style="margin-top:12px"><button type="button" class="primary" data-gdone="${next.k}">✓ Done</button>${timerBtn(next)}${howBtn(next)}<button type="button" class="mlink" data-gskip="${next.k}">Not today</button></div></div>`;
  } else if (!next) {
    h += `<div class="gnow"><small>That's everything for today</small><h3>${n ? 'Well done. Rest now.' : 'Rest now. Tomorrow is a new day.'}</h3><p>Taking care of yourself on a low day is real practice.</p></div>`;
  }
  if (meal) h += featuredMealCard(meal, meal === next ? `
    ${next.tiny ? `<p class="gtiny"><b>Even smaller:</b> ${esc(next.tiny)}</p>` : ''}
    <div class="row"><button type="button" data-gdone="${next.k}">Done</button><button type="button" class="mlink" data-gskip="${next.k}">Not today</button></div>` : '');
  h += `<h3 class="glist-h">Your gentle day</h3><ol class="glist">${it.map(x => `<li class="${done[x.k] ? 'done' : skip[x.k] ? 'skipped' : ''}">
      <button type="button" class="tick" data-gtoggle="${x.k}" aria-pressed="${!!done[x.k]}" aria-label="Mark ${esc(x.t)} done">✓</button>
      <div><b>${esc(x.t)}</b> <span class="small">${fmt(x.m)}</span>${what(x) ? `<div>${x.meal ? mealBtn(x.meal) : pracBtn(x.pid)}</div>` : ''}${x.tiny ? `<div class="gtiny">${esc(x.tiny)}</div>` : ''}<div class="acts">${x.meal ? '' : howBtn(x)}${timerBtn(x)}${skip[x.k] && !done[x.k] ? `<button type="button" class="mlink" data-gunskip="${x.k}">Bring it back</button>` : ''}</div></div></li>`).join('')}</ol>
    <p style="margin-top:20px"><button type="button" data-gentle-day="off">Return to my usual plan</button></p>`;
  $('todayGentle').innerHTML = h;
}
$('todayGentle').addEventListener('click', e => {
  const t = e.target;
  const d = t.closest('[data-gdone]'); if (d) { markDone(d.dataset.gdone, true); renderToday(); celebrate('gentle'); window.scrollTo({top: 0, behavior: 'smooth'}); return; }
  const g = t.closest('[data-gtoggle]'); if (g) { markDone(g.dataset.gtoggle); renderToday(); if (S.get('done-' + dayKey(), {})[g.dataset.gtoggle]) celebrate('gentle'); return; }
  const sk = t.closest('[data-gskip]') || t.closest('[data-gunskip]');
  if (sk) { const key = 'gskip-' + dayKey(), m = S.get(key, {}), k = sk.dataset.gskip || sk.dataset.gunskip; if (sk.dataset.gskip) m[k] = true; else delete m[k]; S.set(key, m); renderToday(); return; }
  if (t.closest('[data-gentle-day="off"]')) setGentleDay(false);
});
$('todayGentle').addEventListener('input', e => {
  if (e.target.id !== 'note') return;
  saveDailyNote(e.target);
});
function renderWeek() {
  $('week').innerHTML = P.days.map(d => `<button type="button" data-day="${d}" aria-pressed="${d === selDay}">${d}</button>`).join('');
  const p = planFor(selDay), base = basePlan(selDay);
  const swapped = Object.keys(S.get('swaps', {})[selDay] || {}).length;
  $('menu').innerHTML = [['Breakfast', 'b'], ['Lunch', 'l'], ['Snack', 's'], ['Dinner', 'd'], ['Evening', 'e']].map(([l, k]) => `<div><span>${l}</span><span class="mrow">${mealBtn(p[k])}${p[k] !== base[k] ? ' <span class="badge">swapped</span>' : ''}<button type="button" class="swap" data-swap="${selDay}|${k}" aria-label="Swap ${l.toLowerCase()} on ${selDay}">Swap</button></span></div>`).join('') +
    (selDay === 'Mon' ? `<label class="monday-light"><input type="checkbox" data-monday-light${S.get('monday-light', false) ? ' checked' : ''}>
      <span>Use the Monday light menu <small>Optional. Your usual meals fit here too.</small></span></label>` : '') +
    (base.note ? `<p class="small">${esc(base.note)}</p>` : '') +
    `<p class="small">Following: <b>${esc(STYLES.find(x => x[0] === style)[1])}</b> · <button type="button" class="mlink" data-gostyle>change</button>${swapped ? ` · <button type="button" class="mlink" data-resetday="${selDay}">undo ${selDay}'s swaps</button>` : ''}</p>`;
}
function openSwap(day, k, soupsOnly = false) {
  const slotName = SLOTKEY[k], cur = planFor(day)[k], base = basePlan(day)[k];
  const opt = m => `<button type="button" class="pick${m.id === cur ? ' on' : ''}" data-pick="${day}|${k}|${m.id}"><b>${esc(m.name)}</b>${m.summary ? `<span>${esc(m.summary)}</span>` : ''}<span>${m.min} min${m.serves ? ` · serves ${m.serves}` : ''}${m.id === base ? ' · the plan\'s pick' : ''}</span></button>`;
  const group = (st, title) => {
    const list = ALL.filter(m => m.slot === slotName && m.style === st && (!soupsOnly || /\b(soup|broth)\b/i.test(m.name)));
    return list.length ? `<h4>${title}</h4><div class="picks">${list.map(opt).join('')}</div>` : '';
  };
  const order = style === 'home' ? [['home', 'Home cooking'], ['quick', 'Quick and simple']] : [['quick', 'Quick and simple'], ['home', 'Home cooking']];
  $('sbody').innerHTML = `<button type="button" class="close" data-close>Close</button><h2 style="font-size:26px">${soupsOnly ? 'Choose a soup for dinner' : esc(day) + ' ' + (k === 'e' ? 'evening' : slotName.toLowerCase())}</h2><p class="small">Today and the week follow your choice.</p>${order.map(o => group(...o)).join('')}`;
  $('sheet').showModal();
}
document.addEventListener('click', e => { const sw = e.target.closest('[data-swap]'); if (sw) { const [d, k] = sw.dataset.swap.split('|'); openSwap(d, k); } });
function openGentleMealSwap(k) {
  const item = buildDay().it.find(x => x.k === k && x.meal);
  if (!item) return;
  const choices = gentleMealOptions(k);
  $('sbody').innerHTML = `<button type="button" class="close" data-close>Close</button>
    <h2>Swap ${esc(SLOTKEY[k].toLowerCase())}</h2><p class="small">This choice is for your gentle day today.</p>
    <div class="picks">${choices.map(m => `<button type="button" class="pick${m.id === item.meal ? ' on' : ''}" data-gmeal-pick="${k}|${m.id}"><b>${esc(m.name)}</b><span>${m.min} min</span></button>`).join('')}</div>`;
  $('sheet').showModal();
  $('sbody').scrollTop = 0;
}
$('sheet').addEventListener('click', e => {
  const pick = e.target.closest('[data-gmeal-pick]');
  if (!pick) return;
  const [k, id] = pick.dataset.gmealPick.split('|');
  if (!gentleMealOptions(k).some(m => m.id === id)) return;
  S.set('gentle-meal-swaps', {[dayKey()]: {...gentleMealSwaps(), [k]: id}});
  $('sheet').close();
  renderToday();
  document.querySelector(`[data-gmeal-swap="${k}"]`)?.focus();
});
function openPSwap(slot) {
  const x = buildDay().it.find(i => i.slot === slot); if (!x) return;
  const def = slotDefault(slot), hid = hiddenP(), pool = P.practiceSlots[slot].filter(id => PR[id]);
  const shown = pool.filter(id => !hid.includes(id)), gone = pool.filter(id => hid.includes(id)), cur = PR[x.pid];
  const opt = id => { const p = PR[id]; return `<button type="button" class="pick${id === x.pid ? ' on' : ''}" data-ppick="${slot}|${id}"><b>${esc(p.name)}</b><span>${[p.time, p.when].filter(v => v && v !== '—').map(esc).join(' · ')}${id === def ? ' · today\'s usual pick' : ''}</span></button>`; };
  $('sbody').innerHTML = `<button type="button" class="close" data-close>Close</button><h2 style="font-size:26px">${esc(x.t)}</h2><p class="small">Pick any practice for today. Tomorrow goes back to the usual rotation.</p>` +
    (shown.length > 1 && !hid.includes(x.pid) ? `<p class="small">Can't do ${esc(cur.name.toLowerCase())}, or it doesn't suit you? <button type="button" class="mlink" data-hide="${x.pid}">Don't suggest it again</button></p>` : '') +
    `<div class="picks">${[...shown.filter(id => id === x.pid), ...shown.filter(id => id !== x.pid)].map(opt).join('')}</div>` +
    (gone.length ? `<p class="small">Not suggested: ${gone.map(id => `<button type="button" class="mlink" data-unhide="${id}">${esc(PR[id].name)}, suggest again</button>`).join(' · ')}</p>` : '');
  $('sheet').showModal(); $('sbody').scrollTop = 0;
}
function setPSwaps(day) { S.set('pswap', Object.keys(day).length ? {[dayKey()]: day} : {}); }
document.addEventListener('click', e => {
  const t = e.target;
  const ps = t.closest('[data-pswap]'); if (ps) { openPSwap(ps.dataset.pswap); return; }
  const pp = t.closest('[data-ppick]');
  if (pp) { const [slot, id] = pp.dataset.ppick.split('|'), day = S.get('pswap', {})[dayKey()] || {}; if (id === slotDefault(slot)) delete day[slot]; else day[slot] = id; setPSwaps(day); $('sheet').close(); renderToday(); return; }
  const hd = t.closest('[data-hide]');
  if (hd) {
    const id = hd.dataset.hide, day = S.get('pswap', {})[dayKey()] || {};
    S.set('notforme', [...new Set([...hiddenP(), id])]);
    for (const s in day) if (day[s] === id) delete day[s];
    setPSwaps(day); if ($('sheet').open) $('sheet').close(); renderToday(); renderPractice(); return;
  }
  const uh = t.closest('[data-unhide]');
  if (uh) { S.set('notforme', hiddenP().filter(id => id !== uh.dataset.unhide)); if ($('sheet').open) $('sheet').close(); renderToday(); renderPractice(); }
});
$('menu').addEventListener('click', e => {
  const r = e.target.closest('[data-resetday]'); if (r) { const all = S.get('swaps', {}); delete all[r.dataset.resetday]; S.set('swaps', all); renderToday(); renderShop(); return; }
  if (e.target.closest('[data-gostyle]')) { location.hash = 'meals'; }
});
$('sheet').addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (!b) return;
  const [d, k, id] = b.dataset.pick.split('|');
  const all = S.get('swaps', {}); all[d] = all[d] || {};
  if (id === basePlan(d)[k]) delete all[d][k]; else all[d][k] = id;
  if (!Object.keys(all[d]).length) delete all[d];
  S.set('swaps', all); $('sheet').close(); renderToday(); renderShop();
});
/* ---------------- ENCOURAGEMENT ---------------- */
let cheerT;
function tagFor(x) {
  if (gentleDayActive()) return 'gentle';
  if (!x) return 'general';
  if (x.meal || x.kind === 'food') return 'food';
  const p = PR[x.pid || x.timer || (x.links && x.links[0])];
  if (x.k === 'purif' || x.k === 'wake' || (p && ['body', 'digest', 'home'].includes(p.cat))) return 'purify';
  return 'practice';
}
function celebrate(tag) {
  if ($('v-today').hidden) return;
  const pool = P.quotes.map((q, i) => [q, i]).filter(([q]) => q.tags.includes(tag));
  if (!pool.length) return;
  let seen = S.get('quotes-seen', []);
  let fresh = pool.filter(([, i]) => !seen.includes(i));
  if (!fresh.length) { seen = seen.filter(i => !pool.some(([, j]) => j === i)); fresh = pool; }
  const [q, i] = fresh[Math.floor(Math.random() * fresh.length)];
  S.set('quotes-seen', [...seen, i].slice(-60));
  const heads = P.cheers[tag === 'gentle' ? 'gentle' : 'normal'];
  $('cheerh').textContent = '✓ ' + heads[Math.floor(Math.random() * heads.length)];
  $('cheerq').textContent = '“' + q.q + '”';
  $('cheerby').textContent = q.by === 'Prana' ? '' : '— ' + q.by;
  const c = $('cheer'); c.hidden = false; c.classList.remove('in'); void c.offsetWidth; c.classList.add('in');
  clearTimeout(cheerT); cheerT = setTimeout(hideCheer, 3500);
}
function hideCheer(immediately = false) {
  clearTimeout(cheerT);
  const toast = $('cheer');
  toast.classList.remove('in');
  if (immediately) toast.hidden = true;
  else cheerT = setTimeout(() => { toast.hidden = true; }, 300);
}
$('cheerx').addEventListener('click', () => hideCheer());
$('cheer').addEventListener('click', e => { if (e.target.id !== 'cheerx') hideCheer(); });
const itemByKey = k => buildDay().it.find(x => x.k === k);
function markDone(k, val, day = dayKey()) {
  const key = 'done-' + day, dn = S.get(key, {});
  dn[k] = val === undefined ? !dn[k] : val; S.set(key, dn);
  return dn[k];
}
$('tl').addEventListener('click', e => {
  const b = e.target.closest('.tick');
  if (!b) return;
  const done = markDone(b.dataset.k);
  renderToday();
  if (done) celebrate(tagFor(itemByKey(b.dataset.k)));
});
$('v-today').addEventListener('click', e => {
  const closePreview = e.target.closest('[data-close-recipe-preview]');
  if (closePreview) {
    const recipe = closePreview.closest('.inline-recipe-preview');
    recipe.open = false;
    recipe.querySelector('summary').focus();
    return;
  }
  const tick = e.target.closest('[data-starter-tick]');
  if (tick) {
    const key = tick.dataset.starterTick;
    const done = markDone(key);
    renderToday();
    $('todayStarter').querySelector(`[data-starter-tick="${key}"]`)?.focus({preventScroll:true});
    if (done) celebrate(tagFor(itemByKey(key)));
    return;
  }
  const focus = e.target.closest('[data-rhythm-focus]');
  if (focus && Object.hasOwn(RHYTHM_FOCUS, focus.dataset.rhythmFocus)) {
    S.set('rhythm-progress', {...rhythmSettings(), focus:focus.dataset.rhythmFocus});
    renderToday();
    $('todayStarter').querySelector(`[data-rhythm-focus="${focus.dataset.rhythmFocus}"]`)?.focus({preventScroll:true});
    return;
  }
  if (e.target.closest('[data-jump-menu]')) {
    e.preventDefault();
    $('rhythm-menu-title').scrollIntoView();
    $('rhythm-menu-title').focus({preventScroll:true});
    return;
  }
  if (e.target.closest('[data-soup-swap]')) { openSwap(todayName(), 'd', true); return; }
  const pulse = e.target.closest('[data-pulse]');
  if (pulse && Object.hasOwn(PULSE_LABELS, pulse.dataset.pulse)) {
    const id = pulse.dataset.pulse;
    S.set('pulse-' + dayKey(), S.get('pulse-' + dayKey(), '') === id ? '' : id);
    renderToday();
    [...$('v-today').querySelectorAll(`[data-pulse="${id}"]`)].find(button => button.getClientRects().length)?.focus({preventScroll:true});
    return;
  }
  const action = e.target.closest('[data-rhythm]')?.dataset.rhythm;
  if (action) {
    if (action === 'simple' || action === 'resume') {
      S.set('rhythm-progress', {...rhythmSettings(), simpleDay:action === 'simple' ? dayKey() : undefined});
    } else if (action === 'full' || action === 'graduate') {
      S.set('starter-plan', {...starterPlan(), full:true, graduated:action === 'graduate'});
    } else return;
    renderToday();
    ($('todayStarter').hidden ? $('v-today') : $('starter-title')).focus({preventScroll:true});
    window.scrollTo(0, 0);
  }
});
function saveDailyNote(field) {
  S.set('note-' + field.dataset.day, field.value.trim());
}
$('tl').addEventListener('input', e => {
  if (e.target.id !== 'note') return;
  saveDailyNote(e.target);
});
$('week').addEventListener('click', e => { const b = e.target.closest('[data-day]'); if (!b) return; selDay = b.dataset.day; renderWeek(); });
$('menu').addEventListener('change', e => {
  if (!e.target.matches('[data-monday-light]')) return;
  S.set('monday-light', e.target.checked);
  renderToday();
  renderShop();
  $('menu').querySelector('[data-monday-light]')?.focus({preventScroll:true});
});
$('wake').addEventListener('change', () => { S.set('wake', $('wake').value); renderToday(); });
$('prac').addEventListener('change', () => { S.set('prac', $('prac').value); syncPrac(); renderToday(); });
const syncPrac = () => { $('noprac').hidden = !$('prac').value; };
$('noprac').addEventListener('click', () => { $('prac').value = ''; S.set('prac', ''); syncPrac(); renderToday(); });
$('prac').addEventListener('input', syncPrac);
syncPrac();
$('howtip').hidden = S.get('tip-how', false);
$('howtipok').addEventListener('click', () => { S.set('tip-how', true); $('howtip').hidden = true; });

/* ---------------- MEALS ---------------- */
const SLOTS = ['All', 'Breakfast', 'Lunch', 'Dinner', 'Snack & evening'];
const DIETS = [['gf', 'Gluten-free'], ['vg', 'Vegan-friendly']];
let slot = 'All', diet = S.get('diet', []);
const mealList = (items, tag) => `<${tag}>${items.map(item => `<li>${esc(item)}</li>`).join('')}</${tag}>`;
const mealCaution = meal => meal.caution ? `<div class="caution"><b>Take care</b>${mealList(meal.caution, 'ul')}</div>` : '';
const mealNotes = meal => `<p class="tip"><b>Why:</b> ${esc(meal.why)}</p>${trapBox(P.trapLinks?.slot[meal.slot])}${meal.serves > 1 ? '<p class="small">Cooking for one? Halve it, or refrigerate the rest and eat it within a day or two.</p>' : ''}`;

function ingredientPhoto(ingredient) {
  return ingredient?.photo ? `<img class="ingredient-photo" src="img/ingredients/${esc(ingredient.photo)}.webp" width="400" height="300" alt="${esc(ingredient.alt)}" loading="lazy" decoding="async">` : '';
}

function ingredientNotes(meal) {
  const ingredients = meal.items.join('\n');
  const notes = Object.values(P.ingredientNotes || {}).filter(({match}) => match.test(ingredients));
  if (!notes.length) return '';
  return `<details class="recipe-directions ingredient-notes">
    <summary>Get to know the ingredients</summary>
    <dl>${notes.map(ingredient => `<dt>${esc(ingredient.name)}</dt><dd>${esc(ingredient.note)}${ingredientPhoto(ingredient)}</dd>`).join('')}</dl>
  </details>`;
}

function mealCard(m) {
  return `<details class="x" id="m-${m.id}"><summary><h3>${esc(m.name)}</h3>${m.summary ? `<p class="meal-description">${esc(m.summary)}</p>` : ''}<div class="meta"><span class="badge ${m.style === 'home' ? 'home' : 'limb'}">${m.style === 'home' ? 'Home cooking' : 'Quick'}</span><span>${esc(m.slot)}</span><span><b>${m.min} min</b></span>${m.serves ? `<span>Serves <b>${m.serves}</b></span>` : ''}<span>Dishes: <b>${esc(m.dishes)}</b></span>${(m.diet || []).map(d => `<span class="badge">${d === 'gf' ? 'GF' : 'Vegan-friendly'}</span>`).join('')}</div><div class="por"><b>Portion:</b> ${esc(m.portion)}</div></summary><div class="xb">${mealPhoto(m)}<h4>Buy</h4>${mealList(m.items, 'ul')}${mealCaution(m)}${ingredientNotes(m)}${cookBtn(m.id)}<h4>Make</h4>${mealList(m.steps, 'ol')}${mealNotes(m)}</div></details>`;
}
function renderMeals() {
  $('stylechips').innerHTML = STYLES.map(([k, l]) => `<button type="button" data-style="${k}" aria-pressed="${k === style}">${l}</button>`).join('');
  $('mchips').innerHTML = SLOTS.map(s => `<button type="button" data-slot="${s}" aria-pressed="${s === slot}">${s}</button>`).join('');
  $('dietchips').innerHTML = DIETS.map(([k, l]) => `<button type="button" data-diet="${k}" aria-pressed="${diet.includes(k)}">${l}</button>`).join('');
  const fit = m => (slot === 'All' || m.slot === slot) && diet.every(d => (m.diet || []).includes(d));
  const order = style === 'home' ? [['home', 'Home cooking'], ['quick', 'Quick and simple']] : [['quick', 'Quick and simple'], ['home', 'Home cooking']];
  const html = order.map(([st, title]) => { const list = ALL.filter(m => m.style === st && fit(m)); return list.length ? `<h3 class="grp">${title} · ${list.length}</h3>${list.map(mealCard).join('')}` : ''; }).join('');
  $('mlist').innerHTML = html || '<p class="small">No recipe matches those filters.</p>';
}
$('mchips').addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (!b) return; slot = b.dataset.slot; renderMeals(); });
$('stylechips').addEventListener('click', e => { const b = e.target.closest('[data-style]'); if (!b) return; setStyle(b.dataset.style); });
$('dietchips').addEventListener('click', e => {
  const b = e.target.closest('[data-diet]'); if (!b) return; const k = b.dataset.diet;
  diet = diet.includes(k) ? diet.filter(x => x !== k) : [...diet, k]; S.set('diet', diet); renderMeals();
});

/* ---------------- SHOP ---------------- */
const SUPER = ['wf', 'tj', 'sp', 'co'];
let store = S.get('store', 'all'), freq = S.get('freq', 'all'), shopMode = S.get('shopmode', 'full');
/* For "Build my list from this week's menu": which shop items the 7-day menu needs, and for which meals. */
function menuNeeds() {
  const need = {}, meals = new Set();
  for (const day of P.days) {
    const plan = planFor(day);
    for (const k of ['b', 'l', 's', 'd', 'e']) {
      const id = plan[k]; if (!M[id]) continue; meals.add(id);
      const list = [...(P.needs[id] || [])];
      if (diet.includes('vg') && list.includes('milk')) list.push('almondmilk');
      for (const x of list) (need[x] = need[x] || new Set()).add(M[id].name);
    }
  }
  return {need, meals: meals.size};
}
const itemKey = (c, i) => c.cat + '|' + i.n;
function shopVisible(i, need) {
  if (need) { if (!i.id || !need[i.id]) return false; }
  else if (i.home && style === 'quick') return false;
  const okStore = store === 'all' || i.at.includes(store) || (SUPER.includes(store) && i.at.includes('any'));
  return okStore && (freq === 'all' || i.f === freq);
}
function renderShop() {
  $('storechips').innerHTML = [['all', 'All stores'], ...Object.entries(P.stores).filter(([k]) => k !== 'any').map(([k, v]) => [k, v.short])].map(([k, l]) => `<button type="button" data-store="${k}" aria-pressed="${k === store}">${esc(l)}</button>`).join('');
  $('freqchips').innerHTML = [['all', 'Everything'], ['w', 'Weekly'], ['m', 'Monthly'], ['once', 'One-time']].map(([k, l]) => `<button type="button" data-freq="${k}" aria-pressed="${k === freq}">${l}</button>`).join('');
  const got = S.get('shop', {});
  const mn = shopMode === 'menu' ? menuNeeds() : null, need = mn && mn.need;
  clearShopExport();
  const swaps = Object.values(S.get('swaps', {})).reduce((a, d) => a + Object.keys(d).length, 0);
  $('shopmode').innerHTML = mn
    ? `<b>Your list for this week's menu</b><p class="small" style="margin:4px 0 8px">Built from ${mn.meals} different meals on your 7-day menu (${esc(STYLES.find(x => x[0] === style)[1])}${swaps ? `, ${swaps} swap${swaps > 1 ? 's' : ''}` : ''}). Swap a meal on Today and this list updates. Tick off anything you already have at home.</p><button type="button" data-shopmode="full">Show the full list instead</button>`
    : `<b>Shop for exactly what you'll cook</b><p class="small" style="margin:4px 0 8px">Make a list with only the ingredients your meals this week need, including any you swapped.</p><button type="button" class="primary" data-shopmode="menu">Build my list from this week's menu</button>`;
  let total = 0, have = 0;
  const html = P.shop.map(c => {
    const items = c.items.filter(i => shopVisible(i, need));
    if (!items.length) return '';
    return `<div class="store"><h3>${esc(c.cat)}<small>${items.length} items</small></h3>` + items.map(i => {
      const k = itemKey(c, i); total++; if (got[k]) have++;
      const at = i.at.map(a => P.stores[a].short).join(' · ');
      const ingredient = P.ingredientNotes?.[i.id];
      return `<label class="item ${got[k] ? 'got' : ''}"><input type="checkbox" data-k="${esc(k)}" ${got[k] ? 'checked' : ''}><span><span class="n">${esc(i.n)}</span><span class="tag">${i.f === 'w' ? 'weekly' : i.f === 'm' ? 'monthly' : 'one-time'}</span>${ingredient ? `<span class="shop-ingredient-note">${esc(ingredient.note)}</span>${ingredientPhoto(ingredient)}` : '<br>'}<span class="q">${esc(i.size)}${i.rec ? ' · ' + esc(i.rec) : ''}</span><br><span class="at">Find it at: ${esc(at)}</span>${need ? (() => { const f = [...need[i.id]]; return `<br><span class="for">For: ${esc(f.slice(0, 3).join(', '))}${f.length > 3 ? ` and ${f.length - 3} more` : ''}</span>`; })() : ''}</span></label>`;
    }).join('') + '</div>';
  }).join('');
  $('shop').innerHTML = html || '<p class="small">Nothing on the list for this store. Try "All stores".</p>';
  $('shopcount').textContent = total ? `${have} of ${total} in the cart` : '';
  updateShopExport(total - have);
}
function clearShopExport() {
  $('shop-export-label').hidden = true;
  $('shop-export').value = '';
  $('shop-export-status').textContent = '';
}
function updateShopExport(count) {
  $('copyshop').disabled = count === 0;
  $('shareshop').hidden = typeof navigator.share !== 'function';
  $('shareshop').disabled = count === 0;
}
function shopExportText() {
  const got = S.get('shop', {});
  const need = shopMode === 'menu' ? menuNeeds().need : null;
  return P.shop.flatMap(category => category.items
    .filter(item => shopVisible(item, need) && !got[itemKey(category, item)])
    .map(item => item.n + (item.size ? ` · ${item.size}` : ''))).join('\n');
}
function selectShopExport(list) {
  const field = $('shop-export');
  $('shop-export-label').hidden = false;
  field.value = list;
  field.focus();
  field.select();
  $('shop-export-status').textContent = 'Select and copy the list to move it to another app.';
}
$('copyshop').addEventListener('click', async () => {
  const list = shopExportText();
  if (!list) return;
  clearShopExport();
  try {
    await navigator.clipboard.writeText(list);
    $('shop-export-status').textContent = 'Copied. Paste the list into your preferred app.';
  } catch (error) { selectShopExport(list); }
});
$('shareshop').addEventListener('click', async () => {
  const list = shopExportText();
  if (!list) return;
  clearShopExport();
  try { await navigator.share({title:'Prana shopping list', text:list}); }
  catch (error) { if (error.name !== 'AbortError') selectShopExport(list); }
});
$('shop').addEventListener('change', e => {
  const k = e.target.dataset.k; if (!k) return;
  const g = S.get('shop', {}); g[k] = e.target.checked; S.set('shop', g);
  e.target.closest('.item').classList.toggle('got', e.target.checked);
  const all = [...$('shop').querySelectorAll('input[type=checkbox]')];
  const have = all.filter(x => x.checked).length;
  $('shopcount').textContent = `${have} of ${all.length} in the cart`;
  clearShopExport();
  updateShopExport(all.length - have);
});
$('storechips').addEventListener('click', e => { const b = e.target.closest('[data-store]'); if (!b) return; store = b.dataset.store; S.set('store', store); renderShop(); });
$('freqchips').addEventListener('click', e => { const b = e.target.closest('[data-freq]'); if (!b) return; freq = b.dataset.freq; S.set('freq', freq); renderShop(); });
$('shopmode').addEventListener('click', e => { const b = e.target.closest('[data-shopmode]'); if (!b) return; shopMode = b.dataset.shopmode; S.set('shopmode', shopMode); renderShop(); $('shopmode').scrollIntoView({block: 'start', behavior: 'smooth'}); });
$('clearshop').addEventListener('click', () => { if (confirm('Clear all ticks on the shopping list?')) { S.set('shop', {}); renderShop(); } });

/* ---------------- NEARBY STORES ---------------- */
let here = null; // {lat, lon} kept in memory only
const useMiles = /^en-(US|GB|LR|MM)$/i.test(navigator.language || 'en-US') || !navigator.language;
function mapSearch(q) {
  if (isIOS) return `https://maps.apple.com/?q=${encodeURIComponent(q)}${here ? `&sll=${here.lat},${here.lon}` : ''}`;
  return here ? `https://www.google.com/maps/search/${encodeURIComponent(q)}/@${here.lat},${here.lon},13z` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q + ' near me')}`;
}
function placeLink(p) {
  if (isIOS) return `https://maps.apple.com/?q=${encodeURIComponent(p.name)}&ll=${p.lat},${p.lon}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.name + (p.city ? ' ' + p.city : ''))}%20${p.lat}%2C${p.lon}`;
}
function renderNearLinks() {
  $('near').innerHTML = P.nearby.map(n => `<a href="${mapSearch(n.q)}" target="_blank" rel="noopener"><b>${esc(n.label)}</b><span>${esc(n.why)}</span><i>Map ↗</i></a>`).join('');
}
function dist(a, b) {
  const R = 6371, r = x => x * Math.PI / 180;
  const dl = r(b.lat - a.lat), dn = r(b.lon - a.lon);
  const h = Math.sin(dl / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dn / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const CHAINS = [[/whole foods/i, 'Whole Foods'], [/trader joe/i, 'Trader Joe\'s'], [/sprouts/i, 'Sprouts'], [/natural grocers/i, 'Natural Grocers'], [/earth fare/i, 'Earth Fare'], [/fresh thyme/i, 'Fresh Thyme'], [/wegmans/i, 'Wegmans'], [/costco/i, 'Costco']];
// Places tagged as food shops or markets in the map data that rarely sell groceries.
const NOT_GROCERY = /\b(flea|swap ?meet|feed|tack|dollar|liquor|wine|vinegar|vape|smoke|tobacco)\b/i;
function classify(t) {
  const name = t.name || t.brand || '', n = name.toLowerCase(), shop = t.shop || '', cuisine = (t.cuisine || '').toLowerCase();
  for (const [re, label] of CHAINS) if (re.test(name)) return [label, label === 'Costco' ? 3 : 2];
  if (/\b(india|indian|patel|desi|bazaa?r|apna|masala|subzi|sabzi|mandi|namaste)\b/.test(n) || /indian|south_asian/.test(cuisine) || shop === 'spices') return ['Indian grocery', 0];
  if (t.amenity === 'marketplace' || /\b(farmers'? ?market|green ?market)\b/.test(n)) return ['Farmers market', 1];
  if (shop === 'health_food' || shop === 'organic' || /\b(natural|co-?op|organic|health)\b/.test(n)) return ['Natural foods', 2];
  if (shop === 'greengrocer' || shop === 'farm') return ['Produce', 2];
  if (shop === 'supermarket') return ['Supermarket', 4];
  return ['Grocery', 5];
}
/* Asks several public Overpass (OpenStreetMap) servers, a few seconds apart, and uses the first answer. */
async function overpass(lat, lon) {
  lat = +lat.toFixed(2); lon = +lon.toFixed(2); // about 1 km: enough for a 10 km search, and more private
  const r = 10000;
  const q = `[out:json][timeout:20];(nwr(around:${r},${lat},${lon})["shop"~"^(supermarket|greengrocer|health_food|organic|farm|spices)$"];nwr(around:${r},${lat},${lon})["amenity"="marketplace"];);out center tags 200;`;
  const urls = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  const ctls = [];
  const fetchOne = async u => {
    const c = new AbortController(); ctls.push(c);
    const to = setTimeout(() => c.abort(), 30000);
    try {
      const res = await fetch(u, {method: 'POST', body: 'data=' + encodeURIComponent(q), headers: {'Content-Type': 'application/x-www-form-urlencoded'}, signal: c.signal});
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (!Array.isArray(j.elements)) throw new Error('bad reply');
      return j.elements;
    } finally { clearTimeout(to); }
  };
  // Start with the first server; start the next one after 5 seconds without an answer, or right away if one fails.
  return new Promise((ok, no) => {
    let i = 0, fails = 0, done = false, timer;
    const finish = () => { done = true; clearTimeout(timer); for (const c of ctls) try { c.abort(); } catch (e) {} };
    const launch = () => {
      if (done || i >= urls.length) return;
      const u = urls[i++];
      clearTimeout(timer); timer = setTimeout(launch, 5000);
      fetchOne(u).then(els => { if (!done) { finish(); ok(els); } }, e => {
        if (done) return;
        if (++fails === urls.length) { finish(); no(e); } else if (i < urls.length) launch();
      });
    };
    launch();
  });
}
function getPos() {
  return new Promise((ok, no) => {
    if (!navigator.geolocation) return no(new Error('nogeo'));
    navigator.geolocation.getCurrentPosition(p => ok({lat: p.coords.latitude, lon: p.coords.longitude}), no, {enableHighAccuracy: false, timeout: 15000, maximumAge: 600000});
  });
}
const searchCard = (q, title, sub) => `<a href="${mapSearch(q)}" target="_blank" rel="noopener"><b>${esc(title)}</b><span>${esc(sub)}</span><i>Search ↗</i></a>`;
async function findNearby() {
  const out = $('nearres'), btn = $('locbtn');
  btn.disabled = true; out.innerHTML = '<p class="small">Finding your location…</p>';
  try { here = await getPos(); }
  catch (e) {
    btn.disabled = false;
    out.innerHTML = `<p class="small">${e && e.code === 1 ? 'Location permission was turned down. You can still use the map searches below, or allow location for this site in your browser settings.' : 'Couldn\'t get your location. Try again, or use the map searches below.'}</p>`;
    $('near').closest('details').open = true;
    return;
  }
  renderNearLinks();
  out.innerHTML = '<p class="small">Looking for stores near you. This can take up to half a minute…</p>';
  let els;
  try { els = await overpass(here.lat, here.lon); }
  catch (e) {
    btn.disabled = false;
    out.innerHTML = `<p class="small">The store directory is busy right now. These searches use your location in your map app:</p><div class="near">${searchCard('Indian grocery store', 'Indian groceries near me', 'Best prices on dal, basmati, ghee and spices.')}${searchCard('farmers market', 'Farmers markets near me', 'Fresh produce and local honey.')}${searchCard('natural food store', 'Natural food stores near me', 'Organic pantry, dairy and bulk bins.')}</div>`;
    return;
  }
  const seen = new Set(), places = [];
  for (const el of (Array.isArray(els) ? els : [])) {
    const t = (el && el.tags) || {}, name = t.name || t.brand;
    const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon;
    if (!name || lat == null || NOT_GROCERY.test(name)) continue;
    const key = name.toLowerCase() + '|' + lat.toFixed(3) + lon.toFixed(3);
    if (seen.has(key)) continue; seen.add(key);
    const [kind, rank] = classify(t);
    places.push({name, lat, lon, kind, rank, city: t['addr:city'] || '', street: t['addr:street'] ? `${t['addr:housenumber'] || ''} ${t['addr:street']}`.trim() : '', d: dist(here, {lat, lon})});
  }
  places.sort((a, b) => a.rank - b.rank || a.d - b.d);
  // Specialty stores first (Indian groceries, markets, natural foods, Costco), up to 6 of each kind.
  const special = [], perRank = {};
  for (const p of places) {
    if (p.rank >= 4) continue;
    perRank[p.rank] = (perRank[p.rank] || 0) + 1;
    if (perRank[p.rank] <= 6) special.push(p);
  }
  // Then everyday supermarkets: the closest location of each chain first, so a regional chain shows up
  // even when other stores are closer. The rest wait behind "Show all".
  const markets = places.filter(p => p.rank >= 4).sort((a, b) => a.d - b.d), chains = new Set(), firstOf = [], others = [];
  for (const p of markets) {
    const chain = p.name.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (chains.has(chain)) others.push(p); else { chains.add(chain); firstOf.push(p); }
  }
  const shown = firstOf.slice(0, 10), more = [...firstOf.slice(10), ...others].sort((a, b) => a.d - b.d);
  btn.disabled = false; btn.textContent = 'Search again';
  const dtxt = km => useMiles ? (km * 0.621371).toFixed(1) + ' mi' : km.toFixed(1) + ' km';
  const row = p => `<a href="${placeLink(p)}" target="_blank" rel="noopener"><b>${esc(p.name)}</b><span>${esc(p.kind)} · ${dtxt(p.d)}${p.street ? ' · ' + esc(p.street) : ''}</span><i>Map ↗</i></a>`;
  // Indian groceries and markets are often missing from open map data, so offer a map search when none are found.
  const extra = [];
  if (!places.some(p => p.rank === 0)) extra.push(searchCard('Indian grocery store', 'Indian groceries near me', 'Not in the open map data near you. Your map app usually finds them.'));
  if (!places.some(p => p.rank === 1)) extra.push(searchCard('farmers market', 'Farmers markets near me', 'Not in the open map data near you. Check the season and hours.'));
  const firstFound = special.findIndex(p => p.rank > 0), rows = special.map(row);
  const head = rows.slice(0, firstFound < 0 ? rows.length : firstFound), tail = rows.slice(firstFound < 0 ? rows.length : firstFound);
  const allStores = searchCard('grocery store', 'Grocery stores near me', 'Your map app shows every store around you.');
  out.innerHTML = `<p class="near-group">Best for Prana staples</p>
    <div class="near">${head.join('')}${extra.join('')}${tail.join('')}</div>
    <p class="near-group">Supermarkets near you</p>
    <p class="small">Most supermarkets carry ghee, rice, lentils, oats and frozen vegetables.</p>
    <div class="near">${shown.map(row).join('')}${more.length ? '' : allStores}</div>
    ${more.length ? `<button type="button" class="mlink near-more" aria-expanded="false" aria-controls="near-more">Show all ${markets.length} supermarkets</button>
    <div class="near" id="near-more" hidden>${more.map(row).join('')}</div><div class="near">${allStores}</div>` : ''}
    <p class="small">Indian groceries are best for dal, basmati, ghee and spices. Farmers markets for produce and honey. Store data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors; some stores may be missing.</p>`;
  out.querySelector('.near-more')?.addEventListener('click', e => {
    const list = $('near-more'), open = list.hidden;
    list.hidden = !open;
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.textContent = open ? 'Show fewer supermarkets' : `Show all ${markets.length} supermarkets`;
  });
}
$('locbtn').addEventListener('click', findNearby);

/* ---------------- PRACTICE ---------------- */
const PRACTICE_CATEGORY_ICONS = {
  body: '<path d="M12 3c3.7 4.9 6.2 7.8 6.2 11.3a6.2 6.2 0 0 1-12.4 0C5.8 10.8 8.3 7.9 12 3Z"/>',
  breath: '<path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h16a2.5 2.5 0 1 0-2.5-2.5M3 16h10a2.5 2.5 0 1 1-2.5 2.5"/>',
  digest: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  posture: '<path d="M12 20c0-6-2.5-9.5-8-11.5 0 5.2 2.8 9.8 8 11.5Zm0 0c0-6 2.5-9.5 8-11.5 0 5.2-2.8 9.8-8 11.5ZM9.1 11.9C9.2 8.7 10.2 6.4 12 4c1.8 2.4 2.8 4.7 2.9 7.9"/>',
  mind: '<path d="M12 6.5c-2.6-2.3-5.6-2.6-9-1.6v13.7c3.5-1 6.5-.6 9 1.4 2.5-2 5.5-2.4 9-1.4V4.9c-3.4-1-6.4-.7-9 1.6Zm0 0V20"/>',
  home: '<path d="m3 10 9-7 9 7M5 9v11h14V9m-9 11v-6h4v6"/>'
};

let pcat = 'all';
function renderPractice() {
  const q = $('pq').value.trim().toLowerCase();
  const rhythm = rhythmProgress();
  const added = PR[rhythm.added];
  const onToday = new Set(buildDay(rhythm).it.flatMap(step =>
    [step.pid, step.timer, ...(step.scheduledPractices || [])]).filter(Boolean));
  $('pchips').innerHTML = P.practiceCats.map(([k, l]) => `<button type="button" data-pc="${k}" aria-pressed="${k === pcat}">${l}</button>`).join('');
  const list = P.practices.filter(p => (pcat === 'all' || (pcat === 'gentle' ? p.gentle : p.cat === pcat)) && (!q || [p.name, p.sk, p.why, p.limb, p.when].join(' ').toLowerCase().includes(q)));
  let h = list.map(p => {
    const scheduled = onToday.has(p.id);
    const canAdd = !scheduled && p.id !== rhythm.added && canSchedulePractice(p.id, rhythm);
    const label = scheduled ? `<span class="badge on-today">
      <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8 3 3 6-6"/></svg>On Today</span>`
      : canAdd ? `<button type="button" class="practice-add" data-review-practice="${esc(p.id)}" aria-label="Add ${esc(p.name)} to Today" aria-haspopup="dialog">+ Add</button>`
      : `<span class="badge preview-label">${p.id === rhythm.added ? 'Saved' : 'Preview'}</span>`;
    return `<article class="practice-card" id="p-${esc(p.id)}">
      <div class="practice-card-heading">
        <h3><button type="button" class="practice-open" ${canAdd ? 'data-review-practice' : 'data-p'}="${esc(p.id)}" aria-haspopup="dialog">
          <svg class="practice-category-icon" viewBox="0 0 24 24" aria-hidden="true">${PRACTICE_CATEGORY_ICONS[p.cat]}</svg>
          <span>${esc(p.name)}${p.sk ? `<small class="sk">${esc(p.sk)}</small>` : ''}</span>
        </button></h3>${label}
      </div>
      ${practiceMeta(p)}
    </article>`;
  }).join('');
  if (pcat === 'gentle') h = '<p class="small">The gentlest practices, for days when energy or motivation is low. Each one takes a few minutes or less. You can find Gentle Day in the check-in on Today.</p>' + h;
  const hid = hiddenSuggestions().filter(id => PR[id]);
  const note = hid.length ? `<p class="small">Not suggested on Today: ${hid.map(id => `<button type="button" class="mlink" data-unhide="${id}">${esc(PR[id].name)}, suggest again</button>`).join(' · ')}</p>` : '';
  const scheduled = added
    ? `<div class="card practice-scheduled"><b>${onToday.has(added.id) ? 'On Today' : 'Saved practice'} · ${esc(added.name)}</b>
      <p class="small">Add one practice at a time. Choosing another replaces this one on your schedule.</p><button type="button" class="mlink" data-rhythm-remove>Remove from Today</button></div>` : '';
  const status = !practiceLibraryReady(rhythm) && rhythm.practiceSince != null && added
    ? `<p class="small">Practice picker · Complete your anchors and your added practice on 5 days within a week. ${rhythm.practiceDays} / 5 days.</p>` : '';
  $('plist').innerHTML = scheduled + status + note + (h || '<p class="small">No practice matches that search.</p>');
}
$('pq').addEventListener('input', renderPractice);
document.addEventListener('click', e => {
  const c = e.target.closest('[data-pc]'); if (!c) return;
  pcat = c.dataset.pc; renderPractice(); if (!c.closest('#pchips')) window.scrollTo(0, 0);
});

/* ---------------- LEARN ---------------- */
const LTABS = [['food', 'Energy of food'], ['eat', 'Can I eat this?'], ['limbs', '8 limbs'], ['traps', 'Common traps'], ['habits', 'Daily habits'], ['reads', 'Short reads'], ['about', 'About']];
let ltab = 'food', fv = 'all';
const VL = {f: 'Balanced', s: 'Activating', a: 'Heavy'};
function renderLearn() {
  $('lchips').innerHTML = LTABS.map(([k, l]) => `<button type="button" data-lt="${k}" aria-pressed="${k === ltab}">${l}</button>`).join('');
  const L = $('lbody');
  if (ltab === 'food') {
    L.innerHTML = `<h3>Balanced · Activating · Heavy</h3><p class="small">In Sanskrit: sattva, rajas and tamas.</p><p>Yoga describes food, like everything in nature, by three qualities: clarity, stimulation and heaviness. Rather than strict rules, notice how food, portion size and timing affect you.</p>
    <div class="gunas">${P.gunas.map(g => `<div class="guna ${g.k}"><div class="hd"><span>${esc(g.quality)} · ${esc(g.sk)}</span><b>${esc(g.name)}</b></div><div class="bd"><p><b>${esc(g.lean)}.</b> ${esc(g.desc)}</p><ul>${g.ex.map(x => `<li>${esc(x)}</li>`).join('')}</ul>${g.note ? `<p class="small">${esc(g.note)}</p>` : ''}<div class="ask">Notice: "${esc(g.notice)}"</div></div></div>`).join('')}</div>
    <h3 style="margin-top:20px">Important distinctions</h3><ul>${P.distinctions.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
    <h3 style="margin-top:20px">Keep it simple</h3><ul>${P.keepSimple.map(d => `<li>${esc(d)}</li>`).join('')}</ul>
    <p class="quote"><b>Nourishment · Awareness · Moderation.</b> Choose consistently, stay flexible, and watch your own experience.</p>`;
  } else if (ltab === 'eat') {
    L.innerHTML = `<p>Search any food. <b>Balanced</b> foods are sattvic, so lean into them. <b>Activating</b> foods are rajasic: keep them moderate. <b>Heavy</b> foods are tamasic, or traditionally left out: keep them limited.</p><input type="search" id="fq" placeholder="Search: coffee, mushrooms, paneer…" aria-label="Search foods"><div class="chips" id="fchips"></div><div id="flist"></div>`;
    renderFoods();
    $('fq').addEventListener('input', renderFoods);
  } else if (ltab === 'limbs') {
    L.innerHTML = `<p>${esc(P.limbsIntro)}</p>${P.limbs.map(l => `<div class="limbrow"><div class="n">${l.n}</div><div><h3>${esc(l.name)} <span class="sk">${esc(l.en)}</span></h3><p>${esc(l.body)}</p><div class="pr"><b>In Prana:</b> ${esc(l.prana)}</div></div></div>`).join('')}<h3 style="margin-top:22px">Why cleanliness comes first</h3><p class="quote">${esc(P.sauchaFruits)}</p>`;
  } else if (ltab === 'traps') {
    L.innerHTML = `<p>The mistakes almost everyone makes at the start, and what to do instead.</p>` + P.traps.map(t => `<div class="trap"><h3>${esc(t.t)}</h3><p>${esc(t.d)}</p><div class="fix"><b>Instead:</b> ${esc(t.fix)}</div></div>`).join('');
  } else if (ltab === 'habits') {
    let last = '', h = '<p>The traditional guidelines, each with exactly what to do. Get the first few right and the rest come easily.</p>';
    for (const [g, t, d, how] of P.rules) { if (g !== last) { h += `<div class="grp">${esc(g)}</div>`; last = g; } h += `<div class="rule"><h3>${esc(t)}</h3><p>${esc(d)}</p><div class="how"><b>Do this:</b> ${esc(how)}</div></div>`; }
    L.innerHTML = h;
  } else if (ltab === 'reads') {
    L.innerHTML = P.reads.map((r, i) => `<details class="lrn"${i === 0 ? ' open' : ''}><summary>${esc(r.t)}</summary><div>${r.h}</div></details>`).join('');
  } else {
    L.innerHTML = `<h3>About Prana</h3><p>Prana makes the move into a yogic lifestyle simple: what to buy, how to shape your day, and why each habit supports your energy (prana) and a clear mind. It starts with the most accessible habit, balanced sattvic food and a daily rhythm, and weaves in the purifications, breath and postures of the 8 limbs of Raja Yoga.</p><p>${esc(P.credit)}</p>
    <h3 style="margin-top:18px">Not medical advice</h3><p>Prana is a traditional lifestyle guide. Breath practices, cleansings, fasting and sauna aren't right for everyone. Read the "Take care" notes, and check with your doctor if you are pregnant, have a health condition, or take medication.</p>
    <h3 style="margin-top:18px">Your privacy</h3><p>Your ticks, times and reflections stay on this phone. Prana has no account and no tracking. If you tap "Use my location", your position, rounded to about a kilometer, is sent to a public OpenStreetMap directory (Overpass API) to find stores. If the first server is slow, the same request goes to a backup server (private.coffee or maps.mail.ru). Nothing is stored. Fonts and everything else load from this site only.</p>
    <h3 style="margin-top:18px">Back up your progress</h3>
    <p>Save a copy of your progress before switching devices or adding Prana to your Home Screen. A backup can include personal reflections, so keep it somewhere private.</p>
    <p class="small">Restoring adds saved days and keeps entries and settings already on this device where they overlap.</p>
    ${backupControls()}
    <h3 style="margin-top:18px">Sources</h3><ul class="small"><li>Patanjali, Yoga Sutras 2.29–2.41 (the eight limbs; cleanliness and its fruits)</li><li>Hatha Yoga Pradipika, chapter 2 (the six cleansings and pranayama)</li><li>Gheranda Samhita, chapter 1 (dhauti and the other cleansings)</li><li>Bhagavad Gita 17.8–10 (the three kinds of food)</li><li>The encouraging quotes from classical texts are given in our own plain-English wording, attributed to the original verse.</li><li><a href="https://www.fda.gov/consumers/consumer-updates/rinsing-your-sinuses-neti-pots-safe" target="_blank" rel="noopener">U.S. FDA: Is rinsing your sinuses with neti pots safe?</a></li></ul>
    ${P.feedbackUrl ? `<h3 style="margin-top:18px">Help shape Prana</h3><p>Prana is new. Tell us what helps, what confuses you and what you'd like next.</p><p><a class="how btnlink" href="${esc(P.feedbackUrl)}" target="_blank" rel="noopener">✎ Send feedback</a></p>` : ''}
    <p class="small"><a href="privacy.html">Privacy policy</a> · <a href="terms.html">Terms of use</a></p>
    <p><button type="button" data-open-guide aria-haspopup="dialog">How to use Prana</button></p>`;
  }
}
function renderFoods() {
  const q = ($('fq')?.value || '').trim().toLowerCase();
  $('fchips').innerHTML = [['all', 'All'], ['f', 'Balanced'], ['s', 'Activating'], ['a', 'Heavy']].map(([k, l]) => `<button type="button" data-fv="${k}" aria-pressed="${k === fv}">${l}</button>`).join('');
  const list = P.foods.filter(([n, v, no]) => (fv === 'all' || v === fv) && (!q || (n + ' ' + no).toLowerCase().includes(q)));
  $('flist').innerHTML = list.length ? list.map(([n, v, no]) => `<div class="food"><b>${esc(n)}</b><span class="v ${v}">${VL[v]}</span><span class="note">${esc(no)}</span></div>`).join('') : `<p class="small">Not listed. Ask: is it fresh, whole and gentle? Then eat it and notice: balanced, activated, or heavy?</p>`;
}
$('lchips').addEventListener('click', e => { const b = e.target.closest('[data-lt]'); if (!b) return; ltab = b.dataset.lt; renderLearn(); });
$('lbody').addEventListener('click', e => { const b = e.target.closest('[data-fv]'); if (!b) return; fv = b.dataset.fv; renderFoods(); });

/* ---------------- global clicks: meal links, practice sheets, timers, close ---------------- */
function changeScheduledPractice(id) {
  const saved = rhythmSettings();
  S.set('rhythm-progress', {...saved, added:id || undefined, addedSince:id ? calendarDay() : undefined});
  renderToday();
  renderPractice();
  $('rhythm-announcement').textContent = id ? `${PR[id].name} added to Today.` : 'Practice removed from Today.';
}
$('sheet').addEventListener('submit', e => {
  const form = e.target.closest('[data-confirm-practice]');
  if (!form) return;
  e.preventDefault();
  const id = form.dataset.confirmPractice;
  const answer = new FormData(form);
  if (!canSchedulePractice(id, rhythmProgress()) || !answer.has('read') || (TEACHER_GUIDED.includes(id) && !answer.has('teacher'))) return;
  changeScheduledPractice(id);
  $('sheet').close();
  if (location.hash !== '#today') history.pushState(null, '', '#today');
  show('today');
  ($('todayStarter').hidden ? $('v-today') : $('starter-title')).focus({preventScroll:true});
});
document.addEventListener('click', e => {
  if (e.target.closest('[data-open-guide]')) { openGuide(); return; }
  if (e.target.closest('[data-install-help]')) { openInstallHelp(); return; }
  const review = e.target.closest('[data-review-practice]');
  if (review) {
    e.preventDefault();
    const id = review.dataset.reviewPractice;
    if (canSchedulePractice(id, rhythmProgress())) openPractice(id, {review:true});
    return;
  }
  const practicePreview = e.target.closest('[data-preview-practice]');
  if (practicePreview) { openPractice(practicePreview.dataset.previewPractice, {preview:true}); return; }
  if (e.target.closest('[data-rhythm-remove]')) {
    changeScheduledPractice('');
    const inPractice = !$('v-practice').hidden;
    (inPractice ? $('pq') : $('todayStarter').hidden ? $('v-today') : $('starter-title')).focus({preventScroll:true});
    return;
  }
  const guideMove = e.target.closest('[data-guide-move]');
  if (guideMove) { moveIllustratedGuide(guideMove); return; }
  const demoOption = e.target.closest('[data-demo-repeat],[data-demo-still]');
  if (demoOption) {
    const figure = demoOption.closest('figure'), video = figure.querySelector('video');
    if (demoOption.hasAttribute('data-demo-still')) {
      resetDemo(video);
      figure.querySelector('[data-demo]').focus();
    } else if (!reduceMotion.matches) {
      video.loop = !video.loop;
      demoOption.setAttribute('aria-pressed', String(video.loop));
    }
    return;
  }
  const demo = e.target.closest('[data-demo]');
  if (demo) { toggleDemo(demo); return; }
  const oilMove = e.target.closest('[data-oil-move]');
  if (oilMove) {
    const panel = oilMove.closest('[data-oil-demo]');
    stopOilDemo(panel);
    panel.querySelectorAll('[data-oil-move]').forEach(button => button.setAttribute('aria-pressed', String(button === oilMove)));
    panel.querySelectorAll('[data-oil-frame]').forEach(frame => { frame.hidden = frame.dataset.oilFrame !== oilMove.dataset.oilMove; });
    return;
  }
  const oilPlay = e.target.closest('[data-oil-play]');
  if (oilPlay) {
    const panel = oilPlay.closest('[data-oil-demo]');
    if (panel.classList.contains('is-playing')) stopOilDemo(panel);
    else if (!reduceMotion.matches) {
      panel.classList.add('is-playing');
      oilPlay.textContent = 'Stop movement';
    }
    return;
  }
  const cook = e.target.closest('[data-cook]');
  if (cook) { openRecipe(cook.dataset.cook, 0); return; }
  const gentleSwap = e.target.closest('[data-gmeal-swap]');
  if (gentleSwap) { openGentleMealSwap(gentleSwap.dataset.gmealSwap); return; }
  const m = e.target.closest('[data-open]');
  if (m) { openRecipe(m.dataset.open); return; }
  const tr = e.target.closest('[data-trap]'); if (tr) { openTrap(tr.dataset.trap); return; }
  if (e.target.closest('[data-alltraps]')) { $('sheet').close(); ltab = 'traps'; renderLearn(); location.hash = 'learn'; return; }
  const p = e.target.closest('[data-p]'); if (p) { openPractice(p.dataset.p); return; }
  const t = e.target.closest('[data-t]'); if (t) { resetActiveDemos(document); if ($('sheet').open) $('sheet').close(); startTimer(t.dataset.t, t.dataset.k); return; }
  const backToday = e.target.closest('[data-back-today]');
  if (backToday) {
    const dialog = backToday.closest('dialog');
    if (dialog.id === 'timer') {
      stopTimer();
    } else {
      stopCookClock();
      dialog.close();
    }
    location.hash = 'today';
    show('today');
    $('v-today').focus({preventScroll: true});
    return;
  }
  if (e.target.closest('[data-close]')) { e.target.closest('dialog').close(); }
});
for (const d of [$('sheet'), $('welcome'), $('prana-guide'), $('install-help'), chakraDialog]) d.addEventListener('click', e => {
  if (e.target === d && !d.classList.contains('first-run')) d.close();
});

/* ---------------- COOK ALONG ---------------- */
const cookDialog = $('cook-dialog');
const cookBody = $('cook-body');
let cooking = null;
let cookClock = null;
let cookWakeLock = null;
let cookWakeRequest = null;

function openRecipe(id, step = -1) {
  const meal = M[id];
  if (!meal) return;
  if ($('sheet').open) $('sheet').close();
  stopCookClock();
  const returnLabel = !$('v-today').hidden ? '← Today' : !$('v-meals').hidden ? '← Meals' : 'Close recipe';
  cooking = {meal, step: meal.stepTimers ? step : -1, returnLabel};
  renderCook();
  if (!cookDialog.open) cookDialog.showModal();
  focusCookTitle();
  syncCookWakeLock();
}

function showCookWakeStatus() {
  const status = $('cook-wake-status');
  if (status) status.textContent = cookWakeLock && !cookWakeLock.released ? 'Screen stays awake' : 'Screen may dim';
}
async function syncCookWakeLock() {
  const active = cookDialog.open && cooking && cooking.step >= 0 && cooking.step < cooking.meal.steps.length;
  if (!active || document.hidden) {
    cookWakeRequest = null;
    const previous = cookWakeLock;
    cookWakeLock = null;
    if (previous && !previous.released) previous.release().catch(() => {});
    return;
  }
  if (!navigator.wakeLock || cookWakeRequest || (cookWakeLock && !cookWakeLock.released)) return;
  const request = navigator.wakeLock.request('screen');
  cookWakeRequest = request;
  try {
    const lock = await request;
    if (cookWakeRequest !== request || !cookDialog.open) { await lock.release(); return; }
    cookWakeLock = lock;
    lock.addEventListener('release', () => {
      if (cookWakeLock === lock) cookWakeLock = null;
      showCookWakeStatus();
    });
    showCookWakeStatus();
  } catch (error) { showCookWakeStatus(); }
  finally { if (cookWakeRequest === request) cookWakeRequest = null; }
}

function focusCookTitle() {
  $('cook-title').focus({preventScroll: true});
  cookBody.querySelector('.cook-content').scrollTop = 0;
}

function recipeOverview(meal, inline = false) {
  const metrics = [
    [`${meal.min} min`, 'Total time'],
    meal.handsOn && [`About ${meal.handsOn} min`, 'Hands-on'],
    meal.serves && [meal.serves, 'Servings']
  ].filter(Boolean);
  const title = inline ? `<h5>${esc(mealTitle(meal))}</h5>` : `<h2 id="cook-title" tabindex="-1">${esc(mealTitle(meal))}</h2>`;
  return `${mealPhoto(meal)}${title}
    ${meal.summary ? `<p class="cook-summary">${esc(meal.summary)}</p>` : ''}
    <dl class="recipe-metrics">${metrics.map(([value, label]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
    ${inline ? '<h6>Ingredients</h6>' : '<h3>Ingredients</h3>'}${mealList(meal.items, 'ul')}${mealCaution(meal)}${ingredientNotes(meal)}
    <details class="recipe-directions"${meal.stepTimers && !inline ? '' : ' open'}>
      <summary>Written directions</summary>
      ${mealList(meal.steps, 'ol')}
      <p><b>Portion:</b> ${esc(meal.portion)}</p>
      <p><b>Dishes:</b> ${esc(meal.dishes)}</p>
      ${mealNotes(meal)}
    </details>`;
}

function renderCook() {
  const {meal, step, returnLabel} = cooking;
  const overview = step < 0;
  const finished = step === meal.steps.length;
  const options = meal.stepTimerOptions?.[step];
  const seconds = options?.[0][1] || meal.stepTimers?.[step];
  const back = overview
    ? `<button type="button" data-close>${esc(returnLabel)}</button>`
    : '<button type="button" data-back-today>← Back to Today</button>';
  let body, actions = '';
  if (overview) {
    body = recipeOverview(meal);
    if (meal.stepTimers) actions = '<button type="button" class="primary" data-cook-next>Start cooking →</button>';
  } else if (finished) {
    body = `<p class="cook-context">${esc(mealTitle(meal))}</p><h2 id="cook-title" tabindex="-1">Cook Along complete</h2><p>Your recipe steps are complete.</p>`;
    actions = '<button type="button" data-cook-back>← Previous</button><button type="button" class="primary" data-close>Done</button>';
  } else {
    const label = `Step ${step + 1} of ${meal.steps.length}`;
    const progress = meal.steps.map((_, i) => `<span${i <= step ? ' class="active"' : ''}></span>`).join('');
    const timer = seconds ? `<div class="cook-time">
      <p>Optional timer</p>
      ${options ? `<label for="cook-timer-choice">Choose a cooking timer<select id="cook-timer-choice">${options.map(([label, duration]) =>
        `<option value="${duration}">${esc(label)}</option>`).join('')}</select></label>` : ''}
      <span id="cook-countdown" role="timer">${mmss(seconds)}</span>
      <button type="button" data-cook-time="${seconds}">${options ? 'Start selected timer' : `Start ${seconds / 60}-minute timer`}</button>
      <span class="small" id="cook-timer-status" role="status"></span>
    </div>` : '';
    body = `<p class="cook-context">${esc(mealTitle(meal))}</p>
      <p class="cook-step-label" id="cook-step-label">${label}</p>
      <div class="cook-progress" aria-hidden="true">${progress}</div>
      <h2 id="cook-title" tabindex="-1" aria-describedby="cook-step-label">${esc(meal.stepTitles?.[step] || label)}</h2>
      <p class="cook-step">${esc(meal.steps[step])}</p>
      ${meal.stepIngredients?.[step] ? `<div class="cook-prep"><b>For this step</b><p>${esc(meal.stepIngredients[step])}</p></div>` : ''}
      ${step === 0 ? mealCaution(meal) : ''}${timer}`;
    actions = `<button type="button" data-cook-back>${step === 0 ? 'Recipe' : '← Previous'}</button>
      <button type="button" class="primary" data-cook-next>${step === meal.steps.length - 1 ? 'Finish' : 'Next step →'}</button>`;
  }
  cookBody.innerHTML = `<div class="cook-top">${back}<span>${overview ? 'Recipe' : finished ? 'Cook Along' : '<span id="cook-wake-status" role="status"></span>'}</span></div>
    <div class="cook-content">${body}</div>
    ${actions ? `<div class="cook-actions">${actions}</div>` : ''}`;
  showCookWakeStatus();
}

function stopCookClock() {
  if (!cookClock) return;
  clearInterval(cookClock.interval);
  cookClock = null;
}

function updateCookClock() {
  if (!cookClock) return;
  const remaining = Math.max(0, Math.ceil((cookClock.ends - Date.now()) / 1000));
  $('cook-countdown').textContent = mmss(remaining);
  if (remaining > 0) return;
  stopCookClock();
  if ($('cook-timer-choice')) $('cook-timer-choice').disabled = false;
  $('cook-timer-status').textContent = 'Timer complete';
  cookBody.querySelector('[data-cook-time]').textContent = 'Restart timer';
  chime();
}

cookDialog.addEventListener('click', e => {
  const timer = e.target.closest('[data-cook-time]');
  if (timer) {
    const options = $('cook-timer-choice');
    const seconds = Number(options?.value || timer.dataset.cookTime);
    if (cookClock) {
      stopCookClock();
      if (options) options.disabled = false;
      $('cook-countdown').textContent = mmss(seconds);
      $('cook-timer-status').textContent = 'Timer stopped';
      timer.textContent = 'Restart timer';
      return;
    }
    if (!seconds) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      audio.resume().catch(() => {});
    } catch (error) { /* Countdown stays usable without sound. */ }
    $('cook-timer-status').textContent = '';
    if (options) options.disabled = true;
    timer.textContent = 'Stop timer';
    cookClock = {ends: Date.now() + seconds * 1000, interval: setInterval(updateCookClock, 250)};
    updateCookClock();
    return;
  }
  const next = e.target.closest('[data-cook-next]');
  const back = e.target.closest('[data-cook-back]');
  if (next || back) {
    stopCookClock();
    cooking.step += next ? 1 : -1;
    renderCook();
    focusCookTitle();
    syncCookWakeLock();
  }
});
cookDialog.addEventListener('change', e => {
  if (e.target.id !== 'cook-timer-choice') return;
  $('cook-countdown').textContent = mmss(Number(e.target.value));
  $('cook-timer-status').textContent = '';
  cookBody.querySelector('[data-cook-time]').textContent = 'Start selected timer';
});
cookDialog.addEventListener('close', () => {
  if (cookDialog.open) return;
  stopCookClock();
  syncCookWakeLock();
});
document.addEventListener('visibilitychange', () => {
  syncCookWakeLock();
  if (!document.hidden && cookDialog.open) updateCookClock();
});

/* ---------------- TIMER ---------------- */
let T = null, audio = null, wakeLock = null;
const timerCues = document.createElement('div');
timerCues.className = 'timer-cues';
timerCues.setAttribute('role', 'group');
timerCues.setAttribute('aria-label', 'Breath cues');
timerCues.hidden = true;
timerCues.innerHTML = `<button type="button" data-timer-cue="sound" aria-pressed="false">Sound cues</button>
  <button type="button" data-timer-cue="vibration" aria-pressed="false">Vibration cues</button>`;
$('tleft').after(timerCues);
const soundSupported = !!(window.AudioContext || window.webkitAudioContext);
const vibrationSupported = typeof navigator.vibrate === 'function';
timerCues.querySelector('[data-timer-cue="sound"]').hidden = !soundSupported;
timerCues.querySelector('[data-timer-cue="vibration"]').hidden = !vibrationSupported;
timerCues.addEventListener('click', e => {
  const button = e.target.closest('[data-timer-cue]');
  if (!button || !T?.paced || T.done) return;
  const cue = button.dataset.timerCue;
  T.cues[cue] = !T.cues[cue];
  button.setAttribute('aria-pressed', String(T.cues[cue]));
  S.set('timer-' + cue + '-cues', T.cues[cue]);
  if (cue === 'sound' && T.cues.sound) unlockTimerSound();
});
function unlockTimerSound() {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume().catch(() => {});
  } catch (error) {}
}
function chime(f = 528) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.04); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.6);
    o.start(t); o.stop(t + 1.7);
  } catch (e) {}
}
const phaseKind = l => /^(breathe in|in through)/i.test(l) ? 'in' : /(breathe out|out through|hum out)/i.test(l) ? 'out' : 'hold';
function signalBreath(kind, cues) {
  if (document.hidden || kind === 'hold') return;
  if (cues.sound) chime(kind === 'in' ? 600 : 390);
  if (cues.vibration && vibrationSupported) navigator.vibrate(kind === 'in' ? 35 : [30, 55, 30]);
}
function tick() {
  if (!T || T.paused || T.done) return;
  const elapsed = T.elapsed + (Date.now() - T.startedAt) / 1000;
  if (elapsed >= T.total) { finishTimer(); return; }
  if (elapsed < 0) {
    const cue = 'Get comfortable… ' + Math.ceil(-elapsed);
    if ($('tphase').textContent !== cue) $('tphase').textContent = cue;
    $('tleft').textContent = mmss(T.total) + ' total';
  } else {
    const cycle = T.once ? elapsed : elapsed % T.cycle;
    let phase = 0, offset = cycle;
    while (offset >= T.phases[phase][1] && phase < T.phases.length - 1) {
      offset -= T.phases[phase][1];
      phase++;
    }
    const [label, seconds] = T.phases[phase];
    const kind = T.paced ? phaseKind(label) : null;
    if (phase !== T.phase) {
      if (T.paced) signalBreath(kind, T.cues);
      else if (T.phase !== undefined) {
        if (seconds >= 15 || T.once) chime();
        if (seconds >= 15 && vibrationSupported) navigator.vibrate(40);
      }
      T.phase = phase;
      $('tphase').textContent = label;
    }
    const count = T.paced ? Math.ceil(seconds - offset) + ' s · ' : '';
    $('tleft').textContent = count + mmss(Math.ceil(T.total - elapsed)) + ' left';
    if (T.paced) {
      const progress = offset / seconds;
      const scale = kind === 'in' ? .55 + .45 * progress : kind === 'out' ? 1 - .45 * progress : .78;
      $('orb').style.transform = `scale(${scale})`;
    }
  }
  T.frame = requestAnimationFrame(tick);
}

async function keepScreenOn(timer) {
  const startedAt = timer.startedAt;
  try {
    if (!navigator.wakeLock) return;
    const lock = await navigator.wakeLock.request('screen');
    if (T === timer && !timer.done && !timer.paused && timer.startedAt === startedAt) wakeLock = lock;
    else await lock.release();
  } catch (e) {}
}
function startTimer(id, k) {
  const p = PR[id]; if (!p || !p.timer) return;
  pauseRestAudio(document);
  const {phases, once} = p.timer;
  const timer = {id, k, day:dayKey(), phases, once, total: timerLen(p.timer), paced: isPaced(p.timer),
    cues:{sound:soundSupported && S.get('timer-sound-cues', false), vibration:vibrationSupported && S.get('timer-vibration-cues', false)},
    cycle: phases.reduce((sum, [, seconds]) => sum + seconds, 0), elapsed: -3, startedAt: Date.now()};
  T = timer;
  timerCues.hidden = !timer.paced || !(soundSupported || vibrationSupported);
  timerCues.querySelectorAll('button').forEach(button => button.setAttribute('aria-pressed', String(timer.cues[button.dataset.timerCue])));
  const hint = timer.paced && soundSupported ? 'Sound cues use a higher tone to breathe in and a lower tone to breathe out.' : 'Follow the words on screen.';
  $('thint').textContent = hint + (navigator.wakeLock ? '' : ' If your screen locks, the timer keeps counting.');
  $('orb').style.transform = timer.paced ? 'scale(.55)' : 'scale(.78)';
  $('tname').textContent = p.name; $('tpause').textContent = 'Pause'; $('tstop').textContent = 'Stop';
  $('timer').showModal();
  tick();
  unlockTimerSound();
  keepScreenOn(timer);
}
function finishTimer() {
  cancelAnimationFrame(T.frame); T.done = true; releaseWakeLock();
  chime(660); setTimeout(() => chime(528), 350);
  if (navigator.vibrate) navigator.vibrate([60, 80, 60]);
  $('tphase').textContent = 'Complete. Sit for a moment before you move on.';
  $('tleft').textContent = ''; $('orb').style.transform = 'scale(.78)';
  timerCues.hidden = true;
  $('tstop').textContent = 'Done'; $('tpause').hidden = true;
  if (T.k) {
    const {k, day} = T;
    const was = S.get('done-' + day, {})[k];
    const tag = tagFor(itemByKey(k));
    markDone(k, true, day);
    renderToday();
    if (!was) setTimeout(() => celebrate(tag), 200);
  }
}
function releaseWakeLock() {
  wakeLock?.release().catch(() => {});
  wakeLock = null;
}
function stopTimer() {
  if (T) cancelAnimationFrame(T.frame);
  T = null; $('tpause').hidden = false;
  releaseWakeLock();
  if ($('timer').open) $('timer').close();
}
function pauseTimer(message = 'Paused') {
  if (!T || T.done || T.paused) return;
  T.elapsed += (Date.now() - T.startedAt) / 1000;
  T.paused = true;
  cancelAnimationFrame(T.frame);
  $('tpause').textContent = 'Resume';
  $('tphase').textContent = message;
  releaseWakeLock();
}
$('tpause').addEventListener('click', () => {
  if (!T || T.done) return;
  if (!T.paused) { pauseTimer(); return; }
  try { if (audio && audio.state === 'suspended') audio.resume(); } catch (e) {}
  const timer = T;
  timer.paused = false;
  timer.startedAt = Date.now();
  $('tpause').textContent = 'Pause';
  if (timer.phase !== undefined) $('tphase').textContent = timer.phases[timer.phase][0];
  tick();
  keepScreenOn(timer);
});
$('tstop').addEventListener('click', stopTimer);
$('timer').addEventListener('cancel', e => { e.preventDefault(); stopTimer(); });
$('sheet').addEventListener('close', () => {
  resetActiveDemos($('sheet'));
  pauseRestAudio($('sheet'));
});
document.addEventListener('toggle', e => {
  if (e.target.matches?.('details:not([open])')) {
    resetActiveDemos(e.target);
    pauseRestAudio(e.target);
  }
}, true);
/* The timer keeps wall-clock time while the phone is locked or the app is in the background,
   and catches up (or finishes) when the user comes back. */
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { resetActiveDemos(document); return; }
  if (!T || T.done || T.paused) return;
  try { if (audio && audio.state === 'suspended') audio.resume(); } catch (e) {}
  keepScreenOn(T);
  cancelAnimationFrame(T.frame); tick();
});

/* ---------------- WELCOME & INSTALL ---------------- */
const guideDialog = $('prana-guide');
const installHelpDialog = $('install-help');
let deferred = null;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  deferred = e;
  if (installHelpDialog.open) renderInstallHelp();
});
window.addEventListener('appinstalled', () => {
  deferred = null;
  if (installHelpDialog.open) renderInstallHelp();
});
function installHTML() {
  if (standalone()) return `<div class="install"><b>You're using the installed app.</b>Prana works offline, so the shopping list is ready even with no signal in the store.</div>`;
  if (deferred) return `<div class="install"><b>Add Prana to your home screen</b>It opens full screen like an app and works offline.<p><button type="button" class="primary" id="installbtn">Install Prana</button></p></div>`;
  if (isIOS) return `<div class="install"><b>Add Prana to your home screen</b><ol class="steps"><li>Open this page in regular <b>Safari</b>.</li><li>Tap the <b>Share</b> button (the square with an arrow pointing up). Don't see it? Tap the <b>⋯</b> or <b>☰</b> button by the web address first.</li><li>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</li></ol>Prana then opens full screen from its own icon and works offline.
    <p class="small">Already have progress in Safari? Download a backup from Learn → About, then open Prana from the Home Screen and choose Restore a backup.</p></div>`;
  if (isSamsung) return `<div class="install"><b>Add Prana to your home screen</b><ol class="steps"><li>Tap the <b>☰</b> menu at the bottom right of Samsung Internet.</li><li>Tap <b>Add page to</b>, then <b>Home screen</b>.</li></ol>Prana then opens full screen from its own icon and works offline.</div>`;
  if (isAndroid) return `<div class="install"><b>Add Prana to your home screen</b><ol class="steps"><li>Tap the <b>⋮</b> menu at the top right of Chrome.</li><li>Tap <b>Install app</b> or <b>Add to home screen</b>. If it asks, choose <b>Install</b>.</li></ol>Using another browser? Look for <b>Add to home screen</b> in its menu.<p class="small" style="margin:6px 0 0">Prana then opens full screen from its own icon and works offline.</p></div>`;
  return `<div class="install"><b>Best on your phone</b>Open this page on your phone and add it to your home screen. On a computer, look for the install icon in the address bar.</div>`;
}

function renderInstallHelp() {
  $('install-help-body').innerHTML = installHTML() + (P.feedbackUrl
    ? `<p class="small">Prana is new, and your ideas shape it.</p><p><a class="how btnlink" href="${esc(P.feedbackUrl)}" target="_blank" rel="noopener">✎ Send feedback</a></p>` : '');
  $('installbtn')?.addEventListener('click', async () => {
    const install = deferred;
    if (!install) return;
    try { await install.prompt(); await install.userChoice; } catch (e) {}
    if (deferred === install) deferred = null;
    if (installHelpDialog.open) renderInstallHelp();
  });
}
function openInstallHelp() {
  if (installHelpDialog.open) return;
  renderInstallHelp();
  installHelpDialog.showModal();
  $('install-help-title').focus({preventScroll:true});
  installHelpDialog.querySelector('.dlg').scrollTop = 0;
}

/* ---------------- LOCAL PROGRESS BACKUP ---------------- */
const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const safeProgressKey = key => !!key && !['__proto__','prototype','constructor'].includes(key);
const recordOf = (value, keyCheck, valueCheck) => isRecord(value) &&
  Object.entries(value).every(([key, item]) => safeProgressKey(key) && keyCheck(key) && valueCheck(item));
const dateKey = key => /^\d{4}-\d{1,2}-\d{1,2}$/.test(key);
const boolean = value => typeof value === 'boolean';
const string = value => typeof value === 'string';
const timeValue = value => string(value) && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const idList = (value, records) => Array.isArray(value) && value.every(id => string(id) && Object.hasOwn(records, id));
const checks = value => recordOf(value, safeProgressKey, boolean);
const mealSwaps = value => recordOf(value, key => Object.hasOwn(SLOTKEY, key), id => string(id) && Object.hasOwn(M, id));
const optional = (value, check) => value === undefined || check(value);
const progressValidators = {
  name: value => string(value) && value.length <= 40,
  wake: value => value === '' || timeValue(value),
  prac: value => value === '' || timeValue(value),
  style: value => STYLES.some(([id]) => id === value),
  diet: value => Array.isArray(value) && value.every(id => ['gf','vg'].includes(id)),
  store: value => value === 'all' || (string(value) && Object.hasOwn(P.stores, value)),
  freq: value => ['all','w','m','once'].includes(value),
  shopmode: value => ['full','menu'].includes(value),
  welcomed: boolean,
  onboarded: boolean,
  'tip-how': boolean,
  'timer-sound-cues': boolean,
  'timer-vibration-cues': boolean,
  'monday-light': boolean,
  'starter-plan': value => isRecord(value) && Number.isInteger(value.started) &&
    string(value.goal) && Object.hasOwn(STARTER_GOALS, value.goal) && ['1','3','5'].includes(value.budget) &&
    optional(value.full, boolean) && optional(value.extra, boolean) && optional(value.graduated, boolean),
  'rhythm-progress': value => isRecord(value) &&
    ['dietSince','practiceSince','librarySince','addedSince'].every(key => optional(value[key], Number.isInteger)) &&
    optional(value.focus, id => string(id) && Object.hasOwn(RHYTHM_FOCUS, id)) &&
    optional(value.added, id => string(id) && !!PR[id] && Object.hasOwn(PRACTICE_OFFSETS, id)) &&
    optional(value.simpleDay, id => string(id) && dateKey(id)),
  'chakra-progress': value => isRecord(value) && string(value.day) && dateKey(value.day) &&
    idList(value.done, chakraById) && optional(value.celebrated, boolean),
  notforme: value => idList(value, PR),
  shop: checks,
  swaps: value => recordOf(value, key => P.days.includes(key), mealSwaps),
  'gentle-meal-swaps': value => recordOf(value, dateKey, mealSwaps),
  pswap: value => recordOf(value, dateKey, picks => recordOf(picks,
    key => Object.hasOwn(P.practiceSlots, key), id => string(id) && Object.hasOwn(PR, id)))
};
const dailyProgressValidators = {
  done: checks,
  note: string,
  pulse: value => value === '' || (string(value) && Object.hasOwn(PULSE_LABELS, value)),
  energy: value => value === 'skipped' || CHECK_INS.some(choice => choice.id === value),
  'gentle-day': boolean,
  gskip: checks,
  'after-sit': boolean
};
function progressValidator(key) {
  if (Object.hasOwn(progressValidators, key)) return progressValidators[key];
  const dated = /^(done|note|pulse|energy|gentle-day|gskip|after-sit)-(\d{4}-\d{1,2}-\d{1,2})$/.exec(key);
  return dated ? dailyProgressValidators[dated[1]] : null;
}
function mayResume() {
  return S.get('welcomed', false) || S.get('onboarded', false) || savedProgress().some(([key, value]) =>
    !['welcomed','onboarded','tip-how'].includes(key) && value !== '' && progressValidator(key)?.(value));
}
function backupControls() {
  return `<div class="progress-backup">
    <div class="row"><button type="button" data-download-progress>Download backup</button>
      <button type="button" data-restore-progress>Restore a backup</button></div>
    <input type="file" accept=".json,application/json" data-progress-file hidden aria-label="Choose a Prana backup file">
    <p class="small" role="status" data-progress-status></p>
  </div>`;
}
function readBackup(raw) {
  const backup = JSON.parse(raw);
  if (backup?.app !== 'Prana' || backup.version !== 1 || !isRecord(backup.progress)) throw new Error('Unknown backup');
  const entries = Object.entries(backup.progress).filter(([key]) => progressValidator(key));
  if (!entries.length || entries.some(([key, value]) => !progressValidator(key)(value))) throw new Error('Invalid backup');
  return entries;
}
function restoreProgress(entries) {
  const current = new Map(savedProgress().filter(([key, value]) => progressValidator(key)?.(value)));
  const updates = new Map();
  for (const [key, incoming] of entries) {
    if (!current.has(key)) updates.set(key, incoming);
    else if (key === 'shop' || /^(done|gskip)-/.test(key)) updates.set(key, {...incoming, ...current.get(key)});
    else if (key === 'rhythm-progress') {
      const existing = current.get(key);
      const merged = {...existing};
      for (const milestone of ['dietSince','practiceSince','librarySince']) {
        if (incoming[milestone] != null) merged[milestone] = Math.min(existing[milestone] ?? Infinity, incoming[milestone]);
      }
      updates.set(key, merged);
    }
  }
  updates.set('onboarded', true);
  updates.set('welcomed', true);
  const applied = [];
  try {
    for (const [key, value] of updates) {
      const storageKey = 'prana-' + key;
      const original = localStorage.getItem(storageKey);
      localStorage.setItem(storageKey, JSON.stringify(value));
      applied.push([storageKey, original]);
    }
  } catch (error) {
    for (const [key, original] of applied.reverse()) {
      if (original === null) localStorage.removeItem(key);
      else localStorage.setItem(key, original);
    }
    throw error;
  }
}
document.addEventListener('click', e => {
  const button = e.target.closest('[data-download-progress],[data-restore-progress]');
  if (!button) return;
  const controls = button.closest('.progress-backup');
  const status = controls.querySelector('[data-progress-status]');
  if (button.hasAttribute('data-restore-progress')) {
    status.textContent = '';
    controls.querySelector('[data-progress-file]').click();
    return;
  }
  const entries = savedProgress().filter(([key, value]) => progressValidator(key)?.(value));
  if (!entries.length) { status.textContent = 'There is no saved progress in this browser yet.'; return; }
  const blob = new Blob([JSON.stringify({app:'Prana', version:1, progress:Object.fromEntries(entries)})], {type:'application/json'});
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href = url;
  link.download = `prana-backup-${new Date().toISOString().slice(0, 10)}.json`;
  controls.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  status.textContent = 'Backup ready. Save the file somewhere private.';
});
document.addEventListener('change', async e => {
  const input = e.target.closest('[data-progress-file]');
  const file = input?.files?.[0];
  if (!file) return;
  const status = input.closest('.progress-backup').querySelector('[data-progress-status]');
  input.value = '';
  let entries;
  try {
    if (file.size > 6 * 1024 * 1024) throw new Error('File is too large');
    entries = readBackup(await file.text());
  } catch (error) { status.textContent = 'Choose a valid Prana backup file.'; return; }
  try { restoreProgress(entries); }
  catch (error) { status.textContent = 'This browser could not save the backup. Check the browser’s storage settings.'; return; }
  try { sessionStorage.setItem('prana-backup-restored', '1'); } catch (error) {}
  history.replaceState(null, '', '#today');
  location.reload();
});

const USE_GUIDE = [
  ['today', 'Today', 'Plan your day and check in', [
    `Start with warm water, a short breath practice, and lunch. After ${ANCHOR_TARGET} daily check-ins, breakfast and dinner join Today. Each completed habit counts as one check-in. Use <b>Swap meal</b> to change the plan.`,
    'Log 15 of 21 meals in seven days to reach the full daily plan. You can open it at any time using the shortcut in the starter plan, or simplify back to three anchors for today.',
    `Tap a feeling to record your check-in. Choose <b>${GENTLE_DAY_LABEL}</b> to switch to a gentler schedule. To keep just your three anchors today, use <b>Busy day? Simplify to 3 core anchors</b> on the full plan.`,
    'At the end of the day, use the energy choices and optional reflection to notice how it went.'
  ]],
  ['shop', 'Shop', 'Make a grocery list', [
    'Tap <b>Build my list from this week’s menu</b> for a list that follows your meal swaps, or use the full list. Tick off what you already have.',
    'Filter by store or how often you shop. <b>Copy unchecked items</b> takes the rest of the visible list with you.'
  ]],
  ['meals', 'Meals', 'Find a recipe and cook it', [
    'Choose <b>Quick and simple</b>, <b>Home cooking</b>, or <b>Mix of both</b> to set your weekly menu. Filter the recipe library by meal or dietary preference.',
    'Open a recipe for ingredients and written steps. When you see <b>Start cooking</b>, Cook Along takes you through one step at a time. Use the timers when you want them.'
  ]],
  ['practice', 'Practice', 'Find an exercise or a timer', [
    'Search or browse by category. Open a practice for instructions and any <b>Take care</b> notes. Timed practices show <b>Follow along</b> or <b>Start timer</b>.',
    'When a practice is ready to add, review its instructions and cautions, then choose <b>Add to Today</b>. You can schedule one at a time.'
  ]],
  ['chakra', CHAKRA_LINK_LABEL, 'Explore the seven centers', [
    `Open <b>${CHAKRA_LINK_LABEL}</b> from Practice. Tap a center on the figure to read about it and try a short exercise.`,
    'Tap <b>Mark done</b> to light up that center for the day. You can tap the same center again to undo it.'
  ]],
  ['learn', 'Learn', 'Look up food or explore the teachings', [
    'Try <b>Can I eat this?</b> to look up a food. Explore the <b>8 limbs</b>, <b>Daily habits</b>, or <b>Short reads</b> when you want to go deeper.',
    'Open <b>About</b> for the privacy policy, terms, and feedback.'
  ]]
];

$('guide-tabs').innerHTML = `<div class="use-guide">${USE_GUIDE.map(([view, label, purpose, steps]) => `
    <details class="use-guide-item">
      <summary><span><b>${label}</b><small>${purpose}</small></span></summary>
      <ul class="steps">${steps.map(step => `<li>${step}</li>`).join('')}</ul>
      <a class="use-guide-link" href="#${view}" data-guide-view="${view}">Open ${label} <span aria-hidden="true">→</span></a>
    </details>`).join('')}</div>`;

const welcomeLogo = `<svg class="welcome-leaf" viewBox="0 0 52 52" aria-hidden="true">
  <path d="M26 3C12 10 6 22 8 36c2 9 10 13 18 13s16-4 18-13C46 22 40 10 26 3z" fill="#3f8a58"/>
  <path d="M26 6v42" stroke="#9fd0ad" stroke-width="1.5"/>
  <g class="welcome-leaf-sun">
    <circle cx="26" cy="30" r="9" fill="#f0b43a"/>
    <path d="M26 21a9 9 0 0 1 0 18z" fill="#fff4d6"/>
  </g>
</svg>`;
let onboarding;
function beginOnboarding() {
  onboarding = {goal:'calm', budget:'3', style, wake:$('wake').value, name:pranaName()};
  openOnboarding();
}
const onboardingQuestions = [
  {key:'goal', title:'What would you like more of?', choices:Object.entries(STARTER_GOALS)
    .filter(([, goal]) => goal.description)
    .map(([key, {label, description}]) => [key, label, description])},
  {key:'budget', title:'How much time do you have most mornings?', choices:[
    ['1','About a minute','Start with a one-minute breathing practice.'],
    ['3','About 3 minutes','Start with a three-minute breathing practice.'],
    ['5','5 minutes or more','Start with 3 minutes of breathing + 2 minutes of quiet stillness.']
  ]},
  {key:'style', title:'How do you like to cook?', choices:STYLES.map(([key, label]) => [key, label, {
    quick:'Choose simple meals with less hands-on time.',
    home:'Cook more meals from scratch.',
    mix:'Keep weekdays simple and cook more from scratch on weekends.'
  }[key]])},
  {key:'wake', title:'When does your day usually start?'}
];
function finishOnboarding(full = false) {
  const dialog = $('welcome');
  S.set('name', onboarding.name.trim().slice(0, 40));
  $('wake').value = onboarding.wake || '07:00';
  S.set('wake', $('wake').value);
  startStarter({...onboarding, full});
  S.set('onboarded', true);
  S.set('welcomed', true);
  dialog.close();
  dialog.classList.remove('first-run');
  document.body.classList.remove('first-run');
  setStyle(onboarding.style);
  history.replaceState(null, '', '#today');
  show('today');
  $('check-in-title').focus({preventScroll:true});
}
function openOnboarding(step = 0) {
  const dialog = $('welcome'), body = $('wbody');
  const question = onboardingQuestions[step - 1], last = step === onboardingQuestions.length;
  document.body.classList.add('first-run');
  dialog.classList.add('first-run');
  body.classList.toggle('welcome-hero', !question);
  if (!question) {
    body.innerHTML = `<div class="welcome-intro">
      <div class="welcome-brand">${welcomeLogo}<span>Prana</span></div>
      <h2 id="wtitle" class="programmatic-focus" tabindex="-1">A calmer morning, clearer digestion, and a daily rhythm that actually sticks.</h2>
      <p class="welcome-description">Simple Ayurvedic habits, Sattvic meals, and breathwork tailored to your natural energy.</p>
      <ol class="welcome-preview" aria-label="Example starter day" role="list">
        <li>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM16 10h2a2.5 2.5 0 1 1 0 5h-2M8 6c-1-1 1-2 0-3m5 3c-1-1 1-2 0-3"/>
          </svg>
          <time datetime="07:00">7:00 AM</time>
          <span>Morning hydration</span>
        </li>
        <li>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h16a2.5 2.5 0 1 0-2.5-2.5M3 16h10a2.5 2.5 0 1 1-2.5 2.5"/>
          </svg>
          <time datetime="07:15">7:15 AM</time>
          <span>3-min calm breath</span>
        </li>
        <li>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M3 12h18a9 9 0 0 1-18 0zM8 8c0-2 2-2 2-4M13 8c0-2 2-2 2-4"/>
          </svg>
          <time datetime="12:30">12:30 PM</time>
          <span>Sattvic lunch</span>
        </li>
      </ol>
      <button type="button" class="primary welcome-primary" id="wbegin">Find my rhythm</button>
      <div class="welcome-secondary">
        <button type="button" class="mlink" id="wskip">Skip setup</button>
        <span aria-hidden="true">•</span>
        <button type="button" class="mlink" id="wfull">View full plan</button>
        <span aria-hidden="true">•</span>
        <button type="button" class="mlink" data-open-guide aria-haspopup="dialog">How it works</button>
      </div>
      ${S.get('welcomed', false)
        ? '<button type="button" class="mlink welcome-cancel" id="wcancel">Keep my current routine</button>'
        : ''}
    </div>`;
    $('wbegin').onclick = () => openOnboarding(1);
    $('wskip').onclick = () => {
      Object.assign(onboarding, {goal:'calm', budget:'3', style, wake:$('wake').value, name:pranaName()});
      finishOnboarding();
    };
    $('wfull').onclick = () => finishOnboarding(true);
    if ($('wcancel')) $('wcancel').onclick = () => {
      dialog.close();
      dialog.classList.remove('first-run');
      document.body.classList.remove('first-run');
    };
  } else {
    const input = question.choices
      ? `<fieldset class="onboarding-choices" aria-labelledby="wtitle">${question.choices.map(([key, label, description]) =>
          `<label><input class="sr-only" type="radio" name="answer" value="${key}" aria-labelledby="welcome-answer-${key}"
            aria-describedby="welcome-answer-note-${key}"${onboarding[question.key] === key ? ' checked' : ''}>
            <span><strong id="welcome-answer-${key}">${esc(label)}</strong>
              <small id="welcome-answer-note-${key}">${esc(description)}</small></span></label>`).join('')}</fieldset>`
      : `<div class="onboarding-settings"><label for="wwake">Usual wake time<input type="time" id="wwake" value="${esc(onboarding.wake)}"></label>
        <label for="welcome-prana-name">First name or nickname (optional)<input id="welcome-prana-name" autocomplete="given-name" maxlength="40" value="${esc(onboarding.name)}"></label></div>`;
    body.innerHTML = `<p class="onboarding-step">Question ${step} of ${onboardingQuestions.length}</p>
      <h2 id="wtitle" class="programmatic-focus" tabindex="-1">${question.title}</h2>
      <form id="onboarding-form">${input}<div class="wnav">
      <button type="button" id="wback">Back</button><button class="primary" type="submit">${last ? 'Start my first week' : 'Continue'}</button>
      </div></form>`;
    const save = () => {
      if (question.choices) onboarding[question.key] = body.querySelector('[name="answer"]:checked').value;
      else {
        onboarding.wake = $('wwake').value;
        onboarding.name = $('welcome-prana-name').value;
      }
    };
    $('wback').onclick = () => { save(); openOnboarding(step - 1); };
    $('onboarding-form').onsubmit = e => {
      e.preventDefault();
      save();
      if (last) finishOnboarding();
      else openOnboarding(step + 1);
    };
  }
  if (!dialog.open) dialog.showModal();
  $('wtitle').focus({preventScroll:true});
  body.scrollTop = 0;
}
function openGuide() {
  if (guideDialog.open) return;
  guideDialog.querySelectorAll('details[open]').forEach(detail => { detail.open = false; });
  guideDialog.showModal();
  $('prana-guide-title').focus({preventScroll:true});
  guideDialog.querySelector('.dlg').scrollTop = 0;
}
guideDialog.addEventListener('click', e => {
  const link = e.target.closest('[data-guide-view]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (document.body.classList.contains('first-run')) return;
  const view = link.dataset.guideView;
  guideDialog.close();
  if (location.hash !== link.hash) history.pushState(null, '', link.hash);
  show(view);
  const target = $('v-' + view).querySelector('h2:not([hidden] h2), #check-in-title');
  if (target) {
    target.tabIndex = -1;
    target.classList.add('programmatic-focus');
    target.focus({preventScroll: true});
  }
});
$('welcome').addEventListener('cancel', e => { if ($('welcome').classList.contains('first-run')) e.preventDefault(); });

/* ---------------- start ---------------- */
renderToday(); renderMeals(); renderShop(); renderNearLinks(); renderPractice(); renderLearn();
show(location.hash.slice(1) || 'today');
/* Refresh Today each minute (for "Up next") and when the phone wakes, but never mid-read: skip while a panel is open,
   a demo is playing or the gentle page is showing, unless the day itself has changed. */
let shownDay = dayKey();
function refreshToday() {
  const v = $('v-today');
  if (document.hidden || chakraDialog.open || document.activeElement?.matches('textarea,input')) return;
  const day = dayKey();
  if (!$('v-chakra').hidden && $('chakra-map').dataset.day !== day) {
    renderChakras();
    $('chakra-status').textContent = '';
  }
  if (v.hidden) return;
  const busy = $('cook-dialog').open || $('sheet').open || v.querySelector('details[open]') || [...v.querySelectorAll('video')].some(x => !x.paused) || gentleDayActive();
  if (day === shownDay && busy) return;
  if (day !== shownDay) { selDay = todayName(); renderWeek(); }
  shownDay = day; renderToday();
}
setInterval(refreshToday, 60000);
document.addEventListener('visibilitychange', refreshToday);
if (!mayResume()) beginOnboarding();
else if (!S.get('welcomed', false)) S.set('welcomed', true);
try {
  if (sessionStorage.getItem('prana-backup-restored')) {
    sessionStorage.removeItem('prana-backup-restored');
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.className = 'card';
    status.textContent = 'Backup restored. You can find saved days in Last 30 days.';
    $('v-today').prepend(status);
  }
} catch (error) {}
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js', {updateViaCache: 'none'}).catch(() => {}));
}
})();
