// Undo and Make it again under what was just made on an empty slate (api/common/landed.mjs), in either of Ask Slatebox's panels.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { buttonsInSight } from '../common/newestTurn.mjs'
import { LANDED_WORDS, landedOn, landedOver, lookAgain, nowLanded } from '../../api/common/landed.mjs'
import { getOpenPage } from '../../api/client/offlineDevice'
import { withPreview } from './useWaitingPreview'
import shownPreview from './shownPreview'
import { standsHere } from '../../api/client/standsHere.mjs'

/** What was written on this page and is not saved yet, saved. → whether nothing waits */
export async function pageSaved() {
  try { await getOpenPage()?.save?.() } catch { return false }
  return !getOpenPage()?.changed?.()
}

/** They stopped it or threw it away: the server does not put it on the slate once this page is closed (canvasConversation.leave). */
export const neverLands = (shareId) => { Meteor.callAsync('canvasConversation.leave', shareId)?.catch?.(() => {}) }

/**
 * What did not land waits, and an infographic counts from now on like any other preview they see (shownPreview.js): what lands is
 * charged when it is on the slate, so until here nothing was. (One they stopped is not sent, and stays free.)
 */
async function waiting(shareId, preview) {
  const { counts, tellShown, ...was } = preview
  return counts || tellShown ? { ...was, ...await shownPreview(shareId, { ...was, tellShown: true }) } : was
}

/** The notes a draft puts on the slate, by id (an infographic's page is told apart from its preview: any note), and its lines: what is waited for until they stand there. Null for a board, or a change to what is there. */
const putsThere = (draft) => (draft.canvas?.workshop || draft.component || draft.mode === 'play' || draft.what?.length || draft.repaints || draft.drawing?.change ? null
  : { ids: draft.canvas?.nodes?.length && !draft.counts ? draft.canvas.nodes.map(({ options }) => options.id) : null, lines: draft.canvas?.links?.length ?? 0 })
const landing = (shareId, draft, ...more) => withPreview(shareId, draft, () => Meteor.callAsync((draft.via || 'nativeCanvas') + '.land', shareId, draft.id, ...more))

/**
 * What is on the slate by the server's word stands on this page before anything is said of it (standsHere.mjs). slate: the page's canvas.
 * again: it may be put there once more where the server has nothing of it (an empty slate of theirs). → standsHere's answer, or null for a board.
 */
export function standsNow({ shareId, slate, draft, kept, again = false, onKeeping = null }) {
  const there = putsThere(draft)
  if (!there || !slate) return null
  const oncemore = () => {
    const going = landing(shareId, draft, null, true).then((out) => out?.landed ?? null)
    onKeeping?.(going)
    return going
  }
  return standsHere({ shareId, slate, kept, ...there, ...(again && draft.via === 'canvasConversation' && { again: oncemore }) })
}
/** The draft as it stands on the page now, for what is said of it: as many notes and lines as are there, never as many as were planned. */
export const asItStands = (draft, there) => (there?.notes ? { ...draft, stands: there.notes, links: Math.min(draft.links ?? 0, there.lines) } : draft)
/**
 * Where it did not come by the feed (standsHere's answer says how), its person may have written meanwhile, and that save was refused: the
 * page did not have the drawing yet. It has it now, so what waits is saved.
 */
export const savedSince = (there) => { if (there?.how) pageSaved().catch(() => {}) }
/** Whether nothing of it is on this page after all. */
export const notHere = (there) => there?.end === 'failed'

/**
 * A preview the server says may land (`draft.lands`), put on the slate. → { landed: what .keep answers, there: how it stands here
 * (standsNow; end 'failed': nothing may be said to be there) }, or { waits: the preview that waits for Keep or Discard after all }:
 * somebody has something there by now, or it could not be saved.
 */
export async function landNow({ shareId, draft, onKeeping = null, slate = null }) {
  const { lands: _l, ...waits } = draft
  try {
    // (words of theirs that are still on their way to the server are something too)
    if (!await pageSaved()) { const here = await waiting(shareId, waits); neverLands(shareId); return { waits: here } }
    const going = landing(shareId, draft, ...(draft.run ? [draft.n] : []))
    const there = going.then((out) => (out?.landed ? standsNow({ shareId, slate, draft, kept: out.landed, again: !draft.run, onKeeping }) : null))
    there.catch(() => {}) // (one that is refused is said below)
    // the page hears of it before it is saved: what comes is drawn here as one step its person can undo, and until it stands here
    // what the server tells of it is nobody else's
    onKeeping?.(going.then((out) => out?.landed ?? null), there)
    const out = await going
    if (out?.landed) { const here = await there; return { landed: here?.kept ?? out.landed, there: here } }
    return { waits: await waiting(shareId, { ...waits, ...out?.waits }) }
  } catch (error) {
    // it could not be saved: it waits, seen, or it is gone and cost nothing
    const here = await waiting(shareId, waits).catch(() => null)
    neverLands(shareId)
    if (!here) throw error
    return { waits: here, error }
  }
}

/**
 * readNodes(): the slate's notes; board: its board ({ revision }) or null; step('undo' | 'redo'): the canvas's own step;
 * ask(one): the same words once more; say(one, words): the reply under which it stands. What was made may be a board, whose panel is
 * another one: what goes on after its Undo is done by whichever panel is there then.
 */
export default function useLanded({ shareId, readNodes, board = null, step = null, ask, say, busy = false }) {
  const [, look] = useState(0)
  const props = useRef(null)
  props.current = { readNodes, board, step, ask, say }
  const drawAgain = () => look((n) => n + 1)
  // Taken off, and asked for once more. Nothing came of it (or it was stopped): the one before is there again.
  async function onceMore(one, { back }) {
    one.again = true
    drawAgain()
    // (the server has to have the slate empty too, or the next one waits for Keep)
    await pageSaved()
    const out = await props.current.ask(one)
    one.again = false
    drawAgain()
    if (!back || landedOn(shareId) !== one || (out && out.ok !== false) || !props.current.step?.('redo')) return
    one.after = out?.text ?? ''
  }
  useEffect(() => {
    let live = true
    const timer = setInterval(() => {
      const one = landedOn(shareId), was = one?.phase
      try { if (!live || !one || !lookAgain(shareId, { nodes: props.current.readNodes(), board: props.current.board })) return } catch { return /* the slate is loading */ }
      drawAgain()
      // its reply says what is true now, whichever way it was undone or brought back (a key, the buttons over the canvas)
      if (one.phase === 'gone') {
        if (one.next === 'again') { one.next = null; onceMore(one, { back: true }) } else if (!one.again) props.current.say?.(one, props.current.board ? LANDED_WORDS.goneBeside : LANDED_WORDS.gone)
      } else if (was === 'gone' && one.phase === 'here') {
        const failed = one.after !== undefined
        props.current.say?.(one, failed ? [one.after, LANDED_WORDS.back].filter(Boolean).join(' ') : one.reply)
        delete one.after
      }
    }, 300)
    return () => { live = false; clearInterval(timer) }
  }, [shareId]) // eslint-disable-line react-hooks/exhaustive-deps
  const one = landedOn(shareId)
  const takeOff = () => { props.current.step?.('undo') }
  const again = () => {
    if (one.phase === 'gone') { onceMore(one, { back: false }); return }
    one.next = 'again'
    if (!props.current.step?.('undo')) one.next = null
    drawAgain()
  }
  return {
    put: (made) => { nowLanded(shareId, made); drawAgain() },
    over: () => landedOver(shareId),
    on: one,
    /** What stands under the reply of `turn`, or null. own: Undo stands there already (a design's reply has its own). */
    under: (turn, { own = false } = {}) => {
      if (!one || one.turn !== turn || !['here', 'gone'].includes(one.phase)) return null
      const waits = busy || one.again || Boolean(one.next)
      return <Box {...buttonsInSight()} data-landed={one.phase} sx={{ display: 'flex', flexWrap: 'wrap', gap: .5 }}>
        {one.phase === 'here' && !own && step && <Button size="small" variant="outlined" data-landed-undo="" disabled={waits} onClick={takeOff} sx={{ textTransform: 'none' }}>{LANDED_WORDS.undo}</Button>}
        <Button size="small" variant="outlined" data-landed-again="" disabled={waits} onClick={again} sx={{ textTransform: 'none' }}>{LANDED_WORDS.again}</Button>
      </Box>
    },
  }
}
