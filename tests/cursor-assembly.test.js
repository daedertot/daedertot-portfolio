import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Load production modules through data URLs so Node needs no CSS loader.
const art = fs.readFileSync(new URL('../src/cursor-art.js', import.meta.url), 'utf8');
const textBounds = fs.readFileSync(new URL('../src/text-bounds.js', import.meta.url), 'utf8');
const source = fs.readFileSync(new URL('../src/cursor-assembly.js', import.meta.url), 'utf8')
  .replace(/^import '\.\/cursor-assembly\.css';\s*/, '')
  .replace("'./cursor-art.js'", `'data:text/javascript;base64,${Buffer.from(art).toString('base64')}'`)
  .replace("'./text-bounds.js'", `'data:text/javascript;base64,${Buffer.from(textBounds).toString('base64')}'`);
const { mountCursorAssembly } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

class Element {
  constructor() {
    this.style = { clipPath: '', translate: '', setProperty(name, value) { this[name] = value; } };
    this.dataset = {};
    this.attributes = {};
    this.children = [];
    this.classes = new Set();
    this.classList = {
      add: (...values) => values.forEach(value => this.classes.add(value)),
      remove: (...values) => values.forEach(value => this.classes.delete(value)),
      contains: value => this.classes.has(value),
    };
    this.textContent = 'Real portfolio content';
    this.bounds = { left: 30, top: 100, width: 300, height: 100 };
  }
  append(child) { this.children.push(child); child.parentElement = this; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(child => child !== this); }
  setAttribute(name, value) { this.attributes[name] = value; }
  querySelectorAll() { return []; }
  contains(node) { return this === node || this.children.some(child => child.contains(node)); }
  getBoundingClientRect() {
    const [x = 0, y = 0] = this.style.translate.split(' ').map(parseFloat);
    const left = this.bounds.left + (x || 0), top = this.bounds.top + (y || 0);
    return { ...this.bounds, left, top, right: left + this.bounds.width, bottom: top + this.bounds.height };
  }
}

function environment(t, { selectors = ['#hero-title'], mobile = false } = {}) {
  const nodes = selectors.map(() => new Element());
  const body = new Element();
  nodes.forEach(node => body.append(node));
  const document = Object.assign(new EventTarget(), {
    body, hidden: false,
    querySelectorAll: selector => selectors.flatMap((name, index) => name === selector ? [nodes[index]] : []),
    createElement: () => new Element(), createElementNS: () => new Element(),
  });
  const window = new EventTarget();
  const reduced = Object.assign(new EventTarget(), { matches: false });
  const phone = Object.assign(new EventTarget(), { matches: mobile });
  const frames = new Map();
  let time = 0, nextFrame = 0, cleanup;
  class Observer { observe() {} unobserve() {} disconnect() {} }
  window.IntersectionObserver = Observer;
  const replacements = {
    document, window, innerHeight: 900, scrollY: 0,
    matchMedia: query => query.includes('reduced') ? reduced : phone,
    performance: { now: () => time }, IntersectionObserver: Observer,
    requestAnimationFrame: callback => { frames.set(++nextFrame, callback); return nextFrame; },
    cancelAnimationFrame: id => frames.delete(id),
  };
  const descriptors = new Map(Object.keys(replacements).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)]));
  for (const [key, value] of Object.entries(replacements)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  t.after(() => {
    cleanup?.();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete globalThis[key];
    }
  });
  return {
    nodes, body, document, window, reduced, frames,
    mount() { cleanup = mountCursorAssembly(); return cleanup; },
    step(at) { time = at; const current = [...frames.values()]; frames.clear(); current.forEach(callback => callback(at)); },
  };
}

test('assembly restores real content and stops all frames when finished', t => {
  const env = environment(t);
  const originalText = env.nodes[0].textContent;
  env.mount();
  env.step(0);
  assert.equal(env.nodes[0].dataset.buildState, 'building');
  env.step(2000);
  assert.equal(env.nodes[0].dataset.buildState, 'done');
  assert.equal(env.nodes[0].style.clipPath, '');
  assert.equal(env.nodes[0].textContent, originalText);
  assert.equal(env.frames.size, 0);
});

test('queued content outside the viewport does not spin frames and resumes on scroll', t => {
  const env = environment(t, { selectors: ['#hero-title', '.hero-description', '.hero-actions'], mobile: true });
  env.mount();
  env.step(0);
  assert.equal(env.nodes[2].dataset.buildState, 'pending');
  env.nodes[0].bounds.top = env.nodes[1].bounds.top = -300;
  env.nodes[2].bounds.top = 1300;
  env.step(20);
  assert.equal(env.frames.size, 0, 'offscreen queued work must sleep until another event');
  env.nodes[2].bounds.top = 150;
  const scroll = new Event('scroll', { cancelable: true });
  env.window.dispatchEvent(scroll);
  assert.equal(scroll.defaultPrevented, false);
  env.step(40);
  assert.equal(env.nodes[2].dataset.buildState, 'building');
  env.step(2200);
  assert.equal(env.nodes[2].style.clipPath, '');
  assert.equal(env.frames.size, 0);
});

test('keyboard focus immediately reveals a pending piece', t => {
  const env = environment(t);
  env.nodes[0].bounds.top = 1300;
  env.mount();
  const focus = new Event('focusin');
  Object.defineProperty(focus, 'target', { value: env.nodes[0] });
  env.document.dispatchEvent(focus);
  assert.equal(env.nodes[0].style.clipPath, '');
  assert.equal(env.nodes[0].dataset.buildState, 'done');
});

test('switching to reduced motion cancels work and restores every piece', t => {
  const env = environment(t, { selectors: ['#hero-title', '.hero-actions'] });
  env.mount();
  env.step(0);
  env.reduced.matches = true;
  env.reduced.dispatchEvent(new Event('change'));
  assert.equal(env.frames.size, 0);
  assert.equal(env.body.children.length, env.nodes.length);
  for (const node of env.nodes) {
    assert.equal(node.style.clipPath, '');
    assert.equal(node.style.translate, '');
    assert.equal(node.classList.contains('cursor-assembly-piece'), false);
  }
});

test('hidden tabs finish active pieces without polling and resume pending pieces when visible', t => {
  const env = environment(t, { selectors: ['#hero-title', '.hero-actions'] });
  env.nodes[1].bounds.top = 1300;
  env.mount();
  env.step(0);
  env.document.hidden = true;
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.frames.size, 0);
  assert.equal(env.nodes[0].style.clipPath, '');
  assert.equal(env.nodes[0].dataset.buildState, 'done');
  env.nodes[1].bounds.top = 200;
  env.document.hidden = false;
  env.document.dispatchEvent(new Event('visibilitychange'));
  env.step(1000);
  assert.equal(env.nodes[1].dataset.buildState, 'building');
  env.step(3000);
  assert.equal(env.nodes[1].style.clipPath, '');
  assert.equal(env.frames.size, 0);
});

test('disposal restores pre-existing paint styles and removes event-driven work', t => {
  const env = environment(t);
  env.nodes[0].style.clipPath = 'inset(0 2px 0 0)';
  const dispose = env.mount();
  env.step(0);
  dispose();
  env.window.dispatchEvent(new Event('scroll'));
  assert.equal(env.nodes[0].style.clipPath, 'inset(0 2px 0 0)');
  assert.equal(env.body.children.length, 1);
  assert.equal(env.frames.size, 0);
});

test('mobile builders advance their visible queue and clean up finite trails and finishing effects after scrolling', t => {
  const env = environment(t, {
    selectors: ['#hero-title', '.hero-description', '.hero-actions', '.hero-art'], mobile: true,
  });
  env.nodes[2].style.translate = '2px 3px';
  env.nodes[3].style.clipPath = 'inset(0 2px 0 0)';
  const originals = env.nodes.map(node => ({ text: node.textContent, clip: node.style.clipPath, translate: node.style.translate }));
  const dispose = env.mount();
  const descendants = node => [node, ...node.children.flatMap(descendants)];
  function assertFinitePaint() {
    for (const node of descendants(env.body)) {
      const paint = [...Object.values(node.style), ...Object.values(node.attributes)].join(' ');
      assert.doesNotMatch(paint, /NaN|Infinity/, 'scrolling must not leave invalid cursor coordinates');
    }
  }

  for (const time of [0, 120, 320, 560, 880, 1120, 1280]) {
    env.step(time);
    assertFinitePaint();
  }
  assert.ok(env.frames.size > 0, 'visible queued pieces must continue when both type builders finish together');
  env.step(1296);
  assert.equal(env.nodes[2].dataset.buildState, 'building');
  assert.equal(env.nodes[3].dataset.buildState, 'building');

  for (const time of [1340, 1500, 1780, 2090, 2470]) {
    globalThis.scrollY += 8;
    env.nodes.forEach(node => { node.bounds.top -= 8; });
    env.window.dispatchEvent(new Event('scroll'));
    env.step(time);
    assertFinitePaint();
  }
  assert.ok(descendants(env.body).some(node => node.className === 'crew-spark'), 'the finishing effects were exercised');
  dispose();
  env.window.dispatchEvent(new Event('scroll'));
  assert.equal(env.frames.size, 0);
  assert.deepEqual(env.body.children, env.nodes, 'no cursor, trail, beam, or spark survives disposal');
  env.nodes.forEach((node, index) => {
    assert.equal(node.textContent, originals[index].text);
    assert.equal(node.style.clipPath, originals[index].clip);
    assert.equal(node.style.translate, originals[index].translate);
  });
});

function jumpEvent(name, target) {
  return Object.assign(new Event(`dt:jump-${name}`), { detail: { target } });
}

test('short text crews follow the words instead of a wide paragraph box', t => {
  const env = environment(t, { selectors: ['.contact-section > .eyebrow'] });
  env.nodes[0].bounds = { left: 30, top: 100, width: 1500, height: 20 };
  const text = { data: 'MY DMS ARE OPEN.' };
  env.document.createTreeWalker = () => {
    let visited = false;
    return { nextNode() { if (visited) return null; visited = true; return text; } };
  };
  env.document.createRange = () => ({
    setStart() {}, setEnd() {}, detach() {},
    getClientRects: () => [{ left: 30, top: 102, right: 190, bottom: 118 }],
  });
  const descendants = node => [node, ...node.children.flatMap(descendants)];
  env.mount(); env.step(0); env.step(450); env.step(1000);
  const nodes = descendants(env.body);
  assert.equal(nodes.filter(node => node.className?.startsWith('crew-pointer')).length, 3, 'a third content-local cursor joins on desktop');
  assert.equal(nodes.filter(node => node.className === 'crew-selection').length, 0, 'text has no dragging box');
  const caret = nodes.find(node => node.className === 'crew-type-caret');
  const caretX = Number(caret.style.transform.match(/translate3d\(([-\d.]+)/)[1]);
  assert.ok(caretX >= 30 && caretX <= 190, 'the typing cursor stays inside the 160px text');
  env.step(2000);
  assert.equal(env.nodes[0].style.clipPath, '');
  assert.equal(env.frames.size, 0);
});

test('scrolling adds unseen details in place without dragging their layout', t => {
  const env = environment(t, { selectors: ['#hero-title', '.dt-profile-role'] });
  const detail = env.nodes[1];
  detail.bounds.top = 1400;
  detail.style.translate = '2px 3px';
  env.mount(); env.step(0); env.step(2000);
  assert.equal(detail.dataset.buildState, 'pending');
  assert.notEqual(detail.style.clipPath, '');
  detail.bounds.top = 600;
  env.window.dispatchEvent(new Event('scroll'));
  env.step(2300); env.step(2700);
  assert.equal(detail.dataset.buildState, 'building');
  assert.equal(detail.style.translate, '2px 3px');
  const task = env.body.children.find(node => node.className === 'cursor-crew').children[0];
  assert.equal(task.children.some(node => node.className === 'crew-selection'), false);
  env.step(4300);
  assert.equal(detail.style.clipPath, '');
  assert.equal(env.frames.size, 0);
});

test('jump travel exposes real content and suspends builders until arrival', t => {
  const env = environment(t, { selectors: ['#hero-title', '.hero-art'] });
  env.nodes[1].bounds.top = 1500;
  env.mount(); env.step(0);
  env.document.dispatchEvent(jumpEvent('start', env.nodes[1]));
  env.window.dispatchEvent(new Event('scroll'));
  assert.equal(env.frames.size, 0, 'builders must not compete with the jump escort');
  env.nodes.forEach(node => assert.equal(node.style.clipPath, ''));
  env.nodes[0].bounds.top = -1500;
  env.nodes[1].bounds.top = 100;
  env.document.dispatchEvent(jumpEvent('arrive', env.nodes[1]));
  env.step(300); env.step(700);
  assert.equal(env.nodes[1].dataset.buildState, 'building');
  assert.equal(env.nodes[1].style.clipPath, '', 'arrival should not erase readable content');
  env.step(2500);
  assert.equal(env.frames.size, 0);
});

test('a finished destination gets a fresh decorative crew on every revisit', t => {
  const env = environment(t);
  env.mount(); env.step(0); env.step(2000);
  for (const time of [3000, 6000]) {
    env.document.dispatchEvent(jumpEvent('start', env.nodes[0]));
    env.document.dispatchEvent(jumpEvent('arrive', env.nodes[0]));
    env.step(time); env.step(time + 350);
    assert.equal(env.nodes[0].dataset.buildState, 'building');
    assert.equal(env.nodes[0].style.clipPath, '');
    env.step(time + 1500);
    assert.equal(env.nodes[0].dataset.buildState, 'done');
    assert.equal(env.frames.size, 0);
  }
});

test('cancelled jumps restore native-scroll assembly for unseen sections', t => {
  const env = environment(t, { selectors: ['#hero-title', '.hero-art'] });
  env.nodes[1].bounds.top = 1500;
  env.mount(); env.step(0);
  env.document.dispatchEvent(jumpEvent('start', env.nodes[1]));
  env.document.dispatchEvent(jumpEvent('cancel'));
  env.step(100);
  assert.equal(env.nodes[0].style.clipPath, '');
  assert.equal(env.nodes[1].dataset.buildState, 'pending');
  assert.equal(env.frames.size, 0);
  env.nodes[1].bounds.top = 100;
  env.window.dispatchEvent(new Event('scroll'));
  env.step(500);
  assert.equal(env.nodes[1].dataset.buildState, 'building');
  env.step(2500);
  assert.equal(env.nodes[1].style.clipPath, '');
  assert.equal(env.frames.size, 0);
});
