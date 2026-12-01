// Roblox's public games endpoint, delivered through RoProxy for browser CORS support.
// Requests contain only public universe IDs, never account credentials.
const ENDPOINT = 'https://games.roproxy.com/v1/games';
const REFRESH_MS = 60_000;
const CACHE_KEY = 'daedertot:game-stats:v1';
const MAX_CACHE_AGE = 24 * 60 * 60_000;
const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 });
const exact = new Intl.NumberFormat('en');
const isCount = value => Number.isSafeInteger(value) && value >= 0;

export function parseGameStats(payload, universeIds, updatedAt) {
  if (!Array.isArray(payload?.data)) throw new Error('Invalid Roblox statistics response');
  const allowed = new Set(universeIds.map(Number));
  const stats = new Map();
  for (const game of payload.data) {
    if (!game || !allowed.has(game.id) || !isCount(game.playing) || !isCount(game.visits)) continue;
    stats.set(game.id, { playing: game.playing, visits: game.visits, updatedAt });
  }
  return stats;
}

export async function fetchGameStats(universeIds, { signal, fetchImpl = fetch, now = Date.now } = {}) {
  const ids = [...new Set(universeIds.map(Number))].filter(id => Number.isSafeInteger(id) && id > 0);
  if (!ids.length) throw new Error('No valid game IDs');
  const response = await fetchImpl(`${ENDPOINT}?universeIds=${ids.join(',')}`, {
    signal, credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store',
  });
  if (!response.ok) throw new Error(`Roblox statistics unavailable (${response.status})`);
  const stats = parseGameStats(await response.json(), ids, now());
  if (!stats.size) throw new Error('No game statistics returned');
  return stats;
}

export function formatStat(value) {
  return isCount(value) ? compact.format(value) : '—';
}

export function mountGameStats(games) {
  const status = document.querySelector('#game-stats-status');
  const ids = games.map(game => Number(game.universeId));
  const cards = new Map([...document.querySelectorAll('.game-card[data-universe-id]')]
    .map(card => [Number(card.dataset.universeId), card]));
  let stats = new Map();
  let timer, controller, lastAttempt = 0, failures = 0, disposed = false;
  let hasError = false;
  let unavailableIds = new Set();

  try {
    const saved = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (Array.isArray(saved)) {
      const now = Date.now();
      stats = new Map(saved.filter(entry => Array.isArray(entry) && entry.length === 2 && ids.includes(entry[0])
        && isCount(entry[1]?.playing) && isCount(entry[1]?.visits)
        && Number.isFinite(entry[1]?.updatedAt) && entry[1].updatedAt <= now
        && now - entry[1].updatedAt < MAX_CACHE_AGE));
    }
  } catch { /* Storage can be unavailable in private browsing. Live requests still work. */ }

  function render() {
    const now = Date.now();
    const online = navigator.onLine !== false;
    let missing = 0, oldest = now;
    for (const id of ids) {
      const card = cards.get(id);
      const data = stats.get(id);
      const available = data && now - data.updatedAt < MAX_CACHE_AGE;
      const fresh = available && online && !hasError && !unavailableIds.has(id) && now - data.updatedAt < REFRESH_MS * 2;
      if (!available) missing++;
      else oldest = Math.min(oldest, data.updatedAt);
      if (!card) continue;
      card.dataset.statsState = available ? (fresh ? 'live' : 'cached') : 'unavailable';
      for (const key of ['playing', 'visits']) {
        const element = card.querySelector(`[data-stat="${key}"]`);
        if (!element) continue;
        element.textContent = formatStat(available ? data[key] : null);
        element.title = available ? exact.format(data[key]) : 'Temporarily unavailable';
        if (key === 'playing' && element.nextElementSibling) {
          element.nextElementSibling.textContent = available && !fresh ? 'Last known CCU' : 'Playing now';
        }
      }
      card.setAttribute('aria-description', available
        ? `${exact.format(data.playing)} playing, ${exact.format(data.visits)} total plays. ${fresh ? 'Live Roblox statistics.' : 'Last known statistics.'} Updated ${new Date(data.updatedAt).toLocaleString()}.`
        : 'Live statistics temporarily unavailable. Retrying automatically.');
    }
    if (!status) return;
    const hasData = missing < ids.length;
    const fresh = online && !hasError && !missing && !unavailableIds.size && now - oldest < REFRESH_MS * 2;
    status.dataset.state = fresh ? 'live' : hasData ? 'cached' : 'unavailable';
    const updated = new Date(oldest).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const date = new Date(oldest).toLocaleDateString([], { month: 'short', day: 'numeric' });
    const when = now - oldest > 60 * 60_000 ? `${date}, ${updated}` : updated;
    let text;
    if (!online) text = hasData ? `Offline · Last updated ${when}` : 'Offline · Stats will reconnect automatically';
    else if (fresh) text = `Live Roblox stats · Updated ${updated} · Refreshes every minute`;
    else if (hasData && !hasError && unavailableIds.size) text = 'Live Roblox stats · Some games unavailable · Refreshes every minute';
    else if (hasData) text = `${missing ? 'Some stats unavailable' : 'Last known stats'} · Updated ${when} · Reconnecting`;
    else text = hasError ? 'Stats temporarily unavailable · Retrying automatically' : 'Fetching live Roblox stats…';
    if (status.textContent !== text) status.textContent = text;
  }

  function schedule(delay = REFRESH_MS) {
    clearTimeout(timer);
    if (!disposed && !document.hidden && navigator.onLine !== false) timer = setTimeout(refresh, delay);
  }

  async function refresh() {
    if (disposed || controller || document.hidden || navigator.onLine === false) return;
    clearTimeout(timer);
    lastAttempt = Date.now();
    controller = new AbortController();
    const timeout = setTimeout(() => controller?.abort(), 12_000);
    try {
      const latest = await fetchGameStats(ids, { signal: controller.signal });
      if (disposed) return;
      latest.forEach((value, id) => stats.set(id, value));
      unavailableIds = new Set(ids.filter(id => !latest.has(id)));
      hasError = false;
      failures = 0;
      try { localStorage.setItem(CACHE_KEY, JSON.stringify([...stats])); } catch { /* Optional cache. */ }
    } catch {
      if (disposed) return;
      hasError = true;
      failures++;
    } finally {
      clearTimeout(timeout);
      controller = null;
      if (!disposed) {
        render();
        schedule(Math.min(REFRESH_MS * 2 ** Math.max(0, failures - 1), 300_000));
      }
    }
  }

  function resume() {
    clearTimeout(timer);
    if (document.hidden) return;
    render();
    if (navigator.onLine === false) return;
    const remaining = REFRESH_MS - (Date.now() - lastAttempt);
    if (remaining <= 0) refresh();
    else schedule(remaining);
  }
  function reconnect() { lastAttempt = 0; resume(); }
  document.addEventListener('visibilitychange', resume);
  window.addEventListener('online', reconnect);
  window.addEventListener('offline', resume);
  render();
  refresh();
  return () => {
    disposed = true;
    clearTimeout(timer);
    controller?.abort();
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('online', reconnect);
    window.removeEventListener('offline', resume);
  };
}
