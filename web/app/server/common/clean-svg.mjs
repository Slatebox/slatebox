// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// An SVG written again by the export sanitizer, once, in short turns: a large drawing takes it most of a second, and the
// server answers others meanwhile. What was cleaned here is known by its own bytes in memory and not cleaned a second time
// on its way into the store (fileStore.js storeSharedFile). Anything else, an equal copy too, is cleaned. No Meteor.
import { readExportSvg } from '../../imports/api/common/export-svg-sanitize.mjs'
import { hostedDrawing } from './hosted-drawing.mjs'
import { inHostedTurn } from './hosted-turns.mjs'
import { inTurns } from './turns.mjs'

const cleaned = new WeakSet()

/** The bytes of an SVG as the sanitizer writes it; bytes this made are given back as they are. */
export async function cleanSvg(bytes) {
  if (cleaned.has(bytes)) return bytes
  const { svg } = await inTurns(readExportSvg(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString('utf8')))
  const clean = Buffer.from(svg, 'utf8')
  cleaned.add(clean)
  return clean
}

/**
 * The SVG of a slate a browser drew, as every hosted one is made (methods/cloudLinks.js): one at a time for each person, and
 * without the drawings that are more than a slate can draw at once. → its bytes, cleaned; null when it is too much as a
 * whole or its turn does not come: what the server drew stands then. One that cannot be read throws SvgSanitizeError.
 */
export async function drawnSvg(text, { who, connection }) {
  try {
    return await inHostedTurn({ who, size: text.length, connection }, async () => {
      const bytes = Buffer.from((await hostedDrawing(text)).svg, 'utf8')
      cleaned.add(bytes)
      return bytes
    })
  } catch (error) {
    if (error?.code === 'too-much' || error?.code === 'busy') return null
    throw error
  }
}
