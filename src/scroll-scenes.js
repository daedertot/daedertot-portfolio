import './scroll-scenes.css';

/** Native-scroll choreography: one frame per scroll/resize, no scroll interception. */
export function mountScrollScenes() {
  const root = document.documentElement;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const abort = new AbortController();
  const listen = (element, event, handler, options = {}) =>
    element?.addEventListener(event, handler, { ...options, signal: abort.signal });
  const clamp = (value, min = 0, max = 1) => Math.max(min, Math.min(max, value));
  const hero = document.querySelector('.hero');
  const heroCopy = document.querySelector('.hero-copy');
  const portrait = document.querySelector('.hero-art');
  const signature = document.querySelector('.hero-signature');
  const gallery = document.querySelector('.gallery-wrap');
  const profile = document.querySelector('.dt-profile-layout');
  const profileSection = document.querySelector('.dt-profile');
  const playerPass = document.querySelector('.dt-player-pass');
  const contact = document.querySelector('.contact-section');
  const targets = new Set();
  const originals = [];
  let frame = 0, alive = true, galleryFrame;

  function rememberClass(element, className) {
    if (!element) return;
    const present = element.classList.contains(className);
    element.classList.add(className);
    originals.push(() => { if (!present) element.classList.remove(className); });
  }
  function delay(element, milliseconds) {
    if (!element) return;
    const old = element.style.getPropertyValue('--scene-delay');
    element.style.setProperty('--scene-delay', `${milliseconds}ms`);
    originals.push(() => old ? element.style.setProperty('--scene-delay', old) : element.style.removeProperty('--scene-delay'));
  }
  function enter(element, milliseconds = 0) {
    if (!element || targets.has(element)) return;
    rememberClass(element, 'dt-scene-enter');
    delay(element, milliseconds);
    targets.add(element);
  }
  function decoration(parent, className) {
    if (!parent) return;
    const element = document.createElement('span');
    element.className = className;
    element.setAttribute('aria-hidden', 'true');
    parent.append(element);
    originals.push(() => element.remove());
  }
  function maskHeading(heading, startDelay = 0) {
    if (!heading || heading.querySelector('.dt-scene-mask')) return;
    const savedNodes = [...heading.childNodes];
    const oldLabel = heading.getAttribute('aria-label');
    heading.setAttribute('aria-label', oldLabel || savedNodes.map(node => node.nodeName === 'BR' ? ' ' : node.textContent).join('').trim());
    originals.push(() => oldLabel === null ? heading.removeAttribute('aria-label') : heading.setAttribute('aria-label', oldLabel));
    const fragment = document.createDocumentFragment();
    const groups = [[]];
    savedNodes.forEach(node => {
      if (node.nodeName === 'BR') groups.push([]);
      else groups[groups.length - 1].push(node);
    });
    groups.forEach((nodes, index) => {
      const mask = document.createElement('span');
      const line = document.createElement('span');
      mask.className = 'dt-scene-mask';
      line.className = 'dt-scene-line';
      line.style.setProperty('--scene-delay', `${startDelay + index * 135}ms`);
      nodes.forEach(node => line.append(node));
      mask.append(line);
      fragment.append(mask);
    });
    heading.replaceChildren(fragment);
    rememberClass(heading, 'dt-scene-heading');
    originals.push(() => heading.replaceChildren(...savedNodes));
    targets.add(heading);
  }

  // Split only explicit line breaks, preserving em/span styles and the original text nodes.
  document.querySelectorAll('.section-heading h2').forEach(heading => maskHeading(heading));
  maskHeading(document.querySelector('.dt-profile-copy h2'), 80);
  maskHeading(document.querySelector('.contact-section h2'), 80);
  document.querySelectorAll('.section-heading .eyebrow').forEach(element => enter(element));
  document.querySelectorAll('.section-heading > p').forEach(element => enter(element, 180));
  document.querySelectorAll('.section-heading').forEach(element => {
    rememberClass(element, 'dt-scene-rule');
    targets.add(element);
  });
  enter(document.querySelector('.experience-detail'), 90);
  enter(profile);
  enter(playerPass, 100);
  decoration(playerPass, 'dt-scene-pass-sheen');
  enter(document.querySelector('.dt-profile-eyebrow'), 70);
  enter(document.querySelector('.dt-profile-intro'), 180);
  document.querySelectorAll('.dt-profile-role').forEach((element, index) => enter(element, 180 + index * 115));
  enter(document.querySelector('.dt-profile-contact'), 420);
  enter(document.querySelector('.contact-section > .eyebrow'));
  enter(document.querySelector('.contact-bottom'), 220);
  enter(document.querySelector('.email-link'), 260);
  enter(document.querySelector('#copy-discord'), 380);
  document.querySelectorAll('footer > *').forEach((element, index) => enter(element, index * 80));
  decoration(contact, 'dt-scene-contact-light');

  if (gallery) {
    galleryFrame = document.createElement('div');
    galleryFrame.className = 'dt-scene-gallery-frame';
    gallery.before(galleryFrame);
    galleryFrame.append(gallery);
  }
  // Old .reveal classes may remain in markup, but the former observer should not own them.
  const hadOldClass = root.classList.contains('js-reveal');
  root.classList.remove('js-reveal');
  rememberClass(root, 'dt-scroll-ready');

  function reveal(element) {
    element.classList.add('dt-scene-entered');
    observer?.unobserve(element);
  }
  let observer;
  if ('IntersectionObserver' in window) {
    observer = new IntersectionObserver(entries => {
      entries.forEach(entry => { if (entry.isIntersecting) reveal(entry.target); });
    }, { rootMargin: '0px 0px -5% 0px', threshold: .08 });
  }
  targets.forEach(element => {
    if (reduced.matches || !observer) element.classList.add('dt-scene-entered');
    else observer.observe(element);
  });

  const heroVars = ['--scene-copy-y', '--scene-portrait-y', '--scene-signature-opacity'];
  const galleryVars = ['--scene-gallery-rise', '--scene-gallery-scale', '--scene-gallery-tilt', '--scene-gallery-opacity', '--scene-gallery-light'];
  const profileVars = ['--scene-profile-drift', '--scene-profile-halo'];
  const contactVars = ['--scene-contact-light', '--scene-contact-reveal'];
  function clearTransforms() {
    heroCopy?.style.removeProperty(heroVars[0]);
    portrait?.style.removeProperty(heroVars[1]);
    signature?.style.removeProperty(heroVars[2]);
    galleryVars.forEach(name => gallery?.style.removeProperty(name));
    profileVars.forEach(name => profileSection?.style.removeProperty(name));
    contactVars.forEach(name => contact?.style.removeProperty(name));
  }
  function render() {
    frame = 0;
    if (!alive || document.hidden) return;
    if (reduced.matches) { clearTransforms(); return; }

    // Stable, untransformed section/wrapper bounds are read together before writing any style.
    const heroRect = hero?.getBoundingClientRect();
    const galleryRect = galleryFrame?.getBoundingClientRect();
    const profileRect = profileSection?.getBoundingClientRect();
    const contactRect = contact?.getBoundingClientRect();
    const viewport = innerHeight;
    const desktop = innerWidth > 760;
    if (heroRect) {
      const traveled = clamp(-heroRect.top, 0, heroRect.height);
      heroCopy?.style.setProperty('--scene-copy-y', `${desktop ? (traveled * .13).toFixed(2) : 0}px`);
      portrait?.style.setProperty('--scene-portrait-y', `${desktop ? (traveled * -.085).toFixed(2) : 0}px`);
      signature?.style.setProperty('--scene-signature-opacity', String(desktop ? clamp(1 - traveled / (heroRect.height * .65), .15, 1) : 1));
    }
    if (galleryRect) {
      const progress = clamp((viewport - galleryRect.top) / Math.min(viewport * .82, galleryRect.height + 140));
      const eased = 1 - (1 - progress) ** 2;
      gallery.style.setProperty('--scene-gallery-rise', `${((1 - eased) * (desktop ? 85 : 45)).toFixed(2)}px`);
      gallery.style.setProperty('--scene-gallery-scale', (.94 + eased * .06).toFixed(4));
      gallery.style.setProperty('--scene-gallery-tilt', `${((1 - eased) * (desktop ? 8 : 5)).toFixed(2)}deg`);
      gallery.style.setProperty('--scene-gallery-opacity', (.65 + eased * .35).toFixed(3));
      const through = clamp((viewport - galleryRect.top) / (viewport + galleryRect.height));
      gallery.style.setProperty('--scene-gallery-light', `${(-70 + through * 150).toFixed(2)}%`);
    }
    if (profileRect && profileRect.top < viewport && profileRect.bottom > 0) {
      const through = clamp((viewport - profileRect.top) / (viewport + profileRect.height));
      profileSection.style.setProperty('--scene-profile-drift', `${((through - .5) * (desktop ? -34 : -18)).toFixed(2)}px`);
      profileSection.style.setProperty('--scene-profile-halo', `${((through - .5) * 100).toFixed(2)}px`);
    }
    if (contactRect && contactRect.top < viewport && contactRect.bottom > 0) {
      const through = clamp((viewport - contactRect.top) / (viewport + contactRect.height));
      const entrance = clamp((viewport - contactRect.top) / (viewport * .65));
      contact.style.setProperty('--scene-contact-light', `${(through * 100).toFixed(2)}%`);
      contact.style.setProperty('--scene-contact-reveal', entrance.toFixed(3));
    }
  }
  function wake() {
    if (!frame && alive && !document.hidden) frame = requestAnimationFrame(render);
  }
  listen(window, 'scroll', wake, { passive: true });
  listen(window, 'resize', wake, { passive: true });
  listen(document, 'visibilitychange', () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!document.hidden) wake();
  });
  listen(reduced, 'change', () => {
    if (reduced.matches) targets.forEach(reveal);
    wake();
  });
  listen(document, 'focusin', event => {
    targets.forEach(element => { if (element.contains(event.target)) reveal(element); });
  });
  const resize = new ResizeObserver(wake);
  [hero, galleryFrame, profileSection, contact, document.querySelector('.experience-detail')].filter(Boolean).forEach(element => resize.observe(element));
  wake();

  return () => {
    alive = false;
    cancelAnimationFrame(frame);
    frame = 0;
    abort.abort();
    observer?.disconnect();
    resize.disconnect();
    clearTransforms();
    targets.forEach(element => element.classList.remove('dt-scene-entered'));
    originals.reverse().forEach(restore => restore());
    if (galleryFrame?.parentNode) { galleryFrame.before(gallery); galleryFrame.remove(); }
    if (hadOldClass) root.classList.add('js-reveal');
  };
}
