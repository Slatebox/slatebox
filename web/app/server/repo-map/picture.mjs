// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The picture a link to a map shows, 1200 by 630: the map's main path, where it has one, and most used parts, under the repository's name,
// in words that can still be read where a feed shows it 600 wide. Its words are drawn as
// paths from the app's own fonts (course-og.mjs), so every server draws the same one.
import { MAP_MARGIN, esc, mapSvg } from '../../imports/api/common/repo-map/svg.mjs'
import { measure, textPath } from '../learn/course-og.mjs'

export const PICTURE = Object.freeze({ width: 1200, height: 630 })

// the app's fonts have no pictures among their letters: an emoji would be an empty box
const letters = (text) => String(text ?? '').replace(/[\u2600-\u27bf\u2b00-\u2bff\ufe0f\u200d\u{1f000}-\u{1faff}\u{e0020}-\u{e007f}]+/gu, ' ').replace(/\s+/g, ' ').trim()

const cut = (text, fits) => {
  if (fits(text)) return text
  let words = text
  while (words.length > 4 && !fits(`${words}…`)) words = words.slice(0, -1)
  return `${words.trimEnd()}…`
}

/** faces: loadFaces(). → the picture as SVG */
export function pictureSvg({ map, layouts }, faces = {}) {
  const say = (o) => textPath(o.weight >= 600 ? faces.strong || faces.text : faces.text, { family: 'Inter, Helvetica, Arial, sans-serif', ...o, text: String(o.text) })
  const wide = (text, size, strong) => measure(strong ? faces.strong || faces.text : faces.text, text, size)
  // on the map, each line of words keeps its place: the middle is measured, not asked of the renderer
  const words = ({ text: said, x, y, size, weight, fill, anchor }) => { const text = letters(said); return say({ text, x: anchor === 'middle' ? x - wide(text, size, weight >= 600) / 2 : x, y, size, weight: weight || 400, fill }) }
  // six boxes of the map, its main path first: a whole map has no words left at the size a feed shows a picture
  const card = layouts?.card
  const drawn = card ? mapSvg(map, card, { theme: 'light', text: words, inner: true }) : null
  // a long name is said smaller before it is cut: the end of it is the repository
  const size = [46, 40, 34].find((s) => wide(map.repo, s, true) <= 940) || 34
  const title = cut(map.repo, (t) => wide(t, size, true) <= 940)
  const about = cut(letters(map.about?.text) || 'How this repository is put together', (t) => wide(t, 25) <= 1140)
  const h = card ? card.height + 2 * MAP_MARGIN : 0
  const room = { x: 0, y: 112, width: 1200, height: 476 }
  const more = card?.left > 0 ? `+ ${card.left.toLocaleString('en-US')} more ${card.left === 1 ? 'part' : 'parts'} on the map` : ''
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><title>${esc(map.repo)}</title><rect width="1200" height="630" fill="#ffffff"/>`,
    say({ text: title, x: 24, y: 58, size, weight: 800, fill: '#1d2b24' }),
    say({ text: about, x: 24, y: 98, size: 25, fill: '#53685b' }),
    '<g fill="#f0a73a" transform="translate(1001 42) scale(.8)"><path d="M16.5 15.4H1.6v7.4h14.9ZM-1.6-18h-14.9v7.4h14.9ZM16.5-2.6H1.6v14.9h14.9ZM-1.6-7.4H-25v21.3h23.4ZM25-22.8H1.6v17H25Z"/></g>',
    say({ text: 'Slatebox', x: 1032, y: 54, size: 32, weight: 800, fill: '#1d2b24' }),
    drawn ? `<svg x="${room.x}" y="${Math.round(room.y + Math.max(0, room.height - h) / 2)}" width="${room.width}" height="${Math.min(h, room.height)}" viewBox="${drawn.view}" preserveAspectRatio="xMidYMid meet">${drawn.body}</svg>` : '',
    say({ text: 'Architecture map, drawn from public source', x: 24, y: 612, size: 24, weight: 600, fill: '#1d2b24' }),
    more ? say({ text: more, x: 1176 - wide(more, 24), y: 612, size: 24, fill: '#53685b' }) : '',
    '</svg>',
  ].join('')
}
