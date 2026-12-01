import './cursor-assembly.css';
import { createCursorArt } from './cursor-art.js';
import { measureTextLines } from './text-bounds.js';

const COLORS = ['#d8ff74', '#b99aff', '#83dcea', '#f4a8bd'];
const PIECES = [
  ['#hero-title', 'type'], ['.hero-description', 'type'],
  ['.hero-actions', 'reveal'], ['.hero-art', 'reveal'],
  ['.section-heading h2', 'type'], ['.section-heading > p', 'type'],
  ['.dt-scene-gallery-frame', 'draw'], ['.experience-detail', 'reveal'],
  ['.dt-player-pass', 'reveal'], ['.dt-profile-copy h2', 'type'],
  ['.dt-profile-intro', 'type'], ['.dt-profile-role', 'reveal'],
  ['.contact-section > .eyebrow', 'type'], ['.contact-section h2', 'type'],
  ['.contact-bottom > p', 'type'], ['.email-link', 'reveal'], ['#copy-discord', 'reveal'],
  ['.section-heading .eyebrow', 'type'], ['.dt-profile-eyebrow', 'type'],
];
const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
const ease = value => 1 - (1 - clamp(value)) ** 3;
const mix = (a, b, progress) => a + (b - a) * progress;
const curve = (start, control, end, t) => (1 - t) ** 2 * start + 2 * (1 - t) * t * control + t ** 2 * end;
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
  let frame = 0, disposed = false, scan = true, scrollSpeed = 0, jumping = false;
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
    createCursorArt(node);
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
  function hidePiece(job) {
    job.node.style.clipPath = 'inset(0 100% 0 0)';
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
      * (phone.matches ? .88 : 1) * (job.replay ? .8 : scrollSpeed > 1.8 ? .72 : 1);
    const task = element('crew-task', overlay, 'div');
    task.dataset.mode = job.mode;
    if (job.replay) task.dataset.replay = 'true';
    task.style.setProperty('--crew-color', COLORS[job.index % COLORS.length]);
    const trail = svg(task, 'crew-trail', '');
    const echo = document.createElementNS(svgNS, 'path');
    echo.setAttribute('class', 'crew-trail-echo');
    trail.node.append(echo);
    // Only the gallery gets a brief outline. Text and details use taps and short light strokes.
    const box = job.mode === 'draw' ? element('crew-selection', task) : null;
    if (box) ['tl', 'tr', 'bl', 'br'].forEach(corner => { element('crew-handle', box).dataset.corner = corner; });
    const lead = pointer(task, false, job.index % 4 === 0);
    const helper = pointer(task, true);
    helper.node.style.color = COLORS[(job.index + 1) % COLORS.length];
    const finisher = !phone.matches || job.mode !== 'type' ? pointer(task, true) : null;
    if (finisher) finisher.node.style.color = COLORS[(job.index + 2) % COLORS.length];
    const stitch = element('crew-stitch', task);
    const scanBeam = element('crew-scan', task);
    const caret = element('crew-type-caret', task);
    const lock = element('crew-lock', task);
    const check = svg(lock, 'crew-lock-check', 'M6 12l4 4 8-8');
    check.node.setAttribute('viewBox', '0 0 24 24');
    const sparks = Array.from({ length: phone.matches ? 3 : 6 }, () => element('crew-spark', task));
    job.visual = { task, trail, echo, box, lead, helper, finisher, stitch, scanBeam, caret, lock, sparks };
    job.history = { lead: [], helper: [] };
    active.add(job);
  }

  function movePointer(cursor, x, y, opacity, angle, pulse) {
    cursor.node.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) rotate(${angle.toFixed(1)}deg)`;
    cursor.node.style.opacity = opacity.toFixed(3);
    cursor.pulse.style.opacity = (pulse > 0 && pulse < 1 ? (1 - pulse) * .8 : 0).toFixed(3);
    cursor.pulse.style.transform = `scale(${1 + pulse * 2.5})`;
  }

  function trailPath(points, x, y, now) {
    // Keep a short real movement history. Document-space Y prevents trails stretching on scroll.
    const last = points[points.length - 1];
    // A new text line is a jump, not a sweeping beam across the whole heading.
    if (last && Math.hypot(x - last.x, y + scrollY - last.y) > (phone.matches ? 100 : 240)) points.length = 0;
    if (!last || Math.hypot(x - last.x, y + scrollY - last.y) > 1 || now - last.time > 45) {
      points.push({ x, y: y + scrollY, time: now });
    }
    while (points.length > (phone.matches ? 6 : 10) || (points[0] && now - points[0].time > 165)) points.shift();
    while (points.length > 1 && Math.hypot(x - points[0].x, y + scrollY - points[0].y) > (phone.matches ? 50 : 100)) points.shift();
    if (points.length < 2) return '';
    let path = `M${points[0].x.toFixed(1)},${(points[0].y - scrollY).toFixed(1)}`;
    for (let i = 1; i < points.length - 1; i++) {
      const point = points[i], next = points[i + 1];
      path += ` Q${point.x.toFixed(1)},${(point.y - scrollY).toFixed(1)} ${((point.x + next.x) / 2).toFixed(1)},${((point.y + next.y) / 2 - scrollY).toFixed(1)}`;
    }
    return `${path} L${x.toFixed(1)},${y.toFixed(1)}`;
  }

  function draw(job, bounds, textLines, now) {
    const t = clamp((now - job.start) / job.duration);
    if (t >= 1) { finish(job); return; }
    const arrival = ease(t / .2);
    const helperArrival = ease((t - .025) / .23);
    const building = ease((t - .2) / .57);
    const departure = ease((t - .82) / .18);
    const opacity = clamp(t / .07) * (1 - departure);
    const { box, lead, helper, finisher, stitch, trail, echo, scanBeam, caret, lock, sparks } = job.visual;
    // Reading the previous frame's translation back out keeps destination geometry stable.
    const left = bounds.left - job.dx, top = bounds.top - job.dy;
    const width = bounds.width, height = bounds.height;
    const x = left, y = top;
    let endX = x + width * building, endY = y + height * building;
    let boxX = x, boxY = y, boxWidth = width, boxHeight = height;

    if (job.mode === 'type') {
      const steps = Math.min(100, Math.max(20, job.node.textContent.trim().length));
      const typed = Math.floor(building * steps) / steps;
      const lines = textLines.length ? textLines : [bounds];
      const totalWidth = lines.reduce((sum, line) => sum + line.width, 0);
      let remaining = typed * totalWidth, line = lines[lines.length - 1], amount = 1;
      for (const candidate of lines) {
        if (remaining <= candidate.width) {
          line = candidate; amount = clamp(remaining / Math.max(1, candidate.width)); break;
        }
        remaining -= candidate.width;
      }
      boxX = line.left; boxY = line.top; boxWidth = line.width; boxHeight = line.height;
      endX = line.left + line.width * amount;
      endY = line.top + line.height * .68;
      if (!job.replay) {
        // Reveal previous rows and only the written portion of the current row.
        // Geometry follows glyphs, so a short eyebrow never types across its empty block.
        const rowTop = Math.max(-8, line.top - top - 2);
        const rowBottom = line.bottom - top + 4;
        const edge = endX - left + 2;
        job.node.style.clipPath = building >= 1 ? job.original.clipPath
          : `polygon(-8px -8px, ${width + 8}px -8px, ${width + 8}px ${rowTop}px, ${edge}px ${rowTop}px, ${edge}px ${rowBottom}px, -8px ${rowBottom}px)`;
      }
    } else if (job.mode === 'draw') {
      const horizontalProgress = ease((t - .2) / .5);
      if (!job.replay) job.node.style.clipPath = `inset(0 ${(100 - horizontalProgress * 100).toFixed(2)}% ${(100 - building * 100).toFixed(2)}% 0 round 4px)`;
      endX = x + width * horizontalProgress;
      boxWidth = Math.max(3, width * horizontalProgress);
      boxHeight = Math.max(3, height * building);
    } else {
      const reveal = ease((t - .16) / .44);
      if (!job.replay) job.node.style.clipPath = `inset(0 0 ${(100 - reveal * 100).toFixed(2)}% 0 round 4px)`;
      // Light sweeps add each piece in place; no block dragging across the page.
      boxWidth = Math.min(width, phone.matches ? 140 : 240);
      boxHeight = Math.min(height, 64);
      endX = x + boxWidth * (.15 + building * .7);
      endY = y + Math.min(height * .45, 48);
    }

    const boxOpacity = clamp((t - .16) / .08) * (1 - ease((t - .76) / .2));
    if (box) {
      box.style.transform = `translate3d(${boxX.toFixed(2)}px,${boxY.toFixed(2)}px,0)`;
      box.style.width = `${Math.max(0, boxWidth).toFixed(2)}px`;
      box.style.height = `${Math.max(0, boxHeight).toFixed(2)}px`;
      box.style.opacity = (boxOpacity * .4).toFixed(3);
    }
    const reach = phone.matches ? 22 : 42;
    const arc = phone.matches ? 18 : 30;
    const leadX = curve(boxX + 8, boxX + reach, endX, arrival) + departure * 12;
    const leadY = curve(boxY + boxHeight + 20, boxY - arc, endY, arrival) - departure * 22;
    const helperX = curve(boxX + Math.min(boxWidth, 100), boxX + reach, boxX + 5, helperArrival) + departure * 15;
    const helperY = curve(boxY - 20, boxY + arc, boxY + Math.min(boxHeight, 26), helperArrival) - departure * 20;
    const pulse = clamp((t - .76) / .2);
    movePointer(lead, leadX, leadY, opacity, mix(-24, 0, arrival) - departure * 20, pulse);
    movePointer(helper, helperX, helperY, opacity * clamp((t - .025) / .07) * .9, 22 * (1 - helperArrival) + departure * 24, pulse);
    if (finisher) {
      const joined = ease((t - .12) / .35);
      const finishX = curve(boxX + Math.min(boxWidth, 160), boxX + Math.min(boxWidth, 120), endX - 18, joined);
      const finishY = curve(boxY + Math.min(boxHeight, 50) + 26, endY + 28, endY + 16, joined);
      movePointer(finisher, finishX, finishY - departure * 18, opacity * clamp((t - .12) / .09) * .85, -18 + joined * 12, clamp((t - .6) / .23));
    }
    const strokeWidth = Math.min(boxWidth, phone.matches ? 46 : 72);
    stitch.style.width = `${strokeWidth}px`;
    stitch.style.transform = `translate3d(${Math.max(boxX, endX - strokeWidth)}px,${Math.min(boxY + boxHeight + 5, endY + 24)}px,0) scaleX(${ease((t - .52) / .23)})`;
    stitch.style.opacity = (boxOpacity * (job.mode === 'draw' ? 0 : .65)).toFixed(3);
    trail.path.setAttribute('d', trailPath(job.history.lead, leadX, leadY, now));
    echo.setAttribute('d', trailPath(job.history.helper, helperX, helperY, now));
    trail.node.style.opacity = (opacity * (phone.matches ? .32 : .52)).toFixed(3);

    const revealLight = clamp((t - .19) / .06) * (1 - ease((t - .67) / .12));
    scanBeam.style.transform = `translate3d(${endX.toFixed(2)}px,${boxY.toFixed(2)}px,0)`;
    scanBeam.style.height = `${Math.min(boxHeight, innerHeight).toFixed(2)}px`;
    scanBeam.style.opacity = (revealLight * (job.mode === 'type' ? 0 : .5)).toFixed(3);
    const caretHeight = clamp(boxHeight * .58, 16, phone.matches ? 42 : 78);
    caret.style.height = `${caretHeight.toFixed(2)}px`;
    caret.style.transform = `translate3d(${endX.toFixed(2)}px,${(endY - caretHeight * .75).toFixed(2)}px,0)`;
    caret.style.opacity = (job.mode === 'type' ? revealLight * .9 : 0).toFixed(3);

    // A single, small burst celebrates the completed placement, then vanishes with the crew.
    const burst = clamp((t - .74) / .26);
    const burstOpacity = burst > 0 ? Math.sin(burst * Math.PI) : 0;
    const lockSize = phone.matches ? 19 : 22;
    lock.style.transform = `translate3d(${(endX - lockSize / 2).toFixed(2)}px,${(endY - lockSize / 2).toFixed(2)}px,0) scale(${(.72 + ease(burst / .5) * .38).toFixed(3)})`;
    lock.style.opacity = (burstOpacity * .9).toFixed(3);
    sparks.forEach((spark, index) => {
      const angle = index / sparks.length * Math.PI * 2 + job.index * .75;
      const travel = (phone.matches ? 17 : 30) * ease(burst) * (index % 2 ? 1 : .75);
      const sparkX = endX + Math.cos(angle) * travel;
      const sparkY = endY + Math.sin(angle) * travel + burst * burst * 9;
      spark.style.transform = `translate3d(${sparkX.toFixed(2)}px,${sparkY.toFixed(2)}px,0) rotate(${(angle * 180 / Math.PI + burst * 90).toFixed(1)}deg) scale(${(1 - burst * .65).toFixed(3)})`;
      spark.style.opacity = (burstOpacity * (1 - burst) * .9).toFixed(3);
    });
  }

  function render(now) {
    frame = 0;
    if (disposed || document.hidden || jumping) return;
    try {
      const viewport = innerHeight;
      const measured = new Map();
      // Read geometry in one batch, before any clip/translation writes.
      jobs.forEach(job => {
        if (job.state === 'building' || job.state === 'queued' || (scan && job.state === 'pending')) {
          measured.set(job, { bounds: job.node.getBoundingClientRect(), lines: job.mode === 'type' ? measureTextLines(job.node) : [] });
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
      // Refill slots after a crew finishes, but let offscreen queued pieces sleep.
      const waitingVisible = jobs.some(job => {
        const bounds = measured.get(job)?.bounds;
        return job.state === 'queued' && bounds && bounds.top < viewport && bounds.bottom > 0;
      });
      if (active.size || waitingVisible) wake();
    } catch (error) {
      // Optional decoration must never leave the real portfolio clipped or unusable.
      cleanup();
      console.warn('Cursor assembly disabled; portfolio content restored.', error);
    }
  }
  function wake() {
    if (!disposed && !frame && !document.hidden && !jumping) frame = requestAnimationFrame(render);
  }

  function startJump() {
    jumping = true;
    cancelAnimationFrame(frame); frame = 0;
    [...active].forEach(finish);
    // Travel past readable content, not half-built sections or a swarm chasing the viewport.
    jobs.forEach(restorePiece);
  }
  function resumeAfterJump(target) {
    if (disposed) return;
    jumping = false;
    const now = performance.now();
    const geometry = jobs.map(job => ({ job, bounds: job.node.getBoundingClientRect() }));
    geometry.forEach(({ job, bounds }) => {
      const visible = bounds.top < innerHeight * .96 && bounds.bottom > 0 && bounds.width > 0;
      const atDestination = target && (target === job.node || target.contains(job.node));
      if (visible && (atDestination || job.state !== 'done')) {
        // Arrival crews trace the real, readable content; revisiting never erases it.
        restorePiece(job);
        job.replay = true;
        job.state = 'queued'; job.queuedAt = now;
        job.node.dataset.buildState = 'queued';
      } else if (job.state !== 'done') {
        if (bounds.bottom <= 0 || visible) finish(job);
        else { job.state = 'pending'; job.replay = false; hidePiece(job); }
      }
    });
    previousY = scrollY; previousTime = now; scrollSpeed = 0;
    scan = true; wake();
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
      hidePiece(job);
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
    listen(document, 'dt:jump-start', startJump);
    listen(document, 'dt:jump-arrive', event => resumeAfterJump(event.detail?.target));
    listen(document, 'dt:jump-cancel', () => resumeAfterJump());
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
