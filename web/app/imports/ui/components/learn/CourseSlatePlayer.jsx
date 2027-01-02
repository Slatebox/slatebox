// A library course as the learner takes it: a course IS a slate. The course's real slates (course-publish.mjs), played
// by the core presenter in learn mode (livePresenter.mjs; several slates as a stack, liveDeckStack.mjs) under the
// course bar (CourseBar), which stays fixed at the top and says where the learner is. The art is the slate's own
// notes; every feedback piece is the slate's own smart component board, answered in answering mode as any board is
// (useComponentTaking: the learner's chips and words are theirs alone, graded on the server, never saved on the slate).
// A graded board brings the knowledge check strip every slate's check has (CheckBar), in the era's colors, docked
// under the course bar: the camera frames that stop below it (topFor), so it never covers the board or its question.
// The map's cards (the tour's ~map stop) and the finale's "Claim your badge" are notes on the slate that act when
// pressed. Nothing else is drawn: no React quiz widget, no step renderer, no fallback player.
//
// Stop and resume (useCourseBar, course-resume.mjs): every settled stop and explore pause is saved on the server
// (learn.courseStep), so the learner picks up on any device, guest or signed in; Close saves the place, then leaves.
//
// The finale is the slate's too: its "Was this worth your time?" is a rating board answered like any other (the
// server keeps it as courses.rate does), its "Next course" slot is drawn for this learner (same topic, a quick one: a
// link), and landing there with the course done celebrates (the delight kit). A quick recall (`recall`, recall.mjs)
// plays the course's own check stops again on the same slate, the answers going to courses.recallAnswer; the course's
// place is left as it was.
//
// A guest (owner 2026-12-10) plays the lessons with no ask; just before their first badge check the sign-in ask comes
// beside the stop, above Back and Next (course-start.mjs checkAsk, GuestStartAsk), and the course bar carries a small guest line the whole way
// (progress saved in this browser only; Create account, back to the same stop).
//
// The quick run (`quick`, course-quick.mjs quickTour; 2026-12-10): the opening, a few core exhibits and badge checks
// of the same tour, the camera panning and zooming the one slate between them, ending on the course's real finale with
// the end card over it. Its answers and its place are the course's own (the same saver), so they carry into the full
// course; the badge needs the full course, and Go on now opens the first step it still needs there.
//
// The cards (owner 2026-12-25, course-cards.mjs, drawn by CourseCards.jsx over the stage): at the end, whether the badge is
// earned, what is left with a button each, and that it is kept (EndCard; the slate's own finale, with its rating, is a
// press behind it); at a badge check that was missed, the stops to look at again, there and back, then the next attempt with
// other questions or its answers in another order (CheckCard, LookAgain; learn.checkCard and checkPractice decide);
// after a pass every answer and why.
//
// The opening (2026-12-11, course-opening.mjs; 79% of starts left by step 1): the course and the quick run open on the
// warm-up board (openingFirst: the cover, the map and the chapter come after it, as the tour is played; the saved
// places and the server's order are the course's own), the course bar says "Stop 1 of 47 · about 50 min" and offers the
// quick run on a full course's opening, and the course's poster (CoursePoster: its title and length) stands over the
// Slatebox mark until the first stop is drawn.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Slatebox } from 'slateboxjs'
import '../../../api/client/stickyShape'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import useMediaQuery from '@mui/material/useMediaQuery'
import learnApi from '../../../api/client/learn'
import { courseSaver, placeLabel, stopPlace } from '../../../api/common/learn/course-bar.mjs'
import { checkQuestions } from '../../../api/common/learn/check-taking.mjs'
import { keyAnswerable, keysOnScreen } from '../../../api/common/learn/key-focus.mjs'
import { answerOfBoard, courseAttempt, earlierOnBoard, isGraded, isRound2, revealChanges, round2Shown, writeRule } from '../../../api/common/learn/component-taking.mjs'
import { COURSE_CHUNKS, kitsFor, warmCourseKits } from './courseKits'
import { warmSlateFaces } from '../presentations/slateFaces.mjs'
import { PlayLoading } from '../SlateLoading'
import {
  answerOfChange, askedStart, claimAction, claimLabel, heldQuestions, claimNotes, componentGate, courseBoardSpecs, courseSignupPath, eraPalette, finaleFill, finaleJump, gatesOf, leftPath, mapNotes, mapWords, nextNotes, practiceBoard, pressedNear, reflectView, regroupComponents, slateShareOf, stopComponent, stopPathSteps, stopsLeft, answerCutOff,
  teamExerciseNote, TEAM_EXERCISE_WORDS,
} from '../../../api/common/learn/course-play.mjs'
import libraryApi from '../../../api/client/library'
import { forkErrorText } from '../library/gallery/galleryCopy.mjs'
import { MOMENT_READ_SECONDS } from '../../../api/common/learn/course-model.mjs'
import { mountPresentation } from '../presentations/liveDeckStack.mjs'
import { rectOfNote } from '../../common/viewCull.mjs'
import { layOnPhone, playsPhone, restation } from '../../../api/common/learn/course-phone-play.mjs'
import { nextCourseWords, recallTour } from '../../../api/common/learn/recall.mjs'
import { delightFor, finaleDelightEvent, recallDelight } from '../../../api/common/delight.mjs'
import { isAssessment, teachingStep } from '../../../api/common/learn/assessment.mjs'
import { askRoom, checkAsk, courseSignInPath, keysRoomAfter, keysRoomAt, roomOverStop } from '../../../api/common/learn/course-start.mjs'
import { QUICK_WORDS, fullCoursePath, quickTour } from '../../../api/common/learn/course-quick.mjs'
import { courseBarLines, guestLineShown, quickOfferShown } from '../../../api/common/learn/course-bar-lines.mjs'
import { quickResume } from '../../../api/common/learn/course-quick-resume.mjs'
import { FINISH_WORDS, badgeShare, coursePageUrl, groupedCount, groupedPlace, shareResult, shareText } from '../../../api/common/learn/course-finish.mjs'
import { MADE_WITH_ROOM, QUICK_MINUTES, madeWithOnPhone, madeWithPhoneTop, openingFirst, posterFacts } from '../../../api/common/learn/course-opening.mjs'
import CourseBar from './CourseBar'
import CoursePoster from './CoursePoster'
import GuestStartAsk, { usePhoneWindow } from './GuestStartAsk'
import { CheckCard, EndCard, LookAgain } from './CourseCards'
import CheckBar, { HIDDEN } from './CheckBar'
import { underStrip } from './learnChromeClear.mjs'
import { answerLayout, answerStage, fitStations } from '../../../api/common/learn/answer-view.mjs'
import { CARD_WORDS, PRACTICE_CARD, askedBoard, checkCard, endCard, firstOrder, untilRead } from '../../../api/common/learn/course-cards.mjs'
import { missingWords, unansweredStop, wayOf } from '../../../api/common/learn/answer-way.mjs'
import { answerBoards } from './answerBoards.mjs'
import reportLibraryDemand from '../library/libraryDemand'
import AddToLinkedIn from './AddToLinkedIn'
import BoardKeys from './BoardKeys'
import { answerNotes, promptOf, QUESTION_PX, wordsOnScreen } from './keysRoom.mjs'
import useCourseBar from './useCourseBar'
import useComponentTaking from './useComponentTaking'
import MadeWithSlatebox, { useMadeWithEnabled } from '../MadeWithSlatebox'
import { markPageDrawn } from '../../../api/client/page-drawn.mjs'
import { browserPause } from '../../../api/client/boot-slices.mjs'
import { courseShellUp, joinCourseSlate, readCourseSlatePieces, takeCourseSlateRead } from '../../../api/client/course-shell.mjs'

// The delight kit loads the first time something celebrates, never with the page.
const cheer = (event) => import('../../delight').then(({ playDelight }) => playDelight(delightFor('course', event), { reason: event })).catch(() => {})

/**
 * Gives the page the main thread back for a moment (a task of its own: boot-slices.mjs browserPause). The course's
 * first stop is drawn in tasks of a few dozen ms, never one of half a second (course TBT pass, 2026-12-14).
 */
function givePageBack(win = typeof window === 'undefined' ? null : window) {
  const pause = win ? browserPause(win) : null
  return pause ? pause() : Promise.resolve()
}

/** A course slate's JSON and its boards (presentations.stepSlate: a course slate carries its smart components). */
async function readCourseSlate(shareId) {
  // the read /play started ahead for this slate (course-shell.mjs), else (or if it failed) a read now, in pieces
  const ahead = takeCourseSlateRead(shareId)
  const early = ahead ? await ahead.catch(() => null) : null
  const answers = early?.[0]?.slateJSON ? early : await readCourseSlatePieces((input) => Meteor.callAsync('presentations.stepSlate', input), shareId)
  // each piece's text parsed in a task of its own, not the one the live link's message arrived in (course TBT pass)
  const { json, boards } = await joinCourseSlate(answers, givePageBack)
  return { json, boards: courseBoardSpecs(boards) }
}

/** The room the docked check strip takes under the course bar (px), until it has been measured. */
const STRIP_ROOM = 72
/**
 * A note centered over the stage with the whole stage's width to wrap in (12 each side). left 50% with translateX(-50%)
 * gave it only the right half to grow into: at 390 the guest claim note read one word per line and its button spilled
 * over the badge card (POST-TEST course-checks 2026-12-05).
 */
const CENTERED_NOTE = Object.freeze({ left: 12, right: 12, mx: 'auto', width: 'fit-content' })
// the Made with Slatebox chip under the bar, 28px and the 12 above it: a stop framed below it stands 12px clear of it
const CHIP_ROOM = 40
// on a phone it ends where the stop would begin (madeWithPhoneTop), so the stop begins this much lower: two cards never touch
const CHIP_GAP = 8
/** The docked strip stands this far up into the course bar's own bottom (it is placed at the bar's height less it). */
const STRIP_TUCK = 22
// what stands over the slate at a passed check and on the finale once its card is put aside: one button, a finger's size
const PILL_ROOM = 56
// where a person's badges are kept (Profile)
const BADGES_PATH = '/profile?tab=badges'
// a badge check just graded is seen on its board (the strip's score, the glow) before its card comes
const CARD_AFTER = 1200
// of the window's height, what the stop keeps under the bar however tall the keyboard's row is (its foot's Back and Next too)
const KEEPS_FOR_STOP = 200

/** The learner's own words in a reflection's card, so a returning learner sees what they wrote. */
const writtenOf = (spec, saved) => {
  const rule = writeRule(spec?.model)
  return rule?.card && typeof saved?.text === 'string' && saved.text ? { [rule.card]: saved.text } : null
}

/** What a learner answered before, as answer-view.mjs answerStage draws it (their placements, the marks they were given). */
const savedStage = (saved) => ({ placements: saved?.placements || [], perQuestion: saved?.perQuestion || null, hold: !saved?.release })

/** How often the stop on screen tells the server it is still open (learn.courseStep event stay). */
export const STAY_EVERY_MS = 10_000

/** Whether what is kept of a badge check's board is a graded attempt's (a group counts once every board of it is in). */
const gradedWhole = (mine) => (mine?.group ? mine.group.complete === true : mine?.score !== undefined)

export default function CourseSlatePlayer({ state, asked = null, recall = null, quick = false, onClose, onLater = null, onEarned, onPlace, account = 'member', choseGuest = true, onGuest = null }) {
  const itemId = state.item.id
  // a quick recall plays the course's own check stops again, on its own slate (recall.mjs recallTour)
  const recallStops = useMemo(() => (recall ? recallTour(state.slates.tour, recall) : null), [state.slates.tour, recall])
  const recalling = Boolean(recallStops)
  // the quick run plays a marked subset of the same tour, ending on its finale (course-quick.mjs quickTour)
  // every badge check question holds Next until it is answered (course-play.mjs heldQuestions), in the quick run too
  const held = useMemo(() => heldQuestions(state.slates.tour), [state.slates.tour])
  const quickStops = useMemo(() => (quick && !recallStops ? quickTour(held, state.script) : null), [quick, recallStops, held, state.script])
  const quickRun = Boolean(quickStops)
  // the course (and the quick run) opens on its warm-up board, a quick run with none borrowing the course's own
  // (course-opening.mjs openingFirst); a recall plays its checks as they are
  const tour = useMemo(() => recallStops || openingFirst(quickStops || held, { from: quickStops ? held : null }), [recallStops, quickStops, held])
  const saved0 = recalling ? {} : (state.components || {})
  const [recallRound, setRecallRound] = useState(null)
  const script = state.script
  const rootKey = state.slates.rootKey || tour.steps[0]?.slate || null
  const hostRef = useRef(null)
  const presenter = useRef(null)
  // the boards drawn as answers to choose: their style, their names and their presses (answerBoards.mjs)
  const answers = useRef(null)
  const [mounted, setMounted] = useState(null)
  // the course's first stop came in the page's HTML (server/first-load/course-shell.mjs) and is still up
  const shellUp = courseShellUp()
  const [failed, setFailed] = useState(false)
  const [barHeight, setBarHeight] = useState(0)
  const phoneWindow = usePhoneWindow()
  const barHeightRef = useRef(0)
  barHeightRef.current = barHeight
  const [components, setComponents] = useState(() => saved0)
  // the learner's answers as they are now (an era slate read later draws these, never the answers the page opened with)
  const componentsRef = useRef(components)
  componentsRef.current = components
  const [progress, setProgress] = useState(state.progress)
  const progressRef = useRef(progress)
  progressRef.current = progress
  // the badge checks' attempt windows as the server says them (learn.course assessments, then each answer's), by path step
  const [assessments, setAssessments] = useState(() => (recalling ? {} : state.assessments || {}))
  const assessmentsRef = useRef(assessments)
  assessmentsRef.current = assessments
  // the badge checks' cards (learn.checkCard), by path step, as the server last said them; what each attempt asks other
  // than the slate does, by component; the attempt started here, by path step; the checks put off for later
  const [cards, setCards] = useState({})
  // the checks whose boards still show an earlier attempt's question, by path step: the attempt it was not brought up for
  const [oldAt, setOldAt] = useState({})
  const loadCardRef = useRef(null)
  const askedNow = useRef(new Map())
  const [began, setBegan] = useState({})
  const putOff = useRef(new Set())
  // a check just graded: its card waits a moment; a passed check's card, opened; the stop looked at again
  const [grading, setGrading] = useState(false)
  const gradingTimer = useRef(null)
  const [openCard, setOpenCard] = useState(null)
  const [looking, setLooking] = useState(null)
  const [practicing, setPracticing] = useState(false)
  const [lookRoom, setLookRoom] = useState(0)
  const [cardSaid, setCardSaid] = useState('')
  // the end card: up once the server has the finale (so it never says "not yet" of a step it is about to count), put
  // aside for the slate's own finale (the rating, the next course)
  const [end, setEnd] = useState({ ready: false, aside: false, unsaved: false })
  // Review: the stop the learner flew back from (a practice hint's Review), to bring them back to the question
  const [reviewFrom, setReviewFrom] = useState(null)
  // the finale's "Claim your badge" note acts (claimAction): the certificate opens, or the learner hears what is left
  const claims = useRef(new Set())
  // the map's cards: each note of a card, by note id, with the stop it goes to (course-play.mjs mapNotes)
  const maps = useRef(new Map())
  // the finale's "Next course" slots (note id -> its finale stop), and whether the finale has celebrated yet
  const nexts = useRef(new Map())
  // the layout's note ids (course-layout.mjs noteId), loaded with the engine: the finale's card is filled for the learner
  const noteIdOf = useRef(null)
  const celebrated = useRef(false)
  const [justSaid, setClaimSaid] = useState(null)
  // the quick run's share: '' until pressed, then 'shared' (the system sheet) or 'copied' (the link)
  const [shareSaid, setShareSaid] = useState('')
  // a group exercise stop: copying the course into a project of the learner's own, where the team runs it
  const [teamCopy, setTeamCopy] = useState({ busy: false, failure: null })
  // the docked check strip's height: the camera frames a graded stop below it
  const stripRef = useRef(STRIP_ROOM)
  // the room of what stands over the slate besides: the line at a stop looked at again, or the one button (PILL_ROOM)
  const overRoomRef = useRef(0)
  // the room the Made with Slatebox chip takes under the bar at the end of a course on a narrow screen
  const chipRoomRef = useRef(0)
  // the guest's ask at the first badge check: its card's bottom edge (GuestStartAsk onBottom), and the room it takes
  // over that stop ({ stepId, room }, course-start.mjs askRoom): the camera frames the stop below the card
  const [askBottom, setAskBottom] = useState(0)
  const askRoomRef = useRef(null)
  // the room the keyboard's answer row took over a stop ({ stepId, room }, course-start.mjs keysRoomAt), and whether it is open now
  const keysRoomRef = useRef(null)
  const [keysOpen, setKeysOpen] = useState(false)
  // the stop whose question is drawn too small to read under that row, so the row says it (a low window)
  const [askedInRow, setAskedInRow] = useState(null)
  const [rowRoom, setRowRoom] = useState(0)
  const [stripHeight, setStripHeight] = useState(0)
  const [gates, setGates] = useState(() => gatesOf(tour, saved0))
  const gatesRef = useRef(gates)
  gatesRef.current = gates
  // A gate the server answered: kept where isMet reads it before the presenter is told, since setGate asks isMet at once
  // (before React renders the new state); else Next stayed locked after an answer until something else redrew it.
  const putGate = useCallback((id, gate) => {
    gatesRef.current = { ...gatesRef.current, [id]: gate }
    setGates((had) => ({ ...had, [id]: gate }))
    presenter.current?.setGate?.(id, gate)
  }, [])
  // which reflections hold the learner's saved words (componentId -> true): their card's column says so (reflectView)
  const reflected = useRef(new Map(Object.entries(saved0).filter(([, mine]) => typeof mine?.text === 'string' && mine.text).map(([id]) => [id, true])))
  const showReflect = useCallback((id, saved) => {
    reflected.current.set(id, saved)
    const b = specs.current.get(id)
    if (!b?.model || !writeRule(b.model)) return
    try { presenter.current?.board?.(id)?.update(reflectView(b.model, saved)) } catch { /* the plain board stays */ }
  }, [])
  // every board of every course slate read so far, by componentId (the slate's JSON names its own: boardsOf)
  const specs = useRef(new Map())
  // How many slates' boards have come in: bumped as loadSlate puts them in `specs`, so the render that first finds the
  // stop's board (useComponentTaking's source) is an update React commits. Read from the ref alone, a render React was
  // already doing for a state set to the value it had (the bar's measure) found the board, and React kept that render's
  // hook state but threw its effects away (a render with no change of its own is bailed out): useComponentTaking's
  // start never ran for the stop, so a learner's saved answer was never drawn (the marker came back empty after a
  // reload: r34/r35 TEST leave-save walks, 3 in 160; locally, every time the course slate was read before the
  // enrollment came back).
  const [, setSpecsRead] = useState(0)
  const boardsOf = useRef(new WeakMap())
  // the board kits loaded so far (slateboxjs/boards kitFor), for the axis and nested boards of the slates read
  const kitFor = useRef(null)

  const heard = useCallback((out) => {
    if (out?.progress) setProgress(out.progress)
    // (a card on screen says it: the end card, or the check just passed; the note at the foot is for anywhere else)
    if (out?.progress?.credential?.issuedNow && !cardSays.current) onEarned?.(out.progress.credential)
  }, [onEarned])
  const cardSays = useRef(false)
  // a recall leaves the course's place as it was: nothing is saved. The quick run saves as the course does, its finale
  // included (2026-12-13): a learner who finished the run is then told the full course's stops to the finish, and
  // Continue where you left off opens the first stop the badge needs (course-quick-resume.mjs quickResume, finishLeft),
  // never the full course's last stop or the quick run's finale again.
  // the run is said with each move: the server counts the quick run's finale (course-quick-finale) and marks a quick
  // starter's enrollment full once they play on in the full course (enrollments.mjs runFields)
  const run = quickRun ? 'quick' : 'full'
  const saveAll = useMemo(() => (recalling ? null : courseSaver({
    call: async (input) => { const out = await learnApi.player.step({ ...input, run }); heard(out); return out },
    itemId, tour, stepIds: script.steps.map((s) => s.id),
    // the script step a stop stands for is read in the course's own order (the warm-up plays first here, not there)
    order: state.slates.tour,
    // camera journeys: the beat the camera rests on at that stop (a stop of one beat saves none: its rest is the stop)
    beatOf: (index) => {
      const ctl = presenter.current
      const bar = courseRef.current?.beatNow?.()
      if (!ctl || ctl.index?.() !== index || !bar || bar.beats < 2) return null
      return bar.id || null
    },
  })), [itemId, tour, script, heard, recalling, state.slates.tour, run])
  const save = saveAll

  // the path step each stop stands for; a check put off for later holds nobody (it stays on "What is left")
  const pathOf = useMemo(() => stopPathSteps(tour, script), [tour, script])
  const isMet = useCallback((stop) => {
    const id = stop?.gate?.component
    if (!id || stop.gate.soft === true) return true
    if (putOff.current.has(pathOf.get(String(stop.id)))) return true
    const g = gatesRef.current[id] || {}
    return stop.gate.need === 'passed' ? Boolean(g.passed) : Boolean(g.answered || g.passed)
  }, [pathOf])
  const start = useMemo(() => {
    if (recalling) return { at: tour.steps[0]?.id || null, seen: [] }
    const at = askedStart(tour, asked)
    const e = state.enrollment
    if (quickRun && !at) {
      // the quick run picks up where its learner was only when that is one of its own stops (never its finale)
      const own = tour.steps.find((s) => s.id === e.at && !s.quickFinale)
      return own ? { at: own.id, atStep: e.atStep, seen: e.seen || [], cam: e.cam, beat: e.beat || null } : { at: tour.steps[0]?.id || null, seen: e.seen || [] }
    }
    if (at) return { at, seen: e.seen || [] }
    // a place the quick run left (Continue where you left off, no ?step): the first stop the badge still needs, as the
    // quick run's own Continue the full course opens (quickResume = finaleJump's stop), never the run's last check again
    const after = quickResume(state.slates.tour, script, e, state.progress)
    if (after) return { at: after, seen: e.seen || [] }
    return { at: e.at, atStep: e.atStep, seen: e.seen || [], cam: e.cam, beat: e.beat || null }
  }, [tour, asked, state.enrollment, recalling, quickRun, state.slates.tour, script, state.progress])
  // what the badge still needs, as the server's progress says: the bar draws those stops unfinished, and the finale
  // counts the same steps (stopsLeft and leftWords both read stepsLeft), so the two always agree
  const left = useMemo(() => (recalling ? null : stopsLeft({ tour, script, progress, path: state.course?.path })), [recalling, tour, script, progress, state.course])
  const course = useCourseBar({
    tour, eras: script.eras, title: recalling ? `Quick recall · ${state.item.title}` : quickRun ? `${QUICK_WORDS.title} · ${state.item.title}` : state.item.title, start, isMet, progress: recalling ? null : progress,
    left, onSave: save, onClose,
    // the bar's "Stop 1 of 47 · about 50 min": the course's minutes, the quick run's ten, none for a recall
    minutes: recalling ? null : quickRun ? QUICK_MINUTES : state.course?.minutes ?? null,
    // the quick run counts a badge check as one stop, as its promise does ("Stop 6 of 10 · question 2 of 3")
    grouped: quickRun,
  })
  const courseRef = useRef(course)
  courseRef.current = course

  // The stop on screen stays open on the server (STAY_EVERY_MS heartbeat, only while the page is visible): its time
  // counts on the server's clock (a lesson is read after 20 seconds in all on its stops), even before the next move.
  useEffect(() => {
    if (!save) return undefined
    const ping = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      Promise.resolve(save(courseRef.current.index, { stay: true })).catch(() => {})
    }
    const timer = setInterval(ping, STAY_EVERY_MS)
    return () => clearInterval(timer)
  }, [save])
  // A stop that settles is told to the server once more just after MOMENT_READ_SECONDS: a learner who stays to read
  // has their lesson counted (and the bar says so) then, not at the next heartbeat; one who moves on sooner is timed by
  // the move itself.
  const readTimer = useRef(null)
  const readSoon = useRef(() => {})
  readSoon.current = () => {
    if (readTimer.current) clearTimeout(readTimer.current)
    if (!save) return
    readTimer.current = setTimeout(() => {
      readTimer.current = null
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return
      Promise.resolve(save(courseRef.current.index, { stay: true })).catch(() => {})
    }, MOMENT_READ_SECONDS * 1000 + 250)
  }
  useEffect(() => () => { if (readTimer.current) clearTimeout(readTimer.current) }, [])

  // the stop's smart component, answered as one learner
  const componentId = stopComponent(tour, course.index)
  const spec = componentId ? specs.current.get(componentId) || null : null
  const stop = tour.steps[course.index]
  // A learner who explored (zoomed or panned in) while answering, so the stop's question or reveal is cut off on screen:
  // the path resumes at this stop's own framing (course-play.mjs answerCutOff). One who kept everything in view stays, and
  // so does one who has gone on to another stop. Asked once no finger is down (settle): the next card may be in hand.
  const frameAnswer = (id) => presenter.current?.settle?.(() => {
    const b = specs.current.get(id)
    const host = hostRef.current
    if (id !== componentRef.current || !b || !host) return false
    // A note the view cull set aside (outside the stop's pinned box) is laid out for its measure: display:none would
    // read as nothing, never as cut off (viewCull.mjs rectOfNote).
    const rects = answerNotes(b)
      .map((note) => rectOfNote(host.querySelector(`g[data-node-id="${String(note).replace(/["\\]/g, '')}"]`)))
      .filter(Boolean)
    return answerCutOff(rects, host.getBoundingClientRect())
  }, { back: true })
  // a badge check's board (assessment.mjs): its attempt window; any other graded board gets hints and Review
  const badgeCheck = Boolean(spec && isAssessment(spec) && !recalling)
  const teaching = useMemo(() => {
    if (!spec || badgeCheck) return null
    const found = teachingStep(script.steps, spec.stepId)
    return found && tour.steps.some((s) => s.id === found.stepId) ? { stopId: found.stepId, title: found.title } : null
  }, [spec, badgeCheck, script, tour])
  const taking = useComponentTaking({
    source: spec ? {
      kind: 'course', itemId, componentId, stopId: stop?.id, board: spec.model, saved: components[componentId] || null,
      // its place in a check group (the strip names it as its card does) and whether it is practice (checked, not graded)
      group: spec.group ?? null, practice: practiceBoard(spec), form: spec.form ?? null,
      // practice: the author's hint (the script step's) and the stop that taught it; a badge check: its attempts
      hint: script.steps.find((s) => s.id === spec.stepId)?.hint ?? null, teaching, onReview: (to) => review(to),
      ...(badgeCheck && { assessment: assessments[spec.pathStepId] || {}, checkStepId: spec.checkStepId || null, onNextAttempt: () => fromTheButton() }),
      // a recall's answers are graded against the course's keys and kept on the recall, never as the course's answers
      ...(recalling && { recall: recall.day, respond: (input) => learnApi.player.recallAnswer({ itemId, day: recall.day, componentId: input.componentId, answer: input.answer }) }),
    } : null,
    enabled: Boolean(spec),
    engine: () => presenter.current?.slate || null,
    passMark: state.course?.passMark ?? null,
    onAnswered: (result, sent) => {
      if (!result?.componentId) return
      const id = result.componentId
      // the answer is seen whole: zoomed or panned in while answering, the camera comes back to the stop's framing
      setTimeout(() => frameAnswer(id), 0)
      // what was sent is kept with the result: a round 2 answer (its response) or chips, so coming back to the stop
      // draws the board as the learner left it
      const answer = sent && typeof sent === 'object' ? (typeof sent.t === 'string' ? { response: sent } : Array.isArray(sent.placements) ? { placements: sent.placements } : {}) : {}
      setComponents((had) => ({ ...had, [id]: { ...(had[id] || {}), ...answer, form: specs.current.get(id)?.form || null, correct: result.correct ?? null, ...(result.score !== undefined && { score: result.score, max: result.max, perQuestion: result.perQuestion }), ...(result.release && { release: result.release }), ...(result.group && { group: result.group }) } }))
      // a check group graded whole: every board of it says what the group says now (a board answered again, or one
      // answered before the group was done, never keeps "Not passed yet" after the group passed)
      if (result.group?.complete) setComponents((had) => regroupComponents(had, tour, result.group))
      const need = tour.steps.find((s) => s.gate?.component === id)?.gate?.need || 'answered'
      const gate = componentGate({ correct: result.correct ?? null }, need)
      putGate(id, gate)
      // a check group graded whole (its last board answered, in any order): the gate on the group's last stop follows
      // the group's pass, whichever of its boards finished it
      if (result.group?.complete) {
        const last = tour.steps.find((s) => s.gate?.group && s.gate.group === result.group.checkStepId && s.gate.component)
        const lastId = last?.gate?.component
        if (lastId && lastId !== id) {
          const grouped = componentGate({ correct: result.group.passed === true }, last.gate.need)
          putGate(lastId, grouped)
        }
      }
      // a check group passed just now: every board of it is given its truth (held back until the pass, so it could not
      // stand in for the key), drawn on each board for this learner alone; the server keeps it on their own rows
      if (result.group?.complete && result.group.passed && !recalling) {
        learnApi.player.course({ itemId }).then((fresh) => {
          for (const [cid, mine] of Object.entries(fresh?.components || {})) {
            const b = specs.current.get(cid)
            if (!b || !mine?.release || mine.group?.checkStepId !== result.group.checkStepId) continue
            // the reasons too, for every question of the check
            if (!isRound2(b.model) || !mine.release.truth) {
              setComponents((had) => ({ ...had, [cid]: { ...(had[cid] || {}), release: mine.release } }))
              continue
            }
            b.release = mine.release
            setComponents((had) => ({ ...had, [cid]: { ...(had[cid] || {}), release: mine.release } }))
            if (cid === componentRef.current) continue
            const board = presenter.current?.board?.(cid)
            try {
              if (b.model.kind === 'axis') board?.setRelease?.({ truth: mine.release.truth })
              else { const shown = round2Shown(b.model, { response: mine.response, release: mine.release }); if (shown) board?.update(shown) }
            } catch { /* the plain board stays */ }
          }
        }).catch(() => { /* each board shows its truth when the course opens again */ })
      }
      // a badge check's window after this answer: attempts used and left, or when the next attempt opens
      if (result.assessment?.pathStepId) setAssessments((had) => ({ ...had, [result.assessment.pathStepId]: result.assessment }))
      // graded whole: its card after a moment, the stops to look at again or every answer and why
      const graded = result.assessment?.pathStepId && !recalling && gradedWhole({ group: result.group, score: result.score }) && (result.assessment.attempt ?? 0) !== (assessmentsRef.current[result.assessment.pathStepId]?.attempt ?? 1)
      if (graded) {
        setGrading(true)
        clearTimeout(gradingTimer.current)
        gradingTimer.current = setTimeout(() => setGrading(false), CARD_AFTER)
        if (result.assessment.passed) setOpenCard(result.assessment.pathStepId)
      }
      cardSays.current = Boolean(graded && result.assessment.passed)
      heard(result)
      cardSays.current = false
      if (result.round) setRecallRound(result.round)
      if (result.kind === 'rating') cheer('rate')
    },
    // the server asks for something else first (another window went on with this check): its card says what
    onRefused: (error) => {
      if (!['review_first', 'other_question'].includes(error?.error) || !badgeCheck) return
      setBegan((had) => ({ ...had, [spec.pathStepId]: null }))
      loadCardRef.current(spec.pathStepId)
    },
    onRelease: (release, changes) => {
      presenter.current?.fill?.(changes)
      // a round 2 board's truth, drawn for this learner alone: an axis board through its release (true spots, drift
      // lines); a ranking, a tree and a flow hold it in their view (useComponentTaking view)
      const id = componentRef.current
      const b = id ? specs.current.get(id) : null
      if (b && release?.truth) {
        b.release = release
        if (b.model?.kind === 'axis') { try { presenter.current?.board?.(id)?.setRelease?.({ truth: release.truth }) } catch { /* the plain board stays */ } }
      } else if (b && !release && isRound2(b.model)) {
        // Try again: the last answer's truth comes off the board until the new answer is graded
        b.release = null
        setComponents((had) => (had[id]?.release ? { ...had, [id]: { ...had[id], release: null } } : had))
        if (b.model?.kind === 'axis') { try { presenter.current?.board?.(id)?.setRelease?.(null) } catch { /* the plain board stays */ } }
      }
    },
    // a paired spectrum: the learner's own earlier answer, so the board draws how far they moved
    onEarlier: (values) => {
      const id = componentRef.current
      const b = id ? specs.current.get(id) : null
      if (b) b.earlier = values
      try { presenter.current?.board?.(id)?.setEarlier?.(values) } catch { /* the plain board stays */ }
    },
  })
  const takingRef = useRef(taking)
  takingRef.current = taking
  const componentRef = useRef(componentId)
  componentRef.current = componentId

  // A learner's move on the stop's board: their chip or their words, theirs alone (never the board's).
  const onAnswer = useCallback(async (id, model, change) => {
    answers.current?.moved()
    const check = takingRef.current?.check
    if (id !== componentRef.current || !check) return false
    const answer = answerOfChange(model, change)
    if (!answer) return false
    if (answer.write !== undefined) {
      if (!check.onWrite) return false
      // changed words are the prompt again until they are saved
      showReflect(id, false)
      const kept = (await check.onWrite(answer.write)) === true
      showReflect(id, kept ? Boolean(String(answer.write).trim()) : false)
      return kept
    }
    return check.onMove(model, answer.move) === true
  }, [])

  // The course mounts once: its root slate (or, resuming inside an era slate, that slate) in learn mode, the saved
  // gates and released reveals put back, then a cut straight to where the learner left off.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    let alive = true
    let live = null
    setFailed(false)
    // a phone plays each station in the phone column the compiler laid out (course-phone-play.mjs): the same notes and
    // boards, moved and drawn narrow, each stop framed there. Decided once, as the course mounts; the tour is a copy.
    // (a copy on every screen: a station is drawn as tall as its board is now, answer-view.mjs fitStations)
    const phone = playsPhone(host.clientWidth || (typeof window !== 'undefined' ? window.innerWidth : 0))
    const deck = { ...tour, phone, steps: tour.steps.map((step) => ({ ...step })) }
    const dressed = answerBoards(host, {
      current: () => componentRef.current,
      onPress: (laneId) => { if (presenter.current?.takes?.(componentRef.current)) takingRef.current?.check?.onPress?.(laneId) },
    })
    answers.current = dressed
    const loadSlate = async (key) => {
      const shareId = slateShareOf(state.slates, key)
      if (!shareId) throw new Error(`The course has no slate ${key}.`)
      const read = await readCourseSlate(shareId)
      let { json, boards } = read
      // a badge check's boards as this attempt asks them, where that is known already
      boards = boards.map((b) => asAsked(b))
      // every weight of the slate's faces asked for at once (the presenter waits on them in two rounds otherwise)
      warmSlateFaces(json)
      if (phone) {
        // (phoneStep: the phone box, marked phone so a desktop `narrow` never wins, its rest beats resting there too)
        ;({ json, boards } = layOnPhone({ json, boards }, deck.steps))
      }
      if (boards.some((b) => b.asks)) {
        const { askedSize } = await COURSE_CHUNKS.layout()
        for (const node of json.nodes || []) { const own = boards.find((b) => b.asks && promptOf(b.id) === node?.options?.id); if (own) Object.assign(node.options, askedWords(own, node.options, askedSize)) }
      }
      // (an answer to another question, asked at a later attempt, waits for that question: loadCard)
      const saved = Object.fromEntries(boards.map((b) => [b.id, answerOfBoard(b, componentsRef.current[b.id])]))
      const own = boards.map((b) => {
        const written = writtenOf(b, saved[b.id])
        // a check is shown one question at a time everywhere on the slate (its plate is sized for one), not only at its stop
        let shown = null
        if (b.model?.quiz?.questions?.length) {
          try { shown = answerStage(b.model, savedStage(saved[b.id])) } catch { shown = null }
        }
        // a reflection already written shows its saved state from the start
        const said = written && writeRule(b.model) ? reflectView(b.model, true) : null
        // a round 2 board answered before: drawn as the learner left it, its truth handed in once graded (an axis
        // board's as its release), and a paired spectrum's own earlier answer
        const r2 = round2Shown(b.model, saved[b.id])
        const release = isRound2(b.model) && saved[b.id]?.release?.truth ? saved[b.id].release : null
        const earlier = earlierOnBoard(b.model, saved[b.id]?.paired)
        const drawn = r2 || said || shown
        const layout = drawn ? answerLayout(b, drawn) : b.layout
        return { ...b, ...(written && { written }), ...(drawn && { shown: drawn }), ...(release && { release }), ...(earlier && { earlier }), ...(layout && { layout, kept: b.layout || null }) }
      })
      for (const b of own) if (b.shown) dressed.dress(b, b.shown)
      // (a board with rules has no height before they are loaded: a slate read first left every station unmeasured until
      // its stop was already framed. The mount below waits for the same chunk.)
      if (own.some((b) => b.shown)) await COURSE_CHUNKS.behaviour()
      json = fitStations(json, own, deck.steps, { phone })
      // the kits its boards draw with (a timeline's axis, a tree's nest), before any is attached
      kitFor.current = await kitsFor(own, kitFor.current)
      for (const b of own) specs.current.set(b.id, b)
      setSpecsRead((n) => n + 1)
      boardsOf.current.set(json, own)
      return json
    }
    ;(async () => {
      // The first stop's slate is read while the player's chunks load (not after them), and a course with boards has
      // its board kits fetched alongside (kitsFor then finds them loaded): the wait is the slowest of these, not their sum.
      const first = tour.steps[courseRef.current.index]?.slate || rootKey
      warmCourseKits(tour)
      const [model, , layout, slateJSON] = await Promise.all([
        COURSE_CHUNKS.model(), COURSE_CHUNKS.behaviour(), COURSE_CHUNKS.layout(),
        loadSlate(first),
      ])
      claims.current = claimNotes(tour, layout.noteId)
      noteIdOf.current = layout.noteId
      maps.current = mapNotes(tour)
      nexts.current = state.next?.slug ? nextNotes(tour, layout.noteId) : new Map()
      if (!alive) return
      // the presenter starts in a task of its own (the slate's read and the boards' specs came in the one before)
      await givePageBack()
      if (!alive) return
      const ctl = await mountPresentation({
        host, Slatebox, slateJSON, deck, slateKey: first, loadSlate, start: courseRef.current.index, mode: 'learn', name: state.item.title,
        onStep: (event) => {
          courseRef.current.onStep(event)
          // the first stop has landed: the server's own first stop (course-shell.mjs) gives way to it (page-drawn.mjs)
          if (!event.flying) markPageDrawn()
          // the address names the stop as the move to it starts, never one press behind (r7 TEST walk 2026-12-14: a flight
          // still in the air left ?step= on the stop before), so a reload or a shared link lands on the stop on screen
          if (!recalling) onPlace?.(event.step)
          if (!event.flying) { markClaims(); landed(event.step); readSoon.current() }
          setClaimSaid(null)
        },
        learn: {
          boards: (json) => boardsOf.current.get(json) || [],
          attach: model.attachWorkshop,
          // by the board's own kind (model.kind): the presenter asks only for the kinds that draw with a kit
          kitFor: (kind) => (kitFor.current ? kitFor.current(kind) : null),
          // a board answered from the keyboard row (above the stop): its own notes leave the tab order
          keyAnswered: (board) => keyAnswerable(board?.model),
          onAnswer: (id, next, change) => onAnswer(id, next, change),
          // Next follows the learner's answers as the server has them (gatesOf, setGate), never a chip let go on the board
          // alone: a range estimate or a timeline of several moments waits for Submit, as every graded question does
          isMet: (step) => isMet(step),
          onExplore: ({ view }) => courseRef.current.explore(view),
          // the last view of the last stop: Next is Done there, and closes the course as the bar's own close does
          onEnd: () => courseRef.current.close(),
          paletteOf: (step) => eraPalette(script, step),
          // the button at the lower right while the camera flies to a question: what the question will ask
          heldFor: (step) => {
            const b = specs.current.get(step?.gate?.component)
            if (!b?.model) return null
            const words = missingWords(b.model, courseAttempt(b.id, b.model, componentsRef.current[b.id] || null))
            return { state: 'held', words, name: `Next, not ready: ${words.charAt(0).toLowerCase()}${words.slice(1)}` }
          },
          // the counter beside Back and Next counts as the bar's line does (the quick run: a badge check is one stop)
          place: (index) => stopPlace(tour.steps, index, quickRun),
          // a graded stop (a check, an era check) brings the docked strip: the stop is framed under it
          topFor: (step) => {
            // (a check group's questions before its last carry their board in step.boards, not a gate: graded all the
            // same, so the strip is up there too and the stop is framed under it; a station framed close at 0.95 had its
            // plate run under the strip)
            const id = step?.gate?.component || step?.boards?.[0]
            const board = id ? specs.current.get(id)?.model : null
            // the strip's own room under the bar (it is tucked STRIP_TUCK up into the bar), and a little more
            const stripRoom = (board ? isGraded(board) : step?.gate?.need === 'passed') ? stripRef.current - STRIP_TUCK + 8 : 0
            // the line at a stop looked at again, and the one button over a passed check or the finale
            const over = overRoomRef.current
            // at the end on a narrow screen the chip stands under the bar: the badge card is framed below it
            const chip = madeWithOnPhone({ stop: step, index: tour.steps.findIndex((s) => s.id === step?.id), count: tour.steps.length }) ? chipRoomRef.current : 0
            // the guest's ask stands under the bar and the strip at its stop: the stop is framed below the card; answered by
            // keyboard, below the row of answers, so the question can be read all the time
            return roomOverStop(step?.id, { strip: stripRoom + chip, quick: over, ask: askRoomRef.current, keys: keysRoomRef.current })
          },
        },
      })
      if (!alive) { ctl.destroy(); return }
      live = ctl
      presenter.current = ctl
      // the saved answers put back and the first cut in a task of their own (the presenter's last board came in the one before)
      await givePageBack()
      if (!alive) return
      for (const [id, gate] of Object.entries(gatesRef.current)) ctl.setGate?.(id, gate)
      // what the learner answered before: their chips on each board, and every reveal released to them
      const saved = saved0
      for (const [id, mine] of Object.entries(saved)) {
        const b = specs.current.get(id)
        if (answerOfBoard(b, mine) && Array.isArray(mine.placements) && b.model?.quiz) {
          try { dressed.show(ctl, b, answerStage(b.model, savedStage(mine))) } catch { /* the plain board stays */ }
        }
        const changes = revealChanges(mine?.release)
        if (changes.length) ctl.fill?.(changes)
      }
      ctl.setTop?.(barHeightRef.current)
      courseRef.current.attach(ctl)
      markClaims()
      setMounted(ctl)
    })().catch((error) => {
      console.error('The course could not be drawn:', error)
      if (alive) setFailed(true)
      // the reason shows, never the server's stop over it
      markPageDrawn()
    })
    return () => {
      alive = false
      dressed.destroy()
      if (answers.current === dressed) answers.current = null
      if (presenter.current === live) presenter.current = null
      live?.destroy()
    }
  }, [tour, rootKey])

  // Landing on the finale: the learner's next course drawn into its slot (a link, theirs alone), and the course done or
  // a certificate earned celebrated, once.
  const landed = useCallback((step) => {
    if (step?.kind !== 'finale' || recalling) return
    // the course's finale reached: library demand's complete (once per course in a tab)
    reportLibraryDemand('complete', state.item)
    // the card says how far the learner really is: done, or what is left (never "Course complete" before the badge)
    presenter.current?.fill?.(finaleFill({ stop: step, progress: progressRef.current, path: state.course?.path, script, title: state.item.title, noteId: noteIdOf.current }))
    const words = nextCourseWords(state.next)
    const slots = [...nexts.current].filter(([, stopId]) => stopId === step.id).map(([id]) => ({ id, text: words }))
    if (words && slots.length) { presenter.current?.fill?.(slots); markClaims() }
    // the quick run's end is celebrated too, on every screen (a medium burst: the full course keeps the big one;
    // feedback is fun, 2026-12-13: a finish always gets its confetti, reduced motion keeps it still)
    const event = finaleDelightEvent(progressRef.current) || (step.quickFinale ? 'pass' : null)
    if (event && !celebrated.current) { celebrated.current = true; cheer(event) }
  }, [recalling, state.next, state.course, script, state.item.title])
  // On the finale, the card follows the progress as it comes back (the move onto the finale times the last stop): it
  // says what the bar shows, never a count from before the last lesson was read
  useEffect(() => {
    if (stop?.kind !== 'finale' || recalling || !mounted) return
    presenter.current?.fill?.(finaleFill({ stop, progress, path: state.course?.path, script, title: state.item.title, noteId: noteIdOf.current }))
    markClaims()
  }, [progress, stop?.id, mounted])
  // the recall's last answer: how it went, and a pass celebrated
  useEffect(() => { if (recallRound?.done && recallDelight(recallRound)) cheer(recallDelight(recallRound)) }, [recallRound?.done])

  // The finale's "Claim your badge" note is a real control: a link for the keyboard and screen readers (Enter), and a
  // press (mouse or tap, not a pan) opens the certificate or says what is left. The presenter's tap zones leave a link.
  const markClaims = useCallback(() => {
    const host = hostRef.current
    if (!host) return
    for (const [id, entry] of maps.current) {
      for (const g of host.querySelectorAll(`g[data-node-id="${id}"]`)) {
        g.setAttribute('tabindex', entry.first ? '0' : '-1')
        if (g.getAttribute('role') === 'link') continue
        g.setAttribute('role', 'link')
        g.setAttribute('aria-label', mapWords(tour, entry.to).label)
        g.setAttribute('data-course-map', entry.to)
        g.style.cursor = 'pointer'
      }
    }
    for (const id of claims.current) {
      for (const g of host.querySelectorAll(`g[data-node-id="${id}"]`)) {
        // the engine's own focus order may have taken the note out of the tab order: it is a control, so it goes back in
        g.setAttribute('tabindex', '0')
        g.setAttribute('aria-label', claimLabel(progressRef.current))
        if (g.getAttribute('role') === 'link') continue
        g.setAttribute('role', 'link')
        g.setAttribute('data-course-claim', '')
        g.style.cursor = 'pointer'
      }
    }
    // the next course's slot, once drawn: a link to that course's page
    for (const id of nexts.current.keys()) {
      for (const g of host.querySelectorAll(`g[data-node-id="${id}"]`)) {
        g.setAttribute('tabindex', '0')
        if (g.getAttribute('role') === 'link') continue
        g.setAttribute('role', 'link')
        g.setAttribute('aria-label', nextCourseWords(state.next).replace(/ →$/, ''))
        g.setAttribute('data-course-next', '')
        g.style.cursor = 'pointer'
      }
    }
  }, [state.next])
  // "Run it with your team": the course copied into a project of the learner's own (as Copy this course does on the
  // course page), opened on its Course tab, where they share it and start the exercise from the course bar.
  const runWithTeam = useCallback(async () => {
    setTeamCopy({ busy: true, failure: null })
    try {
      const made = await libraryApi.fork({ itemId })
      window.location.assign(made?.projectId ? `/projects/${encodeURIComponent(made.projectId)}?tab=course` : '/projects')
    } catch (err) {
      setTeamCopy({ busy: false, failure: forkErrorText(err) })
    }
  }, [itemId])
  const goNext = useCallback(() => {
    if (state.next?.slug) window.location.assign(`/library/${encodeURIComponent(state.next.slug)}`)
  }, [state.next])
  // the slate's own claim note: the certificate, once earned; "Go to what is left" goes there; else the card says it
  const claim = useCallback(() => {
    const action = claimAction({ progress: progressRef.current })
    if (action) {
      window.open(action.open, '_blank', 'noopener')
      // the badge is theirs: Add to LinkedIn here too, with the fields to copy if LinkedIn's form opens empty
      if (action.linkedInUrl) setClaimSaid({ say: 'Your certificate opened in a new tab.', linkedInUrl: action.linkedInUrl, issuer: action.issuer })
      return
    }
    // at the end of the quick run what is left is in the full course, so it opens there, for a guest too
    const rest = leftPath({ quickRun, slug: state.item.slug, fullTour: state.slates.tour, progress: progressRef.current })
    if (rest) { window.location.assign(rest); return }
    const to = finaleJump(tour, progressRef.current)
    const i = to ? tour.steps.findIndex((s) => s.id === to) : -1
    if (i < 0 || !courseRef.current.back(i)) setEnd((had) => ({ ...had, aside: false }))
  }, [state.item.slug, state.slates.tour, tour, quickRun])
  // Review (a practice hint): the camera flies to the stop that taught the question, and "Back to the question" returns
  const review = useCallback((to) => {
    const i = tour.steps.findIndex((s) => s.id === to)
    const from = courseRef.current.index
    if (i < 0 || i === from) return
    if (courseRef.current.go(i)) setReviewFrom(from)
  }, [tour])
  const backFromReview = useCallback(() => {
    const to = reviewFrom
    setReviewFrom(null)
    // back, not go: the question may sit past a gate the bar holds (a resume, a reopened badge check), and the learner
    // was just there
    if (to !== null) courseRef.current.back(to)
  }, [reviewFrom])
  // back at the question by any way: nothing to return to
  useEffect(() => { if (reviewFrom !== null && course.index === reviewFrom) setReviewFrom(null) }, [course.index, reviewFrom])
  // A badge check failed with attempts left: the next attempt starts from nothing. Every board of its check group is
  // empty again (the server takes only this attempt's answers), its gates closed, and the camera goes to its first
  // question; an era check of one board opens a fresh attempt where it is.
  const nextAttempt = useCallback((group) => {
    const members = group ? [...specs.current.values()].filter((b) => b.checkStepId === group).map((b) => b.id) : [componentRef.current]
    setComponents((had) => {
      const next = { ...had }
      for (const id of members) delete next[id]
      return next
    })
    for (const id of members) {
      const need = tour.steps.find((s) => s.gate?.component === id)?.gate?.need || 'passed'
      putGate(id, componentGate(null, need))
      const b = specs.current.get(id)
      if (b?.model?.quiz) { try { answers.current?.show(presenter.current, b, answerStage(b.model, { placements: [] })) } catch { /* the plain board stays */ } }
    }
    takingRef.current?.again?.()
    const first = group ? tour.steps.findIndex((s) => s.id === group) : -1
    // back, not go: a check opened past an earlier one put off or not passed is still theirs to take
    if (first >= 0 && first !== courseRef.current.index) courseRef.current.back(first)
  }, [tour, putGate])

  // ---- a badge check's card ------------------------------------------------------------------------------------------
  const checkAt = badgeCheck ? spec.pathStepId || null : null
  const view = checkAt ? assessments[checkAt] || null : null
  const cardNow = checkAt && cards[checkAt]?.assessment?.attempt === view?.attempt && Boolean(cards[checkAt]?.assessment?.passed) === Boolean(view?.passed) ? cards[checkAt] : null
  /** A board as this attempt asks it (learn.checkCard boards), from the one its slate came with. */
  const asAsked = (b) => {
    const slateModel = b.slateModel || b.model
    // a first attempt: its choices in the learner's own order, never the author's
    const first = isAssessment(b) && !recalling ? firstOrder(slateModel, `${state.enrollment?.id || itemId}:${b.id}`) : null
    const now = askedNow.current.get(b.id) || (first && { order: first })
    if (!now && !b.slateModel) return b
    return Object.assign(b, { slateModel, model: restation(askedBoard(slateModel, now), b.stations), form: now?.form || null, asks: now?.form ? now.prompt || null : null })
  }
  /** The words of a board's question note and their size, for what it asks now: another question's in the first one's room. */
  const askedWords = (b, note, askedSize) => {
    const { text, fontSize, height } = b.slatePrompt ??= { text: note.text, fontSize: note.fontSize, height: note.height }
    return b.asks ? { text: b.asks, fontSize: askedSize(b.asks, { family: note.fontFamily, size: fontSize, weight: note.fontWeight }, note.width, height) } : { text, fontSize }
  }
  // the check on screen and whether the page was left, for what comes back later
  const checkAtRef = useRef(checkAt), leftRef = useRef(false)
  checkAtRef.current = checkAt
  useEffect(() => { leftRef.current = false; return () => { leftRef.current = true } }, [])
  const loadCard = useCallback(async (pathStepId) => {
    let card, askedSize, refused = false
    try { [card, { askedSize }] = await Promise.all([learnApi.player.checkCard({ itemId, pathStepId }), COURSE_CHUNKS.layout()]) } catch { return null }
    for (const b of specs.current.values()) if (b.pathStepId === pathStepId && isAssessment(b)) askedNow.current.delete(b.id)
    for (const one of card.boards || []) askedNow.current.set(one.componentId, one)
    for (const b of specs.current.values()) {
      if (b.pathStepId !== pathStepId || !isAssessment(b)) continue
      const was = b.model, asked = b.asks
      asAsked(b)
      if (was === b.model) continue
      // the learner's own answers of this attempt stay on it; a graded attempt's are gone with it
      const mine = componentsRef.current[b.id]
      const saved = mine && (card.assessment.passed || !gradedWhole(mine)) ? answerOfBoard(b, mine) : null
      // the truth of the question it asks now, never the last one's (a board refuses a truth that names other cards)
      if (isRound2(b.model)) b.release = saved?.release?.truth ? saved.release : null
      try {
        const board = presenter.current?.board?.(b.id)
        const answered = round2Shown(b.model, saved)
        if (b.model.quiz) answers.current?.show(presenter.current, b, answered || answerStage(b.model, saved ? savedStage(saved) : { placements: [] }))
        else {
          // (a board not drawn yet is drawn from what its spec holds)
          b.shown = answered
          const axis = b.model.kind === 'axis' && !board?.pending
          if (axis) board?.setRelease?.(null)
          board?.update(answered || b.model)
          if (axis && b.release) board?.setRelease?.({ truth: b.release.truth })
        }
      } catch (error) {
        // the last attempt's board still stands there, and what is put on it would be refused: said, never kept quiet
        console.warn('A check\'s board could not be brought up to date', error) // eslint-disable-line no-console
        refused = true
      }
      const prompt = promptOf(b.id), note = b.asks !== asked ? presenter.current?.slate?.nodes?.one?.(prompt) : null
      if (note) {
        const { text, fontSize } = askedWords(b, note.options, askedSize)
        if (note.options.fontSize !== fontSize) { note.options.fontSize = fontSize; note.applyTextStyle?.() }
        presenter.current.fill?.([{ id: prompt, text }])
      }
    }
    setCards((had) => ({ ...had, [pathStepId]: card }))
    setOldAt((had) => ({ ...had, [pathStepId]: refused ? card.assessment.attempt : null }))
    setSpecsRead((n) => n + 1)
    return card
  }, [itemId])
  loadCardRef.current = loadCard
  // the card of the check on screen, once an attempt was graded; and, as the course opens, of each check in the middle of
  // a later attempt: its boards may ask other questions than the slate shows
  useEffect(() => {
    if (!mounted || !checkAt || !view || !(view.attempt > 1 || view.passed) || cardNow) return
    // (not here in time: a later attempt's question is not the one on the slate. Said until it comes)
    untilRead(() => loadCard(checkAt), {
      late: () => setOldAt((had) => ({ ...had, [checkAt]: view.attempt })),
      gone: () => leftRef.current || checkAtRef.current !== checkAt,
    })
  }, [mounted, checkAt, view?.attempt, view?.passed])
  useEffect(() => {
    if (!mounted || recalling) return
    for (const [id, one] of Object.entries(state.assessments || {})) if (one?.attempt > 1 && !one.passed && id !== checkAt) loadCard(id)
  }, [mounted])
  useEffect(() => () => clearTimeout(gradingTimer.current), [])
  const members = checkAt ? [...specs.current.values()].filter((b) => b.pathStepId === checkAt && isAssessment(b)) : []
  // between two attempts: the last one is graded, the next one not begun (no answer given, not started here)
  const between = Boolean(cardNow && !view.passed && view.attempt > 1 && began[checkAt] !== view.attempt && !members.some((b) => components[b.id] && !gradedWhole(components[b.id])))
  const checkShown = !recalling && !grading && !looking && cardNow && (between || (view.passed && openCard === checkAt)) ? checkCard(cardNow, { progress }) : null
  const startAttempt = () => {
    if (!checkAt) return
    setCardSaid('')
    setBegan((had) => ({ ...had, [checkAt]: view?.attempt }))
    putOff.current.delete(checkAt)
    nextAttempt(spec.checkStepId || null)
  }
  // the strip says how the attempt went a moment before its card comes: the one button leads to the card then, never past
  // it (an attempt begun without its stops would be answered and refused)
  const cardFirst = Boolean(checkAt && view && !view.passed && !recalling && began[checkAt] !== view.attempt)
  const fromTheButton = async () => {
    if (!cardFirst) { startAttempt(); return }
    clearTimeout(gradingTimer.current)
    setGrading(false)
    if (!cardNow && !(await loadCard(checkAt))) setClaimSaid({ say: PRACTICE_CARD.failed })
  }
  /** On from the check on screen: the stop after its last question. */
  const pastCheck = () => {
    const last = tour.steps.reduce((at, s, i) => (pathOf.get(String(s.id)) === checkAt && (s.gate?.component || s.boards?.length) ? i : at), course.index)
    presenter.current?.goTo?.(Math.min(tour.steps.length - 1, last + 1))
  }
  const leaveCheck = () => {
    if (view?.passed) { setOpenCard(null); pastCheck(); return }
    putOff.current.add(checkAt)
    for (const b of members) putGate(b.id, gatesRef.current[b.id] || {})
    pastCheck()
  }
  // there and back: the stop itself, on the slate, then the check it came from
  const takeStop = (row) => {
    const i = tour.steps.findIndex((s) => s.id === row.stopId)
    // a stop this run leaves out: the check's card is in the full course too
    if (i < 0) { window.location.assign(fullCoursePath(state.item.slug, stop?.id)); return }
    setCardSaid('')
    setLooking({ ...row, pathStepId: checkAt, from: course.index, optional: Boolean(cardNow?.review?.optional) })
    courseRef.current.back(i)
  }
  const lookBack = () => { const { from } = looking; setLooking(null); courseRef.current.back(from) }
  const practice = async (pick) => {
    if (looking.optional) return { right: true }
    return learnApi.player.checkPractice({ itemId, pathStepId: looking.pathStepId, stopId: looking.stopId, ...(Number.isInteger(pick) && { pick }) })
  }
  const practiced = async () => {
    await loadCard(looking.pathStepId)
    setCardSaid(looking.ask ? PRACTICE_CARD.right(looking.title) : PRACTICE_CARD.looked(looking.title))
    lookBack()
  }
  // another stop: a passed check's card is closed again
  useEffect(() => { if (openCard && openCard !== checkAt) setOpenCard(null) }, [checkAt])
  // A map card pressed: the stop it names, when the learner has reached it (the course bar's own rule); else they hear
  // how to get there.
  const goMap = useCallback((to) => {
    const i = tour.steps.findIndex((s) => s.id === to)
    if (i < 0) return
    if (i === courseRef.current.index) return
    if (courseRef.current.go(i)) { setClaimSaid(null); return }
    setClaimSaid({ say: mapWords(tour, to).locked })
  }, [tour])
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    let down = null
    const claimOf = (target) => {
      const g = target?.closest?.('g[data-node-id]')
      const id = g?.getAttribute('data-node-id')
      return g && (claims.current.has(id) || maps.current.has(id) || nexts.current.has(id)) ? g : null
    }
    // the claim is a finger's size wherever it is drawn: a press close by it counts, unless it hit another control
    const pressed = (event) => claimOf(event.target) || (event.target?.closest?.('a,button,[role="link"]') ? null
      : pressedNear([...host.querySelectorAll('g[data-course-claim]')].map((g) => ({ g, box: g.getBoundingClientRect() })), event.clientX, event.clientY)?.g ?? null)
    const act = (g) => {
      const id = g.getAttribute('data-node-id')
      if (maps.current.has(id)) goMap(maps.current.get(id).to)
      else if (nexts.current.has(id)) goNext()
      else claim()
    }
    const onDown = (event) => {
      const g = pressed(event)
      if (g) markClaims()
      // (close by it: not also a press on what is drawn there, nor the tap at the screen's side that turns the page)
      if (g && !claimOf(event.target)) event.stopPropagation()
      down = g ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null
    }
    const onUp = (event) => {
      const was = down
      down = null
      if (!was || was.id !== event.pointerId) return
      const g = pressed(event)
      if (!g || Math.hypot(event.clientX - was.x, event.clientY - was.y) > 8) return
      act(g)
      // a press is not a keyboard visit: the note gives up the focus it took, so no focus ring stays on it
      g.blur?.()
    }
    const onKey = (event) => {
      const g = event.key === 'Enter' ? claimOf(event.target) : null
      if (!g) return
      event.preventDefault()
      act(g)
    }
    host.addEventListener('pointerdown', onDown, true)
    host.addEventListener('pointerup', onUp, true)
    host.addEventListener('keydown', onKey, true)
    return () => {
      host.removeEventListener('pointerdown', onDown, true)
      host.removeEventListener('pointerup', onUp, true)
      host.removeEventListener('keydown', onKey, true)
    }
  }, [markClaims, claim, goMap, goNext])

  // The stop's board shows this learner's own view: their chips, ringed once graded, the class's counts once allowed.
  const version = taking.check?.version
  useEffect(() => {
    const ctl = presenter.current
    if (!ctl || !componentId || !taking.check || (!spec?.model?.quiz && !isRound2(spec?.model))) return
    try { answers.current?.show(ctl, spec, taking.check.view(spec.model)) } catch { /* the plain board stays */ }
  }, [mounted, componentId, version])

  // The one button at the lower right: what the question on screen still needs, Submit, Next or the next attempt.
  const met = isMet(stop)
  const open = unansweredStop(tour.steps, specs.current.values(), components, spec)
  const offered = wayOf(taking, { met, open, soft: stop?.gate?.soft === true || !stop?.gate })
  const way = offered?.state === 'start' && cardFirst ? { ...offered, words: CARD_WORDS.reopen, name: CARD_WORDS.reopen, why: `Choose ${CARD_WORDS.reopen}.` } : offered
  const wayKey = way && componentId ? `${componentId}|${way.state}|${way.words}|${way.name}|${mounted ? 1 : 0}` : ''
  useEffect(() => {
    const press = way?.press ? () => {
      const now = takingRef.current
      if (way.press === 'submit') now?.submit?.()
      else if (way.press === 'open') courseRef.current.go(open.index)
      else if (way.press === 'turn') now?.turn?.((now.left?.[0] ?? 1) - 1 - now.index)
      else if (now?.nextAttempt) now.nextAttempt()
      else now?.again?.()
    } : null
    presenter.current?.setWay?.(way && componentId ? { id: componentId, ...way, press } : null)
  }, [wayKey, mounted])

  // the bar's height: the camera keeps every stop clear of it
  useEffect(() => { presenter.current?.setTop?.(barHeight) }, [barHeight, mounted])

  // The end, of the course and of the quick run. The card shows as soon as the server has the finale: the settled step that
  // saves it can come late or never (a finale of two beats settles only on its rest beat, wave11 TEST walks 2026-12-13), so
  // the finale is saved as the place, landed (once: the burst is guarded by celebrated, the save by courseSaver's
  // same-stop check) and named in the address here, whatever the camera is doing.
  const atEnd = Boolean(stop?.kind === 'finale' && mounted && !recalling)
  useEffect(() => {
    if (!atEnd) { setEnd({ ready: false, aside: false, unsaved: false }); return undefined }
    let gone = false
    const show = (unsaved) => { if (!gone) setEnd((had) => (had.ready ? { ...had, unsaved: had.unsaved && unsaved } : { ...had, ready: true, unsaved })) }
    const late = setTimeout(() => show(false), 2500)
    Promise.resolve(save?.(course.index)).then(() => show(false), () => show(true)).finally(() => { clearTimeout(late); if (!gone) landed(stop) })
    onPlace?.(stop)
    return () => { gone = true; clearTimeout(late) }
  }, [atEnd, stop?.id])

  // a resize refits the stop
  useEffect(() => {
    const host = hostRef.current
    if (!host || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(() => presenter.current?.resize?.())
    watch.observe(host)
    return () => watch.disconnect()
  }, [])

  const palette = eraPalette(script, stop)
  // the keyboard answer row waits for the stop's board: never on an approach beat still framing a chapter card (K5)
  const keysShown = keysOnScreen(course.beat)
  // a guest: the ask just before the first badge check (checkAsk), and the guest line in the course bar
  const { slug } = state.item
  const guestAsk = checkAsk({ account, chose: choseGuest, stop, path: state.course?.path, recalling, passed: Boolean(view?.passed) }) === 'ask'
  // the ask's room over its stop, as the card shows, wraps or goes: a change refits the stop (a cut under reduced motion)
  useEffect(() => {
    const room = guestAsk && mounted ? askRoom(askBottom, barHeight) : 0
    const was = askRoomRef.current?.room || 0
    askRoomRef.current = room ? { stepId: stop?.id, room } : null
    if (Math.abs(room - was) > 4) presenter.current?.resize?.()
  }, [guestAsk, mounted, askBottom, barHeight, stop?.id])
  // the lines under the bar's track (course-bar-lines.mjs: the server's first stop draws the same ones, so the hand-off is
  // still): the guest line, and on a full course's opening (up to its cover) the quick run beside "Stop 1 of 47 · about 50 min"
  // (on a phone the ask is one row, and the bar's guest line, which says the same, steps aside while it shows: the board
  // keeps the room, r8 TEST walk C)
  const barLines = courseBarLines({
    line: course.bar.line, slug, stopId: stop?.id, guest: guestLineShown({ account, recalling }),
    offer: quickOfferShown({ script, tour, index: course.index, quickRun, recalling, complete: Boolean(progress?.complete) }),
  })
  const strip = Boolean(spec?.model && isGraded(spec.model) && taking.taking)
  // the Made with Slatebox chip on a phone: only at the end (course-opening.mjs madeWithOnPhone)
  const chipOnPhone = madeWithOnPhone({ stop, index: course.index, count: tour.steps.length })
  // the chip for everyone but the course's author, once the stop is drawn: in its corner, or in the foot of the end card;
  // never beside the guest's ask, which is the one thing asked of them then
  const madeWithShown = Boolean(mounted && !failed && !state.item.byYou)
  const chipOn = useMadeWithEnabled() === true && madeWithShown
  // under 900px the chip's place is the top right, under the bar: the last stop is framed below it (topFor), and the
  // words after "Claim your badge", which stand in that same place, take it for as long as they show
  const chipOnTop = useMediaQuery('(max-width:899.95px)', { noSsr: true })
  useEffect(() => {
    // (on a phone it stands beside the bar's last line, or under a check's strip: madeWithPhoneTop)
    const room = !chipOn || !chipOnTop || guestAsk ? 0 : !phoneWindow ? CHIP_ROOM : strip ? MADE_WITH_ROOM : CHIP_GAP
    if (room === chipRoomRef.current) return
    chipRoomRef.current = room
    if (chipOnPhone) presenter.current?.resize?.()
  }, [chipOn, chipOnTop, guestAsk, phoneWindow, strip])
  const team = recalling ? null : teamExerciseNote(stop, state.course?.path)
  const isGuest = account === 'guest' || account === 'none'
  const lookingAt = looking && stop?.id === looking.stopId
  const ending = atEnd && end.ready && !end.aside ? endCard({
    progress, path: state.course?.path, tour: state.slates.tour, script, assessments, quick: quickRun, guest: isGuest, unsaved: end.unsaved, passMark: state.course?.passMark ?? 80,
  }) : null
  cardSays.current = atEnd
  // a card stands over the stage: what is under it can't be reached until it is gone
  const covered = Boolean(ending || checkShown || practicing)
  // said at the top: what was just done, else that this check's question is not the one this attempt asks
  const claimSaid = justSaid || (checkAt && !recalling && !view?.passed && view?.attempt && oldAt[checkAt] === view.attempt ? { say: CARD_WORDS.oldQuestion } : null)
  useEffect(() => { if (hostRef.current) hostRef.current.inert = covered }, [covered])
  // one button over the slate: a passed check's answers, or back to the end card
  const pill = covered || looking || recalling || !mounted ? null
    : atEnd && end.aside ? { label: CARD_WORDS.reopen, onPress: () => setEnd((had) => ({ ...had, aside: false })) }
      : checkAt && view?.passed && cardNow?.answers?.length && !grading ? { label: CARD_WORDS.answers, onPress: () => setOpenCard(checkAt) } : null
  const overRoom = looking && !practicing ? lookRoom + 12 : pill ? PILL_ROOM : 0
  useEffect(() => {
    if (Math.abs(overRoomRef.current - overRoom) <= 4) return
    overRoomRef.current = overRoom
    presenter.current?.resize?.()
  }, [overRoom])
  // a row of "What is left": a stop of this run the learner has been to, or the full course's own address
  const stopOf = (row) => askedStart(state.slates.tour, row.stepId)
  const rowHref = (row) => {
    if (row.kind === 'exercise') return isGuest ? courseSignupPath(slug, stopOf(row)) : null
    return quickRun || !tour.steps.some((s) => s.id === stopOf(row)) ? fullCoursePath(slug, stopOf(row)) : null
  }
  const goRow = (row) => {
    if (row.kind === 'exercise') { runWithTeam(); return }
    courseRef.current.back(tour.steps.findIndex((s) => s.id === stopOf(row)))
  }
  const share = useMemo(() => {
    if (!ending) return null
    const { origin } = window.location
    return ending.earned ? badgeShare({ title: state.item.title, verifyUrl: ending.badge.verifyUrl }) : { url: coursePageUrl(origin, slug), text: shareText(state.item.title, { quick: quickRun }), title: state.item.title }
  }, [ending?.earned, Boolean(ending), quickRun])
  const onShare = useCallback(() => {
    shareResult(share).then((said) => { if (said === 'shared' || said === 'copied') setShareSaid(said) })
  }, [share])
  const saveForLater = useCallback(async () => {
    try { await save?.(courseRef.current.index, { leave: true }) } catch { /* the finale was saved as it opened */ }
    if (onLater) onLater()
    else window.location.assign('/courses/mine')
  }, [save, onLater])
  const onStripHeight = useCallback((h) => {
    // kept for the next graded stop's framing; the stop on screen is not moved under the learner (a longer sentence
    // grows the strip down into the stop's own margin) unless the strip would lie over the question, or says why the answer
    // is right: then the stop is framed between the strip and the controls as they are now
    const tall = Math.max(STRIP_ROOM, Math.round(Number(h) || 0)), was = stripRef.current, reason = Boolean(takingRef.current?.reason)
    setStripHeight(tall)
    // (a window too low for both: the stop keeps its part of it, and a long reason lies over the rest)
    const next = reason ? Math.min(tall, Math.max(STRIP_ROOM, window.innerHeight - barHeightRef.current - KEEPS_FOR_STOP)) : tall
    stripRef.current = next
    if (next > was) presenter.current?.settle?.(() => reason || underStrip(hostRef.current, promptOf(componentRef.current), barHeightRef.current - STRIP_TUCK + stripRef.current))
  }, [])
  // the keyboard's row opened or grew: the stop goes below it, at once and once
  const onKeysRoom = useCallback((room) => {
    setKeysOpen(room > 0)
    const stepId = tour.steps[courseRef.current.index]?.id
    if (!room || !stepId) return
    const was = keysRoomRef.current
    // (a window too low for both: the stop keeps a strip of it, and the row says the question itself)
    keysRoomRef.current = keysRoomAt(was, stepId, Math.min(room, Math.max(0, window.innerHeight - barHeightRef.current - KEEPS_FOR_STOP)))
    setRowRoom(keysRoomRef.current.room)
    if (keysRoomRef.current.room - (was?.stepId === stepId ? was.room : 0) > 4) presenter.current?.resize?.()
  }, [tour])
  // answered, and the focus gone from the row: the stop has the row's room again
  const given = taking.attempt?.state === 'submitted' || Boolean(taking.wrong)
  useEffect(() => {
    const was = keysRoomRef.current
    keysRoomRef.current = keysRoomAfter(was, stop?.id, { open: keysOpen, given })
    if (keysRoomRef.current === was) return
    setRowRoom(0)
    presenter.current?.settle?.()
  }, [given, keysOpen, stop?.id])
  const promptId = componentId ? promptOf(componentId) : null
  // looked at once the stop is framed under the row (and again as the row grows or the window changes); kept for the stop
  useEffect(() => {
    if (!keysOpen || !promptId) return undefined
    const look = () => { const px = wordsOnScreen(hostRef.current, promptId); if (px && px < QUESTION_PX) setAskedInRow(stop?.id) }
    const soon = setTimeout(look, 150)
    const later = () => setTimeout(look, 300)
    window.addEventListener('resize', later)
    return () => { clearTimeout(soon); window.removeEventListener('resize', later) }
  }, [keysOpen, rowRoom, promptId, stop?.id])
  // (a board of several questions: the one shown)
  const questions = (spec?.model && checkQuestions(spec.model)) || []
  const rowQuestion = askedInRow && askedInRow === stop?.id
    ? String((questions.length > 1 && questions.find(({ qid }) => qid === taking.qid)?.prompt) || presenter.current?.slate?.nodes?.one?.(promptId)?.options?.text || '')
    : ''
  const onStripKeys = useCallback((h) => onKeysRoom(h && h - STRIP_TUCK + 8), [onKeysRoom])
  const onPanelKeys = useCallback((h) => onKeysRoom(h && h + 12), [onKeysRoom])
  return (
    <Box data-course-slate={rootKey || ''} data-course-mode="learn" sx={{
      position: 'fixed', inset: 0, bgcolor: palette.bg, overflow: 'hidden',
      // a note out of the tab order (a backdrop tile, a card's inner note) that takes focus from a press, as after
      // writing in a reflection and pressing beside it, draws no browser ring across the stop; a note the keyboard
      // reaches (a map card, Claim your badge) is ringed in the era's accent
      '& [data-course-stage] g[tabindex="-1"]:focus': { outline: 'none' },
      '& [data-course-stage] g[tabindex="0"]:focus-visible': { outline: `3px solid ${palette.accent}`, outlineOffset: 4 },
      // looking at a stop again: its question is the way on, so Next steps back beside it
      ...(lookingAt && !looking.done && { '& .sbp-learn-controls button[data-learn-next]': { background: 'none', color: palette.ink, boxShadow: `inset 0 0 0 1.5px ${palette.muted}` } }),
    }}>
      <CourseBar bar={course.bar} type={script.type} onGo={course.go} onClose={course.close} onHeight={setBarHeight} guest={guestAsk && mounted && phoneWindow ? null : barLines.guest} offer={barLines.offer} />
      {strip && !covered && <CheckBar check={taking} top={Math.max(0, barHeight - STRIP_TUCK)} palette={palette} docked onHeight={onStripHeight} onKeys={onStripKeys} question={rowQuestion} keys={keysShown} foot met={met} />}
      {/* an ungraded board (a spectrum, a ranking, a poll) has no strip: its keyboard row stands alone, out of sight until Tab reaches it */}
      {!strip && !covered && spec?.model && taking.taking && <BoardKeys check={taking} top={barHeight + 12} palette={palette} keys={keysShown} onKeys={onPanelKeys} question={rowQuestion} />}
      <Box role="status" aria-live="polite" sx={HIDDEN} data-answer-chose="">{taking.chose}</Box>
      {!strip && !covered && taking.said && (
        <Box role="status" data-course-said="" sx={keysOpen ? HIDDEN : { position: 'absolute', top: barHeight + 12, left: 12, zIndex: 6, px: 1.5, py: 0.75, borderRadius: 1.5, fontSize: 14, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          {taking.said}
        </Box>
      )}
      {claimSaid && !covered && (
        <Box role="status" data-course-claim-said="" sx={{ position: 'absolute', top: barHeight + (strip ? stripHeight : 0) + 12, ...CENTERED_NOTE, zIndex: 6, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 1.5, maxWidth: 'calc(100% - 24px)', px: 2, py: 1, borderRadius: 1.5, fontSize: 15, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          <span>{claimSaid.say}</span>
          {claimSaid.linkedInUrl && <AddToLinkedIn linkedInUrl={claimSaid.linkedInUrl} issuer={claimSaid.issuer} buttonSx={{ textTransform: 'none', color: palette.ink, borderColor: palette.accent }} />}
        </Box>
      )}
      {reviewFrom !== null && course.index !== reviewFrom && (
        <Box role="status" data-course-review-back="" sx={{ position: 'absolute', bottom: 24, ...CENTERED_NOTE, zIndex: 6, display: 'flex', alignItems: 'center', gap: 1.5, px: 2, py: 1, borderRadius: 1.5, fontSize: 15, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          <span>Reviewing the lesson.</span>
          <Button onClick={backFromReview} size="small" variant="contained" disableElevation data-course-review-return="" sx={{ textTransform: 'none', bgcolor: palette.accent, color: palette.bg, flexShrink: 0, '&:hover': { bgcolor: palette.accent } }}>Back to the question</Button>
        </Box>
      )}
      {team && !claimSaid && !covered && !looking && (
        <Box role="status" data-course-team-exercise="" sx={{ position: 'absolute', top: barHeight + 12, ...CENTERED_NOTE, zIndex: 6, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 1.5, maxWidth: 'min(720px, calc(100% - 24px))', px: 2, py: 1, borderRadius: 1.5, fontSize: 15, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          <span>{teamCopy.failure || team.say}</span>
          <Button onClick={runWithTeam} disabled={teamCopy.busy} size="small" variant="contained" disableElevation data-course-team-run="" sx={{ textTransform: 'none', bgcolor: palette.accent, color: palette.bg, flexShrink: 0, '&:hover': { bgcolor: palette.accent } }}>{teamCopy.busy ? TEAM_EXERCISE_WORDS.busy : team.action}</Button>
        </Box>
      )}
      {recalling && recallRound?.done && (
        <Box role="status" data-course-recall-done="" sx={{ position: 'absolute', top: barHeight + 12, ...CENTERED_NOTE, zIndex: 6, display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 1.5, maxWidth: 'calc(100% - 24px)', px: 2, py: 1, borderRadius: 1.5, fontSize: 15, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          <span>{`Quick recall done: ${recallRound.score} of ${recallRound.max} right.${recallRound.passed ? ' Well remembered.' : ' The next one asks again what you missed.'}`}</span>
          <Button onClick={course.close} size="small" variant="contained" disableElevation sx={{ textTransform: 'none', bgcolor: palette.accent, color: palette.bg, flexShrink: 0, '&:hover': { bgcolor: palette.accent } }}>Back to the course page</Button>
        </Box>
      )}
      {pill && (
        <Box data-course-pill="" sx={{ position: 'absolute', top: barHeight + (strip ? stripHeight - STRIP_TUCK : 0) + 8, ...CENTERED_NOTE, zIndex: 6 }}>
          <Button onClick={pill.onPress} variant="outlined" sx={{ textTransform: 'none', minHeight: 44, px: 2.5, borderRadius: 6, fontWeight: 600, bgcolor: palette.bg2, color: palette.ink, borderColor: palette.accent, '&:hover': { bgcolor: palette.bg2, borderColor: palette.ink } }}>{pill.label}</Button>
        </Box>
      )}
      {looking && mounted && (
        <LookAgain key={looking.stopId} look={looking} at={lookingAt} palette={palette} type={script.type} top={barHeight} send={practice} onDone={practiced} onBack={lookBack} onAsking={setPracticing} onRoom={setLookRoom}
          onReturn={() => courseRef.current.back(tour.steps.findIndex((s) => s.id === looking.stopId))} />
      )}
      {checkShown && (
        <CheckCard card={checkShown} palette={palette} type={script.type} top={barHeight} said={cardSaid} onTake={takeStop} onStart={startAttempt} onExit={leaveCheck} badgeHref={checkShown.earned ? BADGES_PATH : null} />
      )}
      {ending && (
        <EndCard card={ending} palette={palette} type={script.type} top={barHeight} place={placeLabel(stopPlace(tour.steps, course.index, quickRun))} quick={Boolean(quickRun)}
          onGo={goRow} hrefOf={rowHref} team={teamCopy} account={isGuest ? courseSignupPath(slug, stop?.id) : null} badgeHref={BADGES_PATH} coursesHref="/courses/mine"
          share={share?.url && (ending.earned || (quickRun && !isGuest)) ? { label: shareSaid === 'copied' ? FINISH_WORDS.copied : shareSaid === 'shared' ? FINISH_WORDS.shared : ending.earned ? CARD_WORDS.share : CARD_WORDS.shareCourse, onPress: onShare } : null}
          next={ending.earned && state.next?.slug ? { words: nextCourseWords(state.next).replace(/ →$/, ''), href: `/library/${encodeURIComponent(state.next.slug)}` } : null}
          onLater={saveForLater} onClose={course.close} onBack={() => presenter.current?.goTo?.(Math.max(0, course.index - 1))} onRate={componentId ? () => setEnd((had) => ({ ...had, aside: true })) : null}
          madeWith={<MadeWithSlatebox surface="course" placement="inline" show={madeWithShown} />} />
      )}
      {/* a guest's sign-in ask, just before their first badge check (course-start.mjs checkAsk): a card beside the stop,
          under the course bar and the check strip, above Back and Next (never over them) */}
      {guestAsk && mounted && !covered && (
        <GuestStartAsk title={state.item.title} signInTo={courseSignInPath(slug, stop?.id)} createTo={courseSignupPath(slug, stop?.id)} onGuest={onGuest} top={barHeight + (strip ? stripHeight - STRIP_TUCK : 0)} onBottom={setAskBottom} bg={palette.bg} ink={palette.ink} accent={palette.accent} stopId={stop?.id} rowOpen={keysOpen} />
      )}
      {/* the Slatebox mark on the course's own ground until the first stop is drawn (under the course bar: Close works) */}
      {/* (none of it while the server's first stop is up: that stays the page until the stop below has landed) */}
      {!shellUp && (<>
      {!mounted && !failed && <PlayLoading label="Loading course" bg={palette.bg} ink={palette.ink} fixed={false} />}
      {/* over it, the course's poster: its title and length (course-opening.mjs posterFacts), never an empty wait */}
      {!mounted && !failed && (
        <CoursePoster title={state.item.title} kicker={recalling ? 'Quick recall' : quickRun ? QUICK_WORDS.title : undefined}
          facts={recalling ? '' : posterFacts({ count: tour.steps.length, minutes: quickRun ? QUICK_MINUTES : state.course?.minutes, index: course.index,
            // the quick run counts a badge check as one stop (course-finish.mjs groupedPlace)
            ...(quickRun && { count: groupedCount(tour.steps), index: groupedPlace(tour.steps, course.index).index }) })}
          bg={palette.bg} ink={palette.ink} accent={palette.accent} muted={palette.muted} fixed={false} />
      )}
      </>)}
      {failed && (
        <Box role="alert" sx={{ position: 'absolute', top: barHeight + 24, left: '50%', transform: 'translateX(-50%)', zIndex: 7, px: 2, py: 1, borderRadius: 1.5, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          This course could not be drawn just now. Close it and open it again; your place is kept.
        </Box>
      )}
      {/* "Made with Slatebox · Make your own" (made-with.mjs) for everyone but the course's author, once the stop is drawn:
          at the foot on the left, on the row of Back and Next, which every stop is framed above: at the top right it lay
          over the corner of the stop's card. Where that row has no room beside them (under 1200px, or a window as low as a phone on its
          side) it shows only at the
          end (course-opening.mjs madeWithOnPhone): at 390px it covered the stop's question. On a phone it stands
          at the bar's own foot there, above the last stop's card (madeWithPhoneTop) and over the bar's ground, for Back and Next fill the row. The
          wrapper draws no box of its own (display: contents), so the chip keeps its place in the player. While a card
          stands over the stage it waits (the end card holds its own, data-course-made-with), and so it does beside the guest's ask. */}
      <Box data-made-with-phone={chipOnPhone ? 'shown' : 'held'} sx={{ display: { xs: chipOnPhone ? 'contents' : 'none', lg: 'contents' }, ...(!chipOnPhone && { '@media (max-height: 560px)': { display: 'none' } }) }}>
        <MadeWithSlatebox surface="course" show={madeWithShown && !covered && !guestAsk && !(chipOnTop && (claimSaid || looking || pill))} zIndex={{ xs: 'appBar', sm: 5 }}
          at={{ top: { xs: madeWithPhoneTop({ bar: barHeight, strip: strip ? stripHeight - STRIP_TUCK : 0 }), sm: barHeight + (strip ? stripHeight : 0) + 12, md: 'auto' }, right: { xs: 8, sm: 12, md: 'auto' }, bottom: { md: 'calc(clamp(12px, 2.4vh, 24px) + 8px)' }, left: { md: 'clamp(12px, 2vw, 28px)' } }} />
      </Box>
      {/* the stage comes last in the page's order, so Tab goes top to bottom: the course bar (Close, the steps), the
          check strip and the keyboard row, then the stop and its Back and Next (K6: Tab went Back, Next, then Close).
          Its own layer (zIndex 0) keeps it under the chrome drawn before it. */}
      <div ref={hostRef} data-course-stage="" style={{ position: 'absolute', inset: 0, overflow: 'clip', zIndex: 0 }} />
    </Box>
  )
}
