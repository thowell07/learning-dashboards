// The page side of the live model (see live-edition/CONTRACT.md).
// The public edition has no <meta name="itm-live">: this module then reports itself absent and sends nothing.
// Every reply is checked against the contract before it is shown. Model text is only ever set with textContent.

const meta = document.querySelector('meta[name="itm-live"]');
export const ENDPOINT = meta && meta.content ? meta.content : null;
export const LIVE_PRESENT = !!ENDPOINT;
const KEY = 'itm-live-on';
const TIMEOUT = 60000;
const DASH = /[\u2013\u2014]/;

export function switchOn() { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } }
export function setSwitch(on) { try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage is optional */ } }

// One request. Resolves to { ok: true, data } or { ok: false, kind: 'locked' | 'error' }. Never throws.
async function post(body) {
  if (!ENDPOINT) return { ok: false, kind: 'error' };
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), TIMEOUT);
  try {
    const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body), signal: ac.signal });
    if (res.status === 401) return { ok: false, kind: 'locked' };
    if (!res.ok) return { ok: false, kind: 'error' };
    const data = await res.json().catch(() => null);
    if (!data || typeof data !== 'object') return { ok: false, kind: 'error' };
    return { ok: true, data };
  } catch {
    return { ok: false, kind: 'error' };
  } finally { clearTimeout(timer); }
}

// ---------- validation ----------
const str = (v, max = 2000) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !DASH.test(v);
const strOrEmpty = (v, max = 2000) => typeof v === 'string' && v.length <= max && !DASH.test(v);
const int = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// A new hypothetical. Returns a clean copy or null. Reading phrases that are not in the facts are dropped.
export function validNew(d) {
  if (!d || typeof d !== 'object') return null;
  if (!str(d.title, 90) || !str(d.party, 120) || !str(d.facts, 420) || !str(d.summary, 1200)) return null;
  if (!/\binvented\b/i.test(d.facts)) return null;
  const sentences = d.facts.split(/[.!?](?:\s|$)/).filter((s) => s.trim()).length;
  if (sentences < 2 || sentences > 3) return null;
  if (!Array.isArray(d.stops) || d.stops.length < 3 || d.stops.length > 6) return null;
  const seen = new Set();
  const stops = [];
  for (const s of d.stops) {
    if (!s || !int(s.n, 1, 14) || seen.has(s.n) || !str(s.why, 400)) return null;
    if (!Array.isArray(s.asks) || s.asks.length < 1 || s.asks.length > 3 || !s.asks.every((i) => int(i, 0, 2)) || new Set(s.asks).size !== s.asks.length) return null;
    seen.add(s.n); stops.push({ n: s.n, why: s.why, asks: s.asks.slice() });
  }
  if (!Array.isArray(d.reading) || d.reading.length < 3 || d.reading.length > 6) return null;
  const reading = [];
  for (const r of d.reading) {
    if (!r || !str(r.phrase, 200) || !int(r.stop, 1, 14) || !seen.has(r.stop) || !str(r.note, 400)) return null;
    if (d.facts.includes(r.phrase)) reading.push({ phrase: r.phrase, stop: r.stop, note: r.note });
  }
  const added = [];
  if (d.added != null) {
    if (!Array.isArray(d.added) || d.added.length > 3) return null;
    for (const a of d.added) { if (!a || !int(a.stop, 1, 14) || !seen.has(a.stop) || !str(a.q, 400)) return null; added.push({ stop: a.stop, q: a.q }); }
  }
  // Phrases are shown in the order they occur in the facts.
  reading.sort((a, b) => d.facts.indexOf(a.phrase) - d.facts.indexOf(b.phrase));
  return { title: d.title, party: d.party, facts: d.facts, summary: d.summary, stops, reading, added };
}
export function validSay(d) {
  if (!d || typeof d !== 'object') return null;
  if (!Array.isArray(d.got) || d.got.length > 3 || !d.got.every((g) => str(g, 400))) return null;
  if (!strOrEmpty(d.missed, 600) || !str(d.verdict, 300)) return null;
  return { got: d.got.slice(), missed: d.missed, verdict: d.verdict };
}
export function validStrong(d) {
  if (!d || typeof d !== 'object' || !str(d.good, 900) || !str(d.flag, 900)) return null;
  return { good: d.good, flag: d.flag };
}

// ---------- the four tasks ----------
const checked = (r, check) => { if (!r.ok) return r; const v = check(r.data); return v ? { ok: true, data: v } : { ok: false, kind: 'error' }; };
export const status = async () => post({ task: 'status' });
export const unlock = async (pass) => post({ task: 'unlock', pass: String(pass || '') });
export const newHypo = async (avoid) => checked(await post({ task: 'new', avoid: avoid.slice(0, 20) }), validNew);
export const sayBack = async ({ stop, title, facts, why, text }) => checked(await post({ task: 'sayback', stop, title, facts, why, text: String(text).slice(0, 600) }), validSay);
export const strong = async ({ stop, index, party, facts }) => checked(await post({ task: 'strong', stop, index, party, facts }), validStrong);
