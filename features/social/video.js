/**
 * A YouTube video on the page, `![Body scan](yt:v/FcWl8WgKP8E)`: a card,
 * the video's thumbnail with the alt text as its caption.
 *
 * In the preview, the thumbnail is a button, "Play Body scan", that swaps
 * in YouTube's player (preview.js), from youtube-nocookie.com. Nothing is
 * asked of YouTube's player until then; the thumbnail is an image from
 * img.youtube.com, as any image on the web is. Playing isn't working the
 * page, so it plays wherever the page is shown: on a slide, in a record.
 *
 * An exported page runs no script to swap a player in with, so there the
 * card is a link to the video, which plays it on YouTube.
 */

import { escapeHtml, escapeAttr } from '../source.js';

/** A video's id, from `yt:v/<id>`'s address: letters, digits, `-` and `_`. */
const ID = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]+)$/;

/** The card for what `yt:v/<id>` found, or null for a channel. */
export function videoCard(found, alt, env) {
  const id = ID.exec(found.href)?.[1];
  if (!id) return null;
  const words = alt.replace(/\s+/g, ' ').trim();
  const thumb = `<img class="video-thumb" src="https://img.youtube.com/vi/${id}/hqdefault.jpg" alt="">`;
  const caption = words ? `<span class="video-caption">${escapeHtml(words)}</span>` : '';
  if (env.drawing?.for === 'export') {
    return `<a class="video" href="${escapeAttr(found.href)}"><span class="video-screen">${thumb}</span>${caption}`
      + `<span class="video-site vh">${words ? ' on YouTube' : 'A video on YouTube'}</span></a>`;
  }
  const title = words || 'video';
  // One thing by its title, for what's named by it, a choice's box, to say once.
  return `<span class="video" role="group" aria-label="${escapeAttr(title)}" data-video="${id}" data-title="${escapeAttr(title)}">`
    + `<button type="button" class="video-screen video-play" aria-label="${escapeAttr(`Play ${title}`)}">${thumb}</button>`
    + `${caption}</span>`;
}

// A paragraph holding one card and nothing else: what's between its first
// tag and its last has no other card in it.
const ALONE = /<p((?: [^>]*)?)>(<(span|a) class="video")((?:(?!class="video")[\s\S])*?<\/\3>)<\/p>/g;

/**
 * A video alone in its paragraph is the paragraph's width, as a picture
 * alone in one is a figure, up to the size YouTube shows it at; one in a
 * line of words, a list item or beside another keeps the card's own size.
 */
export function alone(html) {
  return html.replace(ALONE, (m, attrs, open, tag, rest) => `<p${attrs}>${open.replace('class="video"', 'class="video video-alone"')}${rest}</p>`);
}
