import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { delightFor, gradedDelight } from '../../../api/common/delight.mjs'
// The delight kit loads the first time something celebrates, never with the page.
const kit = () => import('../../delight')
import { answeredCount, checkErrorWords, checkQuestions, checkStageView, createAnswerSync, placementsAfterMove, takesCheck } from '../../../api/common/learn/check-taking.mjs'

// Taking a knowledge check on the canvas (Slatebox Learn): the learner's own attempt at the slate's check, one question
// at a time. The board is drawn by the slate's own workshop (useWorkshopOnCanvas `check`): this hook says what it shows
// (`view`) and takes the learner's moves (`onMove`), which go to their attempt (learn.answer), never to the board. The
// check strip (CheckBar) turns the questions and submits. Every call is a learn.* action, the one tokens, exec and the
// MCP tools reach (start_check_attempt, answer_check, submit_check).
const once = (method, input) => Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) })

// The check's notes on the canvas (its main board).
const names = workshopNodeIds.of()
// Effects play once the chip has come to rest in its slot (the engine's glide is 160 ms) and the board is redrawn.
const SETTLE_MS = 220

/**
 * `engine`: () => the canvas's engine (slate.v2), for the delight effects; `passMark`: the course step's pass mark (a
 * percentage), for the celebration.
 */
export default function useCheckTaking({ shareId, enabled = true, learnStepKind = null, onSubmitted, engine = null, passMark = null } = {}) {
  const record = useTracker(() => (enabled && shareId ? CreativeStates.findOne(shareId, { fields: { model: 1, canEdit: 1 } }) ?? null : null), [enabled, shareId])
  const board = record?.model?.kind === 'workshop' ? record.model.workshop : null
  const questions = checkQuestions(board)
  const taking = Boolean(record && takesCheck({ board, canEdit: Boolean(record.canEdit), learnStepKind }))
  const [attempt, setAttempt] = React.useState(null)
  const [index, setIndex] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [said, setSaid] = React.useState('')
  const [version, setVersion] = React.useState(0)
  const attemptRef = React.useRef(null)
  attemptRef.current = attempt
  const boardRef = React.useRef(board)
  boardRef.current = board
  const show = React.useCallback((next) => { attemptRef.current = next; setAttempt(next); setVersion((n) => n + 1) }, [])
  const shareRef = React.useRef(shareId)
  shareRef.current = shareId
  const engineRef = React.useRef(engine)
  engineRef.current = engine
  const passMarkRef = React.useRef(passMark)
  passMarkRef.current = passMark
  // What a check's events play (api/common/delight.mjs): the board may carry its own celebrate map.
  const delight = React.useCallback((event, at = {}) => {
    const plan = delightFor('knowledge-check', event, boardRef.current?.celebrate)
    if (plan) kit().then(({ playDelight }) => playDelight(plan, { engine: engineRef.current?.() ?? null, ...at })).catch(() => {})
  }, [])

  // The learner's answers on their way to the server: a drop is drawn where they let go at once, and stays there
  // while its answer is on the way (createAnswerSync). One answer in flight at a time, on the latest revision.
  const syncRef = React.useRef(null)
  if (!syncRef.current) {
    syncRef.current = createAnswerSync({
      send: (input) => once('learn.answer', { shareId: shareRef.current, ...input }),
      reread: () => once('learn.startAttempt', { shareId: shareRef.current }),
      onShown: (next) => show(next),
      onRefused: (error) => setSaid(checkErrorWords(error)),
    })
  }
  const sync = syncRef.current

  // The learner's open attempt, or a new one: read when the check is first shown, and again after a refusal.
  const start = React.useCallback(async () => {
    try {
      sync.reset(await once('learn.startAttempt', { shareId }))
      setSaid('')
    } catch (error) { setSaid(checkErrorWords(error)) }
  }, [shareId, sync])
  React.useEffect(() => {
    sync.reset(null)
    setIndex(0)
    setSaid('')
    if (!taking) return
    start()
  }, [taking, shareId])

  const count = questions?.length ?? 0
  const at = Math.min(index, Math.max(0, count - 1))
  const qid = questions?.[at]?.qid ?? null

  // What the canvas draws for this learner: this question, their chips where they put them, ringed once graded.
  const view = React.useCallback((workshop) => {
    const now = attemptRef.current
    return checkStageView(workshop, { placements: now?.placements ?? [], perQuestion: now?.state === 'submitted' ? now.perQuestion : null, qid })
  }, [qid])

  // A chip moved on the canvas: the learner's placements for this question as the canvas now has them. They are
  // theirs at once (drawn where they let go) and go to their attempt in turn (learn.answer). False puts the chip back
  // (a submitted attempt, none open yet).
  const onMove = React.useCallback((drawn, change = null) => {
    const now = attemptRef.current
    const whole = boardRef.current
    if (!now || now.state !== 'open' || !whole || !qid) {
      if (now?.state === 'submitted') setSaid('This attempt is submitted. Choose Try again to answer again.')
      return false
    }
    setSaid('')
    const next = placementsAfterMove(whole, now.placements, drawn, qid)
    const moved = sync.move(next)
    // A ripple on the chip where it landed and a pulse on its column: the same for every answer (graded at Submit).
    // A move without its change (the keyboard row) is the placement that is new.
    const landed = change?.cardId ? change : next.find((item) => !(now.placements ?? []).some((was) => was.cardId === item.cardId && was.laneId === item.laneId))
    if (moved && landed?.cardId) setTimeout(() => delight('drop', { nodeId: names.card(landed.cardId), laneNodeId: names.column(landed.laneId) }), SETTLE_MS)
    return moved
  }, [qid, sync, delight])

  const submit = React.useCallback(async () => {
    if (!attemptRef.current || attemptRef.current.state !== 'open') return
    setBusy(true)
    try {
      // Every chip let go before Submit is graded: the answers on their way are answered first.
      await sync.idle()
      const now = attemptRef.current
      if (!now || now.state !== 'open') return
      const graded = await once('learn.submit', { shareId, attemptId: now.attemptId })
      sync.reset(graded)
      setSaid('')
      onSubmitted?.(graded)
      cheer(graded, true)
    } catch (error) { setSaid(checkErrorWords(error)) } finally { setBusy(false) }
  }, [shareId, sync, onSubmitted])

  // A graded attempt's results come in: each chip of the question shown glows (right) or shakes (not quite), one after
  // another; then a pass, or a certificate earned just now, is celebrated (`finale`, once, at Submit).
  const cheer = React.useCallback((graded, finale = false) => {
    const { marks, finale: ending } = gradedDelight(graded, { qid: qidRef.current, passMark: passMarkRef.current })
    marks.forEach((mark, i) => setTimeout(() => delight(mark.event, { nodeId: names.card(mark.cardId) }), SETTLE_MS + 120 * i))
    if (finale && ending) setTimeout(() => delight(ending, { reason: ending }), SETTLE_MS + 120 * marks.length + 150)
  }, [delight])
  // Turning to another question of a graded attempt shows its results the same way (no celebration again).
  const qidRef = React.useRef(null)
  React.useEffect(() => {
    qidRef.current = qid
    if (attemptRef.current?.state === 'submitted') cheer(attemptRef.current)
  }, [qid])

  const again = React.useCallback(async () => {
    setBusy(true)
    try { await start(); setIndex(0) } finally { setBusy(false) }
  }, [start])

  const turn = React.useCallback((by) => { setIndex((n) => Math.max(0, Math.min(count - 1, n + by))); setVersion((n) => n + 1) }, [count])

  return {
    taking,
    // for useWorkshopOnCanvas: the learner's view and their moves; `version` redraws the board when either changes
    check: taking ? { view, onMove, version: `${version}:${qid}` } : null,
    attempt,
    // the whole check board, for answering by keyboard (CheckKeys.jsx)
    board,
    index: at,
    count,
    qid,
    answered: board ? answeredCount(board, attempt?.placements) : 0,
    busy,
    said,
    submit,
    again,
    turn,
  }
}
