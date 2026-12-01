import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Node does not load CSS; exercise the production navigation without a CSS loader.
const source = fs.readFileSync(new URL('../src/section-jump.js', import.meta.url), 'utf8')
  .replace(/^import '\.\/section-jump\.css';\s*/, '');
const { mountSectionJumps, samePageFragment } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

class Element extends EventTarget {
  constructor(id = '') {
    super();
    this.id = id;
    this.children = [];
    this.attributes = {};
    this.dataset = {};
    this.style = { setProperty(name, value) { this[name] = value; } };
    this.classes = new Set();
    this.classList = { add: (...values) => values.forEach(value => this.classes.add(value)) };
    this.documentTop = 0;
    this.height = 700;
    this.left = 40;
    this.width = 1000;
    this.headings = [];
  }
  append(node) { this.children.push(node); node.parentElement = this; }
  remove() { if (this.parentElement) this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
  setAttribute(key, value) { this.attributes[key] = value; }
  hasAttribute(key) { return key in this.attributes; }
  removeAttribute(key) { delete this.attributes[key]; }
  getBoundingClientRect() { return { top: this.documentTop - scrollY, bottom: this.documentTop + this.height - scrollY, height: this.height, left: this.left, width: this.width }; }
  querySelectorAll() { return this.headings; }
  closest(selector) { return selector === 'a[href]' && this.href ? this : null; }
  focus(options) { this.focusOptions = options; }
}

function environment(t, { mobile = false, reducedMotion = false } = {}) {
  const body = new Element();
  const nodes = Object.fromEntries(['home', 'work', 'about', 'contact'].map((id, index) => {
    const node = new Element(id);
    node.documentTop = index * 1000;
    return [id, node];
  }));
  const document = Object.assign(new EventTarget(), {
    hidden: false, body, documentElement: { scrollHeight: 3900 },
    createElement: () => new Element(),
    getElementById: id => nodes[id] || null,
  });
  const window = new EventTarget();
  const reduced = Object.assign(new EventTarget(), { matches: reducedMotion });
  const phone = Object.assign(new EventTarget(), { matches: mobile });
  const frames = new Map(), timers = new Map(), signals = [];
  let time = 0, nextId = 0, cleanup;
  for (const type of ['start', 'arrive', 'cancel']) document.addEventListener(`dt:jump-${type}`, event => signals.push({ type, target: event.detail.target }));
  const replacements = {
    document, window, location: { href: 'https://example.test/portfolio/', hash: '' },
    innerHeight: 900, innerWidth: mobile ? 390 : 1440, scrollY: 0,
    matchMedia: query => query.includes('reduced') ? reduced : phone,
    getComputedStyle: () => ({ scrollMarginTop: '0px' }),
    performance: { now: () => time },
    requestAnimationFrame: callback => { frames.set(++nextId, callback); return nextId; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: callback => { timers.set(++nextId, callback); return nextId; },
    clearTimeout: id => timers.delete(id),
    CustomEvent: class extends Event { constructor(type, options) { super(type); this.detail = options.detail; } },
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
    body, nodes, document, window, reduced, frames, timers, signals,
    mount() { cleanup = mountSectionJumps(); return cleanup; },
    click(id, options = {}) {
      const link = new Element();
      link.href = `https://example.test/portfolio/#${id}`;
      const event = new Event('click', { cancelable: true });
      Object.defineProperties(event, Object.fromEntries(Object.entries({ target: link, button: 0, ...options }).map(([key, value]) => [key, { value }])));
      document.dispatchEvent(event);
      return event;
    },
    key(key) {
      const event = new Event('keydown', { cancelable: true });
      Object.defineProperties(event, { key: { value: key }, target: { value: new Element() } });
      document.dispatchEvent(event);
      return event;
    },
    step(at, y = scrollY) { time = at; globalThis.scrollY = y; const pending = [...frames.values()]; frames.clear(); pending.forEach(callback => callback(at)); },
    finishTimers() { const pending = [...timers.values()]; timers.clear(); pending.forEach(callback => callback()); },
  };
}

test('only same-page, valid, nonempty fragments are navigation candidates', () => {
  const here = 'https://example.test/portfolio/?mode=1';
  assert.equal(samePageFragment('#contact', here), 'contact');
  assert.equal(samePageFragment('https://example.test/portfolio/?mode=1#about', here), 'about');
  assert.equal(samePageFragment('#hello%20there', here), 'hello there');
  for (const href of ['https://other.test/#contact', '/different/#contact', '?mode=2#contact', '#', '#%ZZ', 'mailto:test@example.test']) {
    assert.equal(samePageFragment(href, here), null, href);
  }
});

test('native anchor navigation remains untouched and arrival restores keyboard context', t => {
  const env = environment(t);
  env.mount();
  assert.equal(env.click('contact').defaultPrevented, false);
  assert.equal(env.signals[0].type, 'start');
  assert.equal(env.body.children.length, 1);
  env.step(50, 500);
  env.step(400, 3000);
  env.step(540, 3000);
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'arrive']);
  assert.equal(env.signals[1].target, env.nodes.contact);
  assert.deepEqual(env.nodes.contact.focusOptions, { preventScroll: true });
  assert.equal(env.frames.size, 0);
  env.finishTimers();
  assert.equal(env.body.children.length, 0);
  env.nodes.contact.dispatchEvent(new Event('blur'));
  assert.equal(env.nodes.contact.hasAttribute('tabindex'), false);
});

test('wide-screen jumps keep travel clear and place a short accent beneath the visible heading', t => {
  const env = environment(t);
  globalThis.innerWidth = 3289;
  const hiddenHeading = new Element();
  hiddenHeading.documentTop = 1000;
  const heading = new Element();
  Object.assign(heading, { documentTop: 3150, height: 180, left: 750, width: 900 });
  env.nodes.contact.headings = [hiddenHeading, heading];
  env.mount(); env.click('contact');
  const overlay = env.body.children[0];
  assert.deepEqual(overlay.children.map(node => node.className), ['jump-capsule'], 'travel adds no cursors or beams at the viewport edge');
  env.step(200, 3000); env.step(350, 3000);
  assert.deepEqual(overlay.children.map(node => node.className), ['jump-capsule', 'jump-arrival-accent']);
  const accent = overlay.children[1];
  assert.equal(accent.style.left, '750px');
  assert.equal(accent.style.top, '338px');
  assert.equal(accent.style.width, '200px', 'the accent must not span the wide heading or screen');
  assert.equal(accent.children.length, 0, 'arrival adds no selection-box corners');
  env.finishTimers();
  assert.equal(env.body.children.length, 0);
});

test('phone arrival accents stay inside the viewport and fall back safely without a visible heading', t => {
  const env = environment(t, { mobile: true });
  const heading = new Element();
  Object.assign(heading, { documentTop: 3100, height: 60, left: 360, width: 100 });
  env.nodes.contact.headings = [heading];
  env.mount(); env.click('contact');
  env.step(200, 3000); env.step(350, 3000);
  let accent = env.body.children[0].children[1];
  assert.equal(accent.style.left, '274px');
  assert.equal(accent.style.width, '100px');
  assert.equal(accent.style.top, '168px');
  heading.documentTop = 1000;
  env.click('contact'); env.step(600, 3000);
  accent = env.body.children[0].children[1];
  assert.equal(accent.style.left, '40px');
  assert.equal(accent.style.width, '200px');
  assert.equal(accent.style.top, '16px');
});

test('rapid retargeting replaces the old flight and wheel interruption cancels cleanly', t => {
  const env = environment(t);
  env.mount();
  env.click('contact');
  env.step(30, 200);
  env.click('about');
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'cancel', 'start']);
  assert.equal(env.body.children.length, 1);
  const wheel = new Event('wheel', { cancelable: true });
  env.window.dispatchEvent(wheel);
  assert.equal(wheel.defaultPrevented, false);
  assert.equal(env.signals.at(-1).type, 'cancel');
  assert.equal(env.frames.size, 0);
  assert.equal(env.body.children.length, 0);
  assert.equal(env.nodes.about.focusOptions, undefined);
});

test('Tab during travel preserves the user’s new focus rather than pulling it to the destination', t => {
  const env = environment(t);
  env.mount();
  env.click('contact');
  assert.equal(env.key('Tab').defaultPrevented, false);
  env.step(400, 3000);
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'cancel']);
  assert.equal(env.nodes.contact.focusOptions, undefined);
  assert.equal(env.frames.size, 0);
});

test('history fragment changes use the same arrival lifecycle', t => {
  const env = environment(t);
  env.mount();
  location.hash = '#about';
  env.window.dispatchEvent(new Event('popstate'));
  env.window.dispatchEvent(new Event('hashchange'));
  assert.deepEqual(env.signals.map(signal => signal.type), ['start']);
  env.step(100, 2000);
  env.document.dispatchEvent(new Event('scrollend'));
  env.step(200, 2000);
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'arrive']);
  assert.equal(env.signals.at(-1).target, env.nodes.about);
  assert.equal(env.frames.size, 0);
});

test('Home and End produce arrivals and a previously visited target can replay', t => {
  const env = environment(t, { mobile: true });
  env.mount();
  assert.equal(env.key('End').defaultPrevented, false);
  env.step(200, 3000);
  env.step(340, 3000);
  assert.equal(env.signals.at(-1).target, env.nodes.contact);
  env.click('contact');
  env.step(600, 3000);
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'arrive', 'start', 'arrive']);
  env.key('Home');
  env.step(800, 0);
  env.step(950, 0);
  assert.equal(env.signals.at(-1).target, env.nodes.home);
  assert.equal(env.frames.size, 0);
});

test('disposing after arrival removes only the tabindex added for destination focus', t => {
  const env = environment(t);
  const cleanup = env.mount();
  env.nodes.work.setAttribute('tabindex', '0');
  env.click('work');
  env.step(200, 1000);
  env.step(350, 1000);
  assert.equal(env.nodes.work.attributes.tabindex, '0');
  env.click('contact');
  env.step(550, 3000);
  env.step(700, 3000);
  assert.equal(env.nodes.contact.attributes.tabindex, '-1');
  cleanup();
  assert.equal(env.nodes.contact.hasAttribute('tabindex'), false);
  assert.equal(env.nodes.work.attributes.tabindex, '0');
});

test('modifier clicks and reduced motion create no decorative navigation', t => {
  const env = environment(t, { reducedMotion: true });
  env.mount();
  env.click('contact');
  assert.equal(env.signals.length, 0);
  assert.equal(env.body.children.length, 0);
  assert.equal(env.frames.size, 0);
});

test('new-tab gestures are ignored and a stalled native jump has bounded lifetime', t => {
  const env = environment(t);
  env.mount();
  env.click('contact', { ctrlKey: true });
  env.click('contact', { button: 1 });
  assert.equal(env.signals.length, 0);
  env.click('contact');
  env.step(2600, 0);
  assert.deepEqual(env.signals.map(signal => signal.type), ['start', 'cancel']);
  assert.equal(env.frames.size, 0);
  assert.equal(env.body.children.length, 0);
});

test('touch, hidden tabs, reduced-motion changes, and disposal release active flights', t => {
  const env = environment(t, { mobile: true });
  const cleanup = env.mount();
  env.click('work');
  env.window.dispatchEvent(new Event('touchstart'));
  assert.equal(env.frames.size, 0);
  env.click('work');
  env.document.hidden = true;
  env.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(env.body.children.length, 0);
  env.document.hidden = false;
  env.click('work');
  env.reduced.matches = true;
  env.reduced.dispatchEvent(new Event('change'));
  assert.equal(env.body.children.length, 0);
  env.reduced.matches = false;
  env.click('work');
  cleanup();
  env.click('contact');
  assert.equal(env.frames.size, 0);
  assert.equal(env.body.children.length, 0);
  assert.equal(env.signals.at(-1).type, 'cancel');
});
