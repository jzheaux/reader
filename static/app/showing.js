/**
 * What part of the preview is on the screen, for the page in it to keep
 * what's being written in sight. A keyboard on the screen covers the page
 * without making the window any smaller, and only the window's own
 * visualViewport says so: a frame's is always the whole of the frame. So the
 * frame asks (`Preview.showing`), and is told at once and on each change,
 * till it says it's done.
 */

import { el } from './state.js';

function say() {
  const v = window.visualViewport;
  const { top, height } = el.preview.getBoundingClientRect();
  Frames.post(el.preview, {
    type: 'showing',
    top: Math.max(0, v.offsetTop - top),
    bottom: Math.min(height, v.offsetTop + v.height - top),
    // Zoomed in by hand shows less of the window too, but nothing covers it.
    covered: document.documentElement.clientHeight - v.height * v.scale,
  });
}

export function wireShowing() {
  const v = window.visualViewport;
  if (!v) return;
  window.addEventListener('message', (e) => {
    if (e.source !== el.preview.contentWindow || e.data?.type !== 'showing') return;
    for (const type of ['resize', 'scroll']) {
      if (e.data.on) v.addEventListener(type, say);
      else v.removeEventListener(type, say);
    }
    if (e.data.on) say();
  });
}
