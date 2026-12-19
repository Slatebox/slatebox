/* eslint-env worker */
/* eslint-disable no-restricted-globals */
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// /draw's layout, off the page's own thread (a web worker, public/draw-link/layout.js, made by scripts/draw-page.mjs): the
// link's text read and checked (common/draw-link/read.mjs: every limit on a hostile link), laid out as a slate
// (common/draw-link/slate.mjs, the code the server makes the kept slate with) and turned into the picture the page paints
// (picture.mjs). On the page's thread this held a phone for 0.3 s. Nothing here talks to a server or keeps anything.
//
// in: { turn, hash } a link's fragment; { turn, grown } the same slate with taller notes. out: { turn, draw, name, count, picture } | { turn, error }
import { readDrawLink } from '../../common/draw-link/read.mjs'
import { slateOfDraw } from '../../common/draw-link/slate.mjs'
import { pictureOf } from './picture.mjs'

let slate = null

self.onmessage = async ({ data: { turn, hash, grown } }) => {
  try {
    if (grown) {
      self.postMessage({ turn, picture: pictureOf(slate, grown) })
      return
    }
    const draw = await readDrawLink(hash)
    slate = slateOfDraw(draw)
    const count = slate.nodes.filter(({ options: o }) => `${o.text ?? ''}`.trim()).length
    self.postMessage({ turn, draw, name: slate.options.name, count, picture: pictureOf(slate) })
  } catch (error) {
    const known = error?.name === 'DrawLinkError'
    self.postMessage({ turn, error: known ? error.message : 'This link could not be opened.', ...(!known && { detail: `${error?.stack || error}`.slice(0, 600) }) })
  }
}
