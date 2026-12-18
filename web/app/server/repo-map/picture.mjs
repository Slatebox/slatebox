// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The picture a link to a map shows, 1200 by 630: the map itself, under the repository's name. Its words are drawn as
// paths from the app's own fonts (course-og.mjs), so every server draws the same one.
import { esc, mapSvg } from '../../imports/api/common/repo-map/svg.mjs'
import { measure, textPath } from '../learn/course-og.mjs'

export const PICTURE = Object.freeze({ width: 1200, height: 630 })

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
  const words = ({ text, x, y, size, weight, fill, anchor }) => say({ text, x: anchor === 'middle' ? x - wide(text, size, weight >= 600) / 2 : x, y, size, weight: weight || 400, fill })
  const drawn = layouts ? mapSvg(map, layouts.wide, { theme: 'light', text: words, inner: true }) : null
  const title = cut(map.repo, (t) => wide(t, 40, true) <= 890)
  const about = map.about?.text ? cut(map.about.text, (t) => wide(t, 21) <= 890) : 'How this repository is put together'
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><title>${esc(map.repo)}</title><rect width="1200" height="630" fill="#f8f7ef"/>`,
    say({ text: title, x: 40, y: 62, size: 40, weight: 800, fill: '#1d2b24' }),
    say({ text: about, x: 40, y: 98, size: 21, fill: '#53685b' }),
    '<g fill="#f0a73a" transform="translate(985 52) scale(.72)"><path d="M16.5 15.4H1.6v7.4h14.9ZM-1.6-18h-14.9v7.4h14.9ZM16.5-2.6H1.6v14.9h14.9ZM-1.6-7.4H-25v21.3h23.4ZM25-22.8H1.6v17H25Z"/></g>',
    say({ text: 'Slatebox', x: 1014, y: 62, size: 28, weight: 800, fill: '#1d2b24' }),
    say({ text: 'Architecture map', x: 1014, y: 92, size: 17, fill: '#53685b' }),
    '<rect x="24" y="122" width="1152" height="484" rx="18" fill="#ffffff" stroke="#dcdfd2" stroke-width="1.5"/>',
    drawn ? `<svg x="34" y="132" width="1132" height="464" viewBox="${drawn.view}" preserveAspectRatio="xMidYMid meet">${drawn.body}</svg>` : '',
    '</svg>',
  ].join('')
}
