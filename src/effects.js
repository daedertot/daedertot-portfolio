export function mountEffects() {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const portal = document.querySelector('.portal-shell');
  const windowEl = document.querySelector('.portal-window');
  const images = document.querySelector('.portal-images');
  const caption = document.querySelector('.portal-caption');
  const contact = document.querySelector('.contact-section');
  const orb = document.querySelector('.contact-orb');
  if (!portal || !windowEl || !images || !caption || !contact || !orb) return () => {};
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const abort = new AbortController();
  const listen = (element, name, handler, options = {}) =>
    element.addEventListener(name, handler, { ...options, signal: abort.signal });
  let lastScroll = scrollY, velocity = 0, frame = 0, active = true;
  let pointer = { x: 0, y: 0 }, smoothed = { x: 0, y: 0 };
  let contactPointer = null, contactPointerDirty = false;

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }
  function clearMotion() {
    stop();
    velocity = 0;
    lastScroll = scrollY;
    pointer = { x: 0, y: 0 };
    smoothed = { x: 0, y: 0 };
    contactPointer = null;
    contactPointerDirty = false;
    windowEl.style.removeProperty('clip-path');
    images.style.removeProperty('transform');
    caption.style.removeProperty('opacity');
    caption.style.removeProperty('transform');
    orb.style.removeProperty('transform');
    contact.style.removeProperty('--contact-x');
    contact.style.removeProperty('--contact-y');
  }
  function wake() {
    if (active && !frame && !reduce.matches && !document.hidden) frame = requestAnimationFrame(render);
  }
  function render() {
    frame = 0;
    if (!active || reduce.matches || document.hidden) return;
    const current = scrollY, delta = current - lastScroll;
    lastScroll = current;
    velocity += (clamp(delta, -55, 55) - velocity) * .12;
    if (Math.abs(velocity) < .02 && delta === 0) velocity = 0;

    // Read geometry together before any transform writes.
    const rect = portal.getBoundingClientRect(), vh = innerHeight;
    const portalVisible = rect.top < vh && rect.bottom > 0;
    const contactRect = contact.getBoundingClientRect();
    if (portalVisible) {
      const progress = clamp((vh - rect.top) / Math.min(vh * .65, rect.height + 70), 0, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      smoothed.x += (pointer.x - smoothed.x) * .045;
      smoothed.y += (pointer.y - smoothed.y) * .045;
      if (Math.abs(pointer.x - smoothed.x) < .0005) smoothed.x = pointer.x;
      if (Math.abs(pointer.y - smoothed.y) < .0005) smoothed.y = pointer.y;
      windowEl.style.clipPath = `inset(${(1 - eased) * 18}% ${(1 - eased) * 43}% round ${8 + 24 * (1 - eased)}px)`;
      images.style.transform = `translate3d(${smoothed.x * -25}px,${smoothed.y * -15}px,0) rotate(${-6 + velocity * .025}deg) scale(${1.1 + (1 - eased) * .2})`;
      caption.style.opacity = String(clamp(progress * 2 - .3, 0, 1));
      caption.style.transform = `translateY(${(1 - eased) * 24}px)`;
    } else {
      // Offscreen parallax does not need animation frames to settle.
      smoothed = { ...pointer };
    }
    if (contactRect.top < vh && contactRect.bottom > 0) orb.style.transform = `rotate(${15 + (vh - contactRect.top) * .045}deg)`;
    if (contactPointerDirty) {
      contactPointerDirty = false;
      if (contactPointer) {
        contact.style.setProperty('--contact-x', `${(contactPointer.x - contactRect.left) / contactRect.width * 100}%`);
        contact.style.setProperty('--contact-y', `${(contactPointer.y - contactRect.top) / contactRect.height * 100}%`);
      } else {
        contact.style.removeProperty('--contact-x');
        contact.style.removeProperty('--contact-y');
      }
    }
    if (velocity || smoothed.x !== pointer.x || smoothed.y !== pointer.y) wake();
  }
  listen(portal, 'pointermove', event => {
    if (reduce.matches) return;
    const r = portal.getBoundingClientRect();
    pointer = { x: (event.clientX - r.left) / r.width - .5, y: (event.clientY - r.top) / r.height - .5 };
    wake();
  }, { passive: true });
  listen(portal, 'pointerleave', () => { pointer = { x: 0, y: 0 }; wake(); });
  listen(contact, 'pointermove', event => {
    if (reduce.matches) return;
    contactPointer = { x: event.clientX, y: event.clientY };
    contactPointerDirty = true;
    wake();
  }, { passive: true });
  listen(contact, 'pointerleave', () => { contactPointer = null; contactPointerDirty = true; wake(); });
  listen(window, 'scroll', wake, { passive: true });
  listen(window, 'resize', wake, { passive: true });
  listen(document, 'visibilitychange', () => {
    stop();
    lastScroll = scrollY;
    velocity = 0;
    if (!document.hidden) wake();
  });
  listen(reduce, 'change', () => { clearMotion(); wake(); });
  // Changing the selected game can move sections without a scroll event.
  const resizeObserver = new ResizeObserver(wake);
  [portal, contact, document.querySelector('.experience-detail')].filter(Boolean).forEach(el => resizeObserver.observe(el));
  if (reduce.matches) clearMotion();
  else wake();
  return () => {
    active = false;
    clearMotion();
    abort.abort();
    resizeObserver.disconnect();
  };
}
