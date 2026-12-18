// Incremental collector for the official shop/probability snapshot (data/prob/store.json).
// - Contacts only the site's own read-only public endpoints, one request at a time, 3 s apart.
// - A request budget caps each run; HTTP 429/403 or repeated gateway errors stop the run and the
//   cooldown (including Retry-After) is persisted in the store so later runs and workflows also wait.
// - Missing entries are fetched first, then the oldest entries past their refresh age.
// - Successful, validated responses are merged one by one; nothing valid is deleted on failure.
const store = require('./prob_store.cjs');
const { makeRequest, buildFetch } = require('./build_cash_initial.cjs');

async function collect({ file, origin = 'https://fifagosu.com', fetcher = buildFetch, pause, now = () => Math.floor(Date.now() / 1000), budget = 40, maxDuration = 480000, log = console.log } = {}) {
  const s = store.load(file);
  const started = now();
  const summary = { at: started, requests: 0, stored: 0, failed: 0, stoppedBy: null };
  if (s.cooldownUntil > started) {
    summary.stoppedBy = 'saved cooldown until ' + new Date(s.cooldownUntil * 1000).toISOString();
    log('PROB COLLECT SKIPPED', summary.stoppedBy);
  } else {
    const saved = { __cooldownUntil: s.cooldownUntil };
    const { request, remaining } = makeRequest(origin, { fetcher, pause, saved, validate: true, pace: 3000, maxRequests: budget, maxDuration });
    const attempted = new Set();
    const fetchOne = async url => {
      attempted.add(url);
      try {
        const body = await request(url);
        if (store.merge(s, url, body)) summary.stored++;
        log('PROB STORED', url, store.checked(body));
        return true;
      } catch (e) {
        summary.failed++;
        log('PROB FAILED', url, e.message);
        return false;
      } finally {
        summary.requests = budget - remaining();
      }
    };
    const paused = () => saved.__cooldownUntil > now();
    for (const url of store.LIST_URLS) {
      if (paused() || remaining() <= 0) break;
      const old = s.entries[url];
      if (!old || now() - store.checked(old) >= store.refreshAfter(url)) await fetchOne(url);
    }
    while (!paused() && remaining() > 0) {
      const { need, missing, lists } = store.plan(s.entries);
      if (!lists) break;
      let next = [...missing].find(url => !attempted.has(url));
      if (!next) {
        next = [...need]
          .filter(url => !attempted.has(url) && now() - store.checked(s.entries[url]) >= store.refreshAfter(url))
          .sort((a, b) => store.checked(s.entries[a]) - store.checked(s.entries[b]))[0];
      }
      if (!next) break;
      await fetchOne(next);
    }
    s.cooldownUntil = Math.max(s.cooldownUntil, saved.__cooldownUntil || 0);
    if (paused()) summary.stoppedBy = 'upstream cooldown until ' + new Date(s.cooldownUntil * 1000).toISOString();
  }
  const t = now();
  summary.pruned = store.prune(s, t);
  const { need, missing, lists } = store.plan(s.entries);
  const usable = [...need].filter(url => store.usable(url, s.entries[url], t)).length;
  Object.assign(summary, { lists, needed: need.size, missing: missing.size, usable, expired: need.size - missing.size - usable });
  s.runs.push(summary);
  s.runs = s.runs.slice(-48);
  store.save(file, s);
  log('PROB COLLECT', JSON.stringify(summary));
  return summary;
}

module.exports = { collect };
if (require.main === module) {
  const file = process.argv[2] || 'data/prob/store.json';
  collect({ file }).catch(e => { console.error(e); process.exitCode = 1; });
}
