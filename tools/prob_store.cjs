// Verified official probability/shop snapshot kept in the data branch (data/prob/store.json).
// Only responses that pass validation are stored. A failed or partial collection never removes or
// overwrites a valid entry, and an entry older than its maximum age is never served as current data.
const fs = require('node:fs');
const path = require('node:path');

const HOUR = 3600;
const LIST_URLS = ['/api/shop', '/api/prob'];
const URL_RE = /^\/api\/(?:shop(?:\?pid=\d+)?|prob(?:\?sn=\d+)?)$/;
const isList = url => LIST_URLS.includes(url);
// Product and probability lists change with sales; detail tables are re-confirmed daily.
const maxAge = url => (isList(url) ? 12 : 72) * HOUR;
const refreshAfter = url => (isList(url) ? 3 : 24) * HOUR;
const pruneAfter = 7 * 24 * HOUR;
const nn = s => String(s || '').replace(/^★/, '').replace(/\s+/g, '').toLowerCase();

function validResponse(url, body) {
  if (!body || typeof body !== 'object') return false;
  if (url === '/api/shop') return Array.isArray(body.items) && body.items.length > 0 && body.items.every(x => Number.isSafeInteger(x.pid) && x.pid > 0 && typeof x.name === 'string');
  if (url === '/api/prob') return Array.isArray(body.items) && body.items.length > 0 && body.items.every(x => Number.isSafeInteger(x.sn) && x.sn > 0 && typeof x.name === 'string');
  const id = Number(url.split('=')[1]);
  if (url.startsWith('/api/shop?')) return body.pid === id && Array.isArray(body.parts) && body.parts.length > 0 && body.parts.every(x => typeof x.name === 'string' && Number.isSafeInteger(x.count) && x.count > 0);
  return body.sn === id && Array.isArray(body.rows) && body.rows.length > 0 && body.rows.every(x => typeof x.n === 'string' && Number.isFinite(x.p) && x.p >= 0 && x.p <= 100) && body.rows.some(x => x.p > 0);
}
const checked = body => (Number.isSafeInteger(body?.checkedAt) ? body.checkedAt : -1);
function usable(url, body, now) {
  const at = checked(body);
  return URL_RE.test(url) && validResponse(url, body) && at > 0 && at <= now + 300 && now - at < maxAge(url);
}

function load(file) {
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (raw && raw.version === 1 && raw.entries && typeof raw.entries === 'object') {
      const entries = {};
      for (const [url, body] of Object.entries(raw.entries)) if (URL_RE.test(url) && validResponse(url, body) && checked(body) > 0) entries[url] = body;
      return { version: 1, entries, cooldownUntil: Number.isSafeInteger(raw.cooldownUntil) ? raw.cooldownUntil : 0, runs: Array.isArray(raw.runs) ? raw.runs.slice(-48) : [] };
    }
  } catch {}
  return { version: 1, entries: {}, cooldownUntil: 0, runs: [] };
}
function save(file, store) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store));
  fs.renameSync(tmp, file);
}
// Accept only a valid response that is not older than what is already stored.
function merge(store, url, body) {
  if (!URL_RE.test(url) || !validResponse(url, body) || checked(body) <= 0) return false;
  const old = store.entries[url];
  if (old && checked(old) > checked(body)) return false;
  store.entries[url] = body;
  return true;
}

// Every URL needed to value the current shop: product parts, probability tables and nested tables.
function plan(entries) {
  const shop = entries['/api/shop'], list = entries['/api/prob'];
  const need = new Set(), missing = new Set();
  if (!shop || !list) return { need, missing, lists: false };
  // Same rule as the site (LIST.find): the first listed item wins when names repeat (the official list is newest first).
  const byName = new Map();
  for (const x of list.items) if (!byName.has(nn(x.name))) byName.set(nn(x.name), x.sn);
  const visit = (sn, seen) => {
    const url = '/api/prob?sn=' + sn;
    need.add(url);
    const table = entries[url];
    if (!table) { missing.add(url); return; }
    if (seen.length >= 8) return;
    for (const row of table.rows) {
      const sub = byName.get(nn(row.n));
      if (sub && sub !== sn && !seen.includes(sub)) visit(sub, [...seen, sn]);
    }
  };
  for (const item of shop.items) {
    const direct = byName.get(nn(item.name));
    if (direct) { visit(direct, []); continue; }
    const url = '/api/shop?pid=' + item.pid;
    need.add(url);
    const parts = entries[url];
    if (!parts) { missing.add(url); continue; }
    for (const part of parts.parts) for (const name of [part.name, ...(part.exchange || []).map(x => x.name)]) { const sn = byName.get(nn(name)); if (sn) visit(sn, []); }
  }
  return { need, missing, lists: true };
}
function prune(store, now) {
  const { need, lists } = plan(store.entries);
  if (!lists) return 0;
  let removed = 0;
  for (const [url, body] of Object.entries(store.entries)) {
    if (isList(url) || need.has(url)) continue;
    if (now - checked(body) > pruneAfter) { delete store.entries[url]; removed++; }
  }
  return removed;
}

// Combine two stores entry by entry, keeping the newer verified response and the later cooldown.
function combine(base, incoming) {
  const out = { version: 1, entries: { ...base.entries }, cooldownUntil: Math.max(base.cooldownUntil || 0, incoming.cooldownUntil || 0), runs: [...(base.runs || []), ...(incoming.runs || [])].sort((a, b) => (a.at || 0) - (b.at || 0)).filter((r, i, all) => i === 0 || JSON.stringify(r) !== JSON.stringify(all[i - 1])).slice(-48) };
  for (const [url, body] of Object.entries(incoming.entries)) merge(out, url, body);
  return out;
}

module.exports = { combine, HOUR, LIST_URLS, URL_RE, isList, maxAge, refreshAfter, validResponse, usable, load, save, merge, plan, prune, nn, checked };

if (require.main === module && process.argv[2] === 'combine') {
  const [, , , baseFile, incomingFile, outFile] = process.argv;
  save(outFile, combine(load(baseFile), load(incomingFile)));
}
