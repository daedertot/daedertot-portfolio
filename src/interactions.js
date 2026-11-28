const CONTROL_SELECTOR = '.button-lime, .nav-contact, .portal-link, .assignment-links a, .dt-profile-contact, #copy-discord, .surprise-game';
const CARD_SELECTOR = '.dt-player-pass';
const CARD_PROPERTIES = ['--card-rx', '--card-ry', '--holo-x', '--holo-y', '--holo-strength'];
const CONTROL_PROPERTIES = ['--magnet-x', '--magnet-y'];
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** Optional, local polish. No pointer capture, navigation interception, or idle loop. */
export function mountInteractions() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
  const abort = new AbortController();
  const states = new Map();
  const moving = new Set();
  const pressed = new Set();
  let frameId = 0;
  let previousTime = 0;
  let disposed = false;

  const canAnimate = () => !disposed && !document.hidden && !reduced.matches && finePointer.matches;
  const home = () => ({ x: 0, y: 0, hx: 50, hy: 50, power: 0 });
  const closest = (target, selector) => target instanceof Element ? target.closest(selector) : null;
  const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (!state) continue;
      state.visible = entry.isIntersecting;
      if (!state.visible) reset(state, true);
    }
  }) : null;

  function render(state) {
    const { element, current } = state;
    if (state.card) {
      element.style.setProperty('--card-rx', `${current.x.toFixed(3)}deg`);
      element.style.setProperty('--card-ry', `${current.y.toFixed(3)}deg`);
      element.style.setProperty('--holo-x', `${current.hx.toFixed(2)}%`);
      element.style.setProperty('--holo-y', `${current.hy.toFixed(2)}%`);
      element.style.setProperty('--holo-strength', current.power.toFixed(3));
    } else {
      element.style.setProperty('--magnet-x', `${current.x.toFixed(3)}px`);
      element.style.setProperty('--magnet-y', `${current.y.toFixed(3)}px`);
    }
  }

  function releasePress(element) {
    element.classList.remove('dt-is-pressed');
    pressed.delete(element);
  }

  function reset(state, immediate = false) {
    state.pointer = null;
    state.rect = null;
    state.target = home();
    releasePress(state.element);
    if (immediate || !canAnimate() || !state.visible) {
      state.current = home();
      render(state);
      moving.delete(state);
      state.element.classList.remove('dt-interaction-moving');
    } else {
      activate(state);
    }
  }

  function forget(state) {
    observer?.unobserve(state.element);
    moving.delete(state);
    releasePress(state.element);
    state.element.classList.remove('dt-interaction-moving');
    if (!state.hadClass) state.element.classList.remove(state.baseClass);
    for (const [property, value, priority] of state.originalStyles) {
      if (value) state.element.style.setProperty(property, value, priority);
      else state.element.style.removeProperty(property);
    }
    states.delete(state.element);
  }

  function register(element, card = false) {
    if (!element) return null;
    if (states.has(element)) return states.get(element);
    // The experience selector replaces its links. Release any removed nodes.
    for (const state of states.values()) if (!state.element.isConnected) forget(state);
    const rect = element.getBoundingClientRect();
    const baseClass = card ? 'dt-holographic-card' : 'dt-interaction-control';
    const state = {
      element, card, baseClass,
      hadClass: element.classList.contains(baseClass),
      originalStyles: (card ? CARD_PROPERTIES : CONTROL_PROPERTIES).map(property => [
        property, element.style.getPropertyValue(property), element.style.getPropertyPriority(property)
      ]),
      visible: rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth,
      rect: null, pointer: null, current: home(), target: home()
    };
    states.set(element, state);
    element.classList.add(baseClass);
    observer?.observe(element);
    return state;
  }

  function activate(state) {
    if (!canAnimate() || !state.visible) return;
    moving.add(state);
    state.element.classList.add('dt-interaction-moving');
    if (!frameId) {
      previousTime = 0;
      frameId = requestAnimationFrame(tick);
    }
  }

  function aim(state, event) {
    if (!state || !canAnimate() || event.pointerType === 'touch') return;
    // Scroll entrances own their translate. These controls still receive press/color feedback.
    if (!state.card && state.element.classList.contains('dt-scene-enter')) return;
    state.pointer = { x: event.clientX, y: event.clientY };
    activate(state);
  }

  function tick(time) {
    frameId = 0;
    if (!canAnimate()) return;
    const delta = previousTime ? Math.min(48, time - previousTime) : 16;
    previousTime = time;
    // All layout reads precede writes, and only a fresh pointer entry needs a measurement.
    for (const state of moving) {
      if (!state.pointer) continue;
      if (!state.rect) state.rect = state.element.getBoundingClientRect();
      const rect = state.rect;
      const nx = clamp((state.pointer.x - rect.left) / Math.max(rect.width, 1) * 2 - 1, -1, 1);
      const ny = clamp((state.pointer.y - rect.top) / Math.max(rect.height, 1) * 2 - 1, -1, 1);
      if (state.card) {
        state.target = { x: -ny * 3.5, y: nx * 4.2, hx: (nx + 1) * 50, hy: (ny + 1) * 50, power: .9 };
      } else {
        const reach = 4 / Math.max(1, Math.hypot(nx, ny));
        state.target.x = nx * reach;
        state.target.y = ny * reach;
      }
    }
    for (const state of moving) {
      if (!state.element.isConnected) { forget(state); continue; }
      const ease = 1 - Math.exp(-delta / (state.card ? 85 : 55));
      let settled = true;
      for (const key of Object.keys(state.current)) {
        const difference = state.target[key] - state.current[key];
        const tolerance = key === 'power' ? .002 : key === 'hx' || key === 'hy' ? .08 : .015;
        if (Math.abs(difference) > tolerance) {
          settled = false;
          state.current[key] += difference * ease;
        } else state.current[key] = state.target[key];
      }
      render(state);
      if (settled) {
        moving.delete(state);
        state.element.classList.remove('dt-interaction-moving');
      }
    }
    if (moving.size) frameId = requestAnimationFrame(tick);
  }

  function stopEverything() {
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    previousTime = 0;
    for (const state of states.values()) reset(state, true);
    for (const element of pressed) releasePress(element);
  }

  const listen = (target, name, handler, options = {}) => target.addEventListener(name, handler, { ...options, signal: abort.signal });
  const pointerTargets = event => [
    [closest(event.target, CARD_SELECTOR), true],
    [closest(event.target, CONTROL_SELECTOR), false]
  ];

  listen(document, 'pointerover', event => {
    for (const [element, card] of pointerTargets(event)) {
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) continue;
      aim(register(element, card), event);
    }
  }, { passive: true });
  listen(document, 'pointermove', event => {
    for (const [element, card] of pointerTargets(event)) if (element) aim(register(element, card), event);
  }, { passive: true });
  listen(document, 'pointerout', event => {
    for (const [element] of pointerTargets(event)) {
      if (!element || (event.relatedTarget instanceof Node && element.contains(event.relatedTarget))) continue;
      const state = states.get(element);
      if (state) reset(state);
    }
  }, { passive: true });
  listen(document, 'pointerdown', event => {
    if (event.button !== 0 || event.isPrimary === false) return;
    const element = closest(event.target, CONTROL_SELECTOR);
    if (!element) return;
    register(element);
    element.classList.add('dt-is-pressed');
    pressed.add(element);
  }, { passive: true });
  const releaseAll = () => { for (const element of pressed) releasePress(element); };
  listen(window, 'pointerup', releaseAll, { passive: true });
  listen(window, 'pointercancel', releaseAll, { passive: true });
  listen(document, 'focusin', event => register(closest(event.target, CONTROL_SELECTOR)));
  listen(document, 'focusout', event => {
    const element = closest(event.target, CONTROL_SELECTOR);
    if (element) releasePress(element);
  });
  listen(document, 'keydown', event => {
    const element = closest(event.target, CONTROL_SELECTOR);
    if (element && (event.key === 'Enter' || (event.key === ' ' && element.tagName === 'BUTTON'))) {
      register(element);
      element.classList.add('dt-is-pressed');
      pressed.add(element);
    }
  });
  listen(document, 'keyup', releaseAll);
  // A stationary cursor should not leave a tilt behind as its target scrolls away.
  const onLayoutChange = () => {
    for (const state of states.values()) {
      state.rect = null;
      if (state.pointer || moving.has(state)) reset(state);
    }
    releaseAll();
  };
  listen(window, 'scroll', onLayoutChange, { passive: true });
  listen(window, 'resize', onLayoutChange, { passive: true });
  listen(window, 'blur', stopEverything);
  listen(document, 'visibilitychange', stopEverything);
  listen(reduced, 'change', stopEverything);
  listen(finePointer, 'change', stopEverything);

  document.querySelectorAll(CARD_SELECTOR).forEach(element => register(element, true));
  document.querySelectorAll(CONTROL_SELECTOR).forEach(element => register(element));

  return () => {
    disposed = true;
    abort.abort();
    stopEverything();
    observer?.disconnect();
    for (const state of states.values()) forget(state);
  };
}
