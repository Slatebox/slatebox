// What Play on a library item (/library/<slug>/play) hands the published player (PresentPublishedSlate), pure so node
// tests read it. A presentation's deck plays as it was published (its drawing, or its worn style's deck). A slate sent
// with its presentation plays in the core slate presentation, as Present plays it inside a copy: an infographic slate
// section group by section group over its own notes (composeInfographicDeck: cover, one flight per group, finale),
// any other slate as the camera over its notes, framing the steps it was published with (cameraDeck).
import { isBakedDeck, playableDeck } from './presentationBake.mjs'
import { composeInfographicDeck } from './presentationInfographic.mjs'
import { slateCarriesFacts } from '../infographics/factsModel.mjs'
import { plainBackground } from '../../../api/common/svg-values.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { hasOwnLook, smallSlate, wholeSteps } from './smallTalk.mjs'
import { pagesInCopy } from './designPlay.mjs'

const parsed = (json) => {
  if (!json) return null
  if (typeof json === 'object') return json
  try { return JSON.parse(json) } catch { return null }
}

/**
 * The published player's row for a library item's content ({ slate, deck }), or null when it has no presentation.
 * → presentations.forPlayer's presentation shape: { ...deck, isPublic, isEmbedded, deck?, viewpoints, slateJSON }.
 */
export function libraryPlayRow(content) {
  const saved = content?.deck
  if (!saved || typeof saved !== 'object') return null
  const row = { ...saved, isPublic: true, isEmbedded: false }
  // a deck that already plays (its drawing, a worn style's deck, or an art direction) plays as published
  if (row.svg || isBakedDeck(row.deck) || Array.isArray(row.direction?.steps)) return row
  // an infographic slate: its section groups as Present in a copy plays them, over the slate as published (its art and
  // hero picture are part of it; the deck's player copy leaves them out, so it would play without them)
  const slate = parsed(content.slate)
  if (slate && Array.isArray(slate.nodes) && slateCarriesFacts(slate)) {
    let graphic = null
    try { graphic = composeInfographicDeck(null, slate) } catch { graphic = null }
    if (graphic?.steps?.length) return { ...row, deck: graphic, viewpoints: graphic.steps, slateJSON: JSON.stringify(slate) }
  }
  // any other slate: the camera over its notes, one step per step it was published with
  const json = row.slateJSON || (slate ? JSON.stringify(slate) : null)
  if (json && Array.isArray(row.viewpoints) && row.viewpoints.length) {
    let camera = null
    try { camera = playableDeck({ viewpoints: row.viewpoints, slateJSON: json }) } catch { camera = null }
    if (camera?.steps?.length) return { ...row, deck: camera, viewpoints: camera.steps, slateJSON: json }
  }
  return row
}

/**
 * The look a published deck plays on a live canvas: the camera over the slate copy it was published with. A worn style
 * is on that slate (deck version 5); an older look plays the slate as drawn (the player draws nothing of its own).
 * A talk of one or two notes with 3D on, and a design's pages, may have no look: they play the camera over their slate too, its
 * words over the stage (`stage`).
 * → { deck, background, stage? } or null (the row plays its drawing, or nothing).
 */
export function publishedLook(row) {
  if (!row?.slateJSON) return null
  const small = !hasOwnLook(row) && row.viewpoints?.length > 0 && (pagesInCopy(row.slateJSON).length > 0 || (solidsHere() && smallSlate(row.slateJSON)))
  if (!small && !hasOwnLook(row)) return null
  try {
    const deck = playableDeck({ deck: row.deck, viewpoints: small ? wholeSteps(row.viewpoints) : row.viewpoints, slateJSON: row.slateJSON })
    const slate = parsed(row.slateJSON)
    return deck ? { deck, background: plainBackground(slate?.options?.containerStyle?.backgroundColor), ...(small && { stage: true }) } : null
  } catch {
    return null
  }
}

/** Whether the published player can play a row (its check before "Presentation unavailable"). */
export const playerCanPlay = (row) => Boolean(row && Array.isArray(row.viewpoints) && (row.svg || publishedLook(row)))
