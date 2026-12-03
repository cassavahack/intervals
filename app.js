'use strict';

/* ───────────────────────── Config ───────────────────────── */

const TYPES = {
  go:    { word: 'GO',    say: 'Go' },
  light: { word: 'LIGHT', say: 'Light' },
  rest:  { word: 'REST',  say: 'Rest' },
};
const PREP = { word: 'READY', say: 'Get ready' };
const TYPE_ORDER = ['go', 'light', 'rest'];
const DEFAULT_DUR = { go: 20, light: 20, rest: 60 };

const ICON = {
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  minus: '<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path class="fill" d="M8 5.5v13l11-6.5z"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path class="fill" d="M7 5.5h3v13H7zM14 5.5h3v13h-3z"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path class="fill" d="M19 6.5v11L10 12z"/><path class="fill" d="M5 6.5h2.6v11H5z"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path class="fill" d="M5 6.5v11l9-5.5z"/><path class="fill" d="M16.4 6.5H19v11h-2.6z"/></svg>',
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  chev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
  more: '<svg viewBox="0 0 24 24"><circle class="fill" cx="5" cy="12" r="1.7"/><circle class="fill" cx="12" cy="12" r="1.7"/><circle class="fill" cx="19" cy="12" r="1.7"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h3M13 17h7"/><circle cx="16" cy="7" r="2.5"/><circle cx="10" cy="17" r="2.5"/></svg>',
};

/* ───────────────────────── Utils ───────────────────────── */

const $ = (s, el = document) => el.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function fmt(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}
function fmtShort(sec) {
  if (sec < 60) return `${sec}s`;
  return sec % 60 ? fmt(sec) : `${sec / 60} min`;
}

/* ───────────────────────── Data ───────────────────────── */

const block = (type, dur, label = '') => ({ id: uid(), kind: 'block', type, dur, label });
const group = (reps, items) => ({ id: uid(), kind: 'group', reps, items });

function seed() {
  return [
    { id: uid(), name: '15 / 15', skipLastRest: true,
      items: [group(4, [block('go', 15), block('light', 15), block('rest', 120)])] },
    { id: uid(), name: 'Tabata', skipLastRest: true,
      items: [group(8, [block('go', 20, 'All out'), block('rest', 10)])] },
    { id: uid(), name: '30 / 30 sets', skipLastRest: true,
      items: [block('light', 60, 'Warm up'),
        group(3, [group(4, [block('go', 30), block('light', 30)]), block('rest', 90)]),
        block('light', 60, 'Cool down')] },
  ];
}

const store = {
  load(k, fallback) {
    try { const v = JSON.parse(localStorage.getItem('intervals.' + k)); return v ?? fallback(); }
    catch { return fallback(); }
  },
  save(k, v) { try { localStorage.setItem('intervals.' + k, JSON.stringify(v)); } catch {} },
};

let workouts = store.load('workouts', seed);
const settings = Object.assign({ prep: 5, sound: true, voice: true }, store.load('settings', () => ({})));
const saveWorkouts = () => store.save('workouts', workouts);
const saveSettings = () => store.save('settings', settings);

function flatten(items, path = []) {
  const out = [];
  for (const n of items) {
    if (n.kind === 'group') {
      for (let r = 1; r <= n.reps; r++) out.push(...flatten(n.items, [...path, { i: r, n: n.reps }]));
    } else if (n.dur > 0) {
      out.push({ type: n.type, dur: n.dur, label: n.label, path });
    }
  }
  return out;
}
function stepsFor(w) {
  const s = flatten(w.items);
  if (w.skipLastRest) while (s.length && s[s.length - 1].type === 'rest') s.pop();
  return s;
}
const total = steps => steps.reduce((a, s) => a + s.dur, 0);

function findNode(items, id, parent = null) {
  for (let i = 0; i < items.length; i++) {
    const n = items[i];
    if (n.id === id) return { node: n, arr: items, index: i, parent };
    if (n.kind === 'group') { const r = findNode(n.items, id, n); if (r) return r; }
  }
  return null;
}
const cloneNode = n => n.kind === 'group'
  ? { ...n, id: uid(), items: n.items.map(cloneNode) }
  : { ...n, id: uid() };

// Width is time, height is effort: Go full, Light lower, Rest lowest.
function profileHTML(steps, cls = '') {
  const gap = steps.length > 120 ? ' dense' : steps.length > 48 ? ' tight' : '';
  return `<div class="profile ${cls}${gap}">${steps.map(s =>
    `<i class="t-${s.type}" style="flex:${s.dur}"></i>`).join('')}</div>`;
}
function legendHTML(steps) {
  return `<div class="legend">${TYPE_ORDER.map(t => {
    const sum = steps.filter(x => x.type === t).reduce((a, x) => a + x.dur, 0);
    return sum ? `<span class="t-${t}"><i></i>${TYPES[t].say}<b class="num">${fmt(sum)}</b></span>` : '';
  }).join('')}</div>`;
}
const countText = n => `${n} interval${n === 1 ? '' : 's'}`;

/* ───────────────────────── Screen wake lock ───────────────────────── */

let wakeLock = null, wakeState = 'off', wakePending = false;
async function requestWake() {
  if (document.visibilityState !== 'visible' || wakeLock || wakePending) return;
  if (!('wakeLock' in navigator)) {
    wakeState = window.isSecureContext ? 'unsupported' : 'insecure';
    return updateWakeUI();
  }
  wakePending = true;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeState = 'on';
    wakeLock.addEventListener('release', () => { wakeLock = null; wakeState = 'off'; updateWakeUI(); });
  } catch { wakeState = 'blocked'; }
  wakePending = false;
  updateWakeUI();
}
function wakeStatusText() {
  return {
    on: 'Screen stays on',
    off: 'Tap anywhere to keep screen on',
    blocked: 'Tap anywhere to keep screen on',
    insecure: 'Open over HTTPS to keep screen on',
    unsupported: 'Keep-screen-on not supported here',
  }[wakeState];
}
function updateWakeUI() {
  document.querySelectorAll('.wake-status').forEach(el => { el.textContent = wakeStatusText(); });
}
document.addEventListener('visibilitychange', requestWake);
document.addEventListener('pointerdown', requestWake, { passive: true });

/* ───────────────────────── Audio & voice ───────────────────────── */

let actx = null;
function unlockAudio() {
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
  if (!actx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) actx = new AC(); }
  if (actx && actx.state !== 'running') actx.resume();
  if ('speechSynthesis' in window) {
    const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u);
  }
}
function tone(freq, dur = 0.15, delay = 0, vol = 0.4, type = 'sine') {
  if (!settings.sound || !actx) return;
  const t0 = actx.currentTime + delay;
  const o = actx.createOscillator(), g = actx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(actx.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
const CUE = {
  go: () => { tone(1046, 0.16); tone(1568, 0.4, 0.12); },
  light: () => { tone(784, 0.16); tone(988, 0.35, 0.12); },
  rest: () => { tone(784, 0.2); tone(523, 0.5, 0.16); },
  prep: () => {},
  count: () => tone(880, 0.12, 0, 0.35, 'triangle'),
  done: () => [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.35, i * 0.14)),
};
function say(text) {
  if (!settings.voice || !('speechSynthesis' in window) || !text) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 1.05;
  speechSynthesis.speak(u);
}

/* ───────────────────────── App shell ───────────────────────── */

const app = $('#app');
const ui = { view: 'list', editId: null, targetId: null, flashId: null };
const curW = () => workouts.find(w => w.id === ui.editId);

function render() {
  if (ui.view === 'edit') renderEdit(); else renderList();
  watchTitle();
}
function commit() { saveWorkouts(); render(); }

function renderList() {
  app.className = 'view-list';
  app.dataset.wid = '';
  app.innerHTML = `
    <header class="bar">
      <div class="bar-title">Intervals</div>
      <div class="bar-actions">
        <button class="icon-btn" data-act="settings" aria-label="Settings">${ICON.sliders}</button>
        <button class="icon-btn" data-act="new" aria-label="New workout">${ICON.plus}</button>
      </div>
    </header>
    <h1 class="title">Intervals</h1>
    <section class="cards">
      ${workouts.length ? workouts.map(w => {
        const st = stepsFor(w);
        return `
        <article class="card" data-id="${w.id}">
          <button class="card-main" data-act="edit">
            <span class="card-title">${esc(w.name || 'Untitled')}</span>
            <span class="card-meta">${countText(st.length)}</span>
            <span class="card-dur num">${fmt(total(st))}</span>
          </button>
          <button class="play" data-act="play" aria-label="Start ${esc(w.name)}" ${st.length ? '' : 'disabled'}>${ICON.play}</button>
          <button class="card-tl" data-act="edit" aria-label="Edit">${profileHTML(st)}</button>
        </article>`;
      }).join('') : `<div class="empty-state">No workouts yet. Add one with the plus button.</div>`}
    </section>`;
  flash();
}

const summaryHTML = st => `
  <div class="summary-row"><span class="summary-total num">${fmt(total(st))}</span><span>${countText(st.length)}</span></div>
  ${profileHTML(st, 'lg')}
  ${legendHTML(st)}`;
const treeHTML = w => itemsHTML(w.items) || '<div class="group-empty">Nothing here yet. Add a block below.</div>';
const groupTotal = g => `${fmt(total(flatten(g.items)) * g.reps)} total`;
function addbarHTML() {
  const tgt = ui.targetId ? findNode(curW().items, ui.targetId)?.node : null;
  return `
    ${tgt ? `<button class="addbar-target" data-act="clear-target">Adding to Repeat ${tgt.reps}×${ICON.x}</button>` : ''}
    <div class="add-row">
      ${TYPE_ORDER.map(t => `<button data-act="add" data-type="${t}" class="t-${t}"><span class="plus">+</span>${TYPES[t].say}</button>`).join('')}
      <button data-act="add-group"><span class="plus">+</span>Repeat</button>
    </div>`;
}

function renderEdit() {
  const w = curW();
  if (!w) { ui.view = 'list'; return renderList(); }
  const tgt = ui.targetId ? findNode(w.items, ui.targetId)?.node : null;
  if (!tgt || tgt.kind !== 'group') ui.targetId = null;
  // Same workout already on screen: swap the tree only, so the bar, the name field and its keyboard stay put.
  if (app.className === 'view-edit' && app.dataset.wid === w.id) {
    $('.tree', app).innerHTML = treeHTML(w);
    refreshEdit();
    return flash();
  }
  const st = stepsFor(w);
  app.className = 'view-edit';
  app.dataset.wid = w.id;
  app.innerHTML = `
    <header class="bar">
      <button class="nav-back" data-act="back">${ICON.chev}Workouts</button>
      <div class="bar-title">${esc(w.name || 'Untitled')}</div>
      <div class="bar-actions">
        <button class="icon-btn" data-act="workout-menu" aria-label="Workout options">${ICON.more}</button>
        <button class="start-btn" data-act="play-cur" ${st.length ? '' : 'disabled'}>${ICON.play}Start</button>
      </div>
    </header>
    <input class="name-input" id="name" value="${esc(w.name)}" placeholder="Workout name" maxlength="40" enterkeyhint="done" autocomplete="off">
    <div class="summary">${summaryHTML(st)}</div>
    <section class="tree">${treeHTML(w)}</section>
    <div class="addbar">${addbarHTML()}</div>`;
  flash();
}

// In-place sync after a small edit: totals, repeat counts, add bar. No rows are rebuilt.
function refreshEdit() {
  const w = curW();
  if (!w || app.className !== 'view-edit') return;
  const st = stepsFor(w);
  $('.summary', app).innerHTML = summaryHTML(st);
  $('.start-btn', app).disabled = !st.length;
  $('.bar-title', app).textContent = w.name || 'Untitled';
  const name = $('#name');
  if (document.activeElement !== name && name.value !== w.name) name.value = w.name;
  app.querySelectorAll('.group').forEach(el => {
    const g = findNode(w.items, el.dataset.id)?.node;
    if (!g) return;
    el.classList.toggle('target', g.id === ui.targetId);
    const head = el.firstElementChild;
    $('.row-label', head).textContent = groupTotal(g);
    $('.reps', head).textContent = `${g.reps}×`;
  });
  $('.addbar', app).innerHTML = addbarHTML();
}
function syncRow(id) {
  const el = app.querySelector(`.row[data-id="${id}"]`);
  const n = el && findNode(curW().items, id)?.node;
  if (n) el.outerHTML = blockHTML(n);
}
function setTarget(id) {
  ui.targetId = id;
  refreshEdit();
}

// The large title collapses into the bar once it has scrolled underneath it.
// A passive listener doing one comparison; it never holds up the scroll itself.
let titleEdge = 0;
function watchTitle() {
  const bar = $('.bar', app), big = $('.title, .name-input', app);
  if (!bar || !big) return;
  titleEdge = big.offsetTop + big.offsetHeight - bar.offsetHeight;
  syncTitle();
}
function syncTitle() {
  const bar = $('.bar', app);
  if (bar) bar.classList.toggle('scrolled', scrollY > titleEdge);
}
window.addEventListener('scroll', syncTitle, { passive: true });

function flash() {
  if (!ui.flashId) return;
  const el = app.querySelector(`[data-id="${ui.flashId}"]`);
  ui.flashId = null;
  if (!el) return;
  el.classList.add('flash');
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

const itemsHTML = items => items.map(n => n.kind === 'group' ? groupHTML(n) : blockHTML(n)).join('');

function blockHTML(n) {
  const t = TYPES[n.type];
  return `
    <div class="row t-${n.type}" data-id="${n.id}">
      <button class="swatch-btn" data-act="cycle-type" aria-label="Change type, now ${t.say}"><i class="swatch"></i></button>
      <button class="row-main" data-act="edit-block">
        <span class="row-text">
          <span class="row-word">${t.say}</span>
          ${n.label ? `<span class="row-label">${esc(n.label)}</span>` : ''}
        </span>
        <span class="row-dur num">${fmt(n.dur)}</span>
      </button>
      <button class="more" data-act="node-menu" aria-label="More">${ICON.more}</button>
    </div>`;
}
function groupHTML(g) {
  return `
    <div class="group ${g.id === ui.targetId ? 'target' : ''}" data-id="${g.id}">
      <div class="group-head">
        <span class="row-text">
          <span class="row-word">Repeat</span>
          <span class="row-label">${groupTotal(g)}</span>
        </span>
        <div class="stepper">
          <button data-act="reps-dec" aria-label="Fewer rounds">${ICON.minus}</button>
          <span class="reps num">${g.reps}×</span>
          <button data-act="reps-inc" aria-label="More rounds">${ICON.plus}</button>
        </div>
        <button class="more" data-act="node-menu" aria-label="More">${ICON.more}</button>
      </div>
      <div class="group-body">
        ${itemsHTML(g.items) || '<div class="group-empty">Empty. Add blocks below.</div>'}
      </div>
    </div>`;
}

/* ───────────────────────── Undo toast ───────────────────────── */

let toastTimer = 0;
function showToast(text, undo) {
  $('#toast')?.remove();
  const el = document.createElement('div');
  el.id = 'toast';
  el.setAttribute('role', 'status');
  el.className = ui.view === 'edit' ? 'above-bar' : '';
  el.innerHTML = `<span>${esc(text)}</span>${undo ? '<button>Undo</button>' : ''}`;
  document.body.appendChild(el);
  el.getBoundingClientRect();
  el.classList.add('show');
  el.querySelector('button')?.addEventListener('click', () => { hideToast(); undo(); });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, 5000);
}
function hideToast() {
  const el = $('#toast');
  if (!el) return;
  el.classList.remove('show');
  setTimeout(() => el.remove(), 250);
}
// Call before changing anything; call the result afterwards to offer Undo.
function undoable(text) {
  const snap = JSON.stringify(workouts);
  return () => showToast(text, () => { workouts = JSON.parse(snap); saveWorkouts(); render(); });
}

/* ───────────────────────── Actions ───────────────────────── */

function targetArr() {
  const w = curW();
  const t = ui.targetId ? findNode(w.items, ui.targetId)?.node : null;
  return t ? t.items : w.items;
}
function deleteNode(id) {
  const f = findNode(curW().items, id);
  if (!f) return;
  const done = undoable(`${f.node.kind === 'group' ? 'Repeat' : TYPES[f.node.type].say} deleted`);
  f.arr.splice(f.index, 1);
  commit(); done();
}
function duplicateNode(id) {
  const f = findNode(curW().items, id);
  if (!f) return;
  const c = cloneNode(f.node);
  f.arr.splice(f.index + 1, 0, c);
  ui.flashId = c.id; commit();
}
function dupWorkout(id, open) {
  const w = workouts.find(x => x.id === id);
  const c = { ...w, id: uid(), name: w.name + ' copy', items: w.items.map(cloneNode) };
  workouts.splice(workouts.indexOf(w) + 1, 0, c);
  if (open) { ui.editId = c.id; ui.targetId = null; history.replaceState({ view: 'edit', id: c.id }, ''); scrollTo(0, 0); }
  else ui.flashId = c.id;
  commit();
}
function delWorkout(id) {
  const i = workouts.findIndex(x => x.id === id);
  if (i < 0) return;
  const [w] = workouts.splice(i, 1);
  if (ui.view === 'edit' && ui.editId === id) { saveWorkouts(); actions.back(); ui.view = 'list'; } else commit();
  // Undo puts back just this workout where it was, leaving anything changed in the meantime alone.
  showToast(`“${w.name || 'Untitled'}” deleted`, () => {
    if (workouts.some(x => x.id === w.id)) return;
    workouts.splice(Math.min(i, workouts.length), 0, w);
    ui.flashId = w.id;
    commit();
  });
}
function focusName() {
  setTimeout(() => { const n = $('#name'); if (n) { n.focus(); n.select(); } }, 150);
}

/* ───────────────────────── Navigation ───────────────────────── */

function showEdit(id) { ui.view = 'edit'; ui.editId = id; ui.targetId = null; render(); scrollTo(0, 0); }
function showList() { ui.view = 'list'; render(); scrollTo(0, ui.listY || 0); }
// Slide between screens like a native push. Skipped when iOS already animated the swipe itself.
function navigate(dir, apply, uaDidIt) {
  if (uaDidIt || !document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return apply();
  const root = document.documentElement;
  root.dataset.nav = dir;
  document.startViewTransition(apply).finished.catch(() => {}).finally(() => { delete root.dataset.nav; });
}
window.addEventListener('popstate', e => {
  if (run) return;
  if (sheetRoot.classList.contains('open')) closeSheet();
  const s = e.state;
  if (s?.view === 'edit' && workouts.some(w => w.id === s.id)) navigate('fwd', () => showEdit(s.id), e.hasUAVisualTransition);
  else if (ui.view !== 'list' || app.className !== 'view-list') navigate('back', showList, e.hasUAVisualTransition);
});

const actions = {
  settings: () => openSettings(),
  new() {
    const w = { id: uid(), name: 'New workout', skipLastRest: true,
      items: [group(4, [block('go', 30), block('rest', 30)])] };
    workouts.unshift(w); saveWorkouts();
    actions.edit(w.id); focusName();
  },
  edit(id) {
    ui.listY = scrollY;
    history.pushState({ view: 'edit', id }, '');
    navigate('fwd', () => showEdit(id));
  },
  play(id) { startWorkout(workouts.find(w => w.id === id)); },
  // Going back is a real history step, so the iOS edge swipe does the same thing as the button.
  back() { if (history.state?.view === 'edit') history.back(); else navigate('back', showList); },
  'play-cur'() { startWorkout(curW()); },
  add(id, b) {
    const t = b.dataset.type, n = block(t, DEFAULT_DUR[t]);
    targetArr().push(n); ui.flashId = n.id; commit();
  },
  'add-group'() {
    const g = group(3, []);
    targetArr().push(g); ui.targetId = g.id; ui.flashId = g.id; commit();
  },
  'clear-target'() { setTarget(null); },
  'reps-dec'(id) { const n = findNode(curW().items, id).node; n.reps = Math.max(1, n.reps - 1); saveWorkouts(); refreshEdit(); },
  'reps-inc'(id) { const n = findNode(curW().items, id).node; n.reps = Math.min(99, n.reps + 1); saveWorkouts(); refreshEdit(); },
  'cycle-type'(id) {
    const n = findNode(curW().items, id).node;
    n.type = TYPE_ORDER[(TYPE_ORDER.indexOf(n.type) + 1) % TYPE_ORDER.length];
    saveWorkouts(); syncRow(id); refreshEdit();
  },
  'edit-block'(id) { openBlockSheet(id); },
  'node-menu'(id) { openNodeMenu(id); },
  'workout-menu'() { openWorkoutMenu(); },
};

app.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  // The repeat you last touched is where the add bar puts new blocks.
  if (ui.view === 'edit' && !e.target.closest('.addbar, .bar, .name-input')) {
    const g = e.target.closest('.tree') ? e.target.closest('.group') : null;
    const id = g ? g.dataset.id : null;
    if (id !== ui.targetId) setTarget(id);
  }
  if (!b || b.disabled) return;
  const id = b.closest('[data-id]')?.dataset.id;
  actions[b.dataset.act]?.(id, b, e);
});

app.addEventListener('input', e => {
  if (e.target.id === 'name') {
    curW().name = e.target.value; saveWorkouts();
    $('.bar-title', app).textContent = e.target.value || 'Untitled';
  }
});
app.addEventListener('keydown', e => {
  if (e.target.id === 'name' && e.key === 'Enter') e.target.blur();
});

/* ───────────────────────── Gestures: swipe, hold, drag ─────────────────────────
   Swipe a workout or block left to delete it; the toast offers Undo for a few seconds.
   Swipe a block right to duplicate it.
   Press and hold a block, repeat or workout, then drag to move it.
   Press and hold a workout without moving to open its menu (which also has Move up / Move down). */

const SLOP = 8, HOLD_MS = 450, SWIPE_TRIGGER = 88;
const EASE = 'cubic-bezier(.2, .9, .25, 1)';
let gest = null, suppressUntil = 0, animating = false;
const motionOK = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;
const buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };

window.addEventListener('click', e => {
  if (performance.now() < suppressUntil) { e.stopPropagation(); e.preventDefault(); }
}, true);
app.addEventListener('contextmenu', e => e.preventDefault());
// Only needed to hold the page still once a drag or swipe has begun. Scoped to the lists,
// so sheets, wheels and the timer never wait on script before they move.
app.addEventListener('touchmove', e => {
  if (gest && gest.mode !== 'pending' && e.cancelable) e.preventDefault();
}, { passive: false });

app.addEventListener('pointerdown', e => {
  if (gest || animating || e.button || run) return;
  if (e.target.closest('.stepper, .more, input')) return;
  const hit = e.target.closest('.row, .group-head, .card');
  if (!hit) return;
  const el = hit.classList.contains('group-head') ? hit.parentElement : hit;
  gest = { el, id: el.dataset.id, card: el.classList.contains('card'), mode: 'pending', moved: false,
    x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: e.timeStamp, vx: 0 };
  gest.timer = setTimeout(beginDrag, HOLD_MS);
});
window.addEventListener('pointermove', e => {
  if (!gest) return;
  const g = gest;
  const dt = e.timeStamp - g.t;
  if (dt > 0) g.vx = g.vx * 0.6 + ((e.clientX - g.x) / dt) * 0.4;
  g.x = e.clientX; g.y = e.clientY; g.t = e.timeStamp;
  const dx = g.x - g.x0, dy = g.y - g.y0;
  if (g.mode === 'pending') {
    // A swipe has to start clearly sideways; anything diagonal is left to the scroller.
    // Workouts only swipe left, which also keeps clear of the browser's back swipe.
    const sideways = Math.abs(dx) > SLOP + 4 && Math.abs(dx) > Math.abs(dy) * 2;
    if (sideways && (dx < 0 || !g.card)) {
      clearTimeout(g.timer);
      g.mode = 'swipe';
      g.rect = g.el.getBoundingClientRect();
      g.trig = g.card ? Math.max(96, g.rect.width * 0.3) : SWIPE_TRIGGER;
      g.clipTop = Math.max(g.rect.top, $('.bar', app)?.getBoundingClientRect().bottom || 0);
      g.el.classList.add('swiping');
    } else if (Math.hypot(dx, dy) > SLOP) {
      clearTimeout(g.timer); gest = null; return;
    }
  }
  if (g.mode === 'swipe') moveSwipe(g, dx);
  if (g.mode === 'drag') { if (Math.hypot(dx, dy) > 6) g.moved = true; updateDrag(g); }
});
window.addEventListener('pointerup', e => endGesture(true, e));
window.addEventListener('pointercancel', e => endGesture(false, e));

function endGesture(ok, e) {
  const g = gest;
  if (!g) return;
  clearTimeout(g.timer);
  gest = null;
  if (g.mode === 'pending') return;
  suppressUntil = performance.now() + 350;
  if (g.mode === 'swipe') {
    const dx = g.card ? Math.min(0, g.x - g.x0) : g.x - g.x0;
    // A quick flick left counts too, unless the finger came to rest before lifting.
    const flick = dx < -40 && g.vx < -0.5 && e.timeStamp - g.t < 80;
    if (ok && dx < 0 && (-dx > g.trig || flick)) {
      return slideAway(g, () => (g.card ? delWorkout(g.id) : deleteNode(g.id)));
    }
    g.hint?.remove();
    if (ok && dx > g.trig) return duplicateNode(g.id);
    g.el.style.transition = `transform .25s ${EASE}`;
    g.el.style.transform = '';
    setTimeout(() => { g.el.style.transition = ''; g.el.classList.remove('swiping'); }, 260);
    return;
  }
  finishDrag(g, ok);
}

function moveSwipe(g, dx) {
  if (g.card) dx = Math.min(0, dx);
  const r = g.rect, left = g.card || dx < 0, w = Math.abs(dx), armed = w > g.trig;
  g.el.style.transform = `translateX(${dx}px)`;
  if (!g.hint) { g.hint = document.createElement('div'); document.body.appendChild(g.hint); }
  if (armed !== g.armed) { g.armed = armed; if (armed) buzz(8); }
  g.hint.className = `swipe-hint ${left ? 'del' : 'dup'}${armed ? ' armed' : ''}`;
  g.hint.textContent = left ? 'Delete' : 'Duplicate';
  Object.assign(g.hint.style, {
    display: w > 6 ? '' : 'none',
    top: g.clipTop + 'px', height: Math.max(0, r.bottom - g.clipTop) + 'px',
    left: (left ? r.right + dx + 6 : r.left) + 'px', width: Math.max(0, w - 6) + 'px',
  });
}

// A confirmed delete: the item leaves to the left, the gap closes, then the data changes.
function slideAway(g, remove) {
  const el = g.el, hint = g.hint, r = g.rect;
  const finish = () => { hint?.remove(); animating = false; remove(); };
  if (!motionOK()) return finish();
  animating = true;
  suppressUntil = performance.now() + 500;
  el.style.transition = 'transform .18s ease-in';
  el.style.transform = `translateX(${-(r.width + 24)}px)`;
  if (hint) {
    hint.classList.add('armed');
    hint.style.transition = 'left .18s ease-in, width .18s ease-in, height .2s';
    hint.style.left = r.left + 'px'; hint.style.width = r.width + 'px';
  }
  setTimeout(() => {
    Object.assign(el.style, { height: el.offsetHeight + 'px', overflow: 'hidden' });
    el.getBoundingClientRect();
    el.style.transition = 'height .2s, min-height .2s, padding .2s, border-width .2s';
    Object.assign(el.style, { height: '0', minHeight: '0', paddingTop: '0', paddingBottom: '0', borderTopWidth: '0' });
    if (hint) hint.style.height = '0';
    setTimeout(finish, 200);
  }, 180);
}

function beginDrag() {
  const g = gest;
  if (!g || g.mode !== 'pending') return;
  g.mode = 'drag';
  buzz(10);
  document.body.classList.add('dragging');
  if (g.card) return beginCardDrag(g);
  const r = g.el.getBoundingClientRect();
  g.offY = g.y - r.top;
  g.ghost = g.el.cloneNode(true);
  g.ghost.classList.add('drag-ghost');
  g.ghost.classList.remove('target', 'flash');
  Object.assign(g.ghost.style, { width: r.width + 'px', left: r.left + 'px', top: '0px' });
  document.body.appendChild(g.ghost);
  g.line = document.createElement('div');
  g.line.className = 'drop-line';
  document.body.appendChild(g.line);
  g.el.classList.add('drag-src');
  dragLoop();
}

function dragLoop() {
  const g = gest;
  if (!g || g.mode !== 'drag') return;
  if (g.moved) {
    const top = 110, bottom = innerHeight - 150;
    if (g.y < top) scrollBy(0, -(top - g.y) / 5);
    else if (g.y > bottom) scrollBy(0, (g.y - bottom) / 5);
  }
  updateDrag(g);
  g.raf = requestAnimationFrame(dragLoop);
}

function updateDrag(g) {
  if (g.card) return updateCardDrag(g);
  g.ghost.style.transform = `translateY(${g.y - g.offY}px) scale(1.02)`;
  const slot = pickSlot(dropGaps(g), g.y, g.slot);
  if (g.slot && slot && slot.pid !== g.slot.pid && g.moved) buzz(5);
  g.slot = slot;
  // The repeat that would receive the item lights its rail, so the depth is never a guess.
  const into = g.moved && slot?.pid ? app.querySelector(`.group[data-id="${slot.pid}"]`) : null;
  if (into !== g.into) {
    g.into?.classList.remove('drop-into');
    into?.classList.add('drop-into');
    g.into = into;
  }
  if (slot && g.moved) {
    Object.assign(g.line.style, { display: 'block', top: slot.y - 1 + 'px', left: slot.left + 'px', width: slot.width + 'px' });
  } else g.line.style.display = 'none';
}

/* Where a dragged item can land.
   Rows touch, so every gap between two rows is one line on screen. Most gaps mean one thing.
   The gap under the last row of a repeat means several: still inside that repeat, or just after
   it, once for every repeat that ends on that line. Such a gap carries one candidate per level,
   innermost first, and the finger's side of the line picks between them (see pickSlot). */
function dropGaps(g) {
  const gaps = [];
  let ends = null; // repeats that have just closed, waiting for the slot that follows them
  const put = (y, slot) => { gaps.push({ y, cands: ends ? [...ends, slot] : [slot] }); ends = null; };
  const walk = (c, pid) => {
    const cr = c.getBoundingClientRect();
    const left = c.firstElementChild.getBoundingClientRect().left;
    const slot = index => ({ pid, index, left, width: cr.right - left });
    const kids = [...c.children].filter(k => k.dataset.id);
    kids.forEach((k, i) => {
      put(k.getBoundingClientRect().top, slot(i));
      // Nothing can be dropped inside the item being dragged.
      if (k !== g.el && k.classList.contains('group')) walk(k.lastElementChild, k.dataset.id);
    });
    const end = slot(kids.length);
    // An empty repeat is also entered from just under its header.
    if (pid && !kids.length) put(cr.top, end);
    if (pid) ends = [...(ends || []), end];
    else put(cr.bottom, end);
  };
  const tree = app.querySelector('.tree');
  if (tree?.firstElementChild) walk(tree, null);
  return gaps;
}

// The nearest gap wins. Where it has several levels, above the line is inside the repeat and
// below it is outside, so overshooting the end of a repeat always lands outside it. Levels in
// between (a repeat that ends its parent) take a band around the line itself.
const STICK = 4; // px the finger must travel past a level boundary before the level changes
function pickSlot(gaps, y, prev) {
  let gap = null;
  for (const p of gaps) if (!gap || Math.abs(p.y - y) < Math.abs(gap.y - y)) gap = p;
  if (!gap) return null;
  const c = gap.cands, n = c.length, band = Math.min(20, 5 * (n - 1));
  const at = d => n === 1 ? 0 : n === 2 ? (d < 0 ? 0 : 1)
    : d < -band ? 0 : d >= band ? n - 1 : 1 + Math.min(n - 3, Math.floor((d + band) / (2 * band) * (n - 2)));
  const d = y - gap.y;
  let i = at(d);
  if (prev && n > 1) {
    const same = s => s.pid === prev.pid && s.index === prev.index;
    if (!same(c[i])) for (const k of [at(d - STICK), at(d + STICK)]) if (same(c[k])) i = k;
  }
  return { ...c[i], y: gap.y };
}

function finishDrag(g, ok) {
  cancelAnimationFrame(g.raf);
  document.body.classList.remove('dragging');
  if (g.card) return finishCardDrag(g, ok);
  g.ghost.remove(); g.line.remove();
  g.into?.classList.remove('drop-into');
  g.el.classList.remove('drag-src');
  if (!ok || !g.moved) return;
  const s = g.slot;
  if (!s) return;
  let to = s.index;
  const items = curW().items;
  const f = findNode(items, g.id);
  const dest = s.pid ? findNode(items, s.pid)?.node.items : items;
  if (!f || !dest) return;
  // Dropped back where it was: nothing to save or redraw.
  if (f.arr === dest && (to === f.index || to === f.index + 1)) return;
  f.arr.splice(f.index, 1);
  if (f.arr === dest && f.index < to) to--;
  dest.splice(to, 0, f.node);
  ui.flashId = g.id;
  commit();
}

/* Workouts are a flat list, so the held one moves in place and the others step aside as it passes:
   what you see while dragging is the order you get on release. Positions are measured once, in
   layout coordinates, so neither the transforms nor the edge auto-scroll disturb them. */

function beginCardDrag(g) {
  g.kids = [...g.el.parentElement.children].filter(k => k.dataset.id);
  g.from = g.to = g.kids.indexOf(g.el);
  g.tops = g.kids.map(k => k.offsetTop);
  g.hs = g.kids.map(k => k.offsetHeight);
  g.sy0 = scrollY;
  g.dy = 0;
  g.el.classList.add('lifted');
  if (motionOK()) for (const k of g.kids) if (k !== g.el) k.style.transition = `transform .22s ${EASE}`;
  dragLoop();
}

function updateCardDrag(g) {
  const n = g.kids.length, h = g.hs[g.from];
  const top = clamp(g.tops[g.from] + (g.y - g.y0) + (scrollY - g.sy0),
    g.tops[0] - 10, g.tops[n - 1] + g.hs[n - 1] - h + 10);
  g.dy = top - g.tops[g.from];
  g.el.style.transform = `translateY(${g.dy}px)`;
  // A neighbour gives way once the held card's leading edge passes its middle.
  let to = g.from;
  g.kids.forEach((k, i) => {
    if (i === g.from) return;
    const mid = g.tops[i] + g.hs[i] / 2;
    let shift = 0;
    if (i < g.from && top < mid) { shift = h; to--; }
    else if (i > g.from && top + h > mid) { shift = -h; to++; }
    k.style.transform = shift ? `translateY(${shift}px)` : '';
  });
  if (to !== g.to) { g.to = to; buzz(5); }
}

function finishCardDrag(g, ok) {
  const clear = () => {
    for (const k of g.kids) k.style.transition = k.style.transform = '';
    g.el.classList.remove('lifted', 'settling');
  };
  if (!g.moved) { clear(); if (ok) openCardMenu(g.id); return; }
  const from = g.from, to = ok ? g.to : from;
  if (!ok) for (const k of g.kids) if (k !== g.el) k.style.transform = '';
  // Where the held card's slot now is, given the neighbours that moved past it.
  let rest = 0;
  for (let i = from + 1; i <= to; i++) rest += g.hs[i];
  for (let i = to; i < from; i++) rest -= g.hs[i];
  const done = () => {
    animating = false;
    clear();
    if (to === from) return;
    workouts.splice(to, 0, workouts.splice(from, 1)[0]);
    commit();
  };
  if (!motionOK()) return done();
  animating = true;
  suppressUntil = performance.now() + 400;
  g.el.classList.add('settling');
  g.el.style.transition = `transform .2s ${EASE}, background-color .2s, box-shadow .2s`;
  g.el.style.transform = `translateY(${rest}px)`;
  setTimeout(done, 210);
}

/* ───────────────────────── Bottom sheets ───────────────────────── */

const sheetRoot = $('#sheet-root');
let sheetHandler = null;

function openSheet(html, onAct, style = '') {
  sheetRoot.innerHTML = `<div class="backdrop" data-sact="close"></div>
    <div class="sheet" role="dialog" style="${style}"><div class="sheet-grab"></div>${html}</div>`;
  sheetHandler = onAct;
  sheetRoot.getBoundingClientRect();
  sheetRoot.classList.add('open');
}
function closeSheet() {
  const sh = $('.sheet', sheetRoot);
  if (sh) { sh.style.transition = ''; sh.style.transform = ''; }
  sheetRoot.classList.remove('open');
  sheetHandler = null;
  document.activeElement?.blur?.();
  setTimeout(() => { if (!sheetRoot.classList.contains('open')) sheetRoot.innerHTML = ''; }, 300);
}
sheetRoot.addEventListener('click', e => {
  const b = e.target.closest('[data-sact]');
  if (!b) return;
  if (b.dataset.sact === 'close') return closeSheet();
  sheetHandler?.(b.dataset.sact, b);
});

// Pull a sheet down to dismiss it. It follows the finger and closes on distance or a flick.
let sdrag = null;
sheetRoot.addEventListener('pointerdown', e => {
  const sh = e.target.closest('.sheet');
  if (!sh || e.button || e.target.closest('.wheel, input, .seg')) return;
  sdrag = { sh, y0: e.clientY, y: e.clientY, t: e.timeStamp, v: 0, on: false };
});
window.addEventListener('pointermove', e => {
  const d = sdrag;
  if (!d) return;
  const dt = e.timeStamp - d.t;
  if (dt > 0) d.v = d.v * 0.6 + ((e.clientY - d.y) / dt) * 0.4;
  d.y = e.clientY; d.t = e.timeStamp;
  const dy = d.y - d.y0;
  if (!d.on) { if (dy < 8) return; d.on = true; d.sh.style.transition = 'none'; }
  d.sh.style.transform = `translateY(${Math.max(0, dy)}px)`;
});
function endSheetDrag(ok) {
  const d = sdrag;
  sdrag = null;
  if (!d || !d.on) return;
  suppressUntil = performance.now() + 350;
  const dy = d.y - d.y0;
  if (ok && (dy > 120 || (dy > 24 && d.v > 0.5))) return closeSheet();
  d.sh.style.transition = ''; d.sh.style.transform = '';
}
window.addEventListener('pointerup', () => endSheetDrag(true));
window.addEventListener('pointercancel', () => endSheetDrag(false));

const WH = 44; // wheel row height, matches .wi in CSS
function wheelHTML(id, max) {
  let s = `<div class="wheel" id="${id}"><div class="wsp"></div>`;
  for (let i = 0; i <= max; i++) s += `<div class="wi">${i}</div>`;
  return s + '<div class="wsp"></div></div>';
}

function openBlockSheet(id) {
  const n = findNode(curW().items, id)?.node;
  if (!n) return;
  openSheet(`
    <div class="seg">${TYPE_ORDER.map(t =>
      `<button data-sact="type" data-type="${t}" class="t-${t}">${TYPES[t].say}</button>`).join('')}</div>
    <div class="wheels">
      ${wheelHTML('wh-min', 99)}${wheelHTML('wh-sec', 59)}
      <span class="wu wu-m">min</span><span class="wu wu-s">sec</span>
    </div>
    <input class="label-input" id="sd-label" placeholder="Label (optional)" maxlength="24" value="${esc(n.label)}" enterkeyhint="done" autocomplete="off">
    <button class="sheet-done" data-sact="close">Done</button>`,
    (act, b) => { if (act === 'type') { n.type = b.dataset.type; sync(); saveWorkouts(); syncRow(id); refreshEdit(); } });
  const sheet = $('.sheet', sheetRoot);
  const sync = () => sheet.querySelectorAll('[data-sact=type]').forEach(x => x.classList.toggle('on', x.dataset.type === n.type));
  sync();

  const wm = $('#wh-min'), ws = $('#wh-sec');
  wm.scrollTop = Math.floor(n.dur / 60) * WH;
  ws.scrollTop = (n.dur % 60) * WH;
  let settle = 0;
  const read = () => {
    const m = clamp(Math.round(wm.scrollTop / WH), 0, 99), s = clamp(Math.round(ws.scrollTop / WH), 0, 59);
    const d = Math.max(1, m * 60 + s);
    n.dur = d;
    // Nothing is written or redrawn while the wheel is moving; only once it comes to rest.
    clearTimeout(settle);
    settle = setTimeout(() => {
      saveWorkouts(); syncRow(id); refreshEdit();
      if (wm.isConnected && m === 0 && s === 0) ws.scrollTo({ top: WH, behavior: 'smooth' });
    }, 160);
  };
  for (const w of [wm, ws]) {
    w.addEventListener('scroll', read, { passive: true });
    w.addEventListener('click', e => {
      const it = e.target.closest('.wi');
      if (it) w.scrollTo({ top: Number(it.textContent) * WH, behavior: 'smooth' });
    });
  }
  const label = $('#sd-label');
  label.addEventListener('input', () => { n.label = label.value; saveWorkouts(); syncRow(id); });
  label.addEventListener('keydown', e => { if (e.key === 'Enter') label.blur(); });
}

function openNodeMenu(id) {
  const w = curW();
  const f = findNode(w.items, id);
  if (!f) return;
  const { node, arr, index, parent } = f;
  const prevIsGroup = index > 0 && arr[index - 1].kind === 'group';
  const opts = [
    node.kind === 'group' ? ['ungroup', 'Remove repeat, keep blocks', true] : ['wrap', 'Repeat this block', true],
    ['up', 'Move up', index > 0],
    ['down', 'Move down', index < arr.length - 1],
    ['into', 'Move into repeat above', prevIsGroup],
    ['out', 'Move out of repeat', !!parent],
    ['dup', 'Duplicate', true],
    ['del', 'Delete', true],
  ].filter(o => o[2]);
  openSheet(`
    <div class="action-list">${opts.map(o => `<button data-sact="${o[0]}"${o[0] === 'del' ? ' class="danger"' : ''}>${o[1]}</button>`).join('')}</div>
    <button class="sheet-cancel" data-sact="close">Cancel</button>`,
    act => {
      if (act === 'dup') { closeSheet(); return duplicateNode(id); }
      if (act === 'del') { closeSheet(); return deleteNode(id); }
      switch (act) {
        case 'up': arr.splice(index - 1, 0, arr.splice(index, 1)[0]); break;
        case 'down': arr.splice(index + 1, 0, arr.splice(index, 1)[0]); break;
        case 'into': arr.splice(index, 1); arr[index - 1].items.push(node); break;
        case 'out': {
          arr.splice(index, 1);
          const pf = findNode(w.items, parent.id);
          pf.arr.splice(pf.index + 1, 0, node);
          break;
        }
        case 'wrap': { const g = group(2, [node]); arr.splice(index, 1, g); ui.targetId = g.id; break; }
        case 'ungroup': arr.splice(index, 1, ...node.items); break;
      }
      closeSheet(); commit();
    });
}

function openWorkoutMenu() {
  const w = curW();
  openSheet(`
    <div class="set-group">
      <label class="set-row"><span>Skip the rest at the very end</span>
        <input type="checkbox" class="switch" data-sact="skip" ${w.skipLastRest ? 'checked' : ''}></label>
    </div>
    <div class="action-list spaced">
      <button data-sact="dup">Duplicate workout</button>
      <button data-sact="del" class="danger">Delete workout</button>
    </div>
    <button class="sheet-done" data-sact="close">Done</button>`,
    (act, b) => {
      if (act === 'skip') { w.skipLastRest = b.checked; commit(); }
      if (act === 'dup') { closeSheet(); dupWorkout(w.id, true); }
      if (act === 'del') { closeSheet(); delWorkout(w.id); }
    });
}

function openCardMenu(id) {
  const i = workouts.findIndex(w => w.id === id);
  const opts = [['rename', 'Rename'], i > 0 && ['up', 'Move up'], i < workouts.length - 1 && ['down', 'Move down'],
    ['dup', 'Duplicate'], ['del', 'Delete']].filter(Boolean);
  openSheet(`
    <div class="action-list">${opts.map(o =>
      `<button data-sact="${o[0]}"${o[0] === 'del' ? ' class="danger"' : ''}>${o[1]}</button>`).join('')}</div>
    <button class="sheet-cancel" data-sact="close">Cancel</button>`,
    act => {
      closeSheet();
      if (act === 'rename') { actions.edit(id); focusName(); }
      if (act === 'up' || act === 'down') {
        workouts.splice(i + (act === 'up' ? -1 : 1), 0, workouts.splice(i, 1)[0]);
        ui.flashId = id; commit();
      }
      if (act === 'dup') dupWorkout(id, false);
      if (act === 'del') delWorkout(id);
    });
}

function openSettings() {
  openSheet(`
    <h2>Settings</h2>
    <div class="set-group">
    <div class="set-row"><span>Get-ready countdown</span>
      <div class="seg small">${[0, 3, 5, 10].map(s =>
        `<button data-sact="prep" data-s="${s}" class="${settings.prep === s ? 'on' : ''}">${s ? s + 's' : 'Off'}</button>`).join('')}</div></div>
    <label class="set-row"><span>Beeps</span><input type="checkbox" class="switch" data-sact="sound" ${settings.sound ? 'checked' : ''}></label>
    <label class="set-row"><span>Voice callouts</span><input type="checkbox" class="switch" data-sact="voice" ${settings.voice ? 'checked' : ''}></label>
    ${wakeState === 'insecure' || wakeState === 'unsupported'
      ? `<div class="set-row"><span>Screen</span><span class="muted wake-status">${wakeStatusText()}</span></div>` : ''}
    </div>
    <button class="sheet-done" data-sact="close">Done</button>`,
    (act, b) => {
      if (act === 'prep') {
        settings.prep = Number(b.dataset.s);
        sheetRoot.querySelectorAll('[data-sact=prep]').forEach(x => x.classList.toggle('on', x === b));
      }
      if (act === 'sound' || act === 'voice') settings[act] = b.checked;
      saveSettings();
    });
}

/* ───────────────────────── Timer engine ───────────────────────── */

let run = null;

function startWorkout(w) {
  if (!w) return;
  const steps = stepsFor(w);
  if (!steps.length) return;
  hideToast();
  unlockAudio();
  requestWake();
  const seq = settings.prep > 0 ? [{ type: 'prep', dur: settings.prep, label: '', path: [] }, ...steps] : steps;
  const offsets = [];
  let acc = 0;
  for (const s of seq) { offsets.push(acc); if (s.type !== 'prep') acc += s.dur; }
  run = { w, steps: seq, offsets, workTotal: acc, idx: 0, endAt: performance.now() + seq[0].dur * 1000,
    remain: seq[0].dur * 1000, paused: false, lastSec: null, raf: 0, done: false };
  buildRunDOM();
  enterStep();
  run.raf = requestAnimationFrame(tick);
}

// Every node inside #run exists twice (once per layer), so updates go through this.
const runEach = (sel, fn) => document.querySelectorAll('#run ' + sel).forEach(fn);

function buildRunDOM() {
  $('#run')?.remove();
  const el = document.createElement('div');
  el.id = 'run';
  const prof = profileHTML(run.steps.filter(s => s.type !== 'prep'));
  const layer = `
    <div class="run-top">
      <button class="run-close" data-ract="close" aria-label="End workout">${ICON.x}</button>
      <div class="run-round"></div>
      <div class="run-total num"></div>
    </div>
    <div class="run-center">
      <div class="run-word"></div>
      <div class="run-num"></div>
      <div class="run-label"></div>
    </div>
    <div class="run-bottom">
      <div class="run-next"></div>
      <div class="run-progress">${prof}<div class="run-ahead">${prof}</div></div>
      <div class="run-controls">
        <button class="run-step" data-ract="prev" aria-label="Previous">${ICON.prev}</button>
        <button class="run-play" data-ract="toggle" aria-label="Pause">${ICON.pause}</button>
        <button class="run-step" data-ract="next" aria-label="Skip">${ICON.next}</button>
      </div>
    </div>`;
  // The colour layer sits on top and is clipped away from the top as the interval runs down.
  el.innerHTML = `<div class="run-layer under" aria-hidden="true">${layer}</div><div class="run-layer over">${layer}</div>`;
  document.body.appendChild(el);
  document.body.classList.add('running');

  // Tap anywhere to pause or resume. Swipe left to skip, right to go back.
  let sx = 0, sy = 0, swipedAt = 0;
  el.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; });
  el.addEventListener('pointerup', e => {
    if (!run || run.done) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      swipedAt = performance.now();
      runAct(dx < 0 ? 'next' : 'prev');
    }
  });
  el.addEventListener('click', e => {
    if (!run || performance.now() - swipedAt < 400) return;
    const b = e.target.closest('[data-ract]');
    if (b) runAct(b.dataset.ract, b);
    else if (!run.done) runAct('toggle');
  });
}

function runAct(act, b) {
  unlockAudio();
  const now = performance.now();
  switch (act) {
    case 'toggle': setPaused(!run.paused); break;
    case 'prev': {
      const s = run.steps[run.idx];
      const elapsed = s.dur * 1000 - run.remain;
      if (elapsed < 2500 && run.idx > 0) run.idx--;
      jumpTo(run.idx, now);
      break;
    }
    case 'next':
      if (run.idx < run.steps.length - 1) jumpTo(run.idx + 1, now); else finish();
      break;
    case 'close':
      if (b.classList.contains('arm')) return endRun();
      runEach('.run-close', x => { x.classList.add('arm'); x.textContent = 'End'; });
      setTimeout(() => runEach('.run-close', x => { x.classList.remove('arm'); x.innerHTML = ICON.x; }), 2500);
      break;
    case 'close-now': endRun(); break;
    case 'again': { const w = run.w; endRun(); startWorkout(w); break; }
  }
}

function jumpTo(i, now) {
  run.idx = i;
  run.remain = run.steps[i].dur * 1000;
  run.endAt = now + run.remain;
  enterStep();
  draw();
}

function setPaused(p) {
  run.paused = p;
  if (!p) run.endAt = performance.now() + run.remain;
  $('#run').classList.toggle('paused', p);
  runEach('.run-play', t => {
    t.innerHTML = p ? ICON.play : ICON.pause;
    t.setAttribute('aria-label', p ? 'Resume' : 'Pause');
  });
  syncLabel();
  if (p && 'speechSynthesis' in window) speechSynthesis.cancel();
}
function syncLabel() {
  const text = run.paused ? 'Paused' : run.steps[run.idx].label || '';
  runEach('.run-label', l => { l.textContent = text; });
}

function roundText(path) {
  const levels = path.filter(p => p.n > 1);
  if (!levels.length) return '';
  if (levels.length === 1) return `Round ${levels[0].i} of ${levels[0].n}`;
  const names = ['Round', 'Set', 'Rep'];
  return levels.map((p, k) => `${names[k] || ''} ${p.i}/${p.n}`.trim()).join('    ');
}

function enterStep() {
  const s = run.steps[run.idx];
  const t = s.type === 'prep' ? PREP : TYPES[s.type];
  $('#run').style.setProperty('--rb', `var(--${s.type})`);
  const round = roundText(s.path);
  const nx = run.steps[run.idx + 1];
  const next = nx
    ? `<span class="cap">Next</span><span class="nx-name">${esc(nx.label || TYPES[nx.type].say)}</span><span class="nx-dur num">${fmtShort(nx.dur)}</span>`
    : `<span class="cap">Next</span><span class="nx-name">Finish</span>`;
  runEach('.run-word', e => { e.textContent = t.word; });
  runEach('.run-round', e => { e.textContent = round; });
  runEach('.run-next', e => { e.innerHTML = next; });
  syncLabel();
  run.lastSec = null;
  if (!run.paused) {
    CUE[s.type]();
    say(s.label ? `${t.say}. ${s.label}` : t.say);
  }
}

function tick() {
  if (!run || run.done) return;
  const now = performance.now();
  if (!run.paused) {
    let rem = run.endAt - now;
    if (rem <= 0) {
      if (run.idx >= run.steps.length - 1) return finish();
      // Advance (possibly several steps if the page was suspended).
      while (rem <= 0 && run.idx < run.steps.length - 1) {
        run.idx++;
        run.endAt += run.steps[run.idx].dur * 1000;
        rem = run.endAt - now;
      }
      if (rem <= 0) return finish();
      enterStep();
    }
    run.remain = rem;
  }
  draw();
  run.raf = requestAnimationFrame(tick);
}

function draw() {
  const s = run.steps[run.idx];
  const durMs = s.dur * 1000;
  const frac = clamp(run.remain / durMs, 0, 1);
  // The colour field stops at the black footer, so it drains over that height only.
  const field = $('#run .over .run-bottom').offsetTop;
  $('#run .over').style.clipPath = `inset(${((1 - frac) * field).toFixed(1)}px 0 0 0)`;

  const sec = Math.ceil(run.remain / 1000);
  if (sec !== run.lastSec) {
    if (!run.paused && run.lastSec !== null && sec >= 1 && sec <= 3 && s.dur > 3) CUE.count();
    run.lastSec = sec;
    const text = sec >= 60 ? fmt(sec) : String(sec);
    const size = text.length > 5 ? ' l3' : text.length > 4 ? ' l2' : text.length > 2 ? ' l1' : '';
    runEach('.run-num', n => { n.textContent = text; n.className = 'run-num' + size; });
  }

  const done = run.offsets[run.idx] + (s.type === 'prep' ? 0 : (durMs - run.remain) / 1000);
  const left = fmt(Math.ceil(run.workTotal - done));
  if (left !== run.lastLeft) { run.lastLeft = left; runEach('.run-total', e => { e.textContent = left; }); }
  const pct = run.workTotal ? clamp(done / run.workTotal, 0, 1) * 100 : 0;
  // What is left stays bright; what is done dims.
  runEach('.run-ahead', e => { e.style.clipPath = `inset(0 0 0 ${pct.toFixed(3)}%)`; });
}

function finish() {
  run.done = true;
  cancelAnimationFrame(run.raf);
  const el = $('#run');
  const steps = run.steps.filter(s => s.type !== 'prep');
  el.className = 'finished';
  el.innerHTML = `
    <div class="done">
      <div class="done-cap">Done</div>
      <div class="done-name">${esc(run.w.name || 'Untitled')}</div>
      <div class="done-total num${run.workTotal >= 3600 ? ' long' : ''}">${fmt(run.workTotal)}</div>
      ${profileHTML(steps, 'xl')}
      ${legendHTML(steps)}
      <div class="done-actions">
        <button class="btn-primary" data-ract="again">Again</button>
        <button class="btn-quiet" data-ract="close-now">Close</button>
      </div>
    </div>`;
  CUE.done();
  say('Workout complete.');
}

function endRun() {
  if (!run) return;
  cancelAnimationFrame(run.raf);
  run = null;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  $('#run')?.remove();
  document.body.classList.remove('running');
  render();
}

/* ───────────────────────── Boot ───────────────────────── */

// Home Screen apps stay frozen in the background, so check for a newer build whenever the app comes forward.
const fileSig = () => Promise.all(['index.html', 'app.js', 'styles.css']
  .map(f => fetch(f, { cache: 'no-store' }).then(r => r.ok ? r.text() : Promise.reject())))
  .then(t => t.join('\u0000'));
let bootSig = null;
fileSig().then(s => { bootSig = s; }).catch(() => {});
async function checkForUpdate() {
  if (document.visibilityState !== 'visible' || !bootSig || run) return;
  try {
    const now = await fileSig();
    const busy = run || gest || animating || $('#toast') || sheetRoot.classList.contains('open') || document.activeElement?.tagName === 'INPUT';
    if (now !== bootSig && !busy) location.reload();
  } catch {}
}
document.addEventListener('visibilitychange', checkForUpdate);
window.addEventListener('pageshow', checkForUpdate);

if (history.state?.view === 'edit' && workouts.some(w => w.id === history.state.id)) {
  ui.view = 'edit'; ui.editId = history.state.id;
}
render();
requestWake();
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
