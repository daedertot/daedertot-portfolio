/** Desktop uses a spring cylinder; phones use native momentum scrolling and snap points. */
export function mountCarousel(games, asset, { onSelect } = {}) {
  const carousel = document.querySelector('#game-carousel');
  const track = document.querySelector('#carousel-track');
  const active = document.querySelector('#active-game');
  const counter = document.querySelector('#game-position');
  const previous = document.querySelector('#prev-game');
  const next = document.querySelector('#next-game');
  if (!carousel || !track || !games.length) return () => {};

  const reduceQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const phoneQuery = matchMedia('(max-width: 760px)');
  const abort = new AbortController();
  const listen = (element, name, fn, options = {}) => element?.addEventListener(name, fn, { ...options, signal: abort.signal });
  const escape = text => String(text).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const count = games.length;
  const wrap = value => ((value % count) + count) % count;
  const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
  const distance = (index, position) => wrap(index - position + count / 2) - count / 2;
  let position = 0, target = 0, velocity = 0, selected = -1;
  let animation = 0, lastTime = 0, motion = 0, pointer = null, suppressClickUntil = 0;
  let moveFocusOnSettle = false;
  let width = carousel.clientWidth;
  let disposed = false;
  let phoneMode = null, phoneFrame = 0, phoneSettle = 0, nativeTarget = null;
  let phoneNavigation = 0, phoneOffsets = [], phoneStep = 1;
  const originalTouchAction = carousel.style.touchAction;
  const originalSnapType = carousel.style.scrollSnapType;

  track.innerHTML = games.map((game, index) => `<button type="button" class="game-card" data-index="${index}" data-universe-id="${escape(game.universeId)}" aria-label="Select ${escape(game.title)}" aria-description="Live statistics loading" aria-current="false"><img src="${escape(asset(game.optimizedImagePath))}" alt="${escape(game.title)} official game artwork" loading="${index < 3 || index >= count - 2 ? 'eager' : 'lazy'}" draggable="false"><span class="card-overlay"></span><span class="card-stats" data-game-stats="${escape(game.universeId)}"><span class="card-stat"><strong data-stat="playing">—</strong><span>Playing now</span></span><span class="card-stat"><strong data-stat="visits">—</strong><span>Total plays</span></span></span><span class="card-label">${escape(game.title.toUpperCase())}</span></button>`).join('');
  const cards = [...track.children];
  cards.forEach(card => { card.style.transition = 'none'; });
  const style = document.createElement('style');
  style.textContent = `.game-carousel.is-dragging,.game-carousel.is-dragging .game-card{cursor:grabbing!important}.game-carousel.is-dragging .game-card{user-select:none}.gallery-progress{display:flex;gap:5px;align-items:center;justify-content:center}.gallery-progress button{width:20px;height:24px;background:none;border:0;padding:10px 0;cursor:pointer}.gallery-progress button:before{content:'';display:block;height:3px;background:#ffffff29;border-radius:3px;transition:background .2s,transform .2s}.gallery-progress button[aria-current=true]:before{background:var(--lime,#d8ff74);transform:scaleY(1.4)}.gallery-progress button:hover:before{background:var(--violet,#b99aff)}.game-carousel .game-card{backface-visibility:hidden;-webkit-backface-visibility:hidden}.gallery-wrap[data-dragging=true] .drag-hint{color:var(--lime,#d8ff74)}`;
  carousel.append(style);
  const gallery = carousel.closest('.gallery-wrap');
  const statsStatus = document.createElement('p');
  statsStatus.id = 'game-stats-status';
  statsStatus.className = 'gallery-stats-status';
  statsStatus.setAttribute('role', 'status');
  statsStatus.setAttribute('aria-live', 'polite');
  statsStatus.textContent = 'Fetching live Roblox stats…';
  gallery?.append(statsStatus);
  const swipeHint = document.createElement('p');
  swipeHint.className = 'mobile-swipe-hint';
  swipeHint.textContent = 'Swipe to explore';
  carousel.before(swipeHint);
  const progress = gallery?.querySelector('.gallery-progress');
  if (progress) {
    progress.setAttribute('role', 'group');
    progress.setAttribute('aria-label', 'Choose a game');
    progress.innerHTML = games.map((game, index) => `<button type="button" data-game="${index}" aria-label="Go to ${escape(game.title)}" aria-current="false"></button>`).join('');
  }
  const progressButtons = progress ? [...progress.children] : [];

  function commitSelection(index, allowFocus = true) {
    index = wrap(index);
    if (index !== selected) {
      selected = index;
      const game = games[index];
      active.innerHTML = `<h3 class="active-game-title">${escape(game.title)}</h3><div class="active-game-roles">Selected experience</div>`;
      counter.textContent = `${index + 1} / ${count}`;
      cards.forEach((card, i) => {
        card.setAttribute('aria-current', String(i === index));
        card.tabIndex = i === index ? 0 : -1;
      });
      progressButtons.forEach((button, i) => button.setAttribute('aria-current', String(i === index)));
      onSelect?.(game, index);
    }
    if (allowFocus && moveFocusOnSettle) {
      cards[index].focus({ preventScroll: true });
      moveFocusOnSettle = false;
    }
  }

  function render() {
    if (phoneMode) return;
    const radius = 740;
    const liveIndex = wrap(Math.round(position));
    cards.forEach((card, index) => {
      const diff = distance(index, position);
      const magnitude = Math.abs(diff);
      const angle = diff * 34 * Math.PI / 180;
      const x = Math.sin(angle) * radius;
      const z = (Math.cos(angle) - 1) * radius;
      const bend = reduceQuery.matches ? 0 : clamp(motion * diff * .55, -4.5, 4.5);
      const stretch = reduceQuery.matches ? 1 : 1 + Math.min(Math.abs(motion) * .012, .06) * Math.min(magnitude, 1);
      const opacity = clamp((2.85 - magnitude) / .65, 0, 1);
      const brightness = 1 - Math.min(magnitude * .38, .53);
      card.style.transform = `translateX(calc(-50% + ${x.toFixed(2)}px)) translateY(${(Math.min(magnitude, 2) * 6).toFixed(2)}px) translateZ(${z.toFixed(2)}px) rotateY(${(-diff * 27).toFixed(2)}deg) rotateZ(${(diff * 1.6 - motion * .16).toFixed(2)}deg) skewY(${bend.toFixed(2)}deg) scaleY(${stretch.toFixed(3)})`;
      card.style.filter = `brightness(${brightness.toFixed(3)}) saturate(${(1 - Math.min(magnitude * .28, .35)).toFixed(3)})`;
      card.style.opacity = opacity.toFixed(3);
      card.style.zIndex = String(100 - Math.round(magnitude * 10));
      card.style.pointerEvents = magnitude > 2.5 ? 'none' : 'auto';
      card.style.borderColor = index === liveIndex ? 'var(--lime, #d8ff74)' : '#ffffff35';
      card.style.borderWidth = index === liveIndex ? '2px' : '1px';
      const hidden = magnitude > 2.5;
      if (hidden && document.activeElement === card) carousel.focus({ preventScroll: true });
      card.tabIndex = !hidden && index === selected ? 0 : -1;
      card.setAttribute('aria-hidden', String(hidden));
    });
    gallery?.style.setProperty('--carousel-motion', String(motion));
    progress?.style.setProperty('--carousel-progress', String(wrap(position) / Math.max(1, count - 1)));
  }

  function tick(now) {
    animation = 0;
    if (disposed || phoneMode) return;
    const dt = lastTime ? clamp((now - lastTime) / 1000, .001, .032) : 1 / 60;
    lastTime = now;
    const dragging = pointer?.intent === 'horizontal';
    if (dragging && now - pointer.lastTime > 32) velocity *= Math.exp(-20 * dt);
    if (!dragging) {
      if (reduceQuery.matches) {
        position = target;
        velocity = 0;
      } else {
        // Critically damped spring preserves release velocity, then settles cleanly.
        velocity += (target - position) * 155 * dt;
        velocity *= Math.exp(-21 * dt);
        position += velocity * dt;
      }
    }
    motion += (velocity - motion) * (1 - Math.exp(-12 * dt));
    render();
    const resting = !dragging && Math.abs(target - position) < .0008 && Math.abs(velocity) < .009;
    if (resting) {
      position = target;
      velocity = 0;
      motion *= .5;
      render();
      commitSelection(Math.round(position));
    }
    if (dragging || !resting || Math.abs(motion) > .008) animation = requestAnimationFrame(tick);
    else lastTime = 0;
  }
  function wake() {
    if (!animation && !disposed && !phoneMode) animation = requestAnimationFrame(tick);
  }
  // Card geometry changes only on resize, so scrolling reads scrollLeft, not layout.
  const phoneOffset = index => phoneOffsets[index] ?? 0;
  function phonePosition() {
    if (count < 2) return 0;
    return clamp((carousel.scrollLeft - phoneOffset(0)) / phoneStep, 0, count - 1);
  }
  function cancelPhoneNavigation() {
    cancelAnimationFrame(phoneNavigation);
    phoneNavigation = 0;
    carousel.style.scrollSnapType = originalSnapType;
    nativeTarget = null;
    moveFocusOnSettle = false;
    if (phoneMode) target = Math.round(phonePosition());
  }
  function finishPhoneScroll() {
    clearTimeout(phoneSettle);
    phoneSettle = 0;
    if (!phoneMode || disposed || phoneNavigation) return;
    position = target = Math.round(phonePosition());
    nativeTarget = null;
    commitSelection(position);
  }
  function readPhoneScroll() {
    phoneFrame = 0;
    if (!phoneMode || disposed) return;
    position = phonePosition();
    if (nativeTarget === null) target = Math.round(position);
    // The title, roles and dots follow the centered card immediately.
    commitSelection(Math.round(position), false);
    progress?.style.setProperty('--carousel-progress', String(position / Math.max(1, count - 1)));
  }
  listen(carousel, 'scroll', () => {
    if (!phoneMode) return;
    if (!phoneFrame) phoneFrame = requestAnimationFrame(readPhoneScroll);
    clearTimeout(phoneSettle);
    // scrollend is supported by newer browsers; this also covers older mobile Safari.
    phoneSettle = setTimeout(finishPhoneScroll, 90);
  }, { passive: true });
  listen(carousel, 'scrollend', finishPhoneScroll, { passive: true });
  listen(carousel, 'wheel', () => { if (phoneMode) cancelPhoneNavigation(); }, { passive: true });
  function navigatePhone(index, focus) {
    cancelPhoneNavigation();
    clearTimeout(phoneSettle);
    target = nativeTarget = wrap(index);
    moveFocusOnSettle = focus;
    const from = carousel.scrollLeft;
    const left = phoneOffset(target);
    const travel = left - from;
    if (reduceQuery.matches || Math.abs(travel) < 1) {
      carousel.scrollTo({ left, behavior: 'instant' });
      finishPhoneScroll();
      return;
    }
    // Only button/dot navigation is animated here. Finger momentum stays native.
    // A short, bounded move avoids the browser's long smooth-scroll across ten cards.
    const duration = Math.min(220, 150 + Math.abs(travel) / phoneStep * 16);
    const started = performance.now();
    carousel.style.scrollSnapType = 'none';
    const step = now => {
      if (!phoneMode || disposed) { cancelPhoneNavigation(); return; }
      const elapsed = clamp((now - started) / duration, 0, 1);
      const eased = 1 - (1 - elapsed) ** 3;
      carousel.scrollTo({ left: from + travel * eased, behavior: 'instant' });
      if (elapsed < 1) phoneNavigation = requestAnimationFrame(step);
      else {
        phoneNavigation = 0;
        carousel.style.scrollSnapType = originalSnapType;
        finishPhoneScroll();
      }
    };
    phoneNavigation = requestAnimationFrame(step);
  }
  function goTo(index, focus = false) {
    if (phoneMode) {
      navigatePhone(index, focus);
      return;
    }
    target = position + distance(wrap(index), position);
    target = Math.round(target);
    velocity = 0;
    moveFocusOnSettle = focus;
    if (reduceQuery.matches) { position = target; render(); commitSelection(wrap(target)); }
    else wake();
  }
  function increment(delta) { goTo(wrap(Math.round(target) + delta)); }

  listen(previous, 'click', () => increment(-1));
  listen(next, 'click', () => increment(1));
  listen(gallery?.querySelector('.surprise-game'), 'click', () => {
    // Every draw lands on a different world, retaining the gallery's spring motion.
    const offset = 1 + Math.floor(Math.random() * (count - 1));
    if (count > 1) goTo(wrap(Math.round(target) + offset));
  });
  cards.forEach((card, index) => listen(card, 'click', event => {
    if (performance.now() < suppressClickUntil) { event.preventDefault(); return; }
    goTo(index, event.detail === 0);
  }));
  progressButtons.forEach((button, index) => listen(button, 'click', () => goTo(index)));
  listen(carousel, 'keydown', event => {
    let index;
    if (event.key === 'ArrowRight') index = Math.round(target) + 1;
    else if (event.key === 'ArrowLeft') index = Math.round(target) - 1;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = count - 1;
    else return;
    event.preventDefault();
    goTo(index, cards.includes(document.activeElement));
  });
  listen(carousel, 'dragstart', event => event.preventDefault());
  listen(carousel, 'pointerdown', event => {
    if (!event.isPrimary || (event.pointerType === 'mouse' && event.button !== 0)) return;
    if (phoneMode) {
      // Native touch scrolling owns the gesture; never capture or prevent it.
      cancelPhoneNavigation();
      return;
    }
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, start: position, lastX: event.clientX, lastTime: performance.now(), intent: null, velocity: 0 };
    // Do not capture or cancel touch yet: vertical movement remains native page scrolling.
  });
  listen(window, 'pointermove', event => {
    if (!pointer || event.pointerId !== pointer.id) return;
    const dx = event.clientX - pointer.x, dy = event.clientY - pointer.y;
    if (pointer.intent === null) {
      if (Math.hypot(dx, dy) < 7) return;
      if (Math.abs(dy) > Math.abs(dx) * 1.1) { pointer.intent = 'vertical'; return; }
      if (Math.abs(dx) < Math.abs(dy) * 1.1) return;
      pointer.intent = 'horizontal';
      carousel.setPointerCapture(event.pointerId);
      carousel.classList.add('is-dragging');
      gallery?.setAttribute('data-dragging', 'true');
      target = position;
      moveFocusOnSettle = false;
    }
    if (pointer.intent !== 'horizontal') return;
    if (event.cancelable) event.preventDefault();
    const now = performance.now();
    const pixelsPerCard = Math.min(420, Math.max(260, width * .36));
    const elapsed = Math.max(8, now - pointer.lastTime) / 1000;
    const instantVelocity = -(event.clientX - pointer.lastX) / pixelsPerCard / elapsed;
    pointer.velocity = pointer.velocity * .38 + clamp(instantVelocity, -12, 12) * .62;
    velocity = pointer.velocity;
    position = pointer.start - dx / pixelsPerCard;
    pointer.lastX = event.clientX;
    pointer.lastTime = now;
    suppressClickUntil = now + 300;
    wake();
  }, { passive: false });
  function release(event, canceled = false) {
    if (!pointer || event.pointerId !== pointer.id) return;
    const wasDragging = pointer.intent === 'horizontal';
    if (wasDragging) {
      const stale = performance.now() - pointer.lastTime > 90;
      velocity = canceled || stale || reduceQuery.matches ? 0 : pointer.velocity;
      target = Math.round(position + clamp(velocity * .16, -1.8, 1.8));
      suppressClickUntil = performance.now() + 250;
    }
    const id = pointer.id;
    pointer = null;
    carousel.classList.remove('is-dragging');
    gallery?.removeAttribute('data-dragging');
    if (carousel.hasPointerCapture(id)) carousel.releasePointerCapture(id);
    if (wasDragging) wake();
  }
  listen(window, 'pointerup', event => release(event));
  listen(window, 'pointercancel', event => release(event, true));
  listen(carousel, 'lostpointercapture', event => release(event, true));
  listen(window, 'blur', () => { if (pointer) release({ pointerId: pointer.id }, true); });
  function measure() {
    const nextWidth = carousel.clientWidth;
    const nextPhoneMode = phoneQuery.matches;
    if (nextWidth === width && nextPhoneMode === phoneMode) return;
    width = nextWidth;
    const index = selected < 0 ? 0 : selected;
    if (pointer) release({ pointerId: pointer.id }, true);
    cancelAnimationFrame(animation);
    cancelAnimationFrame(phoneFrame);
    cancelPhoneNavigation();
    clearTimeout(phoneSettle);
    animation = phoneFrame = phoneSettle = 0;
    lastTime = motion = velocity = 0;
    position = target = index;
    nativeTarget = null;
    moveFocusOnSettle = false;
    phoneMode = nextPhoneMode;
    const cardWidth = Math.min(440, width * .84);
    carousel.style.setProperty('--phone-card-width', `${cardWidth}px`);
    carousel.style.setProperty('--phone-carousel-height', `${cardWidth * 9 / 16 + 52}px`);
    carousel.style.setProperty('--phone-card-inset', `${Math.max(0, (width - cardWidth) / 2)}px`);
    carousel.style.touchAction = phoneMode ? 'pan-x pan-y pinch-zoom' : 'pan-y';
    if (phoneMode) {
      cards.forEach(card => {
        ['transform', 'filter', 'opacity', 'z-index', 'pointer-events', 'border-color', 'border-width'].forEach(property => card.style.removeProperty(property));
        card.removeAttribute('aria-hidden');
      });
      phoneOffsets = cards.map(card => card.offsetLeft + card.offsetWidth / 2 - width / 2);
      phoneStep = count > 1 ? Math.max(1, phoneOffsets[1] - phoneOffsets[0]) : 1;
      carousel.scrollTo({ left: phoneOffset(index), behavior: 'instant' });
    } else {
      carousel.scrollTo({ left: 0, behavior: 'instant' });
      render();
    }
  }
  const resize = new ResizeObserver(measure);
  resize.observe(carousel);
  listen(phoneQuery, 'change', measure);
  listen(reduceQuery, 'change', () => {
    if (phoneMode && reduceQuery.matches && nativeTarget !== null) goTo(nativeTarget);
    else wake();
  });

  measure();
  commitSelection(0);
  return () => {
    disposed = true;
    cancelAnimationFrame(animation);
    cancelAnimationFrame(phoneFrame);
    cancelPhoneNavigation();
    clearTimeout(phoneSettle);
    abort.abort();
    resize.disconnect();
    style.remove();
    swipeHint.remove();
    statsStatus.remove();
    carousel.classList.remove('is-dragging');
    gallery?.removeAttribute('data-dragging');
    carousel.style.touchAction = originalTouchAction;
  };
}
