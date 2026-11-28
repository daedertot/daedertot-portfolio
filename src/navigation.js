export function mountNavigation() {
  const rail = document.querySelector('.page-rail');
  const bar = document.querySelector('.page-progress > span');
  if (!rail || !bar) return () => {};
  const links = [...rail.querySelectorAll('a')];
  const sections = links.map(link => document.querySelector(link.getAttribute('href')));
  const abort = new AbortController();
  let frame = 0;
  function render() {
    frame = 0;
    const maximum = document.documentElement.scrollHeight - innerHeight;
    const progress = maximum > 0 ? Math.min(1, Math.max(0, scrollY / maximum)) : 0;
    let selected = 0;
    // Read all section positions before changing styles.
    const tops = sections.map(section => section?.getBoundingClientRect().top ?? Infinity);
    tops.forEach((top, index) => { if (top <= innerHeight * .42) selected = index; });
    if (progress > .985) selected = sections.length - 1;
    bar.style.transform = `scaleX(${progress})`;
    links.forEach((link, index) => {
      if (index === selected) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
  }
  function wake() { if (!frame && !document.hidden) frame = requestAnimationFrame(render); }
  window.addEventListener('scroll', wake, { passive: true, signal: abort.signal });
  window.addEventListener('resize', wake, { passive: true, signal: abort.signal });
  document.addEventListener('visibilitychange', wake, { signal: abort.signal });
  const observer = new ResizeObserver(wake);
  observer.observe(document.body);
  render();
  return () => { abort.abort(); observer.disconnect(); cancelAnimationFrame(frame); };
}
