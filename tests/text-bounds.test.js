import test from 'node:test';
import assert from 'node:assert/strict';
import { measureTextLines, mergeTextRects } from '../src/text-bounds.js';

const rect = (left, top, width, height) => ({ left, top, right: left + width, bottom: top + height, width, height });

test('text bounds combine nested inline fragments without using the full block width', () => {
  const fragments = [rect(145, 100, 58, 18), rect(60, 100, 80, 18), rect(60, 100, 80, 18)];
  const original = structuredClone(fragments);
  assert.deepEqual(mergeTextRects(fragments), [rect(60, 100, 143, 18)]);
  assert.deepEqual(fragments, original, 'measurement must not mutate the supplied geometry');
});

test('wrapped text and explicit new lines stay separate and in reading order', () => {
  assert.deepEqual(mergeTextRects([
    rect(30, 148, 105, 18), rect(30, 100, 220, 18), rect(30, 124, 90, 18), rect(124, 124, 50, 18),
  ]), [rect(30, 100, 220, 18), rect(30, 124, 144, 18), rect(30, 148, 105, 18)]);
});

test('different inline font boxes merge but adjacent text rows do not', () => {
  assert.deepEqual(mergeTextRects([
    rect(20, 100, 55, 22), rect(80, 103, 48, 19), rect(20, 124, 60, 18),
  ]), [rect(20, 100, 108, 22), rect(20, 124, 60, 18)]);
});

test('empty and invalid rectangles cannot enlarge the measured text', () => {
  assert.deepEqual(mergeTextRects([
    rect(0, 0, 0, 20), rect(0, 0, 20, 0), rect(NaN, 10, 20, 20), rect(Infinity, 10, 20, 20),
    rect(0, 0, -1, 20), rect(10, 20, 80, 16),
  ]), [rect(10, 20, 80, 16)]);
});

test('measurement walks text descendants, trims whitespace, and reads all wrapped fragments', () => {
  const textNodes = [
    { data: '\n  ' },
    { data: '  My DMs ', rects: [rect(60, 100, 70, 18)] },
    { data: 'are open.  ', rects: [rect(134, 100, 70, 18)] },
    { data: 'Next line wraps', rects: [rect(60, 124, 110, 18), rect(60, 148, 50, 18)] },
  ];
  const positions = [];
  let current, cursor = 0, detached = false;
  const element = { ownerDocument: {
    createTreeWalker(root, filter) {
      assert.equal(root, element); assert.equal(filter, 4);
      return { nextNode: () => textNodes[cursor++] ?? null };
    },
    createRange: () => ({
      setStart(node, offset) { current = node; positions.push(['start', offset]); },
      setEnd(node, offset) { assert.equal(node, current); positions.push(['end', offset]); },
      getClientRects: () => current.rects,
      detach() { detached = true; },
    }),
  } };
  assert.deepEqual(measureTextLines(element), [rect(60, 100, 144, 18), rect(60, 124, 110, 18), rect(60, 148, 50, 18)]);
  assert.deepEqual(positions, [['start', 2], ['end', 8], ['start', 0], ['end', 9], ['start', 0], ['end', 15]]);
  assert.equal(detached, true);
});

test('unavailable or failed Range measurement falls back without altering the element', () => {
  assert.deepEqual(measureTextLines(null), []);
  assert.deepEqual(measureTextLines({ ownerDocument: {} }), []);
  const element = { ownerDocument: { createRange() { throw new Error('Unavailable geometry'); }, createTreeWalker() {} } };
  assert.deepEqual(measureTextLines(element), []);
});
