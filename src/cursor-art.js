const SVG_NS = 'http://www.w3.org/2000/svg';

// Rounded at the corners, sharp at the tip, and legible at phone-sized scales.
// Every instance is self-contained: no SVG IDs or shared gradient references.
const SILHOUETTE = 'M2.8 2.3C2.2 1.9 1.5 2.4 1.7 3.2L7.3 29.2C7.5 30 8.4 30.2 8.9 29.6L13.2 23.2L18.8 35.1C19.1 35.7 19.8 35.9 20.4 35.6L23.4 34.1C24 33.8 24.2 33.1 23.9 32.5L18.1 20.8L28.2 19.8C29 19.7 29.2 18.7 28.5 18.3Z';

/** Append a colored computer cursor; the parent supplies its currentColor. */
export function createCursorArt(parent) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'crew-arrow');
  svg.setAttribute('viewBox', '0 0 32 40');
  svg.setAttribute('focusable', 'false');
  svg.setAttribute('aria-hidden', 'true');

  const path = (data, attributes) => {
    const node = document.createElementNS(SVG_NS, 'path');
    node.setAttribute('d', data);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    svg.append(node);
  };

  path(SILHOUETTE, {
    fill: '#111218', stroke: '#111218', 'stroke-width': '4',
    'stroke-linejoin': 'round',
  });
  path(SILHOUETTE, {
    fill: 'currentColor', stroke: '#fffff4', 'stroke-width': '1.5',
    'stroke-linejoin': 'round',
  });
  path('M13.2 23.2L18.8 35.1Q19.2 35.8 20.4 35.6L21.6 35L15.5 22.1Z', {
    fill: '#101218', opacity: '.16', stroke: 'none',
  });
  path('M4.6 7L8.2 24.2M7.3 7.3L23.4 17.8', {
    fill: 'none', stroke: '#fff', opacity: '.52',
    'stroke-width': '.9', 'stroke-linecap': 'round',
  });

  parent.append(svg);
  return svg;
}
