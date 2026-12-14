// Hypotheticals: an issue spotter on the map. A study state of the map view, reached by #/hypo and #/hypo/<id>.
// The learner reads an invented fact pattern, marks the stops in play on the map or the sheet, then checks the answer.
// Left: the six titles. Center: the map, where the answer lights as a thread. Right: the pad, a legal pad study sheet.
// Ember is the learner's marks and words. Teal is the live model's words, private edition only (see hypo-live.js).
import { h, esc, motion, wait } from './kit.js';
import { STOPS, LAYERS, BRIEFS, stopByN } from './content.js';
import { MODE, HYPOS, LIVE, LABEL, SHEET } from './hypo-data.js';
import * as API from './hypo-live.js';

const pad2 = (n) => String(n).padStart(2, '0');
const short = (n) => stopByN(n).short || stopByN(n).title;
const qText = (n, i) => (BRIEFS[n] && BRIEFS[n].ask && BRIEFS[n].ask[i]) || '';
const DIRS = [[1, 0], [-1, 0], [1, -1], [-1, -1], [1, 1], [-1, 1], [0, -1], [0, 1]];
const MARGIN_MIN = 600; // the sheet width at which model notes move into a margin column

// ---------- session memory: kept while the page is open, never stored ----------
const SESSION = new Map(); // hypothetical id -> its study state
const GENERATED = [];      // the three most recent hypotheticals the live model wrote
let liveSeq = 0;
const LV = { on: API.LIVE_PRESENT && API.switchOn(), locked: false, statusDone: false, sending: false, error: false, wrong: false, unlocking: false };
function study(id) {
  if (!SESSION.has(id)) SESSION.set(id, { marks: new Set(), checked: false, revealed: false, more: new Set(), strong: {}, say: {}, added: {} });
  return SESSION.get(id);
}
const byId = (id) => HYPOS.find((x) => x.id === id) || GENERATED.find((x) => x.id === id) || null;
const liveUsable = () => API.LIVE_PRESENT && LV.on && !LV.locked;

export function createHypo(ctx, view) {
  const map = view.study;
  const C = { on: false, id: null, drawing: false, lphase: null, shown: 0, step: -1, active: null, padOpen: true, padTouched: false, lastWritten: HYPOS[0].id };
  let col, pad, callouts, leaders, cobox, notes, label, printEl, alive = true, checkSeq = 0, F = { l: 0, r: 0, t: 0, b: 0 }, Wv = 1, Hv = 1, compact = false;
  const narrow = () => ctx.isNarrow();
  const cur = () => (C.id ? byId(C.id) : null);
  const S = () => (C.id ? study(C.id) : null);
  const announce = (m) => ctx.announce(m);
  const answerNs = () => (cur() ? cur().stops.map((x) => x.n) : []);
  const routeShown = () => (C.id && S().checked && !(cur().live && C.lphase === 'reading') ? cur().stops : []);
  function tally() {
    const ns = answerNs(), m = S() ? S().marks : new Set();
    return { ns, spotted: ns.filter((n) => m.has(n)), missed: ns.filter((n) => !m.has(n)), extra: [...m].filter((n) => !ns.includes(n)).sort((a, b) => a - b) };
  }
  const countLine = () => { const t = tally(); return `${t.spotted.length} of ${t.ns.length} spotted`; };

  // ---------- entering and leaving the mode (the map stays mounted) ----------
  function build() {
    col = h('aside', { class: 'hy-col', 'aria-label': MODE.name });
    pad = h('aside', { class: 'hy-pad open', 'aria-label': MODE.sheetHeading, hidden: true });
    label = h('div', { class: 'simlabel hy-label', 'aria-label': 'How this model is built' },
      h('span', {}, h('b', {}, 'Scripted'), LABEL.scripted), h('span', {}, h('b', {}, 'Real'), LABEL.real), h('span', {}, h('b', {}, 'Simplified'), LABEL.simplified),
      API.LIVE_PRESENT ? h('span', {}, h('b', { class: 'hy-livek' }, 'Live'), LABEL.live) : null);
    ctx.hud.append(col, pad, label);
    const stage = ctx.canvas.parentElement;
    leaders = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); leaders.setAttribute('class', 'hy-leaders'); leaders.setAttribute('aria-hidden', 'true');
    cobox = h('div', { class: 'hy-cobox', role: 'list', 'aria-label': 'Stops on the map for this hypothetical' });
    callouts = h('div', { class: 'hy-callouts' }, leaders, cobox);
    notes = h('div', { class: 'hy-notes', hidden: true });
    stage.append(callouts, notes);
    printEl = h('div', { id: 'hypo-print', 'aria-hidden': 'true' });
    document.body.append(printEl);
  }
  function teardown() {
    [col, pad, label, callouts, notes, printEl].forEach((el) => el && el.remove());
    col = pad = label = callouts = notes = printEl = null; co = [];
  }
  function enter() {
    C.on = true; document.body.classList.add('hypo-on');
    build();
    map.setInsets(insets); map.enter();
    ctx.pickStop = pickStop; ctx.canPick = (n) => !!C.id && !LV.sending && (!S().checked || routeShown().some((x) => x.n === n));
    window.addEventListener('beforeprint', buildPrint);
    ctx.retop();
    if (API.LIVE_PRESENT && LV.on && !LV.statusDone) checkStatus();
  }
  function leave({ fly = true } = {}) {
    if (!C.on) return;
    finishCheck(); checkSeq++;
    C.on = false; C.id = null; C.active = null; hotN = null;
    window.removeEventListener('beforeprint', buildPrint);
    teardown(); document.body.classList.remove('hypo-on', 'hypo-route');
    delete ctx.pickStop; delete ctx.canPick;
    map.exit({ fly }); map.setInsets(null);
    ctx.retop(); ctx.reframe();
  }
  // Called by the router. `hy` is undefined when the mode is off, '' for the first screen, or an id.
  function set(hy, { sel } = {}) {
    if (!alive) return;
    if (hy === undefined) { leave({ fly: !sel }); return; }
    const first = !C.on;
    if (first) enter();
    let id = hy || null;
    if (id && (!byId(id) || (byId(id).live && !(API.LIVE_PRESENT && LV.on)))) { id = null; history.replaceState(null, '', '#/hypo'); }
    if (id !== C.id || first) choose(id, { first });
    if (first) col.querySelector('h1')?.focus({ preventScroll: true });
  }

  // ---------- choosing a hypothetical ----------
  function choose(id, { first } = {}) {
    finishCheck(); checkSeq++;
    const changed = id !== C.id;
    C.id = id; C.active = null; C.lphase = null; C.drawing = false; clearHot();
    if (id && !byId(id).live) C.lastWritten = id;
    pad.hidden = !id; C.padOpen = true; C.padTouched = false;
    renderAll({ arrive: changed && !!id && !first });
    placePad();
    if (changed) { const sh = pad.querySelector('.hy-sheet'); if (sh) sh.scrollTop = 0; }
    restoreMap();
    ctx.reframe();
    if (id) announce(`${cur().title}. ${cur().facts} ${S().checked ? '' : MODE.steps[1] + '.'}`);
    if (narrow() && id && changed && !first) setTimeout(() => pad.scrollIntoView({ behavior: motion.reduced ? 'auto' : 'smooth', block: 'start' }), 60);
  }
  // Puts the map in the state the session remembers: marks on a neutral map, or the lit answer.
  function restoreMap() {
    if (!C.id) { map.showRoute([]); C.step = -1; syncTags(); renderCallouts(); renderNotes(); return; }
    const s = S(), hy = cur();
    if (s.checked) {
      C.step = hy.stops.length - 1;
      map.showRoute(answerNs(), { live: !!hy.live, instant: true });
    } else {
      C.step = -1;
      map.showRoute([]); s.marks.forEach((n) => map.mark(n, true));
    }
    syncTags(); renderCallouts(); renderNotes();
  }

  // ---------- marking ----------
  function pickStop(n) {
    if (!C.id || LV.sending) return;
    if (!S().checked) { toggleMark(n); return; }
    if (routeShown().some((x) => x.n === n)) selectStop(n, { from: 'map' });
  }
  function toggleMark(n, { from } = {}) {
    if (!C.id || S().checked || LV.sending) return;
    const m = S().marks, on = !m.has(n);
    on ? m.add(n) : m.delete(n);
    map.mark(n, on);
    syncTags(); renderCallouts(); renderPad();
    announce(`Stop ${n}, ${stopByN(n).title}, ${on ? 'marked' : 'unmarked'}. ${m.size} marked.`);
    if (from) pad.querySelector(`[data-fk="mk-${n}"]`)?.focus({ preventScroll: true });
  }
  function syncTags() {
    const marking = !!C.id && !S().checked && !LV.sending;
    ctx.tags.layer.classList.toggle('marking', marking);
    map.setTags(marking ? [...S().marks] : routeShown().map((x) => x.n));
    document.body.classList.toggle('hypo-route', routeShown().length > 0);
  }

  // ---------- checking the answer ----------
  function finishCheck() { if (C.drawing) { C.drawing = false; C.lphase = null; } }
  async function check({ reveal = false } = {}) {
    if (!C.id || S().checked || LV.sending) return;
    const s = S(), hy = cur(), my = ++checkSeq, isLive = !!hy.live;
    if (reveal) { s.marks.forEach((n) => map.mark(n, false)); s.marks.clear(); }
    s.revealed = reveal || s.marks.size === 0; s.checked = true; // remembered at once, so leaving mid-draw keeps the answer
    C.drawing = true; C.step = -1; C.active = null; clearHot(); C.padTouched = false;
    const stepAside = !isLive && !narrow() && !motion.reduced;
    if (stepAside) setPad(false);
    if (isLive && !motion.reduced && hy.reading.length) { C.lphase = 'reading'; C.shown = 0; s.marks.forEach((n) => map.mark(n, false)); }
    syncTags(); renderAll(); ctx.reflow();
    const sh = pad.querySelector('.hy-sheet'); if (sh) sh.scrollTop = 0;
    if (narrow()) setTimeout(() => pad.querySelector('.hy-count, .hy-in')?.scrollIntoView({ behavior: motion.reduced ? 'auto' : 'smooth', block: 'start' }), 60);
    if (C.lphase === 'reading') {
      announce('The live model reads the fact pattern, phrase by phrase.');
      for (let i = 0; i < hy.reading.length; i++) {
        C.shown = i + 1; renderPad(); renderCallouts();
        const r = hy.reading[i]; announce(`${r.phrase}. Stop ${r.stop}. ${r.note}`);
        await map.lightOne(r.stop);
        await wait(0.75); if (my !== checkSeq || !alive) return;
      }
      C.lphase = 'routing'; renderAll(); announce(hy.summary);
    }
    const t = tally();
    announce(`${s.revealed ? 'The answer' : countLine()}. In study order: ${t.ns.map((n) => stopByN(n).title).join(', ')}.`);
    const ok = await map.showRoute(t.ns, { live: isLive, onStep: (i) => { C.step = i; renderCallouts(); } });
    if (!ok || my !== checkSeq || !alive) return;
    C.drawing = false; C.lphase = null; C.step = t.ns.length - 1;
    syncTags(); renderAll(); ctx.reflow();
    if (stepAside && !C.padTouched) { await wait(0.35); if (my === checkSeq && !C.padTouched && C.on) setPad(true); }
  }
  function again() {
    if (!C.id) return;
    checkSeq++; finishCheck();
    SESSION.delete(C.id); clearHot(); C.active = null;
    C.padOpen = true; setPad(true);
    renderAll(); restoreMap();
    const sh = pad.querySelector('.hy-sheet'); if (sh) sh.scrollTop = 0;
    announce('Marks cleared. Mark the stops in play.');
    pad.querySelector('[data-fk="mk-1"]')?.focus({ preventScroll: true });
  }

  // ---------- notes over the map: the count line and its key, or the request on its way ----------
  function renderNotes() {
    if (!notes) return;
    const r = routeShown(), s = S();
    const parts = [];
    if (LV.sending) parts.push(h('p', { class: 'hy-wait' }, LIVE.waiting, h('i', { class: 'hy-think', 'aria-hidden': 'true' })));
    else if (r.length && !s.revealed && !C.drawing) {
      const t = tally(), live = !!cur().live;
      parts.push(h('div', { class: 'hy-mapcount' }, h('span', { class: 'hy-mc' }, countLine()),
        h('span', { class: 'hy-key', 'aria-hidden': 'true' },
          h('span', {}, h('i', { class: `hy-kd spotted${live ? ' live' : ''}` }), MODE.spotted),
          h('span', {}, h('i', { class: `hy-kd${live ? ' live' : ''}` }), MODE.missed),
          t.extra.length ? h('span', {}, h('i', { class: 'hy-kr' }), MODE.extra) : null)));
    }
    notes.replaceChildren(...parts); notes.hidden = !parts.length;
  }

  // ---------- callouts on the map: rings for marks, numbered discs and reasons for the answer ----------
  let co = [];
  function calloutItems() {
    if (!C.on || !C.id) return [];
    const s = S(), hy = cur();
    if (LV.sending) return [];
    if (!s.checked) return [...s.marks].map((n) => ({ n, kind: 'mark' }));
    if (hy.live && C.lphase === 'reading') return hy.reading.slice(0, C.shown).map((r) => ({ n: r.stop, kind: 'read', live: true, phrase: r.phrase, why: r.note }));
    const last = C.drawing ? C.step : hy.stops.length - 1;
    const items = hy.stops.slice(0, last + 1).map((x, i) => ({ n: x.n, kind: 'route', order: i + 1, why: x.why, live: !!hy.live, spotted: !s.revealed && s.marks.has(x.n) }));
    if (!C.drawing && !s.revealed) tally().extra.forEach((n) => items.push({ n, kind: 'extra' }));
    return items;
  }
  function renderCallouts() {
    if (!cobox) return;
    const items = calloutItems();
    const keyOf = (it) => `${it.kind}-${it.n}-${it.order || ''}-${it.live ? 'l' : 'w'}-${it.spotted ? 's' : ''}-${it.phrase || ''}`;
    const old = new Map(co.map((c) => [c.key, c]));
    const next = items.map((it) => {
      const key = keyOf(it), prev = old.get(key);
      if (prev) { old.delete(key); return Object.assign(prev, { it }); }
      const s = stopByN(it.n);
      let disc, box = null;
      if (it.kind === 'mark') {
        disc = h('button', { class: 'hy-ring', type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => toggleMark(it.n) });
        box = h('button', { class: 'hy-co mark', type: 'button', role: 'listitem', 'aria-pressed': 'true', 'aria-label': `Stop ${it.n}, ${s.title}, marked`, onclick: () => toggleMark(it.n) },
          h('span', { class: 'hy-co-h' }, h('span', { class: 'hy-co-name' }, short(it.n)), h('span', { class: 'hy-co-sn' }, pad2(it.n))));
      } else if (it.kind === 'extra') {
        disc = h('span', { class: 'hy-ring extra', 'aria-hidden': 'true', title: `${s.title}. ${MODE.extra}` });
      } else {
        disc = h('button', { class: `hy-disc${it.live ? ' live' : ''}${it.spotted ? ' spotted' : ''}`, type: 'button', tabindex: '-1', 'aria-hidden': 'true', onclick: () => selectStop(it.n, { from: 'map' }) }, it.order ? String(it.order) : pad2(it.n));
        const state = it.kind === 'route' && !S().revealed ? `${it.spotted ? MODE.spotted : MODE.missed}. ` : '';
        box = h('button', { class: `hy-co${it.live ? ' live' : ''}`, type: 'button', role: 'listitem',
          'aria-label': `${it.order ? `${it.order}. ` : ''}Stop ${it.n}, ${s.title}. ${state}${it.phrase ? `${it.phrase}. ` : ''}${it.why}${it.live ? ` ${LIVE.unreviewed}` : ''}`,
          onclick: () => selectStop(it.n, { from: 'map' }), onmouseenter: () => setHot(it.n, true), onmouseleave: () => setHot(it.n, false), onfocus: () => setHot(it.n, true), onblur: () => setHot(it.n, false) },
          h('span', { class: 'hy-co-h' }, h('span', { class: 'hy-co-name' }, short(it.n)), h('span', { class: 'hy-co-sn' }, `Stop ${pad2(it.n)}`)),
          it.phrase ? h('span', { class: 'hy-co-ph' }, `“${it.phrase}”`) : null,
          h('span', { class: 'hy-co-why' }, it.why));
      }
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      if (it.live) path.classList.add('live'); if (it.kind === 'mark') path.classList.add('mark');
      cobox.append(disc); if (box) cobox.append(box); leaders.append(path);
      return { key, it, disc, box, path, cand: -1, w: 0, hh: 0 };
    });
    old.forEach((c) => { c.disc.remove(); c.box && c.box.remove(); c.path.remove(); });
    co = next;
    co.forEach((c) => { if (c.box && c.it.kind !== 'mark') { c.box.classList.toggle('compact', compact); c.w = 0; } });
    paintHot();
  }
  // No callout may cover a disc, a ring, or another callout. Each goes outward from the group's center on a thin leader.
  function layoutCallouts() {
    if (!co.length) return;
    const nar = narrow();
    const L = F.l + 8, R = Wv - F.r - 8, T = F.t + 6, B = Hv - F.b - 6;
    co.forEach((c) => { const p = map.project(c.it.n); c.p = p; const vis = p.ok && p.y > T - 20 && p.y < B + 20; c.disc.style.display = vis ? '' : 'none'; c.disc.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`; c.p.ok = vis; });
    const cx = co.reduce((a, c) => a + c.p.x, 0) / co.length, cy = co.reduce((a, c) => a + c.p.y, 0) / co.length;
    const discs = co.map((c) => ({ x: c.p.x - 16, y: c.p.y - 16, w: 32, h: 32 }));
    const hit = (a, b) => a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 4 && a.y + a.h + 4 > b.y;
    const placed = [];
    const isHot = (c) => !!c.box && c.box.classList.contains('hot');
    const order = co.map((c, i) => i).sort((a, b) => (isHot(co[b]) ? 1 : 0) - (isHot(co[a]) ? 1 : 0));
    for (const i of order) {
      const c = co[i]; if (!c.box) { c.path.setAttribute('d', ''); continue; }
      const hot = isHot(c);
      if (c.box.dataset.m !== c.box.className || !c.w) { c.box.style.visibility = 'hidden'; c.box.style.transform = 'translate(0,0)'; c.w = c.box.offsetWidth; c.hh = c.box.offsetHeight; c.box.dataset.m = c.box.className; }
      if (!c.w || !c.p.ok) { c.box.style.visibility = 'hidden'; c.path.setAttribute('d', ''); continue; }
      const p = c.p; let ox = p.x - cx, oy = p.y - cy; const ol = Math.hypot(ox, oy) || 1; ox /= ol; oy /= ol;
      const dirs = DIRS.map((d, k) => ({ d, k, s: d[0] * ox + d[1] * oy * 0.8 + (k === c.cand ? 0.6 : 0) })).sort((a, b) => b.s - a.s);
      let best = null, fallback = null;
      for (const g of nar ? [12, 34] : [22, 52, 92]) {
        for (const { d: [sx, sy], k } of dirs) {
          const x = sx > 0 ? p.x + g : sx < 0 ? p.x - g - c.w : p.x - c.w / 2;
          const y = sy === 0 ? p.y - c.hh / 2 : sy < 0 ? p.y - g - c.hh : p.y + g;
          const r = { x, y, w: c.w, h: c.hh };
          const inside = x >= L && x + c.w <= R && y >= T && y + c.hh <= B;
          const clear = !discs.some((q) => hit(r, q)) && !placed.some((q) => hit(r, q));
          if (inside && clear) { best = { r, k }; break; }
          if (inside && !fallback && !placed.some((q) => hit(r, q))) fallback = { r, k };
        }
        if (best) break;
      }
      if (!best && hot) best = fallback || { r: { x: Math.min(Math.max(p.x + 22, L), R - c.w), y: Math.min(Math.max(p.y - c.hh / 2, T), B - c.hh), w: c.w, h: c.hh }, k: -1 };
      if (!best) { c.box.style.visibility = 'hidden'; c.path.setAttribute('d', ''); c.cand = -1; continue; }
      c.cand = best.k; const r = best.r; placed.push(r);
      c.box.style.visibility = ''; c.box.style.transform = `translate(${r.x.toFixed(1)}px, ${r.y.toFixed(1)}px)`;
      const ex = Math.min(Math.max(p.x, r.x), r.x + r.w), ey = Math.min(Math.max(p.y, r.y), r.y + r.h);
      const dx = ex - p.x, dy = ey - p.y, dd = Math.hypot(dx, dy);
      c.path.setAttribute('d', dd < 15 ? '' : `M${(p.x + dx / dd * 13).toFixed(1)} ${(p.y + dy / dd * 13).toFixed(1)}L${ex.toFixed(1)} ${ey.toFixed(1)}`);
    }
  }
  let hotN = null;
  function clearHot() { if (hotN != null) map.hot(hotN, false); hotN = null; }
  function setHot(n, on) {
    if (!C.id || !S().checked) return;
    const nn = on ? n : (C.active ?? null);
    if (hotN === nn) return;
    if (hotN != null) map.hot(hotN, false);
    hotN = nn; if (hotN != null) map.hot(hotN, true);
    paintHot();
  }
  function paintHot() {
    const reading = C.lphase === 'reading';
    const routed = co.filter((c) => c.it.kind === 'route' || c.it.kind === 'read');
    co.forEach((c) => {
      if (!c.box || c.it.kind === 'mark') return;
      const on = c.it.n === hotN || (hotN == null && c === routed[routed.length - 1] && (reading || (compact && C.drawing)));
      c.box.classList.toggle('hot', on); c.disc.classList.toggle('hot', c.it.n === hotN); c.path.classList.toggle('hot', on);
    });
    pad && pad.querySelectorAll('.hy-grp').forEach((g) => g.classList.toggle('hot', Number(g.dataset.n) === hotN));
  }
  function selectStop(n, { from } = {}) {
    if (!routeShown().some((x) => x.n === n)) return;
    C.active = n; setHot(n, true);
    if (!narrow() && !pad.classList.contains('open')) setPad(true, true);
    const g = pad.querySelector(`.hy-grp[data-n="${n}"]`); if (!g) return;
    if (narrow()) g.scrollIntoView({ behavior: motion.reduced ? 'auto' : 'smooth', block: 'start' });
    else { const sh = pad.querySelector('.hy-sheet'); sh.scrollTo({ top: g.offsetTop - 64, behavior: motion.reduced ? 'auto' : 'smooth' }); }
    g.classList.remove('flash'); void g.offsetWidth; g.classList.add('flash'); setTimeout(() => g.classList.remove('flash'), 1200);
    if (from === 'map') g.querySelector('.hy-gname')?.focus({ preventScroll: true });
    announce(`Stop ${n}, ${stopByN(n).title}. It is on the study sheet.`);
  }

  // ---------- layout ----------
  function colW() { return col && !narrow() ? col.getBoundingClientRect().right : 0; }
  function insets() {
    const notesH = notes && !notes.hidden ? notes.offsetHeight + 10 : 0;
    let f; Wv = window.innerWidth; Hv = window.innerHeight;
    if (narrow()) {
      const top = col ? col.getBoundingClientRect().top : Hv;
      f = { l: 0, r: 0, t: 52 + notesH, b: Math.max(0, Hv - top) };
    } else {
      const r = !pad || pad.hidden ? 0 : pad.classList.contains('open') ? pad.offsetWidth : 46;
      const b = label ? label.offsetHeight + 26 : 0;
      f = { l: colW(), r, t: 52 + notesH + 6, b };
    }
    F = f;
    const fw = Math.max(120, Wv - f.l - f.r);
    const was = compact; compact = !narrow() && fw < 760;
    if (was !== compact) { co.forEach((c) => { if (c.box && c.it.kind !== 'mark') { c.box.classList.toggle('compact', compact); c.w = 0; c.cand = -1; } }); paintHot(); }
    map.setFit({ padX: narrow() ? 90 : compact ? 170 : 330, padY: narrow() ? 110 : compact ? 70 : 120 });
    document.documentElement.style.setProperty('--hy-padvis', `${f.r}px`);
    return f;
  }
  function placePad() {
    if (!pad) return;
    const slot = col.querySelector('.hy-slot');
    if (narrow()) { if (slot && pad.parentElement !== slot) slot.append(pad); if (slot && label.parentElement !== slot.parentElement) col.append(label); }
    else { if (pad.parentElement !== ctx.hud) ctx.hud.append(pad); if (label.parentElement !== ctx.hud) ctx.hud.append(label); }
    pad.classList.toggle('open', C.padOpen || narrow());
  }
  function setPad(open, user) {
    if (user) C.padTouched = true;
    C.padOpen = open; pad.classList.toggle('open', open || narrow());
    const tab = pad.querySelector('.hy-tab'); if (tab) { tab.setAttribute('aria-expanded', String(open)); tab.querySelector('.hy-arrow').textContent = open ? '→' : '←'; }
    const sh = pad.querySelector('.hy-sheet'); if (sh) sh.inert = !open && !narrow();
    ctx.reflow();
  }

  // ---------- the left column ----------
  function renderCol() {
    if (!col) return;
    const keep = col.scrollTop, fk = document.activeElement?.dataset?.fk;
    const slot = col.querySelector('.hy-slot') || h('div', { class: 'hy-slot' });
    const pick = (id) => { if (C.id === id) return; ctx.go(`#/hypo/${id}`); };
    const showGen = API.LIVE_PRESENT && LV.on && GENERATED.length > 0;
    col.replaceChildren(...[
      h('div', { class: 'hy-head' }, h('h1', { tabindex: '-1' }, MODE.heading), h('p', { class: 'hy-intro' }, MODE.intro), h('p', { class: 'hy-standing' }, MODE.standing)),
      h('ol', { class: 'hy-sits' }, HYPOS.map((x, i) => h('li', {}, h('button', { class: 'hy-sit', type: 'button', 'data-fk': `sit-${x.id}`, 'aria-pressed': String(C.id === x.id), onclick: () => pick(x.id) },
        h('span', { class: 'hy-si-n', 'aria-hidden': 'true' }, pad2(i + 1)), h('span', { class: 'hy-si-t' }, x.title))))),
      showGen ? h('ol', { class: 'hy-sits hy-gen', 'aria-label': 'Written by the live model' }, GENERATED.map((x) => h('li', {}, h('button', { class: 'hy-sit live', type: 'button', 'data-fk': `sit-${x.id}`, 'aria-pressed': String(C.id === x.id), 'aria-label': `${x.title}. ${LIVE.unreviewed}`, onclick: () => pick(x.id) },
        h('span', { class: 'hy-si-n', 'aria-hidden': 'true' }), h('span', { class: 'hy-si-t' }, x.title), h('span', { class: 'hy-si-un' }, LIVE.unreviewed))))) : null,
      liveBlock(), slot].filter(Boolean));
    placePad();
    col.scrollTop = keep;
    if (fk) col.querySelector(`[data-fk="${fk}"]`)?.focus({ preventScroll: true });
  }
  function liveBlock() {
    if (!API.LIVE_PRESENT) return null;
    const sw = h('label', { class: 'switch hy-switch' }, h('input', { type: 'checkbox', 'data-fk': 'live-switch', checked: LV.on, onchange: (e) => setLiveOn(e.target.checked) }), h('i'), LIVE.switch);
    const kids = [sw];
    if (!LV.on) kids.push(h('p', { class: 'hy-offnote', role: 'status' }, LIVE.offNote));
    else if (LV.locked) {
      const inp = h('input', { type: 'password', autocomplete: 'current-password', id: 'hy-pass', class: 'hy-pass', 'data-fk': 'pass', 'aria-describedby': 'hy-locked', required: true });
      kids.push(h('form', { class: 'hy-unlock', onsubmit: (e) => { e.preventDefault(); doUnlock(inp.value); } },
        h('p', { id: 'hy-locked', class: 'hy-lockednote' }, LIVE.locked),
        h('label', { class: 'sr', for: 'hy-pass' }, 'Passphrase'),
        h('span', { class: 'hy-unlock-row' }, inp, h('button', { class: 'btn sm', type: 'submit', 'data-fk': 'unlock', disabled: LV.unlocking }, LIVE.unlock)),
        LV.wrong ? h('p', { class: 'hy-wrong', role: 'alert' }, LIVE.wrong) : null));
    } else {
      kids.push(h('button', { class: 'btn sm hy-new', type: 'button', 'data-fk': 'new', disabled: LV.sending, onclick: () => sendNew() }, LIVE.newButton));
      if (LV.sending) kids.push(h('p', { class: 'hy-waitline', role: 'status' }, LIVE.waiting, h('i', { class: 'hy-think', 'aria-hidden': 'true' })));
      if (LV.error) kids.push(h('p', { class: 'hy-err', role: 'alert' }, LIVE.errorNote));
    }
    return h('section', { class: 'hy-live', 'aria-label': LIVE.switch }, ...kids);
  }

  // ---------- the pad: a legal pad worksheet that becomes the study sheet ----------
  const row = (cls, mg, bd) => h('div', { class: `hy-row ${cls}` }, h('div', { class: 'hy-mg' }, mg), h('div', { class: 'hy-bd' }, bd));
  const note = (cls, ...kids) => h('div', { class: `hy-note ${cls}` }, ...kids);
  const unrev = () => h('span', { class: 'hy-unrev' }, LIVE.unreviewed);
  function factsEl(hy) {
    const el = h('p', { class: `hy-facts${hy.live ? ' live' : ''}`, id: 'hy-facts' });
    if (!hy.live || !S().checked) { el.textContent = hy.facts; return el; }
    const shown = C.lphase === 'reading' ? C.shown : hy.reading.length;
    let pos = 0;
    hy.reading.forEach((r, k) => {
      const at = hy.facts.indexOf(r.phrase, pos); if (at < 0) return;
      el.append(hy.facts.slice(pos, at), k < shown ? h('span', { class: 'hy-ph' }, r.phrase, h('sup', {}, pad2(r.stop))) : r.phrase);
      pos = at + r.phrase.length;
    });
    el.append(hy.facts.slice(pos));
    return el;
  }
  function markRows() {
    const s = S(), rows = [];
    rows.push(row('hy-markhead', null, [h('h3', { class: 'hy-mkh' }, MODE.steps[1]), h('span', { class: 'hy-mksub' }, `${s.marks.size} marked`)]));
    LAYERS.forEach((L) => rows.push(row('hy-layer', null, [
      h('p', { class: 'hy-ly' }, h('span', { class: 'hy-ly-n' }, L.name), h('span', { class: 'hy-ly-p' }, L.place)),
      h('ul', { class: 'hy-mklist' }, STOPS.filter((x) => x.layer === L.id).map((x) => h('li', {}, h('button', { type: 'button', class: 'hy-mk', 'data-fk': `mk-${x.n}`, 'aria-pressed': String(s.marks.has(x.n)), 'aria-label': `Stop ${x.n}, ${x.title}`, disabled: LV.sending, onclick: () => toggleMark(x.n, { from: 'list' }) },
        h('span', { class: 'hy-mk-n' }, String(x.n)), h('span', { class: 'hy-mk-t' }, x.title))))),
    ])));
    return rows;
  }
  function checkRow() {
    const s = S();
    return h('div', { class: 'hy-checkrow' },
      h('button', { class: 'btn primary', type: 'button', 'data-fk': 'check', disabled: !s.marks.size || LV.sending, onclick: () => check() }, MODE.check),
      h('button', { class: 'hy-lk', type: 'button', 'data-fk': 'reveal', disabled: LV.sending, onclick: () => check({ reveal: true }) }, MODE.reveal),
      s.marks.size ? h('button', { class: 'hy-lk', type: 'button', 'data-fk': 'clear', onclick: () => again() }, MODE.again) : null,
      h('span', { class: 'hy-mkcount', 'aria-live': 'polite' }, `${s.marks.size} marked`));
  }
  function readingNotes(hy) {
    return note('hy-reading', h('ol', {}, hy.reading.slice(0, C.shown).map((r, k) => h('li', {}, h('b', {}, String(k + 1)), h('span', {}, `“${r.phrase}”`), h('span', { class: 'hy-nk' }, `Stop ${r.stop}, ${stopByN(r.stop).title}`), h('span', {}, r.note)))), unrev());
  }
  function groupEl(x, gi) {
    const hy = cur(), s = S(), n = x.n, st = stopByN(n), isLive = !!hy.live, usable = liveUsable();
    const spotted = !s.revealed && s.marks.has(n);
    const sec = h('section', { class: `hy-grp${spotted ? ' spotted' : ''}`, 'data-n': n, 'aria-labelledby': `hy-gh-${n}` });
    const headNotes = [];
    if (isLive) {
      const r = hy.reading.find((q) => q.stop === n);
      if (r) headNotes.push(note('hy-phrase', h('span', { class: 'hy-nq' }, `“${r.phrase}”`), h('span', {}, r.note)));
      headNotes.push(note('hy-why', h('span', {}, x.why), unrev()));
    }
    sec.append(row('hy-ghrow', headNotes, [
      h('div', { class: 'hy-gh' },
        h('span', { class: 'hy-ord', 'aria-hidden': 'true' }, String(gi + 1)),
        h('span', { class: 'hy-gn' }, `Stop ${n}`),
        h('h3', { class: 'hy-gname', id: `hy-gh-${n}`, tabindex: '-1' }, st.title),
        s.revealed ? null : h('span', { class: `hy-status ${spotted ? 'spotted' : 'missed'}` }, spotted ? MODE.spotted : MODE.missed),
        h('a', { class: 'hy-open', href: `#/stop/${n}`, 'data-fk': `open-${n}`, 'aria-label': `Open stop ${n}, ${st.title}`, onclick: () => { ctx.hypoReturn = `#/hypo/${C.id}`; } }, 'Open stop')),
      isLive ? null : h('p', { class: 'hy-why' }, x.why)]));
    sec.append(row('hy-qhrow', null, h('p', { class: 'hy-qh' }, MODE.questionsHeading(hy.party))));
    x.asks.forEach((i) => sec.append(qRow(n, i)));
    if (isLive) hy.added.forEach((a, ai) => { if (a.stop === n && s.added[ai] === 'kept') sec.append(row('hy-q hy-qlive', null, [h('p', { class: 'hy-qt' }, a.q), unrev()])); });
    const rest = [0, 1, 2].filter((i) => !x.asks.includes(i) && qText(n, i)), open = s.more.has(n);
    if (open) rest.forEach((i) => sec.append(qRow(n, i)));
    const addedNotes = isLive && usable ? hy.added.map((a, ai) => ({ a, ai })).filter(({ a, ai }) => a.stop === n && (s.added[ai] || 'pending') === 'pending').map(({ a, ai }) => note('hy-added',
      h('span', { class: 'hy-nk' }, LIVE.added), h('span', { class: 'hy-nq' }, a.q), unrev(),
      h('span', { class: 'hy-nacts' },
        h('button', { class: 'hy-lk teal', type: 'button', 'data-fk': `keep-${ai}`, onclick: () => { s.added[ai] = 'kept'; renderPad(); announce('Kept. It stays marked as unreviewed.'); } }, 'Keep'),
        h('button', { class: 'hy-lk teal', type: 'button', 'data-fk': `drop-${ai}`, onclick: () => { s.added[ai] = 'discarded'; renderPad(); announce('Discarded.'); } }, 'Discard')))) : [];
    if (rest.length || addedNotes.length) sec.append(row('hy-morerow', addedNotes, rest.length ? h('button', { class: 'hy-lk', type: 'button', 'aria-expanded': String(open), 'data-fk': `more-${n}`, onclick: () => { open ? s.more.delete(n) : s.more.add(n); renderPad(); } }, open ? 'Fewer from this stop' : `More from this stop (${rest.length})`) : null));
    sec.append(ownWords(x));
    return sec;
  }
  function qRow(n, i) {
    const hy = cur(), s = S(), k = `${n}:${i}`, sr = s.strong[k], usable = liveUsable();
    const mg = [];
    if (usable && sr) {
      if (sr.state === 'sending') mg.push(note('hy-pending', h('span', {}, LIVE.waiting, h('i', { class: 'hy-think', 'aria-hidden': 'true' }))));
      else if (sr.state === 'error') mg.push(note('hy-error', h('span', {}, LIVE.errorNote)));
      else if (sr.state === 'reply') mg.push(note('hy-strong', h('span', { class: 'hy-nk' }, 'A strong answer'), h('span', {}, sr.data.good), h('span', { class: 'hy-nk' }, 'Red flag'), h('span', {}, sr.data.flag), unrev()));
    }
    const bd = [h('p', { class: 'hy-qt' }, qText(n, i))];
    if (usable && (!sr || sr.state === 'error')) bd.push(h('button', { class: 'hy-lk teal', type: 'button', 'data-fk': `strong-${k}`, disabled: sr && sr.state === 'sending', onclick: () => askStrong(n, i) }, LIVE.strong));
    return row('hy-q', mg, bd);
  }
  // One "in your own words" block per stop. With the live model it is where Say it back happens.
  function ownWords(x) {
    const n = x.n, s = S(), usable = liveUsable(), sb = s.say[n] || { open: false, text: '', state: 'idle' };
    const bd = [h('p', { class: 'hy-owk' }, MODE.ownWords)], mg = [];
    if (!usable) { bd.push(h('span', { class: 'hy-ruled', 'aria-hidden': 'true' })); return row('hy-ownrow', mg, bd); }
    if (sb.sent) bd.push(h('p', { class: 'hy-owt' }, sb.sent));
    if (sb.state === 'sending') mg.push(note('hy-pending', h('span', {}, LIVE.waiting, h('i', { class: 'hy-think', 'aria-hidden': 'true' }))));
    else if (sb.state === 'error') mg.push(note('hy-error', h('span', {}, LIVE.errorNote)));
    else if (sb.state === 'reply') {
      const r = sb.reply;
      mg.push(note('hy-sayreply', r.got.length ? h('span', { class: 'hy-nk' }, 'What it covered') : null, r.got.length ? h('ul', {}, r.got.map((g) => h('li', {}, g))) : null,
        r.missed ? h('span', { class: 'hy-nk' }, 'What it left out') : null, r.missed ? h('span', {}, r.missed) : null,
        h('span', { class: 'hy-verd' }, r.verdict), unrev()));
    }
    if (sb.open) {
      const ta = h('textarea', { id: `hy-say-${n}`, class: 'hy-say', rows: '3', maxlength: '600', 'data-fk': `say-ta-${n}`, 'aria-describedby': `hy-say-note-${n}`, disabled: sb.state === 'sending' });
      ta.value = sb.text || '';
      ta.addEventListener('input', () => { sb.text = ta.value; send.disabled = !ta.value.trim(); fitTa(ta); snapSoon(); });
      requestAnimationFrame(() => fitTa(ta));
      const send = h('button', { class: 'btn sm hy-paperbtn', type: 'button', 'data-fk': `say-send-${n}`, disabled: !(sb.text || '').trim() || sb.state === 'sending', onclick: () => sendSay(x) }, LIVE.sayBack.send);
      bd.push(h('label', { class: 'hy-sayq', for: `hy-say-${n}` }, LIVE.sayBack.prompt), ta,
        h('p', { class: 'hy-saynote', id: `hy-say-note-${n}` }, LIVE.sendNotice),
        h('div', { class: 'hy-sayacts' }, send));
    } else {
      bd.push(h('button', { class: 'hy-lk', type: 'button', 'aria-expanded': 'false', 'data-fk': `say-${n}`, disabled: sb.state === 'sending', onclick: () => { s.say[n] = { ...sb, open: true, text: sb.sent || sb.text || '' }; renderPad(); pad.querySelector(`#hy-say-${n}`)?.focus(); } }, LIVE.sayBack.button));
    }
    return row('hy-ownrow', mg, bd);
  }
  function fitTa(ta) { const lh = 28; ta.style.height = 'auto'; ta.style.height = `${Math.max(3, Math.ceil((ta.scrollHeight - 2) / lh)) * lh + 1}px`; }
  function extrasRows() {
    const s = S(); if (s.revealed) return [];
    const extra = tally().extra; if (!extra.length) return [];
    return [h('section', { class: 'hy-grp hy-extras' }, row('hy-ghrow', null, [
      h('h3', { class: 'hy-gname' }, MODE.extra),
      h('ul', { class: 'hy-exlist' }, extra.map((n) => h('li', {}, h('span', { class: 'hy-gn' }, `Stop ${n}`), h('span', { class: 'hy-ext' }, stopByN(n).title),
        h('a', { class: 'hy-open', href: `#/stop/${n}`, 'aria-label': `Open stop ${n}, ${stopByN(n).title}`, onclick: () => { ctx.hypoReturn = `#/hypo/${C.id}`; } }, 'Open stop')))),
      h('p', { class: 'hy-why' }, MODE.extraNote)]))];
  }
  function renderPad({ arrive = false } = {}) {
    if (!pad) return;
    if (!C.id) { pad.replaceChildren(); buildPrint(); return; }
    const prev = pad.querySelector('.hy-sheet'), keep = prev ? prev.scrollTop : 0, colKeep = col.scrollTop;
    const ae = document.activeElement, fk = ae?.dataset?.fk, caret = ae && ae.tagName === 'TEXTAREA' ? ae.selectionStart : null;
    const hy = cur(), s = S(), marking = !s.checked, isLive = !!hy.live, reading = isLive && C.lphase === 'reading';
    const tab = h('button', { class: 'hy-tab', type: 'button', 'aria-expanded': String(C.padOpen), 'aria-controls': 'hy-sheet', 'data-fk': 'pad-tab', onclick: () => setPad(!pad.classList.contains('open'), true) },
      h('span', { class: 'hy-arrow', 'aria-hidden': 'true' }, C.padOpen ? '→' : '←'), h('span', { class: 'hy-tab-t' }, marking ? MODE.name : MODE.sheetHeading),
      h('span', { class: 'hy-tab-i' }, marking ? `${s.marks.size} marked` : s.revealed ? `${hy.stops.length} stops` : countLine()));
    const top = h('div', { class: 'hy-top' }, h('span', { class: 'hy-kick' }, marking ? MODE.steps[0] : MODE.sheetHeading),
      h('span', { class: 'hy-acts' },
        marking ? null : h('button', { class: 'btn sm hy-paperbtn', type: 'button', 'data-fk': 'print', onclick: () => { buildPrint(); window.print(); } }, 'Print the sheet'),
        narrow() ? null : h('button', { class: 'btn sm hy-paperbtn ghost', type: 'button', 'data-fk': 'close', onclick: () => { setPad(false, true); pad.querySelector('.hy-tab').focus(); } }, 'Close')));
    const titleMg = [];
    if (isLive && s.checked && !reading) titleMg.push(note('hy-summary', h('span', {}, hy.summary), unrev()));
    if (reading) titleMg.push(readingNotes(hy));
    const inner = h('div', { class: 'hy-in' },
      row('hy-titlerow', titleMg, [
        h('h2', { class: `hy-title${isLive ? ' live' : ''}` }, hy.title),
        factsEl(hy),
        isLive ? h('p', { class: 'hy-unrevline' }, LIVE.unreviewed) : null,
        h('p', { class: 'hy-invented' }, SHEET.invented)]));
    if (marking) markRows().forEach((r) => inner.append(r));
    else if (!reading) {
      inner.append(row('hy-countrow', null, [s.revealed ? null : h('p', { class: 'hy-count' }, countLine()), h('button', { class: 'hy-lk', type: 'button', 'data-fk': 'again', onclick: () => again() }, MODE.again)]));
      hy.stops.forEach((x, gi) => inner.append(groupEl(x, gi)));
      extrasRows().forEach((r) => inner.append(r));
    }
    inner.append(row('hy-foot', null, h('p', {}, SHEET.footer)));
    const sheet = h('div', { class: 'hy-sheet', id: 'hy-sheet', tabindex: '-1' }, top, inner, marking ? checkRow() : null);
    sheet.addEventListener('scroll', () => top.classList.toggle('stuck', sheet.scrollTop > 4), { passive: true });
    pad.replaceChildren(tab, sheet);
    pad.classList.toggle('open', C.padOpen || narrow());
    sheet.inert = !C.padOpen && !narrow();
    if (arrive && !narrow() && !motion.reduced) { pad.classList.remove('arrive'); void pad.offsetWidth; pad.classList.add('arrive'); }
    layoutSheet();
    sheet.scrollTop = keep; col.scrollTop = colKeep;
    if (fk) { const el = pad.querySelector(`[data-fk="${fk}"]`) || col.querySelector(`[data-fk="${fk}"]`); if (el) { el.focus({ preventScroll: true }); if (caret != null && el.setSelectionRange) el.setSelectionRange(caret, caret); } }
    paintHot(); buildPrint();
  }
  function renderAll(o) { renderCol(); renderPad(o); syncTags(); renderCallouts(); renderNotes(); ctx.retop(); }

  // ---------- the legal pad: every row sits on whole ruled lines; notes float in the margin when there is one ----------
  let snapTimer = 0;
  function snapSoon() { cancelAnimationFrame(snapTimer); snapTimer = requestAnimationFrame(layoutSheet); }
  function layoutSheet() {
    const inner = pad && pad.querySelector('.hy-in'); if (!inner || !inner.offsetParent) return;
    const notesOn = !!(cur() && (cur().live || liveUsable()));
    pad.classList.toggle('hy-mgon', notesOn);
    const lh = 28, wide = notesOn && inner.clientWidth >= MARGIN_MIN;
    pad.classList.toggle('hy-margin', wide);
    const rows = [...inner.querySelectorAll('.hy-row')];
    rows.forEach((r) => { r.style.paddingBottom = '0px'; });
    inner.querySelectorAll('.hy-grp, .hy-row').forEach((b) => { b.style.marginBottom = ''; });
    inner.querySelectorAll('.hy-mg').forEach((m) => { m.style.transform = ''; });
    const hs = rows.map((r) => r.getBoundingClientRect().height);
    rows.forEach((r, i) => { const t = Math.max(lh, Math.ceil((hs[i] - 0.5) / lh) * lh); r.style.paddingBottom = `${(t - hs[i]).toFixed(2)}px`; });
    if (!wide) return;
    let prev = -Infinity;
    const base = inner.getBoundingClientRect().top;
    for (const b of [...inner.children]) {
      const cells = b.matches('.hy-row') ? [b.querySelector(':scope > .hy-mg')] : [...b.querySelectorAll('.hy-mg')];
      for (const m of cells) {
        if (!m || !m.firstElementChild) continue;
        const top = m.getBoundingClientRect().top - base, want = Math.max(top, prev + 12);
        if (want > top + 0.5) m.style.transform = `translateY(${(want - top).toFixed(1)}px)`;
        prev = want + m.scrollHeight;
      }
      const bb = b.getBoundingClientRect().bottom - base;
      if (prev > bb - 6) b.style.marginBottom = `${Math.ceil((prev - bb + 16) / lh) * lh}px`;
    }
  }

  // ---------- print: the study sheet alone, black on white ----------
  function buildPrint() {
    if (!printEl) return;
    const hy = cur(); if (!hy) { printEl.replaceChildren(); return; }
    const s = S(), isLive = !!hy.live, checked = s.checked;
    const lines = () => h('div', { class: 'pr-own' }, h('p', { class: 'pr-ok' }, MODE.ownWords), h('span', { class: 'pr-rule' }), h('span', { class: 'pr-rule' }), h('span', { class: 'pr-rule' }));
    const t = tally();
    printEl.replaceChildren(...[
      h('p', { class: 'pr-k' }, `${MODE.sheetHeading}. ${MODE.name}. Inside the Machine.`),
      h('h1', { class: 'pr-title' }, hy.title),
      h('p', { class: `pr-facts${isLive ? ' live' : ''}` }, hy.facts),
      isLive ? h('p', { class: 'pr-note' }, LIVE.unreviewed) : null,
      h('p', { class: 'pr-note' }, SHEET.invented),
      checked && !s.revealed ? h('p', { class: 'pr-count' }, countLine()) : null,
      isLive && checked ? h('p', { class: 'pr-sum' }, hy.summary, h('span', { class: 'pr-tag' }, LIVE.unreviewed)) : null,
      ...(checked ? hy.stops.map((x, gi) => {
        const said = s.say[x.n] && s.say[x.n].sent, reply = s.say[x.n] && s.say[x.n].state === 'reply' ? s.say[x.n].reply : null;
        const qs = [...x.asks, ...(s.more.has(x.n) ? [0, 1, 2].filter((i) => !x.asks.includes(i)) : [])];
        const kept = isLive ? hy.added.filter((a, ai) => a.stop === x.n && s.added[ai] === 'kept') : [];
        const status = s.revealed ? '' : s.marks.has(x.n) ? MODE.spotted : MODE.missed;
        return h('section', { class: 'pr-grp' },
          h('div', { class: 'pr-gh' }, h('span', { class: 'pr-n' }, String(gi + 1)), h('span', { class: 'pr-t' }, `Stop ${x.n}. ${stopByN(x.n).title}`), status ? h('span', { class: 'pr-st' }, status) : null),
          h('p', { class: `pr-why${isLive ? ' live' : ''}` }, x.why, isLive ? h('span', { class: 'pr-tag' }, LIVE.unreviewed) : null),
          h('p', { class: 'pr-qh' }, MODE.questionsHeading(hy.party)),
          h('ul', { class: 'pr-qs' }, ...qs.map((i) => h('li', {}, qText(x.n, i))), ...kept.map((a) => h('li', { class: 'live' }, a.q, h('span', { class: 'pr-tag' }, LIVE.unreviewed)))),
          said ? h('div', { class: 'pr-said' }, h('p', { class: 'pr-ok' }, MODE.ownWords), h('p', {}, said)) : lines(),
          reply ? h('div', { class: 'pr-reply' }, reply.got.length ? h('p', {}, `What it covered. ${reply.got.join(' ')}`) : null, reply.missed ? h('p', {}, `What it left out. ${reply.missed}`) : null, h('p', {}, reply.verdict), h('span', { class: 'pr-tag' }, LIVE.unreviewed)) : null);
      }) : []),
      checked && !s.revealed && t.extra.length ? h('section', { class: 'pr-grp' }, h('div', { class: 'pr-gh' }, h('span', { class: 'pr-t' }, MODE.extra)), h('p', { class: 'pr-why' }, t.extra.map((n) => `Stop ${n}, ${stopByN(n).title}`).join('. ') + '.'), h('p', { class: 'pr-why' }, MODE.extraNote)) : null,
      h('p', { class: 'pr-foot' }, SHEET.footer),
    ].filter(Boolean));
  }

  // ---------- the live model (private edition only) ----------
  async function checkStatus() {
    LV.statusDone = true;
    const r = await API.status();
    if (!alive) return;
    if (!r.ok && r.kind === 'locked') { LV.locked = true; if (C.on) { renderCol(); renderPad(); } }
  }
  function onLocked() { LV.locked = true; LV.wrong = false; renderCol(); renderPad(); col?.querySelector('#hy-pass')?.focus(); announce(LIVE.locked); }
  async function doUnlock(pass) {
    if (!pass || LV.unlocking) return;
    LV.unlocking = true; renderCol();
    const r = await API.unlock(pass);
    LV.unlocking = false; if (!alive || !C.on) return;
    if (r.ok) { LV.locked = false; LV.wrong = false; LV.error = false; renderCol(); renderPad(); col.querySelector('[data-fk="new"]')?.focus(); announce('Unlocked.'); }
    else if (r.kind === 'locked') { LV.wrong = true; renderCol(); col.querySelector('#hy-pass')?.focus(); }
    else { LV.error = true; LV.locked = true; renderCol(); }
  }
  function setLiveOn(on) {
    LV.on = on; API.setSwitch(on); LV.error = false;
    if (on && !LV.statusDone) checkStatus();
    if (!on && cur() && cur().live) { ctx.go(`#/hypo/${C.lastWritten}`); }
    renderCol(); renderPad();
    announce(on ? LIVE.switch : LIVE.offNote);
  }
  async function sendNew() {
    if (!liveUsable() || LV.sending) return;
    checkSeq++; finishCheck(); clearHot();
    LV.sending = true; LV.error = false;
    if (C.id && !S().checked) S().marks.forEach((n) => map.mark(n, false));
    renderAll(); ctx.reflow();
    announce('Sending the request to the model provider.');
    const avoid = [...HYPOS.map((x) => x.title), ...GENERATED.map((x) => x.title)];
    const res = await map.sendLive(API.newHypo(avoid));
    if (!alive || !C.on) { LV.sending = false; return; }
    LV.sending = false;
    if (!liveUsable()) { renderAll(); restoreMap(); return; }
    if (!res || !res.ok) {
      if (res && res.kind === 'locked') onLocked(); else { LV.error = true; announce(LIVE.errorNote); }
      renderAll(); restoreMap(); ctx.reflow();
      return;
    }
    const id = `live-${++liveSeq}`;
    GENERATED.unshift({ ...res.data, id, live: true });
    while (GENERATED.length > 3) SESSION.delete(GENERATED.pop().id);
    ctx.go(`#/hypo/${id}`);
    announce(`${res.data.title}. ${LIVE.unreviewed}`);
  }
  async function askStrong(n, i) {
    const hy = cur(), s = S(), k = `${n}:${i}`, id = C.id;
    s.strong[k] = { state: 'sending' }; renderPad();
    const r = await API.strong({ stop: n, index: i, party: hy.party, facts: hy.facts });
    if (!alive) return;
    if (!r.ok && r.kind === 'locked') { delete s.strong[k]; if (C.id === id) onLocked(); return; }
    s.strong[k] = r.ok ? { state: 'reply', data: r.data } : { state: 'error' };
    if (C.id === id) { renderPad(); announce(r.ok ? `${r.data.good} ${LIVE.unreviewed}` : LIVE.errorNote); }
  }
  async function sendSay(x) {
    const hy = cur(), s = S(), n = x.n, sb = s.say[n], id = C.id;
    const text = (sb.text || '').trim().slice(0, 600); if (!text) return;
    sb.state = 'sending'; sb.sent = text; sb.open = false; renderPad();
    announce('Sending your explanation to the model provider.');
    const r = await API.sayBack({ stop: n, title: hy.title, facts: hy.facts, why: x.why, text });
    if (!alive) return;
    if (!r.ok && r.kind === 'locked') { sb.state = 'idle'; sb.open = true; sb.text = text; if (C.id === id) onLocked(); return; }
    sb.state = r.ok ? 'reply' : 'error'; sb.reply = r.ok ? r.data : null;
    if (C.id === id) { renderPad(); announce(r.ok ? `${r.data.verdict} ${LIVE.unreviewed}` : LIVE.errorNote); }
  }

  // ---------- text version ----------
  function textAlt() {
    const hy = cur();
    let out = `<p>${esc(MODE.intro)} ${esc(MODE.standing)}</p>`;
    if (!hy) return out + `<ol>${HYPOS.map((x) => `<li><a href="#/hypo/${x.id}">${esc(x.title)}</a></li>`).join('')}</ol>`;
    const s = S(), t = tally();
    out += `<h3>${esc(hy.title)}</h3><p${hy.live ? ' class="hy-tv-live"' : ''}>${esc(hy.facts)}</p><p><i>${esc(SHEET.invented)}</i></p>`;
    if (hy.live) out += `<p class="hy-tv-live">${esc(LIVE.unreviewed)}</p>`;
    if (!s.checked) return out + `<p>${esc(MODE.steps[1])}. ${s.marks.size} marked${s.marks.size ? `: ${[...s.marks].sort((a, b) => a - b).map((n) => `stop ${n}, ${esc(stopByN(n).title)}`).join('; ')}` : ''}.</p>`;
    if (!s.revealed) out += `<p><b>${esc(countLine())}.</b> ${esc(MODE.spotted)}: ${t.spotted.map((n) => esc(stopByN(n).title)).join(', ') || 'none'}. ${esc(MODE.missed)}: ${t.missed.map((n) => esc(stopByN(n).title)).join(', ') || 'none'}.${t.extra.length ? ` ${esc(MODE.extra)}: ${t.extra.map((n) => esc(stopByN(n).title)).join(', ')}.` : ''}</p>`;
    if (hy.live) out += `<p class="hy-tv-live">${esc(hy.summary)} ${esc(LIVE.unreviewed)}</p>`;
    out += `<p>The answer, in study order:</p><ol>${hy.stops.map((x) => `<li><b>Stop ${x.n}, ${esc(stopByN(x.n).title)}${s.revealed ? '' : `, ${esc(s.marks.has(x.n) ? MODE.spotted : MODE.missed).toLowerCase()}`}.</b> ${esc(x.why)}<p>${esc(MODE.questionsHeading(hy.party))}</p><ul>${x.asks.map((i) => `<li>${esc(qText(x.n, i))}</li>`).join('')}</ul></li>`).join('')}</ol>`;
    if (t.extra.length && !s.revealed) out += `<p>${esc(MODE.extraNote)}</p>`;
    return out;
  }

  // ---------- frame hooks from main.js ----------
  function tick(W, H) { Wv = W; Hv = H; if (C.on) layoutCallouts(); }
  let wasNarrow = narrow();
  function resized() {
    if (!C.on) return;
    if (narrow() !== wasNarrow) { wasNarrow = narrow(); renderAll(); }
    placePad(); layoutSheet();
  }
  function escape(e) {
    if (e && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (!narrow() && pad && pad.classList.contains('open') && pad.contains(document.activeElement)) { setPad(false, true); pad.querySelector('.hy-tab')?.focus(); return; }
    ctx.go('#/');
  }
  function dispose() {
    alive = false; checkSeq++;
    if (C.on) { window.removeEventListener('beforeprint', buildPrint); teardown(); document.body.classList.remove('hypo-on', 'hypo-route'); }
    C.on = false; delete ctx.pickStop; delete ctx.canPick;
  }
  document.fonts?.ready.then(() => { if (alive && C.on) layoutSheet(); });
  return { get on() { return C.on; }, get id() { return C.id; }, set, tick, resized, dispose, textAlt, escape, check, again, toggleMark };
}
