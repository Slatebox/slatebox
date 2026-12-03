import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { answeredCount, checkErrorWords, checkQuestions, checkStageView, createAnswerSync, placementsAfterMove, takesCheck } from '../../../api/common/learn/check-taking.mjs'

// Taking a knowledge check on the canvas (Slatebox Learn): the learner's own attempt at the slate's check, one question
// at a time. The board is drawn by the slate's own workshop (useWorkshopOnCanvas `check`): this hook says what it shows
// (`view`) and takes the learner's moves (`onMove`), which go to their attempt (learn.answer), never to the board. The
// check strip (CheckBar) turns the questions and submits. Every call is a learn.* action, the one tokens, exec and the
// MCP tools reach (start_check_attempt, answer_check, submit_check).
const once = (method, input) => Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) })

export default function useCheckTaking({ shareId, enabled = true, learnStepKind = null, onSubmitted } = {}) {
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
  const onMove = React.useCallback((drawn) => {
    const now = attemptRef.current
    const whole = boardRef.current
    if (!now || now.state !== 'open' || !whole || !qid) {
      if (now?.state === 'submitted') setSaid('This attempt is submitted. Choose Try again to answer again.')
      return false
    }
    setSaid('')
    return sync.move(placementsAfterMove(whole, now.placements, drawn, qid))
  }, [qid, sync])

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
    } catch (error) { setSaid(checkErrorWords(error)) } finally { setBusy(false) }
  }, [shareId, sync, onSubmitted])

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
