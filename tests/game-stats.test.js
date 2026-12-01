import test from 'node:test';
import assert from 'node:assert/strict';
import { fetchGameStats, parseGameStats, formatStat } from '../src/game-stats.js';

test('maps batched results by universe ID, keeps real zeroes, ignores unrelated or malformed records', () => {
  const stats = parseGameStats({ data: [
    { id: 22, playing: 5381, visits: 842520614 },
    { id: 11, playing: 0, visits: 0 },
    { id: 33, playing: -1, visits: 80 },
    { id: 44, playing: 100, visits: '200' },
    { id: 55, playing: 200 },
    { id: 999, playing: 50, visits: 100 },
    null,
  ] }, [11, 22, 33, 44, 55], 1234);
  assert.deepEqual([...stats.keys()], [22, 11]);
  assert.deepEqual(stats.get(11), { playing: 0, visits: 0, updatedAt: 1234 });
  assert.equal(stats.get(22).visits, 842520614);
  assert.throws(() => parseGameStats({ error: 'unavailable' }, [11], 1234));
});

test('fetches all game IDs in one credential-free request and timestamps successful data', async () => {
  const controller = new AbortController();
  const stats = await fetchGameStats([11, 22, 11], {
    signal: controller.signal, now: () => 9876,
    fetchImpl: async (url, options) => {
      assert.equal(url, 'https://games.roproxy.com/v1/games?universeIds=11,22');
      assert.equal(options.credentials, 'omit');
      assert.equal(options.referrerPolicy, 'no-referrer');
      assert.equal(options.signal, controller.signal);
      return { ok: true, json: async () => ({ data: [{ id: 22, playing: 1, visits: 50 }] }) };
    },
  });
  assert.equal(stats.get(22).updatedAt, 9876);
  assert.equal(stats.has(11), false); // A missing game must never be invented as zero.
});

test('rejects HTTP errors, malformed/empty data, and connection failures', async () => {
  const responses = [
    async () => ({ ok: false, status: 429 }),
    async () => ({ ok: true, json: async () => ({ data: [] }) }),
    async () => ({ ok: true, json: async () => ({ error: 'unavailable' }) }),
    async () => { throw new TypeError('Failed to fetch'); },
  ];
  for (const fetchImpl of responses) await assert.rejects(fetchGameStats([11], { fetchImpl }));
});

test('formats compact counts without confusing unavailable data with zero', () => {
  assert.equal(formatStat(0), '0');
  assert.equal(formatStat(5603), '5.6K');
  assert.equal(formatStat(842520614), '842.5M');
  for (const invalid of [null, undefined, NaN, -1, '10']) assert.equal(formatStat(invalid), '—');
});
