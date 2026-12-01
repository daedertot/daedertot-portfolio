import './section-jump.css';

const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const LABELS = { home: 'Home', work: 'The games', about: 'About me', contact: 'Let’s talk' };

/** Only an actual fragment on this exact page can start a section flight. */
export function samePageFragment(href, currentHref) {
  try {
    const current = new URL(currentHref);
    const next = new URL(href, current);
    if (next.origin !== current.origin || next.pathname !== current.pathname || next.search !== current.search || !next.hash) return null;
    return decodeURIComponent(next.hash.slice(1));
  } catch { return null; }
}

/** Decorations follow native navigation; they never drive or trap scrolling. */
export function mountSectionJumps() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches) return () => {};
  const phone = matchMedia('(max-width: 760px)');
  const abort = new AbortController();
  const temporaryFocusTargets = new Set();
  let current = null, frame = 0, removeTimer = 0, overlay = null, disposed = false;

  function listen(target, event, handler, options = {}) {
    target.addEventListener(event, handler, { ...options, signal: abort.signal });
  }
  function emit(name, target) {
    document.dispatchEvent(new CustomEvent(`dt:jump-${name}`, { detail: target ? { target } : {} }));
  }
  function element(className, parent, tag = 'span') {
    const node = document.createElement(tag);
    node.className = className;
    parent.append(node);
    return node;
  }
  function clearVisuals() {
    clearTimeout(removeTimer);
    removeTimer = 0;
    overlay?.remove();
    overlay = null;
  }
  function cancel() {
    cancelAnimationFrame(frame);
    frame = 0;
    if (current) emit('cancel');
    current = null;
    clearVisuals();
  }
  function goalFor(target) {
    const offset = parseFloat(getComputedStyle(target).scrollMarginTop) || 0;
    return clamp(target.getBoundingClientRect().top + scrollY - offset, 0, Math.max(0, document.documentElement.scrollHeight - innerHeight));
  }
  function arrive() {
    if (!current) return;
    const journey = current;
    current = null;
    cancelAnimationFrame(frame);
    frame = 0;
    // Anchor the arrival accent to the content, never the edge of a wide monitor.
    const heading = [...journey.target.querySelectorAll('h1, h2')]
      .map(node => node.getBoundingClientRect())
      .find(bounds => bounds.width > 0 && bounds.height > 0 && bounds.top < innerHeight && bounds.bottom > 0);
    const bounds = heading || journey.target.getBoundingClientRect();
    overlay.classList.add('jump-arrived');
    journey.kicker.textContent = 'RIGHT HERE';
    journey.meter.style.transform = 'scaleX(1)';
    const landing = element('jump-arrival-accent', overlay);
    const inset = phone.matches ? 16 : 24;
    const width = Math.min(200, bounds.width, innerWidth - inset * 2);
    landing.style.left = `${clamp(bounds.left, inset, innerWidth - inset - width)}px`;
    landing.style.width = `${Math.max(0, width)}px`;
    landing.style.top = `${clamp(heading ? bounds.bottom + 8 : bounds.top + 12, inset, innerHeight - 24)}px`;
    emit('arrive', journey.target);
    if (journey.focus) {
      const addedTabIndex = !journey.target.hasAttribute('tabindex');
      if (addedTabIndex) {
        journey.target.setAttribute('tabindex', '-1');
        temporaryFocusTargets.add(journey.target);
      }
      journey.target.focus({ preventScroll: true });
      if (addedTabIndex) listen(journey.target, 'blur', () => {
        journey.target.removeAttribute('tabindex');
        temporaryFocusTargets.delete(journey.target);
      }, { once: true });
    }
    removeTimer = setTimeout(clearVisuals, 800);
  }
  function render(now) {
    frame = 0;
    if (!current || document.hidden) return;
    const y = scrollY;
    if (Math.abs(y - current.lastY) > .5) {
      current.lastMovement = now;
      current.moved = true;
      current.lastY = y;
    }
    const distance = Math.abs(current.goal - current.startY);
    const progress = distance < 3 ? 1 : clamp(Math.abs(y - current.startY) / distance);
    current.meter.style.transform = `scaleX(${Math.max(.04, progress)})`;
    const elapsed = now - current.started;
    const nearGoal = Math.abs(y - current.goal) < 5;
    // scrollend is progressively enhanced; stable native position also works on older browsers.
    if (elapsed > 180 && (current.moved || nearGoal) && (current.ended || now - current.lastMovement > 110)) {
      arrive();
      return;
    }
    if (elapsed > 2500) {
      const bounds = current.target.getBoundingClientRect();
      if (bounds.top < innerHeight * .65 && bounds.bottom > 0) arrive();
      else cancel();
      return;
    }
    frame = requestAnimationFrame(render);
  }
  function start(target, focus = false) {
    if (disposed || reduced.matches || document.hidden || !target || !LABELS[target.id]) return;
    if (current?.target === target) {
      current.focus ||= focus;
      return;
    }
    cancel();
    const started = performance.now();
    const goal = goalFor(target);
    overlay = element('section-flight', document.body, 'div');
    overlay.setAttribute('aria-hidden', 'true');
    const capsule = element('jump-capsule', overlay);
    element('jump-status-dot', capsule);
    const copy = element('jump-copy', capsule);
    const kicker = element('jump-kicker', copy);
    kicker.textContent = 'ON OUR WAY';
    element('jump-label', copy).textContent = LABELS[target.id];
    const number = element('jump-number', capsule);
    number.textContent = `0${Object.keys(LABELS).indexOf(target.id) + 1}`;
    const meter = element('jump-meter', capsule);
    current = { target, focus, started, startY: scrollY, lastY: scrollY, lastMovement: started, goal, moved: false, ended: false, kicker, meter };
    emit('start', target);
    frame = requestAnimationFrame(render);
  }
  function targetForHash() {
    let id;
    try { id = decodeURIComponent(location.hash.slice(1) || 'home'); } catch { return null; }
    return document.getElementById(id);
  }

  listen(document, 'click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const id = samePageFragment(link.href, location.href);
    if (id) start(document.getElementById(id), true);
  });
  listen(document, 'keydown', event => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.target.closest?.('input, textarea, select, [contenteditable], [role="slider"], .game-carousel')) return;
    if (event.key === 'End' || event.key === 'Home') start(document.getElementById(event.key === 'End' ? 'contact' : 'home'));
    else if (['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Escape', 'Tab', ' '].includes(event.key)) cancel();
  });
  listen(window, 'hashchange', () => start(targetForHash()));
  listen(window, 'popstate', () => start(targetForHash()));
  listen(document, 'scrollend', event => {
    if (event.target === document && current && performance.now() - current.started > 80) current.ended = true;
  });
  listen(window, 'wheel', cancel, { passive: true });
  listen(window, 'touchstart', cancel, { passive: true });
  listen(window, 'pointerdown', cancel, { passive: true });
  listen(window, 'resize', cancel, { passive: true });
  listen(window, 'pagehide', cancel);
  listen(document, 'visibilitychange', () => { if (document.hidden) cancel(); });
  listen(reduced, 'change', () => { if (reduced.matches) cancel(); });
  return () => {
    disposed = true;
    abort.abort();
    cancel();
    temporaryFocusTargets.forEach(target => target.removeAttribute('tabindex'));
    temporaryFocusTargets.clear();
  };
}
