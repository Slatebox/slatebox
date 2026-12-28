// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Drawing what a shared link shows, with the exports' own renderer, queue and limits (common/slate-export.mjs): the PNG,
// its small preview and a small slate's SVG in the maker's own turn when the link is made; a PDF, a PowerPoint file or a
// large slate's SVG when a visitor first asks, from the version as it was kept, one at a time with everybody else's exports. No Meteor.
import { ExportError, exportDeckFile, exportLane, exportSlateFile, warningsOf } from '../common/slate-export.mjs'
import { drawPicture } from '../common/picture-worker.mjs'
import { runExport } from '../actions/slate-export.mjs'
import { TOO_LARGE_TO_SHARE } from './versions.mjs'

const CARD_SIDE = 1200
/**
 * The most of a drawing (letters of its JSON, about 400 notes) whose SVG is made with the link. Written out right after the
 * PNG, a larger one took the server's memory past what one export of the slate does.
 */
export const SVG_NOW = 300_000
// The preview is made from the PNG, in the pictures' own process: drawn from the slate it would be the whole slate written
// out once more. (More pixels than the exports draw: slate-export.mjs MAX_PICTURE_PIXELS.)
const shrunk = async (png) => {
  const { data, width, height } = await drawPicture(Buffer.from(png.buffer, png.byteOffset, png.byteLength), { who: 'shared-links', as: 'png', maxSide: CARD_SIDE, maxPngInOrder: 40_000_000 })
  return { bytes: data, width, height }
}
// (the exports say it of notes, not of lines)
const linesNotDrawn = (missing) => (missing && missing.lines.shown < missing.lines.of ? [`Only ${missing.lines.shown.toLocaleString('en-US')} of ${missing.lines.of.toLocaleString('en-US')} lines are drawn.`] : [])
const ifTooLarge = (instead) => (error) => { if (error?.code !== 'too_large') throw error; return instead() }

/**
 * The files made with the link, each handed to keep({ form, bytes, width, height }) as it is ready and let go before the
 * next is made: those of a very large slate are too much to hold together. The page shows the PNG, so it is always one of
 * them, at the size that fits; a slate too large for that is refused in the link's own words. → the forms that can't be made:
 * an SVG too large to be a file. One of a large slate waits until somebody asks (createDrawLate). The PNG comes with what
 * the server's drawing leaves out, in the exports' own words.
 */
export function createDrawNow({ quota = null, lane = exportLane, render = undefined, file = exportSlateFile, svgNow = SVG_NOW } = {}) {
  return (principal, content, forms, keep) => runExport(principal, { exportQuota: quota, exportLane: lane }, async (deadline) => {
    const picture = JSON.parse(content.picture)
    const how = { deadline, name: content.name, ...(render && { render }) }
    // (each step a function of its own: nothing of a file is held once it returns)
    const pictures = async () => {
      const png = await file(picture, { ...how, format: 'png', scale: 2 }).catch(ifTooLarge(() => { throw new ExportError(413, 'too_large', TOO_LARGE_TO_SHARE) }))
      await keep({ form: 'png', bytes: png.bytes, width: png.width, height: png.height, leftOut: [...await warningsOf(picture), ...linesNotDrawn(content.missing)] })
      await keep({ form: 'card', ...(await shrunk(png.bytes)) })
    }
    const drawing = async () => {
      const svg = await file(picture, { ...how, format: 'svg' }).catch(ifTooLarge(() => null))
      if (!svg) return ['svg']
      await keep({ form: 'svg', bytes: svg.bytes, width: svg.width, height: svg.height })
      return []
    }
    await pictures()
    return forms.includes('svg') && content.picture.length <= svgNow ? drawing() : []
  })
}

/** A late form of a kept version → { bytes, width, height }. */
export function createDrawLate({ lane = exportLane, render = undefined } = {}) {
  return (version, form) => lane.run(`shared-link:${version._id}`, (deadline) => {
    // (a quiz's presentation has a drawing of its own: versions.mjs)
    const picture = JSON.parse((form === 'pptx' && version.slides?.picture) || version.picture)
    const how = { deadline, date: version.madeAt, ...(render && { render }) }
    if (form === 'pptx') return exportDeckFile(picture, version.slides?.steps || [], { ...how, format: 'pptx', name: version.deck?.name || version.name })
    return exportSlateFile(picture, { ...how, format: form, name: version.name })
  })
}
