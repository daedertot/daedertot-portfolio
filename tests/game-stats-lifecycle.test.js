import test from 'node:test';
import assert from 'node:assert/strict';
import { mountGameStats } from '../src/game-stats.js';

const CACHE_KEY = 'daedertot:game-stats:v1';
const START = Date.UTC(2026, 11, 1, 12);

async function settle() {
  // Flush fetch, JSON parsing and the mount's finally block without real timers.
  for (let i = 0; i < 8; i++) await Promise.resolve();
}

function environment(t, { ids = [11], cache = null, online = true, hidden = false, request } = {}) {
  let now = START, timerId = 0, calls = 0, cleanup;
  const timers = new Map();
  const storage = new Map(cache === null ? [] : [[CACHE_KEY, JSON.stringify(cache)]]);
  const status = { textContent: '', dataset: {} };
  const cards = new Map(ids.map(id => {
    const fields = { playing: { textContent: '', title: '' }, visits: { textContent: '', title: '' } };
    return [id, {
      dataset: { universeId: String(id) }, fields, attributes: {},
      querySelector(selector) { return fields[/data-stat="(\w+)"/.exec(selector)?.[1]]; },
      setAttribute(key, value) { this.attributes[key] = value; },
    }];
  }));
  const document = Object.assign(new EventTarget(), {
    hidden,
    querySelector: selector => selector === '#game-stats-status' ? status : null,
    querySelectorAll: () => [...cards.values()],
  });
  const window = new EventTarget();
  const navigator = { onLine: online };
  const replacements = {
    document, window, navigator,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value) },
    fetch: async (...args) => {
      calls++;
      return request ? request(calls, ...args) : {
        ok: true,
        json: async () => ({ data: ids.map(id => ({ id, playing: 0, visits: 842520614 })) }),
      };
    },
    setTimeout: (callback, delay) => {
      timers.set(++timerId, { callback, at: now + delay });
      return timerId;
    },
    clearTimeout: id => timers.delete(id),
  };
  const original = new Map(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { value, writable: true, configurable: true });
  t.mock.method(Date, 'now', () => now);
  t.after(() => {
    cleanup?.();
    for (const [key, descriptor] of original) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    cards, status, storage, document, window, navigator, timers,
    get calls() { return calls; },
    mount() { cleanup = mountGameStats(ids.map(universeId => ({ universeId }))); },
    dispose() { cleanup?.(); },
    async advance(ms) {
      const end = now + ms;
      while (true) {
        const due = [...timers].filter(([, timer]) => timer.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!due) break;
        now = due[1].at;
        timers.delete(due[0]);
        due[1].callback();
        await settle();
      }
      now = end;
    },
    delays() { return [...timers.values()].map(timer => timer.at - now); },
  };
}

test('mount renders real zeroes, caches successful data, and refreshes every minute', async t => {
  const env = environment(t);
  env.mount();
  await settle();
  assert.equal(env.calls, 1);
  assert.equal(env.cards.get(11).fields.playing.textContent, '0');
  assert.equal(env.cards.get(11).fields.visits.textContent, '842.5M');
  assert.equal(env.cards.get(11).fields.visits.title, '842,520,614');
  assert.equal(env.cards.get(11).dataset.statsState, 'live');
  assert.match(env.status.textContent, /Refreshes every minute/);
  assert.equal(JSON.parse(env.storage.get(CACHE_KEY))[0][1].playing, 0);
  assert.deepEqual(env.delays(), [60_000]);
  await env.advance(59_999);
  assert.equal(env.calls, 1);
  await env.advance(1);
  assert.equal(env.calls, 2);
  assert.deepEqual(env.delays(), [60_000]);
});

test('offline startup keeps cached zeroes and labels failed reconnects as last known', async t => {
  const env = environment(t, {
    online: false,
    cache: [[11, { playing: 0, visits: 20, updatedAt: START - 300_000 }]],
    request: async () => { throw new TypeError('Network unavailable'); },
  });
  env.mount();
  await settle();
  assert.equal(env.calls, 0);
  assert.equal(env.timers.size, 0);
  assert.equal(env.cards.get(11).fields.playing.textContent, '0');
  assert.equal(env.cards.get(11).dataset.statsState, 'cached');
  assert.match(env.status.textContent, /^Offline · Last updated/);
  env.navigator.onLine = true;
  env.window.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(env.calls, 1);
  assert.equal(env.cards.get(11).fields.playing.textContent, '0');
  assert.match(env.status.textContent, /^Last known stats/);
  assert.match(env.cards.get(11).attributes['aria-description'], /Last known statistics/);
  assert.deepEqual(env.delays(), [60_000]);
  await env.advance(60_000);
  assert.equal(env.calls, 2);
  assert.deepEqual(env.delays(), [120_000]);
});

test('hidden and offline pages pause refreshes and resume automatically', async t => {
  const env = environment(t);
  env.mount();
  await settle();
  env.document.hidden = true;
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.timers.size, 0);
  await env.advance(180_000);
  assert.equal(env.calls, 1);
  env.document.hidden = false;
  env.document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(env.calls, 2);
  assert.deepEqual(env.delays(), [60_000]);
  env.navigator.onLine = false;
  env.window.dispatchEvent(new Event('offline'));
  assert.equal(env.timers.size, 0);
  assert.match(env.status.textContent, /^Offline/);
  await env.advance(120_000);
  assert.equal(env.calls, 2);
  env.navigator.onLine = true;
  env.window.dispatchEvent(new Event('online'));
  await settle();
  assert.equal(env.calls, 3);
  assert.equal(env.status.dataset.state, 'live');
});

test('expired, future-dated, and malformed caches never display invented counts', async t => {
  const env = environment(t, {
    ids: [11, 22, 33], online: false,
    cache: [
      [11, { playing: 150, visits: 200, updatedAt: START - 86_400_000 }],
      [22, { playing: 150, visits: 200, updatedAt: START + 1 }],
      [33, { playing: '150', visits: 200, updatedAt: START - 10_000 }],
    ],
  });
  env.mount();
  await settle();
  for (const card of env.cards.values()) {
    assert.equal(card.fields.playing.textContent, '—');
    assert.equal(card.fields.visits.textContent, '—');
    assert.equal(card.dataset.statsState, 'unavailable');
  }
  assert.equal(env.status.dataset.state, 'unavailable');
  assert.equal(env.calls, 0);
});

test('a partially unavailable game does not downgrade valid games or slow refreshes', async t => {
  const env = environment(t, {
    ids: [11, 22],
    request: async () => ({
      ok: true,
      json: async () => ({ data: [
        { id: 11, playing: 150, visits: 200 },
        { id: 0, name: 'TITLE UNAVAILABLE', playing: 0, visits: 0 },
      ] }),
    }),
  });
  env.mount();
  await settle();
  assert.equal(env.cards.get(11).dataset.statsState, 'live');
  assert.equal(env.cards.get(11).fields.playing.textContent, '150');
  assert.equal(env.cards.get(22).dataset.statsState, 'unavailable');
  assert.equal(env.cards.get(22).fields.playing.textContent, '—');
  assert.match(env.status.textContent, /unavailable/i);
  assert.deepEqual(env.delays(), [60_000]);
  await env.advance(60_000);
  assert.equal(env.calls, 2);
  assert.deepEqual(env.delays(), [60_000]);
});

test('disposing an active request aborts it and removes reconnect listeners', async t => {
  let requestSignal;
  const env = environment(t, {
    request: async (_count, _url, { signal }) => new Promise((_resolve, reject) => {
      requestSignal = signal;
      signal.addEventListener('abort', () => reject(new Error('Aborted')), { once: true });
    }),
  });
  env.mount();
  assert.equal(env.calls, 1);
  env.dispose();
  await settle();
  assert.equal(requestSignal.aborted, true);
  assert.equal(env.timers.size, 0);
  env.window.dispatchEvent(new Event('online'));
  env.document.dispatchEvent(new Event('visibilitychange'));
  await settle();
  assert.equal(env.calls, 1);
});
