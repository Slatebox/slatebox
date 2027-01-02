import React from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { useTracker } from 'meteor/react-meteor-data'
import useMediaQuery from '@mui/material/useMediaQuery'
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { LANE_DROP_KINDS, delightContext, delightFor, delightKindOf, dropDelight, gradedDelight, gradedInteractionDelight, rankClassOf, rankNeed, revealDelight } from '../../../api/common/delight.mjs'
import { NOT_SUBMITTED, VISITOR_WORDS, answerRefused, answeredCount, checkErrorWords, checkQuestions, checkStageView, createAnswerSync, nextQuestionIndex, placementsAfterMove, PRACTICE_WORDS, questionDone, questionsLeft, questionsLeftWords, questionType, startingBoard, submitWord, takesCheck } from '../../../api/common/learn/check-taking.mjs'
import { answeredOnce, answerShape, answersWhenWhole, applyResponse, componentErrorWords, courseAttempt, courseTransport, earlierOnBoard, isGraded, isRound2, responseAnswered, responseOfBoard, reopenedAttempt, retriesOnMove, revealChanges, round2Qid, ONCE_WORDS, wantsTally, withoutTruth, withTally, withTruth, writeRule, wrongWords, reasonOf, changesOnMove } from '../../../api/common/learn/component-taking.mjs'
import { hintShape, practiceHint, shuffledForAttempt, againWord, assessmentVerdict, nextAttemptWord } from '../../../api/common/learn/assessment.mjs'
import { NOT_SAVED, laidOn, ownPlacements } from '../../../api/common/learn/own-placements.mjs'
import { answerKind, asAnswers, pressedAnswer } from '../../../api/common/learn/answer-view.mjs'
import { answerProgress } from '../../../api/common/learn/answer-way.mjs'
import { callKept, watchLeave } from '../../../api/client/leaveSave'
import createAnonymousUser from '../../../api/client/createAnonymousUser'
import { guestRefusal } from '../../../api/common/guest-refusal.mjs'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
// The delight kit loads the first time something celebrates, never with the page.
const kit = () => import('../../delight')
const MAIN_BOARD = 'main'

// Answering a smart component as one learner (Slatebox Learn): the one way a learner answers a board, on a course
// slate (a course IS a slate) or on an ordinary slate's knowledge check. The board is drawn by the slate's own
// workshop in answering mode (useWorkshopOnCanvas `check`): this hook says what it shows this learner (`view`) and
// takes their moves (`onMove`) and words (`onWrite`), which go to their own answer, never to the board.
//   source { kind: 'course', itemId, componentId, stopId, board, saved }: a component on a course slate. A drop on a
//     one-question component that is not graded (poll, scale) answers at once (learn.respond with the componentId); a
//     graded one (check, prediction, era check) at Submit, Check in practice; a reflection with its words.
//     An answer to choose is drawn as an open mark on each answer and a check mark on the one chosen (answer-view.mjs),
//     and a press on an answer chooses it (`onPress`). What the server releases
//     once they answered (a reveal, explanations) comes back as `release` (and onRelease); a tallied board shows the
//     class's counts (learn.tally) once its rule allows.
//     A source may hand in its own `respond(input)` for learn.respond: the course builder's preview checks its answers
//     with courses.build.try (graded against the draft's keys, saved nowhere) and has no tally.
//   source { kind: 'slate', shareId }: an ordinary slate's knowledge check, its attempt (learn.startAttempt,
//     learn.answer, learn.submit). The check strip (CheckBar) turns the questions and submits.
// Every call is a learn.* action, the one tokens, exec and the MCP tools reach.
const once = (method, input) => Meteor.callAsync(method, input, { idempotencyKey: Random.id(24) })
// a course answer outlives the page: sent again over HTTP if the page goes before it is answered (leaveSave.js)
const kept = (method, input) => callKept(method, input, { idempotencyKey: Random.id(24) })
const browserStorage = () => { try { return window.localStorage } catch { return null } }

// Effects play once the chip has come to rest in its slot (the engine's glide is 160 ms) and the board is redrawn.
const SETTLE_MS = 220
// A question done on a check of several turns to the next one by itself once its chip has settled and been seen.
export const ADVANCE_MS = 700
// The longest question a board's name holds on every wide screen, with room to spare.
const NAME_HOLDS = 60
// What the strip says before a round 2 board is answered: how its own drag answers (component-taking.mjs answerShape).
const ROUND2_HINT = Object.freeze({
  values: 'Drag each marker onto the line where you think it goes.',
  ranges: 'Drag your range onto the line, then drag its ends to the range you are sure of.',
  order: 'Drag the cards into your order, first at the top.',
  parents: 'Drag each card under the card it belongs to.',
  slots: 'Drag each piece into its place in the flow.',
})

/** Why a question of a course takes no move: it is answered, or its attempt is graded and the next one is started. */
function answeredWords(badge, attempt) {
  if (badge?.locked) return 'This attempt is graded. The next one is not open yet.'
  const verdict = badge ? assessmentVerdict(attempt) : null
  if (verdict ? !verdict.passed : badge && attempt.correct === false) return `This attempt is graded. Choose ${nextAttemptWord(badge)} to answer again.`
  return 'You answered this one. Choose Answer again to change it.'
}

/** What a screen reader hears once an answer is chosen, or taken back: the answer, and that the button is ready. */
function choseWords(board, qid, placements, change, practice) {
  const kind = answerKind(board, qid)
  if (!kind) return ''
  const stage = checkQuestions(board).find((one) => one.qid === qid)
  const nameOf = (id) => stage.labels?.[stage.lanes.indexOf(id)] ?? board.lanes.find((lane) => lane.id === id)?.label ?? ''
  const at = placements.find((item) => item.cardId === change.cardId)
  if (!at) return change.pressed ? `${nameOf(change.pressed)}: not chosen.` : 'Not chosen.'
  const what = kind === 'many' ? `${nameOf(at.laneId)}: chosen.` : `${board.cards.find((card) => card.id === at.cardId)?.label ?? 'My answer'}: ${nameOf(at.laneId)}.`
  return isGraded(board) && answerProgress(board, { placements }, qid).whole ? `${what} ${practice ? PRACTICE_WORDS.button : 'Submit'} is ready.` : what
}

/**
 * `engine`: () => the canvas's engine (slate.v2), for the delight effects; `passMark`: the course step's pass mark (a
 * percentage), for the celebration; `onRelease(release, changes)`: the server released a reveal or explanations (the
 * presenter fills the reveal notes with `changes` for this learner alone, and hands a round 2 board its truth);
 * `onAnswered(result, sent)`: every answer, with what was sent; `onEarlier(values)`: a paired spectrum's own earlier
 * answer, by this board's chip ids (the presenter's board draws how far they moved). `guestAnswers`: someone signed out may
 * answer this slate's quiz as a guest (the server says so as the slate opens); false where they sign in first.
 */
export default function useComponentTaking({ source = null, shareId = null, boardId = MAIN_BOARD, enabled = true, learnStepKind = null, onSubmitted, onAnswered, onRefused, onRelease, onEarlier, engine = null, passMark = null, host = false, guestAnswers = false } = {}) {
  const from = source || (shareId ? { kind: 'slate', shareId } : null)
  const course = from?.kind === 'course'
  const slateId = course ? null : from?.shareId ?? null
  // which of the slate's boards this is: its live record, its calls, and its notes on the canvas
  const recordId = slateId && (boardId === MAIN_BOARD ? slateId : `${slateId}:${boardId}`)
  const on = boardId === MAIN_BOARD ? null : { boardId }
  const names = React.useRef(null)
  names.current = workshopNodeIds.of(boardId)
  const record = useTracker(() => (enabled && recordId ? CreativeStates.findOne(recordId, { fields: { model: 1, canEdit: 1 } }) ?? null : null), [enabled, recordId])
  // a course's check step: as every learner starts it, wherever its author's own try left the chips
  const fresh = !course && learnStepKind === 'check'
  const stored = record?.model?.kind === 'workshop' ? record.model.workshop : null
  const slateBoard = React.useMemo(() => (fresh ? startingBoard(stored) : stored), [fresh, stored])
  const board = course ? (from.board ?? null) : slateBoard
  const questions = checkQuestions(board)
  const write = writeRule(board)
  // a round 2 board (a timeline, an estimate, a spectrum, a ranking, a tree, a flow) answers in its own shape
  const round2 = course && isRound2(board)
  const taking = course ? Boolean(enabled && board && (questions || write || round2)) : Boolean(record && takesCheck({ board, canEdit: Boolean(record.canEdit), learnStepKind }))
  // Someone who opened a shared quiz signed out: they read and turn its questions, and an attempt starts once they choose to
  // answer (the strip's one button). Opening it makes no guest and asks the server for nothing.
  const signedOut = useTracker(() => !Meteor.userId() && !Meteor.loggingIn(), [])
  const visitor = !course && taking && signedOut
  // an open check is one screen's: the question it is at, its hints and what was just graded go with a reload
  useReleaseHold(taking)
  // a course board graded for feedback that counts toward nothing (course-play.mjs practiceBoard): checked, not submitted
  const practice = Boolean(course && from.practice)
  // a badge check (assessment.mjs: an era check's board, `assessment` its attempt window from the server): no hints,
  // nothing said of a board's own answer until the check is passed, its chips in a new order each attempt. Every other
  // graded course board is practice in that sense: unlimited tries, each wrong one bringing the next hint
  const assessment = Boolean(course && from.assessment)
  // (a badge check's later attempt may ask another question in the same place: that is another board to answer)
  // a quick recall asks a course board again: an answer of its own, never the course's (recall.mjs)
  const sourceKey = course ? `course:${from.itemId}:${from.componentId}${from.recall ? ':recall-' + from.recall : ''}${from.form ? ':asks-' + from.form : ''}` : `slate:${recordId}`
  const [attempt, setAttempt] = React.useState(null)
  const [index, setIndex] = React.useState(0)
  const [busy, setBusy] = React.useState(false)
  const [said, setSaid] = React.useState('')
  // Submit did not go through: the button offers it again
  const [failed, setFailed] = React.useState(false)
  // what a screen reader hears as an answer is chosen by a press or a drag
  const [chose, setChose] = React.useState('')
  // the strip's word when it turned to another question by itself ("Question 2 of 4"), for the live region
  const [note, setNote] = React.useState('')
  const advanceRef = React.useRef(null)
  const stopAdvance = React.useCallback(() => { if (advanceRef.current) { clearTimeout(advanceRef.current); advanceRef.current = null } }, [])
  React.useEffect(() => stopAdvance, [stopAdvance])
  const [version, setVersion] = React.useState(0)
  const [release, setRelease] = React.useState(course ? from.saved?.release ?? null : null)
  const releaseRef = React.useRef(release)
  releaseRef.current = release
  const [tally, setTally] = React.useState(null)
  const [words, setWords] = React.useState(course ? from.saved?.text ?? '' : '')
  const attemptRef = React.useRef(null)
  attemptRef.current = attempt
  const lastState = React.useRef(null)
  // which component's class reveal already played (a ranking's agreement plays once, not on every count refresh)
  const revealedRef = React.useRef(null)
  // the poll or rating whose class counts have burst already (once per component)
  const talliedRef = React.useRef(null)
  const sourceKeyRef = React.useRef(sourceKey)
  sourceKeyRef.current = sourceKey
  const boardRef = React.useRef(board)
  boardRef.current = board
  const fromRef = React.useRef(from)
  fromRef.current = from
  // an answer just graded not quite right: { text, n } (n counts them, so the strip shakes and says it again each time)
  const [wrong, setWrong] = React.useState(null)
  const wrongAt = React.useRef(0)
  // wrong tries at this board, for its hints (assessment.mjs practiceHint): a nudge, the stop that taught it, then rings
  const [tries, setTries] = React.useState(0)
  const triesRef = React.useRef(0)
  const sayWrong = React.useCallback((graded) => {
    if (!course || !retriesOnMove(graded, boardRef.current, { release: releaseRef.current })) return
    // a badge check says its attempt's score and attempts left instead (CheckBar, assessmentWords): never "not quite"
    if (fromRef.current?.assessment) return
    triesRef.current += 1
    setTries(triesRef.current)
    wrongAt.current += 1
    setWrong({ text: wrongWords(boardRef.current, { practice: Boolean(fromRef.current?.practice), several: answerKind(boardRef.current, qidRef.current) === 'many' }), n: wrongAt.current })
  }, [course])
  const show = React.useCallback((next) => { attemptRef.current = next; setAttempt(next); setVersion((n) => n + 1) }, [])
  const engineRef = React.useRef(engine)
  engineRef.current = engine
  const passMarkRef = React.useRef(passMark)
  passMarkRef.current = passMark
  const handlers = React.useRef({})
  handlers.current = { onSubmitted, onAnswered, onRefused, onRelease, onEarlier }
  const refused = React.useCallback((error) => { setSaid(course ? componentErrorWords(error) : checkErrorWords(error)); handlers.current.onRefused?.(error) }, [course])
  // What a component's events play (api/common/delight.mjs): its kind's (a column board plays the knowledge check's,
  // a round 2 board its own: delightKindOf), and the board may carry its own celebrate map.
  const delight = React.useCallback((event, at = {}, kind = delightKindOf(boardRef.current)) => {
    const plan = delightFor(kind, event, boardRef.current?.celebrate)
    if (plan) kit().then(({ playDelight }) => playDelight(plan, { engine: engineRef.current?.() ?? null, ...at })).catch(() => {})
  }, [])
  // A round 2 moment (a list of beats on cards and paths), played by the kit on this canvas's notes after `wait` ms.
  // Its timers are kept so a learner who moves on to another component (or leaves) never sees the last one's packet
  // run or burst land on the next board.
  const beatTimers = React.useRef([])
  const stopBeats = React.useCallback(() => { beatTimers.current.forEach(clearTimeout); beatTimers.current = [] }, [])
  const moment = React.useCallback((beats, wait = 0) => {
    if (!beats?.length) return
    const key = sourceKeyRef.current
    const later = setTimeout(() => {
      if (sourceKeyRef.current !== key) return
      kit().then(({ playBeats }) => {
        if (sourceKeyRef.current !== key) return
        beatTimers.current.push(...playBeats(delightKindOf(boardRef.current), beats, { engine: engineRef.current?.() ?? null, nodeOf: (id) => names.current.card(id), declared: boardRef.current?.celebrate }))
      }).catch(() => {})
    }, Math.max(0, wait))
    beatTimers.current.push(later)
  }, [])
  React.useEffect(() => stopBeats, [sourceKey, stopBeats])
  // The learner's own answer as the moments read it: what they sent (a round 2 response), else their placements.
  const ownAnswer = (now) => now?.response ?? { t: 'placements', placements: now?.placements ?? [] }

  // The class's counts for a tallied board, once its rule allows (numbers by column, never who).
  const readTally = React.useCallback(async (answered) => {
    const now = fromRef.current
    // a preview (respond handed in: the course builder's) has no class to count
    if (now?.kind !== 'course' || now.respond || !wantsTally(boardRef.current, { answered, host })) return
    try {
      const counts = await Meteor.callAsync('learn.tally', { itemId: now.itemId, componentId: now.componentId })
      setTally(counts)
      // a poll or a rating: the class's counts coming in once this person answered is a medium burst, once per component
      const kind = delightKindOf(boardRef.current)
      if (answered && (kind === 'poll' || kind === 'rating') && talliedRef.current !== sourceKeyRef.current && Number(counts?.total) > 0) {
        talliedRef.current = sourceKeyRef.current
        delight('tally', { reason: 'tally' }, kind)
      }
      // a ranking: once the class order is in (after this learner ranked: the tally rule), where you agree glows; while
      // too few have ranked for a class order, the learner hears when it shows (never a class view that silently is not)
      const { order: classOrder, wait } = rankClassOf(counts)
      if (answered && wait) setSaid(wait)
      if (answered && classOrder.length && revealedRef.current !== sourceKeyRef.current) {
        const { beats, say } = revealDelight('rank', { order: delightContext(boardRef.current, ownAnswer(attemptRef.current)).order, classOrder, need: rankNeed(boardRef.current) })
        // played once per component, and only once the ranking is finished (an unfinished one waits for the next count)
        if (beats.length || say) {
          revealedRef.current = sourceKeyRef.current
          moment(beats, SETTLE_MS)
          if (say) setSaid(say)
        }
      }
    } catch { /* the plain counts stay */ }
  }, [host, moment, delight])

  // A course answer came back: what it released, its counts, its celebration.
  const answered = React.useCallback((result, sent = null) => {
    if (result?.release) {
      // held at once (not only at the next render): the grade that follows is read against what it released
      releaseRef.current = result.release
      setRelease(result.release)
      handlers.current.onRelease?.(result.release, revealChanges(result.release))
    }
    // a paired spectrum: the learner's own earlier answer (the server's `paired`, theirs alone) goes to the board, and
    // the arrow from it draws with a pulse
    const earlier = earlierOnBoard(boardRef.current, result?.paired ?? fromRef.current?.saved?.paired ?? null)
    if (earlier) handlers.current.onEarlier?.(earlier)
    if (delightKindOf(boardRef.current) === 'spectrum' && earlier) moment(revealDelight('spectrum', { earlier }).beats, SETTLE_MS)
    handlers.current.onAnswered?.(result, sent)
    readTally(true)
  }, [readTally, moment])

  // The learner's answers on their way to the server: a drop is drawn where they let go at once, and stays there
  // while its answer is on the way (createAnswerSync). One answer in flight at a time.
  const syncRef = React.useRef({ key: null, sync: null, transport: null })
  // A slate's check: whose attempt is open here, and what this browser keeps of it (own-placements.mjs). `laying`: kept answers
  // are on their way to the server, and what it says of them is said as that.
  const ownRef = React.useRef({ kept: null, laying: false })
  const pageRef = React.useRef(null)
  pageRef.current ??= Random.id(8)
  if (syncRef.current.key !== sourceKey) {
    const transport = course
      ? courseTransport({
        componentId: from.componentId, stopId: from.stopId, board: () => boardRef.current,
        // learn.respond, or the source's own (a quick recall: courses.recallAnswer)
        respond: (input) => (fromRef.current.respond ? fromRef.current.respond(input) : kept('learn.respond', { itemId: fromRef.current.itemId, ...input })),
        onAnswered: (result, sent) => answered(result, sent),
      })
      : null
    syncRef.current = {
      key: sourceKey,
      transport,
      sync: createAnswerSync({
        send: course ? (input) => transport.send(input) : (input) => once('learn.answer', { shareId: fromRef.current.shareId, ...on, ...input }),
        reread: course ? async () => courseAttempt(from.componentId, boardRef.current, null) : () => once('learn.startAttempt', { shareId: fromRef.current.shareId, ...on }),
        onShown: (next) => show(next),
        onRefused: (error) => { if (!ownRef.current.laying) return refused(error); ownRef.current.laying = false; if (answerRefused(error)) setSaid(NOT_SAVED) },
        ...(!course && { onWaiting: (answers) => {
          const own = ownRef.current
          if (answers && Meteor.userId() === own.userId) own.kept?.keep(answers)
          if (!answers) own.kept?.settled()
        } }),
      }),
    }
  }
  const { sync, transport } = syncRef.current
  // A course move queued behind the answer in flight goes too if the page is hidden first (leave-save.mjs): the one in
  // flight is callKept's own. A recall's answers (its own respond) are not sent this way.
  // It carries a key of its own (the same move, the same key), so the tab can keep it and the next page settle it once.
  React.useEffect(() => {
    if (!transport) return undefined
    let keyed = { text: null, key: null }
    return watchLeave(`answer:${sourceKey}`, () => {
      const now = fromRef.current
      if (!now || now.respond) return null
      const input = transport.waitingRequest(sync.waiting())
      if (!input) return null
      const body = { itemId: now.itemId, ...input }
      const text = JSON.stringify(body)
      if (keyed.text !== text) keyed = { text, key: Random.id(24) }
      return { method: 'learn.respond', input: body, options: { idempotencyKey: keyed.key } }
    })
  }, [transport, sync, sourceKey])

  // The learner's answer so far, or a new one: read when the component is first shown, and again after a refusal.
  // (asked while a stored sign-in was still being tried, and that sign-in was out of date: they are a visitor by now, who is
  // told how to answer, and what comes back of this attempt is not theirs)
  const visiting = React.useRef(visitor)
  visiting.current = visitor
  // Answers this browser still keeps go on the attempt they were given in: drawn at once and sent as a move is.
  const layOwn = async () => {
    const own = ownRef.current, attempt = sync.current(), answers = own.kept?.waiting()
    if (!answers || !attempt) return
    const here = attempt.attemptId === answers.attemptId
    // (submitted since: whether they are in it)
    const all = here ? null : await Meteor.callAsync('learn.attempts', { shareId: slateId, ...on }).catch(() => null)
    if (ownRef.current !== own || Meteor.userId() !== own.userId || (!here && !all)) return
    const theirs = here ? attempt : all.attempts.find((one) => one.attemptId === answers.attemptId)
    const { placements, lost } = laidOn(answers, theirs?.placements, boardRef.current, { closed: !here })
    if (here && placements !== attempt.placements) { own.laying = true; sync.move(placements, null, { from: 'earlier' }) } else own.kept.drop(answers)
    if (lost) setSaid(NOT_SAVED)
    if (own.laying) { await sync.idle(); own.laying = false }
  }
  const start = React.useCallback(async (fresh = false) => {
    try {
      if (course) sync.reset(courseAttempt(from.componentId, boardRef.current, fresh ? null : from.saved ?? null))
      else {
        const userId = Meteor.userId()
        const attempt = await once('learn.startAttempt', { shareId: slateId, ...on })
        if (visiting.current) return
        // (somebody else signed in meanwhile: this attempt is not theirs)
        if (Meteor.userId() !== userId) { if (Meteor.userId()) await start(fresh); return }
        ownRef.current = { userId, kept: ownPlacements({ storage: browserStorage(), userId, shareId: slateId, boardId, page: pageRef.current }), laying: false }
        sync.reset(attempt)
      }
      setSaid('')
      setWrong(null)
      if (!course) await layOwn()
    } catch (error) { if (!visiting.current) refused(error) }
  }, [sourceKey, sync])
  React.useEffect(() => {
    sync.reset(null)
    stopAdvance()
    setIndex(0)
    setSaid('')
    setFailed(false)
    setChose('')
    setWrong(null)
    triesRef.current = 0
    setTries(0)
    setNote('')
    setTally(null)
    // another component: its own released reveal and words (or none), never the last component's
    if (course) { setRelease(from.saved?.release ?? null); setWords(from.saved?.text ?? '') }
    if (!taking) return
    if (visitor) return
    start()
    if (course) readTally(Boolean(from.saved))
  }, [taking, sourceKey])
  // They signed in, or became a guest, on this page: their attempt starts at the question they are on. Signed out here: theirs goes.
  const wasVisitor = React.useRef(visitor)
  React.useEffect(() => {
    if (wasVisitor.current === visitor) return
    wasVisitor.current = visitor
    if (visitor) { sync.reset(null); setSaid('') } else if (taking) start()
  }, [visitor])
  const answerAsGuest = React.useCallback(async () => {
    setBusy(true)
    setSaid('')
    try { await createAnonymousUser() } catch (error) { setSaid(guestRefusal(error) ?? VISITOR_WORDS.refused) } finally { setBusy(false) }
  }, [])

  const count = questions?.length ?? (round2 ? 1 : 0)
  const at = Math.min(index, Math.max(0, count - 1))
  // a round 2 board's results come back under its answer rule's question (an axis board has no quiz of its own)
  const qid = questions?.[at]?.qid ?? (round2 ? round2Qid(board) : null)

  // What the canvas draws for this learner: this question, their chips where they put them, ringed once graded, and
  // the class's counts on a tallied board.
  const view = React.useCallback((workshop) => {
    const now = attemptRef.current
    // a round 2 board: drawn as the learner left it (their markers, their order, their tree), the truth once released
    // (a ranking's, a tree's or a flow's; an axis board's goes through setRelease) and the class's aggregate
    if (isRound2(workshop)) {
      const drawn = now?.drawn ?? (now?.response ? applyResponse(workshop, now.response) : workshop)
      return withTally(withTruth(drawn, release), tally)
    }
    // a badge check's chips wait in a new order each attempt; a practice board rings which chips are right only once all
    // are right or its third hint says so (practiceHint showRight); before that the strip's hint is the help
    const asked = fromRef.current?.assessment ? shuffledForAttempt(workshop, `${fromRef.current.componentId}:${fromRef.current.assessment.attempt ?? 1}`) : fresh ? startingBoard(workshop) : workshop
    const rings = !course || fromRef.current?.assessment || now?.correct === true || triesRef.current >= 3
    const perQuestion = now?.state === 'submitted' && rings ? now.perQuestion : null
    const staged = checkStageView(asked, { placements: now?.placements ?? [], perQuestion, qid, submitted: now?.state === 'submitted' })
    // a course: the answers to choose from, the check mark on this learner's (an ordinary slate's check keeps its chips)
    return withTally(course ? asAnswers(staged, { perQuestion, missed: count === 1 && now?.state === 'submitted' && now.correct === false && !fromRef.current?.assessment, hold: now?.state !== 'submitted' && !release && isGraded(workshop) }) : staged, tally)
  }, [qid, count, tally, release, tries, fresh])

  // A slate's check: a question must be read whole, and a board's name is cut to its room (a few words on a phone, about 90
  // characters on a wide screen). So on a phone, and in a check with a long question, the strip asks each question
  // (`question`), and the board's own heading, the same question cut short, is not drawn (boardChromeStyles.js).
  const phone = useMediaQuery('(max-width:599.95px)')
  const asks = !course && (phone || questions?.some((one) => one.prompt.length > NAME_HOLDS))
  const question = asks ? questions?.[at]?.prompt ?? null : null

  // A chip moved on the canvas: the learner's placements for this question as the canvas now has them. They are
  // theirs at once (drawn where they let go) and go to their answer in turn. False puts the chip back (a right answer,
  // an estimate answered once with its truth shown, none open yet). An answer graded not quite right on a course board
  // is simply answered again: the move reopens it where the learner left it (component-taking.mjs retriesOnMove), no
  // Try again press. On a round 2 board the truth drawn for the last answer comes off with that move (a timeline's true
  // spots and drift lines, a ranking's, a tree's or a flow's truth), so the new answer is the learner's own.
  const onMove = React.useCallback((seen, change = null) => {
    let now = attemptRef.current
    const whole = boardRef.current
    const badge = fromRef.current?.assessment
    if (course && qid && (badge ? changesOnMove(now, badge) : retriesOnMove(now, whole, { release: releaseRef.current }))) {
      now = reopenedAttempt(now)
      sync.reset(now)
      lastState.current = 'open'
      const shown = releaseRef.current
      if (isRound2(whole) && shown?.truth) {
        releaseRef.current = null
        setRelease(null)
      }
      // (a board framed on its explanation is framed whole again, its question and cards in sight)
      if (shown?.reveal || (isRound2(whole) && shown?.truth)) handlers.current.onRelease?.(null, [])
    }
    // the board as the learner drew it, never with a truth that is no longer theirs to see (a reopened answer)
    const drawn = releaseRef.current?.truth ? seen : withoutTruth(seen)
    setWrong(null)
    setFailed(false)
    if (!now || now.state !== 'open' || !whole || !qid) {
      if (course && answeredOnce(now, whole, { release: releaseRef.current })) setSaid(ONCE_WORDS.moved)
      else if (visitor) setSaid(guestAnswers ? VISITOR_WORDS.first : VISITOR_WORDS.why)
      else if (now?.state === 'submitted') setSaid(course ? answeredWords(badge, now) : `This attempt is submitted. Choose ${againWord(null, now.correct)} to answer again.`)
      // the chip goes back where the answer has it: the board is drawn again from the learner's answer
      setVersion((n) => n + 1)
      return false
    }
    setSaid('')
    ownRef.current.laying = false
    if (isRound2(whole)) {
      // a round 2 board: its own answer, read off the board as the learner drew it, goes with the placements (a flow's
      // slots, a ranking's column); it is sent once whole (component-taking.mjs responseComplete)
      const placed = questions ? placementsAfterMove(whole, now.placements, drawn, qid) : []
      const response = responseOfBoard(drawn, placed)
      const moved = sync.move(placed, { response, drawn })
      const cardId = change?.cardId ?? null
      if (moved && cardId) {
        const was = now.response?.t === 'order' ? now.response.order.join('|') : ''
        moment(dropDelight(delightKindOf(whole), { cardId, orderChanged: response?.t === 'order' && response.order.join('|') !== was }), SETTLE_MS)
      }
      return moved
    }
    const next = placementsAfterMove(whole, now.placements, drawn, qid)
    const moved = sync.move(next)
    if (course && moved && change?.cardId) setChose(choseWords(whole, qid, next, change, fromRef.current?.practice))
    // the question is done (and it was not before this move): the next one follows by itself, said in the strip
    stopAdvance()
    setNote('')
    if (moved && count > 1 && questionDone(whole, next, qid) && !questionDone(whole, now.placements, qid)) {
      const to = nextQuestionIndex(whole, next, at)
      if (to !== null && to !== at) {
        advanceRef.current = setTimeout(() => {
          advanceRef.current = null
          if (attemptRef.current?.state !== 'open') return
          setIndex(to)
          setNote(`Question ${to + 1} of ${count}`)
          setVersion((n) => n + 1)
        }, ADVANCE_MS)
      }
    }
    // A ripple on the chip where it landed and a pulse on its column: the same for every answer (graded once sent).
    const landed = change?.cardId ? change : next.find((item) => !(now.placements ?? []).some((was) => was.cardId === item.cardId && was.laneId === item.laneId))
    const kind = delightKindOf(whole)
    // (a poll or a rating ripples and pulses the same, with its own plan: delight plays delightKindOf's)
    if (moved && landed?.cardId && LANE_DROP_KINDS.includes(kind)) setTimeout(() => delight('drop', { nodeId: names.current.card(landed.cardId), laneNodeId: names.current.column(landed.laneId) }), SETTLE_MS)
    // a round 2 board: its own drop (a ranking ticks only when the order changed), still nothing about right or wrong
    else if (moved && landed?.cardId) {
      const order = (placements) => delightContext(whole, { t: 'placements', placements }).order.join('|')
      moment(dropDelight(kind, { cardId: landed.cardId, orderChanged: order(now.placements ?? []) !== order(next) }), SETTLE_MS)
    }
    return moved
  }, [qid, at, count, sync, delight, moment, course, stopAdvance, visitor, guestAnswers])

  // A press on an answer: the check mark goes there (several fit: a second press takes it back), as a drag would put it.
  const onPress = React.useCallback((laneId) => {
    const pressed = pressedAnswer(boardRef.current, { placements: attemptRef.current?.placements ?? [], qid, laneId })
    if (pressed) return onMove(pressed.drawn, { cardId: pressed.cardId, laneId: pressed.laneId, pressed: laneId })
    // nothing to change: the board is drawn again, so a chip the press picked up is put down
    setVersion((n) => n + 1)
    return false
  }, [onMove, qid])

  // A reflection: the learner's words in their own card (the write rule), kept for them alone (learn.respond { text }).
  const onWrite = React.useCallback(async (text) => {
    if (!course || !write) return false
    setWords(text)
    setBusy(true)
    try {
      const input = { componentId: from.componentId, ...(from.stopId && { stepId: from.stopId }), answer: { text } }
      const result = await (fromRef.current.respond ? fromRef.current.respond(input) : kept('learn.respond', { itemId: from.itemId, ...input }))
      answered(result)
      setSaid('')
      return true
    } catch (error) { refused(error); return false } finally { setBusy(false) }
  }, [course, write, sourceKey, answered])

  // A graded answer's results come in: each chip of the question shown glows (right) or shakes (not quite), one after
  // another; then a pass, or a certificate earned just now, is celebrated (`finale`, once).
  const qidRef = React.useRef(null)
  const cheer = React.useCallback((graded, finale = false) => {
    const { marks, finale: ending } = gradedDelight(graded, { qid: qidRef.current, passMark: passMarkRef.current })
    const kind = delightKindOf(boardRef.current)
    let after = SETTLE_MS + 120 * marks.length + 150
    let burst = false
    // a practice board not all right shows which chips are right only from its third hint (the strip's hint helps first)
    const hushed = course && !fromRef.current?.assessment && graded?.state === 'submitted' && graded.correct !== true && triesRef.current + (finale ? 1 : 0) < 3
    if (kind === 'knowledge-check' && !hushed) marks.forEach((mark, i) => setTimeout(() => delight(mark.event, { nodeId: names.current.card(mark.cardId) }), SETTLE_MS + 120 * i))
    else if (graded?.state === 'submitted') {
      // a round 2 board's graded moment: chips glowing in turn, a branch sweeping, a packet running, a wrong slot shaking
      const question = graded.perQuestion?.find((item) => item.qid === qidRef.current) ?? graded.perQuestion?.[0] ?? null
      const { beats } = gradedInteractionDelight(kind, question, { ...delightContext(boardRef.current, ownAnswer(graded)), closerThanMost: graded.closerThanMost === true })
      moment(beats, SETTLE_MS)
      after = SETTLE_MS + Math.max(0, ...beats.map((beat) => beat.delay)) + 150
      burst = beats.some((beat) => delightFor(kind, beat.event, boardRef.current?.celebrate)?.burst)
    }
    // the step's pass or certificate, the knowledge check's celebration on every kind of board, once; a pass right
    // after the moment's own burst (a whole tree, a flow that ran) is not burst a second time
    if (finale && ending && !(burst && ending === 'pass')) setTimeout(() => delight(ending, { reason: ending }, 'knowledge-check'), after)
  }, [delight, moment])
  // A course answer graded on drop is cheered as it comes back (lastState: the attempt's state as last seen, above).
  React.useEffect(() => {
    const was = lastState.current
    lastState.current = attempt?.state ?? null
    if (course && was === 'open' && attempt?.state === 'submitted') {
      cheer(attempt, true)
      sayWrong(attempt)
    }
  }, [attempt])

  const submit = React.useCallback(async () => {
    if (!attemptRef.current || attemptRef.current.state !== 'open') return
    // a check of several questions is graded once each has an answer: the strip turns to the first one left
    const left = count > 1 ? questionsLeft(boardRef.current, attemptRef.current.placements) : []
    if (left.length) {
      stopAdvance()
      setIndex(left[0] - 1)
      setNote('')
      setSaid(`${questionsLeftWords(left)} first, then ${submitWord(practice)}.`)
      setVersion((n) => n + 1)
      return
    }
    stopAdvance()
    setBusy(true)
    setFailed(false)
    try {
      // Every chip let go before Submit is graded: the answers on their way are answered first.
      // (one did not get through: nothing is graded without it, and that is said; at the server's own no its reason is)
      ownRef.current.laying = false
      sync.holds()
      const sent = await sync.idle()
      const now = attemptRef.current
      if (!sent && sync.pending) setSaid(NOT_SUBMITTED)
      if (!sent || !now || now.state !== 'open') return
      const graded = course ? await transport.submit(now.placements, { ...(now.response && { response: now.response }), ...(now.drawn && { drawn: now.drawn }) }) : await once('learn.submit', { shareId: slateId, ...on, attemptId: now.attemptId })
      lastState.current = graded?.state ?? null
      sync.reset(graded)
      setSaid('')
      handlers.current.onSubmitted?.(graded)
      cheer(graded, true)
      sayWrong(graded)
    } catch (error) { refused(error); setFailed(true) } finally { setBusy(false) }
  }, [sourceKey, sync, transport, count, stopAdvance, practice])

  // Turning to another question of a graded attempt shows its results the same way (no celebration again).
  React.useEffect(() => {
    qidRef.current = qid
    if (attemptRef.current?.state === 'submitted') cheer(attemptRef.current)
  }, [qid])

  // Try again: a new attempt from nothing (a course check: open and empty, graded afresh as a new attempt at Submit;
  // a slate check: learn.startAttempt opens a new one), question 1, no score, no sentence, nothing turning.
  const again = React.useCallback(async () => {
    stopAdvance()
    setBusy(true)
    try {
      // a round 2 board is answered afresh: the truth released for the last answer comes off the board (true spots, drift
      // lines, a ranking's or a tree's truth) until the new answer is graded, so it is never answered by copying it
      const shown = releaseRef.current
      if (round2 && shown?.truth) setRelease(null)
      if (shown?.reveal || (round2 && shown?.truth)) handlers.current.onRelease?.(null, [])
      await start(true)
      lastState.current = attemptRef.current?.state ?? null
      setIndex(0)
      setNote('')
      setVersion((n) => n + 1)
    } finally { setBusy(false) }
  }, [start, stopAdvance, round2])

  const turn = React.useCallback((by) => { stopAdvance(); setNote(''); setIndex((n) => Math.max(0, Math.min(count - 1, n + by))); setVersion((n) => n + 1) }, [count, stopAdvance])

  // a practice board's hint after a wrong try (assessment.mjs practiceHint), never on a badge check, never once right
  const tip = course && !assessment && board && isGraded(board) && attempt?.correct !== true
    ? practiceHint({ wrongs: tries, hint: from.hint ?? null, shape: hintShape({ shape: answerShape(board), type: qid ? questionType(board, qid) : null }), teaching: from.teaching ?? null })
    : null

  return {
    boardId,
    taking,
    // for useWorkshopOnCanvas: the learner's view, their moves and words; `version` redraws the board when any changes
    check: taking ? { view, onMove, ...(course && { onPress }), ...(write && { onWrite, written: words }), version: `${version}:${question ? 'n' : ''}${qid}:${tally?.total ?? ''}:${release?.truth ? 't' : ''}:${tries >= 3 ? 'r' : ''}:${release ? 'g' : ''}` } : null,
    attempt,
    // nobody is signed in: the one button of the strip ({ guest: answers as a guest, else signs in })
    visitor: visitor ? { guest: guestAnswers, answer: answerAsGuest, shareId: slateId } : null,
    // the whole board, for answering by keyboard (CheckKeys.jsx)
    board,
    index: at,
    count,
    qid,
    question,
    answered: board ? (round2 ? responseAnswered(board, attempt?.response) : answeredCount(board, attempt?.placements)) : 0,
    // the questions still without an answer (numbers from 1), and whether the one shown is done (a round 2 board is
    // answered whole: none of these)
    left: board && !round2 ? questionsLeft(board, attempt?.placements) : [],
    done: Boolean(board && !round2 && qid && questionDone(board, attempt?.placements, qid)),
    note,
    // what the strip says before a round 2 board is answered (how its drag answers)
    hint: round2 ? [ROUND2_HINT[answerShape(board)], answersWhenWhole(board) ? '' : practice ? PRACTICE_WORDS.then : 'Then Submit.'].filter(Boolean).join(' ') || null : null,
    // a course board's place in its check group ({ index, of }) and whether it is practice (the strip's words)
    group: course ? from.group ?? null : null,
    practice,
    busy,
    said,
    // Submit did not go through; what a press or a drag chose, in words (a screen reader's); why a graded question takes no
    // move now (the keyboard rows say it)
    failed,
    chose,
    refusal: course && attempt?.state === 'submitted' ? answeredWords(assessment ? from.assessment : null, attempt) : null,
    // an answer just graded not quite right ({ text, n }), and whether a move answers it again (no Try again needed)
    wrong,
    retry: Boolean(course && (assessment ? changesOnMove(attempt, from.assessment) : retriesOnMove(attempt, board, { release }))),
    // an estimate answered once, its truth on the board: "Answered: here's the truth.", no Try again (answeredOnce)
    once: Boolean(course && answeredOnce(attempt, board, { release })),
    submit,
    again,
    turn,
    // the author's reason for the question shown, once the server gave it out (component-taking.mjs reasonOf)
    reason: course ? reasonOf({ attempt, board, release: release ?? from.saved?.release ?? null, qid, tries, badge: assessment }) : '',
    // course components: what the server released once answered, and the class's counts on a tallied board
    release,
    tally,
    // practice: the hint after a wrong try, and Review (the camera to the stop that taught it, and back)
    tip,
    // the board's own explanation is on the slate: it says more than a hint would
    explained: Boolean(release?.reveal?.text),
    review: tip?.review && from.onReview ? () => from.onReview(tip.review) : null,
    // a badge check: its attempt window as the server says it, and starting the next attempt after a failed one
    assessment: assessment ? from.assessment : null,
    nextAttempt: assessment && from.onNextAttempt ? () => from.onNextAttempt(from.checkStepId || null, from.componentId) : null,
  }
}

/**
 * The knowledge checks on a slate's further boards (`boardIds`: every board of it, the first one first), each its own
 * attempt: one hook a board, in fixed slots, as the page has its boards. → an answer of useComponentTaking for each slot.
 */
export function useFurtherChecks(boardIds, options) {
  const at = (slot) => ({ ...options, boardId: boardIds[slot] ?? MAIN_BOARD, enabled: Boolean(options.enabled && boardIds[slot]) })
  return [useComponentTaking(at(1)), useComponentTaking(at(2)), useComponentTaking(at(3)), useComponentTaking(at(4)), useComponentTaking(at(5)), useComponentTaking(at(6)), useComponentTaking(at(7))]
}
