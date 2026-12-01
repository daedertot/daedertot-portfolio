function rectangle(rect) {
  const left = Number(rect.left), top = Number(rect.top);
  const right = Number(rect.right ?? left + Number(rect.width));
  const bottom = Number(rect.bottom ?? top + Number(rect.height));
  if (![left, top, right, bottom].every(Number.isFinite) || right <= left || bottom <= top) return null;
  return { left, top, right, bottom, width: right - left, height: bottom - top };
}

/** Combine inline fragments on the same visual row without expanding to their block's width. */
export function mergeTextRects(rects) {
  const fragments = Array.from(rects, rectangle).filter(Boolean)
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const lines = [];
  for (const fragment of fragments) {
    const center = (fragment.top + fragment.bottom) / 2;
    let closest = null, distance = Infinity;
    for (const line of lines) {
      const overlap = Math.min(fragment.bottom, line.bottom) - Math.max(fragment.top, line.top);
      const delta = Math.abs(center - (line.top + line.bottom) / 2);
      // Inline emphasis may use a slightly different font box on the same baseline.
      if ((overlap >= Math.min(fragment.height, line.height) * .6 || delta <= 2) && delta < distance) {
        closest = line; distance = delta;
      }
    }
    if (!closest) lines.push({ ...fragment });
    else {
      closest.left = Math.min(closest.left, fragment.left);
      closest.top = Math.min(closest.top, fragment.top);
      closest.right = Math.max(closest.right, fragment.right);
      closest.bottom = Math.max(closest.bottom, fragment.bottom);
      closest.width = closest.right - closest.left;
      closest.height = closest.bottom - closest.top;
    }
  }
  return lines.sort((a, b) => a.top - b.top || a.left - b.left);
}

/** Read the visible text fragments, including wrapped text and nested inline elements. */
export function measureTextLines(element) {
  const doc = element?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
  if (!element || !doc?.createRange || !doc?.createTreeWalker) return [];
  let range;
  try {
    range = doc.createRange();
    const walker = doc.createTreeWalker(element, 4); // NodeFilter.SHOW_TEXT
    const fragments = [];
    let text;
    while ((text = walker.nextNode())) {
      const value = text.data ?? text.textContent ?? '';
      const first = value.search(/\S/);
      if (first < 0) continue;
      // Ignore indentation and trailing source whitespace; measure actual words only.
      range.setStart(text, first);
      range.setEnd(text, value.search(/\s*$/));
      fragments.push(...range.getClientRects());
    }
    return mergeTextRects(fragments);
  } catch {
    // Decoration can use the element's normal bounds when text geometry is unavailable.
    return [];
  } finally {
    range?.detach?.();
  }
}
