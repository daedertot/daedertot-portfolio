import './cursor-assembly.css';

const COLORS = ['#d8ff74', '#b99aff', '#83dcea', '#f4a8bd'];
const PIECES = [
  ['#hero-title', 'type'], ['.hero-description', 'type'],
  ['.hero-actions', 'place'], ['.hero-art', 'draw'],
  ['.section-heading h2', 'type'], ['.section-heading > p', 'type'],
  ['.dt-scene-gallery-frame', 'draw'], ['.experience-detail', 'place'],
  ['.dt-player-pass', 'draw'], ['.dt-profile-copy h2', 'type'],
  ['.dt-profile-intro', 'type'], ['.dt-profile-role', 'place'],
  ['.contact-section > .eyebrow', 'type'], ['.contact-section h2', 'type'],
  ['.contact-bottom > p', 'type'], ['.email-link', 'place'], ['#copy-discord', 'place'],
];
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const ease = value => 1 - (1 - clamp(value)) ** 3;
const mix = (a, b, progress) => a + (b - a) * progress;
const svgNS = 'http://www.w3.org/2000/svg';

/** Small decorative cursor crews assemble real content; scrolling and input stay native. */
export function mountCursorAssembly() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.matches || !('IntersectionObserver' in window)) return () => {};
  const phone = matchMedia('(max-width: 760px)');
  const abort = new AbortController();
  const overlay = document.createElement('div');
  overlay.className = 'cursor-crew';
  overlay.setAttribute('aria-hidden', 'true');
  const jobs = [], active = new Set(), groupClasses = new Set();
  let frame = 0, disposed = false, scan = true, scrollSpeed = 0;
  let previousY = scrollY, previousTime = performance.now();
  let observer;

  function listen(target, event, handler, options = {}) {
    target.addEventListener(event, handler, { ...options, signal: abort.signal });
  }
  function element(className, parent, tag = 'span') {
    const node = document.createElement(tag);
    node.className = className;
    parent.append(node);
    return node;
  }
  function svg(parent, className, pathData) {
    const node = document.createElementNS(svgNS, 'svg');
    node.setAttribute('class', className);
    node.setAttribute('focusable', 'false');
    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', pathData);
    node.append(path);
    parent.append(node);
    return { node, path };
  }
  function pointer(parent, helper = false, lead = false) {
    const node = element(`crew-pointer${helper ? ' crew-helper' : ''}`, parent);
    const arrow = svg(node, 'crew-arrow', 'M1 1 5 25 11 18 16 28 21 25 15 16 25 15Z');
    arrow.node.setAttribute('viewBox', '0 0 28 32');
    const pulse = element('crew-pulse', node);
    if (lead) element('crew-tag', node).textContent = 'DaederTot';
    return { node, pulse };
  }
  function restorePiece(job) {
    job.node.style.clipPath = job.original.clipPath;
    job.node.style.translate = job.original.translate;
    job.lines.forEach(({ node, clip }) => { node.style.clipPath = clip; });
    job.dx = job.dy = 0;
  }
  function finish(job) {
    if (job.state === 'done') return;
    job.state = 'done';
    job.node.dataset.buildState = 'done';
    restorePiece(job);
    job.visual?.task.remove();
    active.delete(job);
    observer?.unobserve(job.node);
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(frame);
    abort.abort();
    observer?.disconnect();
    jobs.forEach(job => {
      finish(job);
      job.node.classList.remove('cursor-assembly-piece');
      delete job.node.dataset.buildState;
    });
    groupClasses.forEach(node => node.classList.remove('cursor-assembly-group'));
    overlay.remove();
  }

  function start(job, now) {
    job.state = 'building';
    job.node.dataset.buildState = 'building';
    job.start = now;
    job.duration = (job.mode === 'draw' ? 1750 : job.mode === 'type' ? 1450 : 1550)
      * (phone.matches ? .88 : 1) * (scrollSpeed > 1.8 ? .72 : 1);
    const task = element('crew-task', overlay, 'div');
    task.style.setProperty('--crew-color', COLORS[job.index % COLORS.length]);
    const trail = svg(task, 'crew-trail', '');
    const box = element('crew-selection', task);
    ['tl', 'tr', 'bl', 'br'].forEach(corner => { element('crew-handle', box).dataset.corner = corner; });
    const horizontal = element('crew-guide-h', task);
    const vertical = element('crew-guide-v', task);
    const lead = pointer(task, false, job.index % 4 === 0);
    const helper = pointer(task, true);
    job.visual = { task, trail, box, horizontal, vertical, lead, helper };
    active.add(job);
  }

  function movePointer(cursor, x, y, opacity, angle, pulse) {
    cursor.node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${angle.toFixed(1)}deg)`;
    cursor.node.style.opacity = opacity.toFixed(3);
    cursor.pulse.style.opacity = (pulse > 0 && pulse < 1 ? (1 - pulse) * .8 : 0).toFixed(3);
    cursor.pulse.style.transform = `scale(${1 + pulse * 2.5})`;
  }

  function draw(job, bounds, lineBounds, now) {
    const t = clamp((now - job.start) / job.duration);
    if (t >= 1) { finish(job); return; }
    const arrival = ease(t / .2);
    const building = ease((t - .2) / .57);
    const departure = ease((t - .82) / .18);
    const opacity = clamp(t / .07) * (1 - departure);
    const { box, lead, helper, horizontal, vertical, trail } = job.visual;
    // Reading the previous frame's translation back out keeps destination geometry stable.
    const left = bounds.left - job.dx, top = bounds.top - job.dy;
    const width = bounds.width, height = bounds.height;
    const offset = phone.matches ? 14 : 42;
    job.dx = job.mode === 'place' ? (job.index % 2 ? -offset : offset) * (1 - building) : 0;
    job.dy = job.mode === 'place' ? 20 * (1 - building) : 0;
    if (job.mode === 'place') job.node.style.translate = `${job.dx.toFixed(2)}px ${job.dy.toFixed(2)}px`;
    const x = left + job.dx, y = top + job.dy;
    let endX = x + width * building, endY = y + height * building;
    let boxX = x, boxY = y, boxWidth = width, boxHeight = height;

    if (job.mode === 'type') {
      const steps = Math.min(100, Math.max(20, job.node.textContent.trim().length));
      const typed = Math.floor(building * steps) / steps;
      if (job.lines.length) {
        const index = Math.min(job.lines.length - 1, Math.floor(typed * job.lines.length));
        job.lines.forEach((line, i) => {
          const amount = clamp(typed * job.lines.length - i);
          line.node.style.clipPath = `inset(-8px ${(100 - amount * 100).toFixed(2)}% -8px -8px)`;
        });
        const line = lineBounds[index];
        const amount = clamp(typed * job.lines.length - index);
        if (line) {
          boxX = line.left; boxY = line.top; boxWidth = line.width; boxHeight = line.height;
          endX = line.left + line.width * amount;
          endY = line.top + line.height * .68;
        }
      } else {
        job.node.style.clipPath = `inset(-8px ${(100 - typed * 100).toFixed(2)}% -8px -8px)`;
        endX = x + width * typed;
        endY = y + height * .65;
      }
    } else if (job.mode === 'draw') {
      const horizontalProgress = ease((t - .2) / .5);
      job.node.style.clipPath = `inset(0 ${(100 - horizontalProgress * 100).toFixed(2)}% ${(100 - building * 100).toFixed(2)}% 0 round 4px)`;
      endX = x + width * horizontalProgress;
      boxWidth = Math.max(3, width * horizontalProgress);
      boxHeight = Math.max(3, height * building);
    } else {
      job.node.style.clipPath = `inset(0 0 ${(100 - ease((t - .12) / .3) * 100).toFixed(2)}% 0 round 4px)`;
      endX = x + width; endY = y + height;
    }

    const boxOpacity = clamp((t - .16) / .08) * (1 - ease((t - .76) / .2));
    box.style.transform = `translate3d(${boxX.toFixed(2)}px,${boxY.toFixed(2)}px,0)`;
    box.style.width = `${Math.max(0, boxWidth).toFixed(2)}px`;
    box.style.height = `${Math.max(0, boxHeight).toFixed(2)}px`;
    box.style.opacity = (boxOpacity * (job.mode === 'type' ? .45 : .85)).toFixed(3);
    const reach = phone.matches ? 45 : 110;
    const leadX = mix(x - reach, endX, arrival) + departure * reach * .65;
    const leadY = mix(y + Math.min(height, 80) + 35, endY, arrival) - departure * 38;
    const helperX = mix(x + Math.min(width, 160) + reach, x, arrival) - departure * reach * .45;
    const helperY = mix(y - 55, y, arrival) - departure * 45;
    const pulse = clamp((t - .76) / .2);
    movePointer(lead, leadX, leadY, opacity, mix(-14, 0, arrival) - departure * 13, pulse);
    movePointer(helper, helperX, helperY, opacity * .9, 12 * (1 - arrival) + departure * 17, pulse);

    // Short alignment guides connect the two builders while they draw; no screen-wide clutter.
    horizontal.style.transform = `translate3d(${x - 15}px,${endY}px,0)`;
    horizontal.style.width = `${Math.max(0, Math.min(width + 30, endX - x + 30))}px`;
    vertical.style.transform = `translate3d(${endX}px,${y - 15}px,0)`;
    vertical.style.height = `${Math.max(0, endY - y + 30)}px`;
    const guideOpacity = boxOpacity * .22;
    horizontal.style.opacity = vertical.style.opacity = guideOpacity.toFixed(3);
    trail.path.setAttribute('d', `M${leadX.toFixed(1)},${leadY.toFixed(1)} Q${(leadX - 22).toFixed(1)},${(leadY + 12).toFixed(1)} ${(leadX - 32 * (1 - building)).toFixed(1)},${(leadY + 28 * (1 - building)).toFixed(1)}`);
    trail.node.style.opacity = (opacity * (1 - building) * .28).toFixed(3);
  }

  function render(now) {
    frame = 0;
    if (disposed || document.hidden) return;
    try {
      const viewport = innerHeight;
      const measured = new Map();
      // Read geometry in one batch, before any clip/translation writes.
      jobs.forEach(job => {
        if (job.state === 'building' || job.state === 'queued' || (scan && job.state === 'pending')) {
          measured.set(job, { bounds: job.node.getBoundingClientRect(), lines: job.lines.map(line => line.node.getBoundingClientRect()) });
        }
      });
      scan = false;
      measured.forEach(({ bounds }, job) => {
        if (bounds.bottom < 0 || bounds.width === 0 || bounds.height === 0) finish(job);
        else if (job.state === 'building' && bounds.top > viewport + 60) finish(job);
        else if (job.state === 'pending' && bounds.top < viewport * .9 && bounds.bottom > 0) {
          job.state = 'queued'; job.queuedAt = now;
        }
      });
      const capacity = phone.matches ? 2 : 4;
      jobs.filter(job => job.state === 'queued').forEach(job => {
        const geometry = measured.get(job);
        if (!geometry || geometry.bounds.top >= viewport || geometry.bounds.bottom <= 0) return;
        if (active.size < capacity) start(job, now);
        else if (now - job.queuedAt > 1800) finish(job);
      });
      active.forEach(job => {
        const geometry = measured.get(job);
        if (geometry) draw(job, geometry.bounds, geometry.lines, now);
      });
      // Offscreen queued pieces wake on native scroll/resize/observer events, not an idle loop.
      if (active.size) wake();
    } catch (error) {
      // Optional decoration must never leave the real portfolio clipped or unusable.
      cleanup();
      console.warn('Cursor assembly disabled; portfolio content restored.', error);
    }
  }
  function wake() {
    if (!disposed && !frame && !document.hidden) frame = requestAnimationFrame(render);
  }

  try {
    document.body.append(overlay);
    PIECES.forEach(([selector, mode]) => document.querySelectorAll(selector).forEach(node => {
      const original = { clipPath: node.style.clipPath, translate: node.style.translate };
      const lines = mode === 'type' ? [...node.querySelectorAll('.dt-scene-line')].map(line => ({ node: line, clip: line.style.clipPath })) : [];
      const job = { node, mode, original, lines, state: 'pending', index: jobs.length, dx: 0, dy: 0 };
      jobs.push(job);
      node.classList.add('cursor-assembly-piece', 'dt-scene-entered');
      node.dataset.buildState = 'pending';
      // Keep the existing layout and accessible text; only its visual paint is revealed.
      if (lines.length) lines.forEach(line => { line.node.style.clipPath = 'inset(0 100% 0 0)'; });
      else node.style.clipPath = 'inset(0 100% 0 0)';
      let parent = node.parentElement;
      while (parent && parent !== document.body) {
        if (parent.classList.contains('dt-scene-enter')) {
          parent.classList.add('dt-scene-entered', 'cursor-assembly-group');
          groupClasses.add(parent);
        }
        parent = parent.parentElement;
      }
    }));
    observer = new IntersectionObserver(entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const job = jobs.find(item => item.node === entry.target);
        if (job?.state === 'pending') { job.state = 'queued'; job.queuedAt = performance.now(); }
      });
      scan = true;
      wake();
    }, { threshold: 0, rootMargin: '0px 0px -10% 0px' });
    jobs.forEach(job => observer.observe(job.node));
    listen(window, 'scroll', () => {
      const now = performance.now();
      scrollSpeed = Math.abs(scrollY - previousY) / Math.max(16, now - previousTime);
      previousY = scrollY; previousTime = now;
      scan = true; wake();
    }, { passive: true });
    listen(window, 'resize', () => { scan = true; wake(); }, { passive: true });
    listen(document, 'visibilitychange', () => {
      cancelAnimationFrame(frame); frame = 0;
      if (document.hidden) [...active].forEach(finish);
      else { scan = true; wake(); }
    });
    listen(document, 'focusin', event => jobs.forEach(job => { if (job.node.contains(event.target)) finish(job); }));
    listen(document, 'pointerdown', event => jobs.forEach(job => { if (job.node.contains(event.target)) finish(job); }), { passive: true });
    listen(reduced, 'change', () => { if (reduced.matches) cleanup(); });
    // A stalled tab or interrupted animation always resolves to the readable real page.
    listen(window, 'pagehide', () => { jobs.forEach(finish); });
    document.fonts?.ready.then(() => { scan = true; wake(); });
    wake();
  } catch (error) {
    cleanup();
    console.warn('Cursor assembly unavailable; portfolio content restored.', error);
  }
  return cleanup;
}
