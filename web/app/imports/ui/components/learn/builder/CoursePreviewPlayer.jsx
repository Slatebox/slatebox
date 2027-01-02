// The course builder's preview (public courses u07): the drafted course played as a learner plays it, in the core
// presenter's learn mode under the course bar. A course IS a slate: these are the compiled slates the course will be
// published as (courses.build.preview: compileCourse()'s slates, never an answer), drawn in the browser by the engine's
// own applier (course-preview.mjs). Every poll, prediction, check and reflection is the slate's own smart component
// board, answered in answering mode; each answer is checked against the draft's keys on the server
// (courses.build.try), which gives back the reveal or explanations, and saved nowhere: no enrollment, no progress.
// It sits in the page (not over it), so the author keeps the builder beside it. The bar's × leaves the preview.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Slatebox } from 'slateboxjs'
import '../../../../api/client/stickyShape'
import Box from '@mui/material/Box'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { isGraded, isRound2, revealChanges } from '../../../../api/common/learn/component-taking.mjs'
import { answerOfChange, claimNotes, componentGate, eraPalette, gatesOf, heldQuestions, stopComponent } from '../../../../api/common/learn/course-play.mjs'
import { layOnPhone, playsPhone } from '../../../../api/common/learn/course-phone-play.mjs'
import { previewRootKey, previewSlate, previewSlateOf } from '../../../../api/common/learn/course-preview.mjs'
import { BUILDER_WORDS } from '../../../../api/common/learn/course-builder-ui.mjs'
import { mountPresentation } from '../../presentations/liveDeckStack.mjs'
import { keysRoomAfter, keysRoomAt, roomOverStop } from '../../../../api/common/learn/course-start.mjs'
import CourseBar from '../CourseBar'
import CheckBar, { HIDDEN } from '../CheckBar'
import { answerLayout, answerStage, fitStations } from '../../../../api/common/learn/answer-view.mjs'
import { missingWords, unansweredStop, wayOf } from '../../../../api/common/learn/answer-way.mjs'
import { answerBoards } from '../answerBoards.mjs'
import BoardKeys from '../BoardKeys'
import useCourseBar from '../useCourseBar'
import useComponentTaking from '../useComponentTaking'
import { kitsFor } from '../courseKits'

const NO_SAVE = () => {}

/**
 * `preview` { draftId, sectionId, title, course: { slates, tour }, eras }; `onTry(input)` answers one component
 * (courses.build.try with the draft and section); `onLeave()` closes the preview.
 */
// below MUI's sm breakpoint (a phone): the player's Back and Next fill the stage's foot
export const PHONE_NOTE = '@media (max-width:599.98px)'
// What Back, the stop's number and the longest word on Next take at the foot's right, in px.
const FOOT_ROOM = 580

/** What a stop keeps of a low stage, however tall the keyboard's row over it (as CourseSlatePlayer.jsx). */
const KEEPS_FOR_STOP = 200

export default function CoursePreviewPlayer({ preview, onTry, onLeave }) {
  const course = preview.course
  // every badge check question holds Next until it is answered, as the course player plays it (heldQuestions)
  const tour = useMemo(() => heldQuestions(course.tour), [course.tour])
  const script = useMemo(() => ({ eras: preview.eras || [], steps: [] }), [preview.eras])
  const rootKey = previewRootKey(course)
  const hostRef = useRef(null)
  const presenter = useRef(null)
  const answers = useRef(null)
  const [mounted, setMounted] = useState(null)
  const [failed, setFailed] = useState(false)
  const [barHeight, setBarHeight] = useState(0)
  const barHeightRef = useRef(0)
  barHeightRef.current = barHeight
  const [components, setComponents] = useState({})
  const claims = useRef(new Set())
  const [claimSaid, setClaimSaid] = useState(null)
  const [gates, setGates] = useState(() => gatesOf(tour, {}))
  const gatesRef = useRef(gates)
  gatesRef.current = gates
  const specs = useRef(new Map())
  const boardsOf = useRef(new WeakMap())
  const kits = useRef(null)
  // the room the keyboard's row takes over a stop ({ stepId, room }), and whether the row is open now
  const keysRoomRef = useRef(null)
  const [keysOpen, setKeysOpen] = useState(false)
  const tryRef = useRef(onTry)
  tryRef.current = onTry

  const isMet = useCallback((stop) => {
    const id = stop?.gate?.component
    if (!id || stop.gate.soft === true) return true
    const g = gatesRef.current[id] || {}
    return stop.gate.need === 'passed' ? Boolean(g.passed) : Boolean(g.answered || g.passed)
  }, [])
  const start = useMemo(() => ({ at: tour.steps[0]?.id, seen: [] }), [tour])
  const bar = useCourseBar({ tour, eras: script.eras, title: preview.title || 'Your course', start, isMet, onSave: NO_SAVE, onClose: onLeave })
  const barRef = useRef(bar)
  barRef.current = bar

  const componentId = stopComponent(tour, bar.index)
  const spec = componentId ? specs.current.get(componentId) || null : null
  const stop = tour.steps[bar.index]
  const taking = useComponentTaking({
    source: spec ? {
      kind: 'course', itemId: `preview:${preview.draftId}`, componentId, stopId: stop?.id, board: spec.model, saved: components[componentId] || null,
      // the preview's answers: checked on the server against the draft's keys, saved nowhere
      respond: (input) => tryRef.current({ componentId: input.componentId, answer: input.answer }),
    } : null,
    enabled: Boolean(spec),
    engine: () => presenter.current?.slate || null,
    passMark: 75,
    onAnswered: (result) => {
      if (!result?.componentId) return
      const id = result.componentId
      setComponents((had) => ({ ...had, [id]: { ...(had[id] || {}), correct: result.correct ?? null, ...(result.score !== undefined && { score: result.score, max: result.max, perQuestion: result.perQuestion }), ...(result.release && { release: result.release }) } }))
      const need = tour.steps.find((s) => s.gate?.component === id)?.gate?.need || 'answered'
      const gate = componentGate({ correct: result.correct ?? null }, need)
      gatesRef.current = { ...gatesRef.current, [id]: gate }
      setGates((had) => ({ ...had, [id]: gate }))
      presenter.current?.setGate?.(id, gate)
    },
    onRelease: (release, changes) => {
      presenter.current?.fill?.(changes)
      // an axis board's truth is drawn through its release (a ranking, a tree, a flow hold it in their view)
      const id = componentRef.current
      if (specs.current.get(id)?.model?.kind === 'axis' && (release?.truth || !release)) { try { presenter.current?.board?.(id)?.setRelease?.(release?.truth ? { truth: release.truth } : null) } catch { /* the plain board stays */ } }
    },
  })
  const takingRef = useRef(taking)
  takingRef.current = taking
  const componentRef = useRef(componentId)
  componentRef.current = componentId

  const onAnswer = useCallback(async (id, model, change) => {
    answers.current?.moved()
    const check = takingRef.current?.check
    if (id !== componentRef.current || !check) return false
    const answer = answerOfChange(model, change)
    if (!answer) return false
    if (answer.write !== undefined) return check.onWrite ? (await check.onWrite(answer.write)) === true : false
    return check.onMove(model, answer.move) === true
  }, [])

  // The preview mounts once per draft version: its root slate in learn mode, from the first stop.
  useEffect(() => {
    const host = hostRef.current
    if (!host || !rootKey) return undefined
    let alive = true
    let live = null
    setFailed(false)
    // a phone plays each station in its phone column, as for a learner (CourseSlatePlayer.jsx)
    const phone = playsPhone(host.clientWidth || window.innerWidth)
    let validate = (w) => w
    // stops of its own: a station is drawn as tall as its board, and grows with its explanation (livePresenter.mjs)
    const deck = { ...tour, phone, steps: tour.steps.map((step) => ({ ...step })) }
    const dressed = answerBoards(host, {
      current: () => componentRef.current,
      onPress: (laneId) => { if (presenter.current?.takes?.(componentRef.current)) takingRef.current?.check?.onPress?.(laneId) },
    })
    answers.current = dressed
    const loadSlate = async (key) => {
      const slate = previewSlateOf(course, key)
      if (!slate) throw new Error(`The course has no slate ${key}.`)
      const drawn = previewSlate(slate, { applyPlan: applyPlanToJSON, validate }), read = phone ? layOnPhone(drawn, deck.steps) : drawn
      // each question drawn as the course player draws it (answer-view.mjs), its station as tall as its board
      const boards = read.boards.map((b) => {
        let shown = null
        if (b.model?.quiz?.questions?.length) { try { shown = answerStage(b.model, { hold: true }) } catch { shown = null } }
        const layout = shown ? answerLayout(b, shown) : b.layout
        return { ...b, ...(shown && { shown }), ...(layout && { layout, kept: b.layout || null }) }
      })
      for (const b of boards) if (b.shown) dressed.dress(b, b.shown)
      const json = fitStations(read.json, boards, deck.steps, { phone })
      // the kits its boards draw with (a timeline's axis, a tree's nest), before any is attached
      kits.current = await kitsFor(boards, kits.current)
      for (const b of boards) specs.current.set(b.id, b)
      boardsOf.current.set(json, boards)
      return json
    }
    ;(async () => {
      const [model, , layout] = await Promise.all([
        import('slateboxjs/workshops/model'), import('slateboxjs/workshops/behaviour'), import('../../../../api/common/learn/course-layout.mjs'),
      ])
      validate = model.validateWorkshop || validate
      claims.current = claimNotes(tour, layout.noteId)
      const first = tour.steps[0]?.slate || rootKey
      const slateJSON = await loadSlate(first)
      if (!alive) return
      const ctl = await mountPresentation({
        host, Slatebox, slateJSON, deck, slateKey: first, loadSlate, start: 0, mode: 'learn', name: preview.title || 'Your course',
        onStep: (event) => {
          barRef.current.onStep(event)
          setClaimSaid(null)
        },
        learn: {
          boards: (json) => boardsOf.current.get(json) || [],
          attach: model.attachWorkshop,
          kitFor: (kind) => (kits.current ? kits.current(kind) : null),
          onAnswer: (id, next, change) => onAnswer(id, next, change),
          onExplore: ({ view }) => barRef.current.explore(view),
          paletteOf: (step) => eraPalette(script, step),
          isMet: (step) => isMet(step),
          // answered by keyboard, the question stands below the row of answers, as in the course
          topFor: (step) => roomOverStop(step?.id, { keys: keysRoomRef.current }),
          heldFor: (step) => {
            const model = specs.current.get(step?.gate?.component)?.model
            if (!model) return null
            const words = missingWords(model)
            return { state: 'held', words, name: `Next, not ready: ${words.charAt(0).toLowerCase()}${words.slice(1)}` }
          },
        },
      })
      if (!alive) { ctl.destroy(); return }
      live = ctl
      presenter.current = ctl
      ctl.setTop?.(barHeightRef.current)
      barRef.current.attach(ctl)
      setMounted(ctl)
    })().catch((error) => {
      console.error('The course preview could not be drawn:', error)
      if (alive) setFailed(true)
    })
    return () => {
      alive = false
      dressed.destroy()
      if (answers.current === dressed) answers.current = null
      if (presenter.current === live) presenter.current = null
      live?.destroy()
    }
  }, [course, rootKey])

  // The finale's "Claim your badge" note says what it does in a preview (never a dead control).
  useEffect(() => {
    const host = hostRef.current
    if (!host) return undefined
    const claimOf = (target) => {
      const g = target?.closest?.('g[data-node-id]')
      return g && claims.current.has(g.getAttribute('data-node-id')) ? g : null
    }
    const onUp = (event) => { if (claimOf(event.target)) setClaimSaid(BUILDER_WORDS.claimPreview) }
    const onKey = (event) => { if (event.key === 'Enter' && claimOf(event.target)) { event.preventDefault(); setClaimSaid(BUILDER_WORDS.claimPreview) } }
    host.addEventListener('pointerup', onUp, true)
    host.addEventListener('keydown', onKey, true)
    return () => { host.removeEventListener('pointerup', onUp, true); host.removeEventListener('keydown', onKey, true) }
  }, [])

  const version = taking.check?.version
  useEffect(() => {
    const ctl = presenter.current
    if (!ctl || !componentId || !taking.check || (!spec?.model?.quiz && !isRound2(spec?.model))) return
    try { answers.current?.show(ctl, spec, taking.check.view(spec.model)) } catch { /* the plain board stays */ }
  }, [mounted, componentId, version])

  // the one button at the lower right, as the course player has it
  const met = isMet(stop)
  const open = unansweredStop(tour.steps, specs.current.values(), components, spec)
  const way = wayOf(taking, { met, open, soft: stop?.gate?.soft === true || !stop?.gate })
  const wayKey = way && componentId ? `${componentId}|${way.state}|${way.words}|${way.name}` : ''
  useEffect(() => {
    const press = way?.press ? () => {
      const now = takingRef.current
      if (way.press === 'submit') now?.submit?.()
      else if (way.press === 'open') barRef.current.go(open.index)
      else if (way.press === 'turn') now?.turn?.((now.left?.[0] ?? 1) - 1 - now.index)
      else now?.again?.()
    } : null
    presenter.current?.setWay?.(way && componentId ? { id: componentId, ...way, press } : null)
  }, [wayKey, mounted])

  useEffect(() => { presenter.current?.setTop?.(barHeight) }, [barHeight, mounted])
  // the room of the keyboard's row over this stop, and the stop's own again once it is answered (CourseSlatePlayer.jsx)
  const onKeysRoom = useCallback((h) => {
    setKeysOpen(h > 0)
    const stepId = tour.steps[barRef.current.index]?.id
    if (!h || !stepId) return
    const was = keysRoomRef.current, over = (hostRef.current?.clientHeight || 0) - barHeightRef.current - KEEPS_FOR_STOP
    keysRoomRef.current = keysRoomAt(was, stepId, Math.min(h + 12, Math.max(0, over)))
    if (keysRoomRef.current.room - (was?.stepId === stepId ? was.room : 0) > 4) presenter.current?.resize?.()
  }, [tour])
  const given = taking.attempt?.state === 'submitted' || Boolean(taking.wrong)
  useEffect(() => {
    const was = keysRoomRef.current
    keysRoomRef.current = keysRoomAfter(was, stop?.id, { open: keysOpen, given })
    if (keysRoomRef.current !== was) presenter.current?.settle?.()
  }, [given, keysOpen, stop?.id])
  useEffect(() => {
    const host = hostRef.current
    if (!host || typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(() => presenter.current?.resize?.())
    watch.observe(host)
    return () => watch.disconnect()
  }, [])
  // a release that came back is drawn for this author alone (a prediction's reveal note)
  useEffect(() => {
    const changes = revealChanges(components[componentId]?.release)
    if (changes.length) presenter.current?.fill?.(changes)
  }, [componentId, mounted])

  const palette = eraPalette(script, stop)
  const strip = Boolean(spec?.model && isGraded(spec.model) && taking.taking)
  const said = claimSaid || (!strip && taking.said) || null
  return (
    <Box data-course-preview={preview.draftId} data-course-mode="learn" sx={{ position: 'absolute', inset: 0, bgcolor: palette.bg, overflow: 'hidden' }}>
      <div ref={hostRef} data-course-stage="" style={{ position: 'absolute', inset: 0, overflow: 'clip' }} />
      <CourseBar bar={bar.bar} type={undefined} onGo={bar.go} onClose={bar.close} onHeight={setBarHeight} closeLabel="Leave the preview" contained />
      {strip && <CheckBar check={taking} top={barHeight + 12} palette={palette} foot met={met} onKeys={onKeysRoom} />}
      {!strip && spec?.model && taking.taking && <BoardKeys check={taking} top={barHeight + 12} palette={palette} onKeys={onKeysRoom} />}
      <Box role="status" aria-live="polite" sx={HIDDEN} data-answer-chose="">{taking.chose}</Box>
      {said && (
        <Box role="status" data-course-said="" sx={{ position: 'absolute', top: barHeight + 12, left: 12, right: 12, mx: 'auto', width: 'fit-content', maxWidth: 'calc(100% - 24px)', zIndex: 6, px: 1.5, py: 0.75, borderRadius: 1.5, fontSize: 14, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          {said}
        </Box>
      )}
      {/* below sm the stage is short and Back and Next fill its foot: the note lay over them there, and under the course
          bar over each stop's title (TEST 2026-12-06 at 390), so a phone goes without it (the bar's close says "Leave the
          preview"); it never takes a tap */}
      {/* beside Ask Slatebox the stage is narrow: the note has the room left of Back and Next only, wraps there, and goes where that is too little */}
      <Box data-preview-note="" sx={{ position: 'absolute', left: 12, right: FOOT_ROOM, bottom: 12, zIndex: 5, containerType: 'inline-size', pointerEvents: 'none', [PHONE_NOTE]: { display: 'none' } }}>
        <Box sx={{ width: 'fit-content', maxWidth: '100%', boxSizing: 'border-box', px: 1.25, py: 0.5, borderRadius: 1, fontSize: 12.5, bgcolor: palette.bg2, color: palette.muted || palette.ink, opacity: 0.92,
          '@container (max-width: 219.98px)': { display: 'none' } }}>
          {BUILDER_WORDS.previewNote}
        </Box>
      </Box>
      {failed && (
        <Box role="alert" sx={{ position: 'absolute', top: barHeight + 24, left: '50%', transform: 'translateX(-50%)', zIndex: 7, px: 2, py: 1, borderRadius: 1.5, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}` }}>
          The preview could not be drawn just now. Leave it and play it again.
        </Box>
      )}
    </Box>
  )
}
