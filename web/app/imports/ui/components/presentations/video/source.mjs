// What a video is made of: the presentation Present plays for this slate, its words, and the music it may take along. The slate is
// the one on screen now, so what somebody changed a moment ago is in it.
import { cleanSlateSound } from '../../../../api/common/slate-sound.mjs'
import { FIRST_PIECE, PIECES, pieceOf, standIn } from '../../../../api/common/bank-pieces.mjs'
import { cleanTimetable } from '../../../../api/common/presentation-timetable.read.mjs'

export const NO_DECK = 'This slate has no presentation yet. Press Present to make one, and then make the video.'
export const STACKED = 'This presentation goes through more than one slate, and a video can show one. Make a presentation of this slate alone, and try again.'

const plays = (row) => Array.isArray(row?.viewpoints) && row.viewpoints.length > 0

/** The pieces that may go along: Slatebox's own, computed note by note, so nobody else has a say in them. */
export const TO_TAKE = Object.freeze(PIECES.filter(({ by }) => by === 'ours').map(({ id, name, about }) => Object.freeze({ id, name, about })))

/**
 * What may be heard in a file that leaves Slatebox: a piece of our own. One made with a model stays here, and ours that stands in
 * for it goes along. → { score, name, instead: the name of the piece it stands in for, or null }. Pure.
 */
export function musicFor(value) {
  const { music, piece, made } = cleanSlateSound(value), chosen = music === 'made' ? null : pieceOf(piece), score = music === 'made' ? FIRST_PIECE : standIn(piece)
  return { score, name: pieceOf(score).name, instead: music === 'made' ? made?.name || 'your own piece' : chosen?.by === 'made' ? chosen.name : piece && !chosen && music === 'bank' ? 'the piece of this slate' : null }
}

/**
 * shareId: the slate; slateJSON: as it is now, a string; call(name, input): a server method; presentationId: the version on screen,
 * if the presenter asks (else, and when it is gone, the newest one that plays)
 * → { deck, slateJSON, name, told, timetable, music } for openFilm, or { problem }
 */
export async function videoOf({ shareId, slateJSON, title = '', call, presentationId = null }) {
  const [{ playableDeck, saysItself }, { isStacked }] = await Promise.all([import('../presentationBake.mjs'), import('../presentationDrill.mjs')])
  const own = await call('presentations.forPlayer', { slateShareId: shareId, asPublished: false }).catch(() => null)
  const mine = (own?.presentations ?? []).filter(plays)
  const row = mine.find(({ _id }) => presentationId && _id === presentationId) ?? mine[0] ?? await call('presentations.forPlayer', { slateShareId: shareId, asPublished: true }).then((got) => (plays(got?.presentation) ? got.presentation : null), () => null)
  if (!row) return { problem: NO_DECK }
  let deck = null
  try { deck = playableDeck({ deck: row.deck ?? null, viewpoints: row.viewpoints, slateJSON }) } catch { deck = null }
  if (!deck?.steps?.length) return { problem: NO_DECK }
  if (isStacked(deck, shareId)) return { problem: STACKED }
  const timetable = row.timetable ? cleanTimetable(row.timetable, row.deck?.steps ?? row.viewpoints, { given: true }) : null, sound = await call('presentations.getSound', { shareId }).catch(() => null)
  return {
    deck, slateJSON, name: row.name || title || 'Presentation',
    told: row.showNarrative !== false && !saysItself(deck) && row.viewpoints.length === deck.steps.length ? row.viewpoints.map(({ narrative }) => narrative) : null,
    timetable: timetable?.steps.length === deck.steps.length ? timetable : null, music: musicFor(sound),
  }
}
