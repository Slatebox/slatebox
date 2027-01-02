import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTheme } from '@mui/material/styles'
import { LIFT_FEELS, LIFT_SPACES, cleanLift, liftedStep, liftedSteps, mayAddScene, setByHand } from '../../../api/common/presentation-lift.mjs'
import { darkBackground } from '../../../api/common/svg-values.mjs'
import { stepKey } from '../../../api/common/speaker-notes.mjs'
import { lazyInside as lazy } from '../../common/guarded'
import { hiddenNotes, onHiddenChange } from '../../common/hiddenNotes.mjs'
import { useLast } from '../../common/useLast'
import { barColors } from '../stylebar/colors.mjs'
import { Closer, LeanArc, LengthSlider, LightPad, LightSliders, Turntable, useDown, useHands } from './SceneDials'
import SceneSaved from './SceneSaved'
import NotePicker from './NotePicker'
import SceneShapes, { useShape } from './SceneShapes'
import { ANGLE_AND_LIGHT, BOARD_2D, WHOLE_TALK, boardSteps } from './LiftButton'
import { placeInRun } from './liftApply.mjs'
import { angleOf, lookSet, looksOn, pullsApart } from './liftMoves.mjs'
import { LIFT_MS, liftTime } from './livePresenter.mjs'
import { stepName, stepNames } from './presentationSteps.mjs'
import { PHONE_QUERY } from './presenterBar.mjs'
import { PRESENTER_ESCAPE } from './PresenterFrame'
import { QUIET_MS, sceneHands } from './sceneHands.mjs'
import { SPACE_NAMES, STOPS, dragged, sayAngle, sayMs, sceneLayout, stepHome, stepTo, stopAt, stopFields } from './sceneStops.mjs'
import { THUMB, flatThumbs, spaceColors, spaceGradients } from './sceneThumbs.mjs'
import './scenes.css'

// The editor of scenes, in the presenter (docs/3d.md): which steps are in 3D, from where one is seen, its light, what is
// behind it, and how the presentation gets there. It is the talk's own stage that turns: what one sees is what they will see.
// Every change is kept when the hand lets go. A talk needs none of it: a step nobody set is Slatebox's own choice.

const HexPicker = lazy(() => import('react-colorful').then((m) => ({ default: m.HexColorPicker })))
HexPicker.what = 'Custom color'

const PATHS = {
  close: <path d="M6 6l12 12M18 6L6 18" />,
  undo: <><path d="M9 6L4 11l5 5" /><path d="M4 11h10a5 5 0 010 10h-3" /></>,
  cube: <><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5l8 4.500 8-4.500M12 12v9" /></>,
  flat: <rect x="4" y="6" width="16" height="12" rx="2" />,
  pin: <><path d="M9 4h6l-1 6 3 3H7l3-3z" /><path d="M12 13v7" /></>,
  check: <path d="M5 12.500l4.500 4.500L19 7.500" />,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 5.500V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h.5" /></>,
  add: <path d="M12 5v14M5 12h14" />,
  notes: <><rect x="4" y="4" width="9" height="9" rx="1.5" /><path d="M16 7h4v13H7v-4" /></>,
  auto: <><path d="M20 11a8 8 0 00-14-4.500L4 9M4 13a8 8 0 0014 4.500l2-2.500" /><path d="M4 4v5h5M20 20v-5h-5" /></>,
  play: <path d="M8 5l11 7-11 7z" fill="currentColor" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 018 0v3" /></>,
  layers: <path d="m12 3 8 4-8 4-8-4zM4 12l8 4 8-4M4 17l8 4 8-4" />,
  center: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
}
const Icon = ({ name, size = 18, width = 2.1 }) => <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">{PATHS[name]}</svg>
const Curve = ({ d }) => <svg aria-hidden width="56" height="32" viewBox="0 0 56 32" fill="none"><path d="M4 28h48" stroke="var(--sb-border)" strokeWidth="1.500" /><path d={d} stroke="currentColor" strokeWidth="2.600" strokeLinecap="round" /></svg>
const FEELS = { smooth: ['Smooth', 'M4 28C24 28 30 5 52 5'], soft: ['Soft landing', 'M4 28C10 10 22 5 52 5'], swoop: ['Swoop', 'M4 22C16 34 22 30 28 18S40 5 52 5'] }
const LOOK_NAMES = { day: 'Day', dusk: 'Dusk', night: 'Night', paper: 'Paper', drafting: 'Drafting' }

/** A slab seen the way a stop sees the slate: from the left its lines rise to the right, as they do on the stage. */
export function Slab({ stop }) {
  const { turn = 0, tilt = 0, id } = stop
  const lifted = id !== 'flat'
  const lean = lifted ? tilt + 10 : 0
  return (
    <span className="sb-scene-slab" aria-hidden><span style={{ transform: `rotateX(${lean}deg) rotateZ(${id === 'behind' ? 0 : turn}deg)` }}>
      {lifted && [0, 1.5, 3, 4.5, 6].map((z) => <i key={z} style={{ transform: `translateZ(${z}px)` }} />)}
      <i className="top" style={{ transform: `translateZ(${lifted ? 7.5 : 0}px)${id === 'behind' ? ' rotateZ(180deg)' : ''}` }} />
    </span></span>
  )
}
const Option = ({ on, onPick, children, ...rest }) => <button type="button" className="sb-scene-opt" aria-pressed={Boolean(on)} onClick={onPick} {...rest}>{children}</button>
/** A step's own mark, 2D or 3D, called what it shows; a press changes it. On a step that shows a board it says why it stays. */
const Mark = ({ step, lift, board, still = false, ...rest }) => (
  <button type="button" aria-label={`${stepName(step)}: ${lift ? '3D' : '2D'}`} aria-disabled={board || undefined} aria-description={board ? BOARD_2D : undefined} disabled={still} data-scene-mark={step}
    title={board ? BOARD_2D : lift ? 'Change to 2D' : 'Change to 3D'} className={`sb-scene-mark${lift ? ' in3d' : ''}`} {...rest}>
    {lift ? <><Icon name="cube" size={12} width={2.6} />3D{setByHand(lift) && <Icon name="pin" size={11} width={2.6} />}</> : <><Icon name={board ? 'lock' : 'flat'} size={12} />2D</>}
  </button>
)
function Switch3D({ lift, board, hands, onAsk, step }) {
  const { held } = useHands(hands)
  const pick = (want) => { if ((want === 'on') !== Boolean(lift)) onAsk({ want, step }) }
  return (
    <div className="sb-scene-row">
      <div className="sb-scene-seg" role="group" aria-label="How this step plays">
        <button type="button" aria-pressed={!lift} onClick={() => pick('off')} data-scene-flat><Icon name="flat" size={15} />2D</button>
        <button type="button" aria-pressed={Boolean(lift)} aria-disabled={board || undefined} title={board ? BOARD_2D : undefined} onClick={() => pick('on')} data-scene-3d><Icon name="cube" size={15} />3D</button>
      </div>
      {lift && <span className="sb-scene-state" data-scene-state>{setByHand(lift) || held ? <><Icon name="pin" size={14} />Set by you</> : 'Automatic'}</span>}
    </div>
  )
}

/** A light, as the look it is. auto: the one Automatic is on this step, said while choosing either changes nothing. */
const Looks = ({ lift, dark, auto = null, onSet }) => (<>
  <div className="sb-scene-three" role="group" aria-label="Light">
    <Option on={!lift.look && !lift.light} onPick={() => onSet({}, ['look', 'light'])}><span className="sb-scene-ball auto" />Automatic</Option>
    {looksOn(dark, lift.look).map((look) => <Option key={look} on={lift.look === look} onPick={() => onSet(lookSet(look, dark), lookSet(look, dark).light ? [] : ['light'])}><span className={`sb-scene-ball ${look}`} />{LOOK_NAMES[look]}</Option>)}
  </div>
  {auto && !lift.light && (lift.look ?? auto) === auto && <p className="sb-scene-hint" data-scene-auto-light>Automatic is {LOOK_NAMES[auto]} on this step.</p>}
</>)
const Stops = ({ lift, seen, flat = true, onSet, onFlat }) => {
  const at = stopAt(lift.turn !== undefined || lift.tilt !== undefined ? { turn: lift.turn ?? seen.turn, tilt: lift.tilt ?? seen.tilt } : { turn: 999, tilt: 999 })
  return STOPS.filter(({ id }) => flat || id !== 'flat').map((stop) => (
    <Option key={stop.id} on={stop.id === at} data-scene-stop={stop.id} onPick={() => { if (stop.id === 'flat') { onFlat(); return } const { set, unset } = stopFields(stop); onSet(set, unset) }}><Slab stop={stop} />{stop.name}</Option>
  ))
}

// (a scene added after another starts in the middle, wherever that one was moved to)
const sameView = (a, b) => ['turn', 'tilt', 'near'].every((k) => JSON.stringify(a?.[k]) === JSON.stringify(b?.[k]))
const sameSpace = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
// (the color field tells its last place a moment after the pointer is up)
const LATE_MS = 60
/** hands: null where the scene cannot follow a color as it is chosen; it is kept then, once it is. */
export function Space({ lift, slate, ground, hands = null, onSet }) {
  const colors = useMemo(() => spaceColors(slate), [slate])
  const gradients = useMemo(() => spaceGradients(colors), [colors])
  const [own, setOwn] = useState(false)
  const [mine, setMine] = useState(lift.space?.color ?? colors[4])
  useEffect(() => { if (lift.space?.color) setMine(lift.space.color) }, [lift.space?.color])
  const pick = (space) => onSet({ space })
  const last = useLast(pick, QUIET_MS)
  const [isDown, onPointerDown] = useDown({ late: LATE_MS, down: () => hands?.take(), up: () => { if (hands) void hands.letGo(); else last.flush() } })
  const tint = (color) => {
    setMine(color)
    const space = { color: color.toLowerCase() }
    if (!hands) last.put(space, { held: isDown() })
    else if (isDown()) hands.move(() => ({ space }))
    else hands.nudge(() => ({ space }))
  }
  const custom = lift.space?.color && !colors.includes(lift.space.color)
  return (
    <>
      <button type="button" className="sb-scene-wide" aria-pressed={!lift.space} style={{ background: ground }} onClick={() => onSet({}, ['space'])} data-scene-space="own"><span>The slate&apos;s own</span></button>
      <div>
        <h3>Colors</h3>
        <div className="sb-scene-colors">
          {colors.map((color) => <button key={color} type="button" aria-label={`Color ${color}`} aria-pressed={lift.space?.color === color} style={{ background: color }} onClick={() => pick({ color })} />)}
        </div>
        <button type="button" className="sb-scene-quiet" aria-expanded={own} onClick={() => setOwn(!own)}>{custom ? <i style={{ background: lift.space.color }} /> : <Icon name="add" size={14} />}Another color</button>
        {own && (
          <div className="sb-scene-picker">
            <div onPointerDown={onPointerDown}><React.Suspense fallback={<div className="react-colorful" aria-hidden />}><HexPicker color={mine} onChange={tint} /></React.Suspense></div>
            <label>Hex<input value={mine} maxLength={7} aria-label="Hex color" onChange={(event) => { const to = event.target.value.trim(); if (/^#[0-9a-f]{6}$/i.test(to)) tint(to); else setMine(to) }} /></label>
          </div>
        )}
      </div>
      <div>
        <h3>Gradients</h3>
        <div className="sb-scene-four">
          {gradients.map((gradient, k) => <button key={gradient.colors.join()} type="button" aria-label={`Gradient ${k + 1}`} aria-pressed={sameSpace(lift.space?.gradient, gradient)} style={{ background: `linear-gradient(${gradient.colors.join(',')})` }} onClick={() => pick({ gradient })} />)}
        </div>
      </div>
      <div>
        <h3>Places</h3>
        <div className="sb-scene-three">
          {LIFT_SPACES.map((name) => <button key={name} type="button" className={`sb-scene-place ${name}`} aria-pressed={lift.space?.name === name} data-scene-space={name} onClick={() => pick({ name })}>{SPACE_NAMES[name]}</button>)}
        </div>
      </div>
      {lift.space?.name === 'stars' && lift.look !== 'night' && <p className="sb-scene-hint sb-scene-suits">Suits the Night light.<button type="button" onClick={() => onSet(lookSet('night', darkBackground(ground)), darkBackground(ground) ? [] : ['light'])}>Use it</button></p>}
    </>
  )
}

function Move({ lift, step, playing, onSet, onPlay }) {
  const glide = lift.glide || {}
  const put = (next) => { const clean = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined)); if (Object.keys(clean).length) onSet({ glide: clean }); else onSet({}, ['glide']) }
  if (!step) return <p className="sb-scene-hint">The presentation opens on this step, so there is no way to it to choose.</p>
  const before = stepName(step - 1).toLowerCase()
  return (
    <>
      <div className="sb-scene-seg" role="group" aria-label="How the presentation gets here">
        <button type="button" aria-pressed={!glide.cut} onClick={() => put({ ...glide, cut: undefined })}>Glide</button>
        <button type="button" aria-pressed={Boolean(glide.cut)} onClick={() => put({ cut: true })} data-scene-cut>Cut</button>
      </div>
      <p className="sb-scene-hint">{glide.cut ? `From ${before} straight to this one, with no move between.` : `From ${before} to this one, in one move of the camera, the light and what is behind.`}</p>
      {!glide.cut && <>
        <LengthSlider ms={glide.ms} usual={LIFT_MS} onKeep={(ms) => put({ ...glide, ms })} />
        <div>
          <h3>Feel</h3>
          <div className="sb-scene-three" role="group" aria-label="Feel">
            {LIFT_FEELS.map((feel) => <Option key={feel} on={(glide.feel ?? 'smooth') === feel} data-scene-feel={feel} onPick={() => put({ ...glide, feel: feel === 'smooth' ? undefined : feel })}><Curve d={FEELS[feel][1]} />{FEELS[feel][0]}</Option>)}
          </div>
        </div>
      </>}
      <button type="button" className="sb-scene-plain" disabled={playing} onClick={onPlay} data-scene-play><Icon name="play" size={15} />{playing ? 'Playing…' : 'Play this move'}</button>
    </>
  )
}

/** What the hand on the slate is doing, on the stage; before the first one (`ready`), that it can. */
function Said({ hands, ready, words = 'Drag the slate to turn the camera' }) {
  const { held, turning, stop, turn, tilt } = useHands(hands)
  const [used, setUsed] = useState(false)
  useEffect(() => { if (held) setUsed(true) }, [held])
  if (!held || !turning) return ready && !used && !held ? <div className="sb-scene-said" data-scene-drag>{words}</div> : null
  const named = STOPS.find(({ id }) => id === stop)?.name
  return <div className="sb-scene-said" role="status">{named ? <b>{named}</b> : sayAngle({ turn, tilt })}</div>
}

const jointOf = (lift, before) => (!lift ? (before ? 'to 2D' : '2D') : lift.glide?.cut ? 'cut' : `${((lift.glide?.ms ?? LIFT_MS) / 1000).toFixed(1)} s`)
/** How long a step stays, and how long the whole presentation is as it plays by itself (BasePresent.jsx): its steps, and the ways to those in 3D. */
const STAYS = 3000
const staysFor = (step) => (Number(step?.duration) > 0 ? Number(step.duration) : STAYS)
export const secondsOf = (step) => `${Math.round(staysFor(step) / 100) / 10} s`
export const lengthOf = (steps) => { const s = Math.round(steps.reduce((sum, step) => sum + staysFor(step) + liftTime(liftedStep(step)), 0) / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const wordsOf = (step) => String(step.kicker || step.narrative || step.title || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()

export function Strip({ steps, current, boards, thumbs, leaning = null, copying, any = false, onGo, onFlip, onCheck, onJoint, box }) {
  const list = useRef(null)
  const [last, setAt] = useState(current)
  // (any: every step can be chosen, the one on screen too)
  const can = (k) => !copying || any || (k !== current && !boards.has(k))
  const at = stepHome(last, can, steps.length)
  // choosing steps begins here for the keys too
  useEffect(() => { if (copying) (list.current?.querySelector('.sb-scene-step[tabindex="0"]:not(:disabled)') ?? document.querySelector('[data-scene-panel]'))?.focus({ preventScroll: true }) }, [Boolean(copying)])
  useEffect(() => {
    setAt(current)
    const one = list.current?.querySelector(`[data-scene-step="${current}"]`)
    if (!one) return
    const { offsetLeft: left, offsetWidth: width } = one
    list.current.scrollTo({ left: left - (list.current.clientWidth - width) / 2, behavior: 'smooth' })
  }, [current])
  const key = (event) => {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (by) {
      event.preventDefault()
      const next = stepTo(at, by, can, steps.length)
      setAt(next)
      // from mark to mark, from step to step
      list.current.querySelector(`[data-scene-step="${next}"] ${event.target.matches('.sb-scene-mark') ? '.sb-scene-mark' : '.sb-scene-step'}`)?.focus()
    } else if (event.key.toLowerCase() === 'f' && !event.metaKey && !event.ctrlKey && !copying) { event.preventDefault(); onFlip(at) }
  }
  return (
    <ol className="sb-scene-strip" style={box} ref={list} onKeyDown={key} aria-label="Steps">
      {steps.map((step, k) => {
        const lift = liftedStep(step), before = k > 0 && liftedStep(steps[k - 1]), words = wordsOf(step), way = jointOf(lift, before)
        const checkable = copying && can(k)
        return (
          <li key={`${k} ${stepKey(step)}`} data-scene-step={k}>
            {k > 0 && <button type="button" tabIndex={-1} className="sb-scene-joint" aria-label={`${way}: how the presentation gets to step ${k}`} disabled={!lift || Boolean(copying)} onClick={() => onJoint(k)}>
              <svg aria-hidden width="22" height="18" viewBox="0 0 22 18" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round"><path d={way === 'cut' ? 'M8 3v12M14 3v12' : 'M2 14C10 14 12 4 20 4'} /></svg>{way}
            </button>}
            <button type="button" className="sb-scene-step" tabIndex={k === at ? 0 : -1} aria-current={k === current ? 'step' : undefined} role={copying ? 'checkbox' : undefined} aria-checked={copying ? Boolean(copying.has(k)) : undefined} disabled={Boolean(copying) && !checkable}
              aria-label={`${stepName(k)}${k ? '' : ', step 0'}, ${secondsOf(step)}, ${lift ? `3D, ${setByHand(lift) ? 'set by you, ' : ''}${way === 'cut' ? 'a cut' : `glides in ${sayMs(lift.glide?.ms ?? LIFT_MS)}`}` : boards.has(k) ? '2D, a board plays in 2D' : '2D'}${words ? `. ${words}` : ''}`}
              onFocus={() => setAt(k)} onClick={() => (copying ? onCheck(k) : onGo(k))}>
              <span className="sb-scene-thumb" data-leans={leaning?.has(k) || undefined} style={thumbs[k] ? { backgroundImage: `url(${thumbs[k]})`, ...(leaning?.has(k) && { '--sb-flat': `url(${thumbs[k]})`, '--sb-turn': `${Math.max(-30, Math.min(30, angleOf(lift, { place: placeInRun(steps, k) }).turn))}deg` }) } : undefined}>{checkable && <span className="sb-scene-check" data-on={copying.has(k) || undefined}>{copying.has(k) && <Icon name="check" size={15} width={3.4} />}</span>}</span>
              <span className="sb-scene-num"><b>{k}</b><span data-scene-seconds>{secondsOf(step)}</span></span>
              <span className="sb-scene-words">{words || ' '}</span>
            </button>
            <Mark step={k} lift={lift} board={boards.has(k)} still={Boolean(copying)} tabIndex={k === at ? 0 : -1} onFocus={() => setAt(k)} onClick={() => onFlip(k)} />
          </li>
        )
      })}
    </ol>
  )
}

/**
 * What a board hides now and what the stage draws: { hidden, drawn } as text, a new one the moment either changes, and whether
 * the stage is without all of it (stageCopy.mjs: such a note is an empty place there). A picture taken before is not shown.
 */
function useHiddenHere(engine, slate) {
  const [, again] = useState(0)
  useEffect(() => (engine ? onHiddenChange(engine, () => again((n) => n + 1)) : undefined), [engine])
  const ids = engine ? [...hiddenNotes(engine)].map(String).sort() : []
  const empty = useMemo(() => new Map((slate?.nodes ?? []).map(({ options }) => [String(options?.id), Number(options?.opacity) === 0 && !options?.text])), [slate])
  return { hidden: ids.join('\n'), drawn: [...empty].flatMap(([id, one]) => (one ? [id] : [])).join('\n'), clean: ids.every((id) => empty.get(id) !== false) }
}

const openStills = async (what) => (await import('./liftStills.mjs')).openLiftStills(what)
// a slate larger than this is not drawn a second time for its small pictures: they stay the flat ones, leaning
const STILLS_MOST = 400
/**
 * steps: the deck's steps as they play, each with its lift. boardBoxes: where boards lie (a step that shows one plays in 2D). slate: what the stage draws
 * ({ options, nodes }); engine: the slate the small pictures are drawn from. edits: useSceneEdits. onAsk(ask): what the chat
 * can ask too (liftApply.mjs). onTake([step]): deletes steps. onNotes('make' | 'show', step, ids): one more after that step on these notes, or that
 * step on them; chosen: the notes chosen on the slate before. more: there are steps Slatebox would put in 3D too, were it asked for the whole talk. planned(index): the lift Slatebox would give a flat step, or null. onRoom(room): where the
 * stage and the controls go. deck: what the steps are of, for the small pictures of steps not on screen; stills: openLiftStills (liftStills.mjs). uncopied: how a talk with no saved copy yet gets one, or null (SceneSaved.jsx). published: visitors have this version, as it was published. list: on a phone it opens with all steps, not with the one on screen. player: BasePresent's own { goTo, stage }.
 */
export default function SceneEditor({ steps, current, boardBoxes, slate, engine, ground, player, frame, edits, planned, more = false, onAsk, onRoom, onClose, onTake, onNotes, chosen = [], busy = false, list = false, deck = null, uncopied = null, published = false, stills = openStills }) {
  const theme = useTheme()
  const [phone, setPhone] = useState(() => window.matchMedia(PHONE_QUERY).matches)
  const [size, setSize] = useState(null)
  const [tab, setTab] = useState('Angle')
  const [added, setAdded] = useState(null) // the step Add after made last
  const [copying, setCopying] = useState(null)
  const [choosing, setChoosing] = useState(null) // the steps to delete
  const [picking, setPicking] = useState(null) // { kind: 'make' | 'show', ids }: the notes a step is to show
  const [menu, setMenu] = useState(false)
  const [playing, setPlaying] = useState(null)
  const [listed, setListed] = useState(list) // on a phone: all steps, or the one on screen
  const root = useRef(null)
  const index = playing ?? Math.max(0, current)
  const boards = boardSteps(steps, boardBoxes)
  const step = steps[index] || {}
  const raw = cleanLift(step.lift)
  const lift = liftedStep(step)
  const board = boards.has(index)
  const dark = darkBackground(ground)

  // ── where everything goes ──
  useLayoutEffect(() => {
    const el = frame.current?.parentElement
    if (!el) return undefined
    const measure = () => { setSize({ width: el.clientWidth, height: el.clientHeight }); setPhone(window.matchMedia(PHONE_QUERY).matches) }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  const seen = useShape(), { shaped: asVideo, covered } = seen
  const layout = useMemo(() => (size && !phone ? sceneLayout(size, asVideo?.page) : null), [size, phone, asVideo])
  // (steps are chosen in the strip: where there is none, in a window made low meanwhile, nobody is asked to; and it is seen there as it is shown)
  const low = Boolean(layout?.low), shaped = low ? null : asVideo
  useEffect(() => { if (low) { setCopying(null); setChoosing(null) } }, [low])
  const colors = barColors(theme)
  const back = theme.palette.mode === 'dark' ? '#101b15' : '#e4e8d9'
  const sheet = size ? Math.round(Math.min(size.height * 0.56, 452)) : 0
  useLayoutEffect(() => {
    if (!size) return undefined
    onRoom(phone ? { inset: sheet } : { stage: layout.stage, bar: layout.bar, ground: back, shaped: shaped && { ...shaped, scale: layout.stage.width / shaped.page.w, covered } })
    // the way out stays in the stage's own corner
    const paper = frame.current?.closest('.MuiDialog-paper')
    if (paper && layout) {
      paper.style.setProperty('--sb-stage-top', `${layout.stage.top + 10}px`)
      paper.style.setProperty('--sb-stage-right', `${size.width - layout.stage.left - layout.stage.width + 10}px`)
    }
    return () => { paper?.style.removeProperty('--sb-stage-top'); paper?.style.removeProperty('--sb-stage-right') }
  }, [layout, phone, sheet, back, covered])
  useEffect(() => () => onRoom(null), [])
  useEffect(() => { root.current?.querySelector('[data-scene-panel]')?.focus({ preventScroll: true }) }, [phone])

  // ── the hand ──
  const latest = useRef(null)
  latest.current = { index, raw, board, edits, planned, steps }
  const hands = useMemo(() => sceneHands({
    scene: () => player.current?.stage?.()?.scene() ?? null,
    index: () => latest.current.index,
    lift: () => latest.current.raw,
    start: async () => { const { raw: own, board: flat, index: at } = latest.current; if (flat) return null; if (own) { const { off: _off, ...was } = own; return was } return latest.current.planned(at) },
    done: ({ step: at, set, unset }) => latest.current.edits.change({ scenes: [{ step: at, set, unset }] }),
    rest: () => angleOf(latest.current.raw, { place: placeInRun(latest.current.steps, latest.current.index) }),
  }), [])
  useEffect(() => {
    let frameId = 0
    const each = () => { hands.follow(); frameId = requestAnimationFrame(each) }
    frameId = requestAnimationFrame(each)
    return () => { cancelAnimationFrame(frameId); void hands.letGo() }
  }, [hands])
  /** What keys changed a moment ago comes first, whatever is pressed next. */
  const then = (go) => { const wait = hands.letGo(); if (wait) void wait.then(go); else go() }
  const ask = (what) => { void hands.letGo(); return onAsk(what) }

  // What turns and lights a scene by hand is a small file of the engine's, fetched once a step is up and still: null until then,
  // false where it cannot be had. Then the named angles and the looks are what there is.
  const [free, setFree] = useState(null)
  useEffect(() => {
    if (!lift || free || playing !== null) return undefined
    let on = true
    const wait = setTimeout(async () => { const got = await player.current?.stage?.()?.scene()?.open?.(); if (on && got) setFree(got.free) }, (lift.glide?.ms ?? LIFT_MS) + 250)
    return () => { on = false; clearTimeout(wait) }
  }, [index, Boolean(lift), free, playing])
  const [autoLook, setAutoLook] = useState(null)
  useEffect(() => { setAutoLook((lift && player.current?.stage?.()?.scene()?.look?.(true)) || null) }, [index, lift, free, ground])

  const set = (fields, unset = []) => then(() => edits.change({ scenes: [{ step: index, set: fields, unset: [...unset, 'off'] }] }))
  const flat = () => then(() => edits.change({ scenes: [{ step: index, set: { off: true }, unset: [] }] }))
  // A slate of plates with notes on them: its layers come apart, and go back to how the step moved before.
  const layered = useMemo(() => Boolean(lift) && pullsApart(slate, steps, index), [slate, steps, index, Boolean(lift)])
  const apart = lift?.move === 'layers', moved = lift?.auto?.move
  const pull = () => (!apart ? set({ move: 'layers' }) : moved && moved !== 'layers' ? set({ move: moved }) : set({}, ['move']))
  const undo = () => then(() => latest.current.edits.undo())
  const play = async () => {
    const stage = player.current?.stage?.()
    if (!stage || playing !== null) return
    setPlaying(index)
    try {
      const scene = stage.scene()
      if (scene) await scene.jump(index - 1); else await stage.goTo(index - 1, { instant: true })
      await new Promise((go) => { setTimeout(go, 350) })
      await stage.goTo(index)
    } finally { setPlaying(null) }
  }

  // ── the hand on the slate itself ──
  const over = useRef(null)
  useEffect(() => {
    const el = over.current
    if (!el || phone) return undefined
    const fingers = new Map()
    let from = null
    const apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y) }
    const down = (event) => {
      if (event.button || latest.current.board) return
      el.setPointerCapture(event.pointerId)
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      hands.take()
      from = fingers.size === 2 ? { apart: apart() } : { x: event.clientX, y: event.clientY }
    }
    const moved = (event) => {
      if (!fingers.has(event.pointerId) || !from) return
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY })
      if (fingers.size === 2) { const k = apart() / Math.max(1, from.apart); hands.move((was) => ({ near: Math.min(2.5, Math.max(0.5, was.near * k)) })); return }
      if (from.apart) return
      const dx = event.clientX - from.x, dy = event.clientY - from.y
      if (!from.gone && Math.hypot(dx, dy) < 3) return // a press is not a turn
      from.gone = true
      const { width, height } = el.getBoundingClientRect()
      const k = (v) => Math.min(1, Math.max(-1, v))
      if (event.shiftKey) hands.move((was) => ({ x: k(was.x + dx / (width / 2)), y: k(was.y - dy / (height / 2)) }))
      else hands.move((was) => dragged(was, dx, dy), { free: event.altKey })
    }
    const up = (event) => { fingers.delete(event.pointerId); if (!fingers.size) { from = null; void hands.letGo() } }
    const lost = (event) => { fingers.delete(event.pointerId); if (!fingers.size) { from = null; void hands.cancel() } }
    const wheel = (event) => {
      if (latest.current.board || !liftedStep({ lift: latest.current.raw })) return
      event.preventDefault()
      const by = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0018))
      hands.nudge((_from, at) => ({ near: Math.min(2.5, Math.max(0.5, at.near * by)) }), { quiet: 260 })
    }
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', moved)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', lost)
    el.addEventListener('wheel', wheel, { passive: false })
    return () => { for (const [name, fn] of [['pointerdown', down], ['pointermove', moved], ['pointerup', up], ['pointercancel', lost], ['wheel', wheel]]) el.removeEventListener(name, fn) }
  }, [hands, phone, layout === null])

  // ── keys ──
  const away = async () => {
    if (await hands.leave()) return
    if (menu) setMenu(false)
    else if (copying) setCopying(null)
    else if (choosing) setChoosing(null)
    else if (picking) setPicking(null)
    else onClose()
  }
  const keys = useRef(null)
  keys.current = { away, undo }
  useEffect(() => {
    const key = (event) => {
      if (document.querySelector('.MuiPopover-root')) return
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); void keys.current.away() }
      else if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z' && !/^(INPUT|TEXTAREA)$/.test(event.target.tagName + (event.target.type === 'range' ? 'range' : ''))) { event.preventDefault(); event.stopPropagation(); keys.current.undo() }
    }
    const out = (event) => { event.preventDefault(); void keys.current.away() }
    document.addEventListener('keydown', key, true)
    document.addEventListener(PRESENTER_ESCAPE, out)
    return () => { document.removeEventListener('keydown', key, true); document.removeEventListener(PRESENTER_ESCAPE, out) }
  }, [])
  // another step: what was being chosen for the last one is over
  useEffect(() => { setCopying(null); setChoosing(null); setPicking(null); setMenu(false) }, [index])
  // done choosing steps: the keys go on from the button that began it, wherever what they were on has gone
  const chose = useRef(false)
  useEffect(() => {
    if (!copying && chose.current && (document.activeElement === document.body || root.current?.contains(document.activeElement))) root.current?.querySelector('[data-scene-copy]')?.focus({ preventScroll: true })
    chose.current = Boolean(copying)
  }, [Boolean(copying)])

  // ── the small pictures ──
  const [thumbs, setThumbs] = useState({})
  const shape = steps.map((one) => `${stepKey(one)} ${one.box ? Object.values(one.box).map(Math.round) : ''}`).join('|')
  const { hidden, drawn, clean } = useHiddenHere(engine, slate)
  useEffect(() => {
    setThumbs({ hidden })
    return flatThumbs({ engine: engine?.v2 ?? engine, steps, draw: (k, url) => setThumbs((was) => (was.hidden === hidden ? { ...was, [k]: url } : was)) })
  }, [shape, hidden])
  const urls = useRef(new Map())
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])
  const [scenes, setScenes] = useState({}) // by step: the last picture of its scene
  const there = useRef(true)
  useEffect(() => { there.current = true; return () => { there.current = false } }, [])
  const keep = (k, blob, of) => {
    if (!there.current) return
    const url = URL.createObjectURL(blob), was = urls.current.get(k)
    urls.current.set(k, url)
    setScenes((all) => ({ ...all, [k]: { url, ...of } }))
    if (was) setTimeout(() => URL.revokeObjectURL(was), 1000) // (once the new one is drawn)
  }
  const scened = JSON.stringify(lift)
  useEffect(() => {
    // (on a phone the scene stands above the sheet: a picture of it would be mostly empty; one in a video's shape is not the strip's)
    if (!lift || playing !== null || !clean || phone || shaped) return undefined
    let on = true, wait = 0
    const take = async (more) => {
      if (hands.held()) return
      const blob = await player.current?.stage?.()?.scene()?.picture(THUMB.width, THUMB.height)
      if (!on) return
      // (a stage that is being set up again, for a slate that changed, is not up yet)
      if (!blob?.size) { if (more) wait = setTimeout(take, 900, more - 1); return }
      keep(index, blob, { scened, key: stepKey(step), hidden, drawn })
    }
    wait = setTimeout(take, (lift.glide?.ms ?? LIFT_MS) + 900, 6)
    return () => { on = false; clearTimeout(wait) }
  }, [index, scened, playing, shape, hidden, drawn, clean, phone, Boolean(shaped)])
  /** A step's scene as it was last seen: of the same notes, with nothing in it that is hidden now. `now`: and the very scene it has. */
  const pictureOf = (k, now = false) => { const mine = scenes[k], one = liftedStep(steps[k]); return mine && one && mine.hidden === hidden && mine.drawn === drawn && mine.key === stepKey(steps[k]) && (!now || mine.scened === JSON.stringify(one)) ? mine.url : null }
  latest.current.pictureOf = pictureOf
  // The steps in 3D that are not on screen: drawn one after another on a second stage nobody sees, while nothing is held or played.
  const queue = useRef(Promise.resolve())
  const lifts = JSON.stringify(steps.map(liftedStep))
  useEffect(() => {
    if (!deck || phone || playing !== null || !clean || (slate?.nodes?.length ?? 0) > STILLS_MOST) return undefined
    const has = (k) => latest.current.pictureOf(k, true)
    // the nearest first; the one on screen has its own picture taken there
    const far = (k) => Math.abs(k - index) || Infinity
    const due = steps.flatMap((_one, k) => (!boards.has(k) && liftedStep(steps[k]) && !has(k) ? [k] : [])).sort((a, b) => far(a) - far(b))
    if (!due.length) return undefined
    let on = true
    const calm = async (ms) => { do await new Promise((go) => { setTimeout(go, ms) }); while (on && hands.held()) }
    const draw = async () => {
      await calm(700)
      if (!on) return
      const second = await stills({ engine: null, slateJSON: slate, deck: { ...deck, steps } }).catch(() => null)
      try {
        for (const k of due) {
          // (the one on screen is about to have its own)
          for (let n = 0; n < 12 && on && latest.current.index === k && !has(k); n += 1) await calm(250)
          if (!on || !second) return
          if (has(k)) continue
          const blob = await second.picture(k, THUMB.width, THUMB.height).catch(() => null)
          if (on && blob) keep(k, blob, { scened: JSON.stringify(liftedStep(steps[k])), key: stepKey(steps[k]), hidden, drawn })
          await calm(120)
        }
      } finally { second?.close() }
    }
    queue.current = queue.current.then(draw)
    return () => { on = false }
  }, [lifts, playing, shape, hidden, drawn, clean, phone])
  const shown = steps.map((_one, k) => pictureOf(k) ?? (thumbs.hidden === hidden ? thumbs[k] : undefined))
  // until its scene is drawn a step in 3D has its flat picture, leaning as it will
  const leaning = new Set(phone ? [] : steps.flatMap((one, k) => (liftedStep(one) && !boards.has(k) && !pictureOf(k) ? [k] : [])))

  const copy = () => { ask({ want: 'copy', step: index, to: [...copying].sort((a, b) => a - b) }); setCopying(null) }
  const check = useCallback((k) => setCopying((was) => { const next = new Set(was); if (next.has(k)) next.delete(k); else next.add(k); return next }), [])
  const pick = (kind) => { setCopying(null); setChoosing(null); setPicking({ kind, ids: new Set(kind === 'show' ? [step.nodeIds ?? []].flat().map(String) : chosen) }) }
  const showNotes = () => { const { kind, ids } = picking; setPicking(null); void hands.letGo(); void onNotes(kind, index, [...ids]) }
  const take = (list) => { setChoosing(null); void hands.letGo(); void onTake(list) }
  const mark = useCallback((k) => setChoosing((was) => { const next = new Set(was); if (next.has(k)) next.delete(k); else next.add(k); return next }), [])
  const adds = lift && !board && mayAddScene(steps, index) // (where it cannot, a press says why)
  // (the added step is the same view once more: the angle is what comes next)
  const add = async () => { if (await ask({ want: 'add', step: index })) { setAdded(index + 1); setTab('Angle'); player.current?.goTo(index + 1) } }
  const again = added === index && lift && sameView(lift, liftedStep(steps[index - 1]))
  // (of a step that shows a board the answer is why it stays in 2D)
  const flip = (k) => ask({ want: liftedStep(steps[k]) ? 'off' : 'on', step: k })
  // one press for the whole talk, as long as nobody has begun to direct it: with no step in 3D, or the first one just put there
  const byHand = setByHand(lift)
  const wholeTalk = more && (!lift || (liftedSteps(steps).length === 1 && !byHand)) && <button type="button" className="sb-scene-plain" disabled={busy} onClick={() => ask({ want: 'on', whole: true, quiet: false })} data-scene-whole>{WHOLE_TALK}</button>
  const rising = copying ? [...copying].filter((k) => !liftedStep(steps[k])).sort((a, b) => a - b) : []

  const head = (title, more = null) => (
    <header>
      {more}
      <h2>{title}</h2>
      <button type="button" className="sb-scene-icon" aria-label="Undo" title="Undo" disabled={!edits.canUndo} onClick={undo} data-scene-undo><Icon name="undo" /></button>
      <button type="button" className="sb-scene-icon" aria-label="Close" title="Close" onClick={onClose} data-scene-close><Icon name="close" /></button>
    </header>
  )
  const saved = <SceneSaved edits={edits} copy={uncopied} published={published} />, trouble = (uncopied || edits.words) && saved
  const backToAuto = (list) => (
    <div className="sb-scene-auto">
      <button type="button" className="sb-scene-quiet" aria-haspopup="menu" aria-expanded={menu} onClick={() => setMenu(!menu)} data-scene-auto><Icon name="auto" size={16} />Back to automatic</button>
      {menu && (
        <div className="sb-scene-menu" role="menu">
          <button type="button" role="menuitem" onClick={() => { setMenu(false); ask({ want: 'auto', step: index }) }}>This step</button>
          <button type="button" role="menuitem" onClick={() => { setMenu(false); ask({ want: 'auto', all: true }) }}>All steps</button>
        </div>
      )}
      {list}
    </div>
  )

  if (!size) return null
  if (phone) return (
    <div ref={root} className="sb-scenes phone" data-scene-editor style={colors}>
      <section className="sb-scene-sheet" data-scene-panel tabIndex={-1} aria-label={ANGLE_AND_LIGHT} style={{ height: sheet }}>
        {listed ? <>
          {head('Steps')}
          <ol className="sb-scene-list">
            {steps.map((one, k) => (
              <li key={`${k} ${stepKey(one)}`}><button type="button" aria-current={k === index ? 'step' : undefined} onClick={() => { player.current?.goTo(k); setListed(false) }}>
                <b>{k}</b><span className="sb-scene-thumb" style={shown[k] ? { backgroundImage: `url(${shown[k]})` } : undefined} /><span className="sb-scene-words">{wordsOf(one) || stepName(k)}</span>
              </button><Mark step={k} lift={liftedStep(one)} board={boards.has(k)} onClick={() => flip(k)} /></li>
            ))}
          </ol>
          {wholeTalk}
          {trouble}
        </> : <>
          {head(index ? `Step ${index} of ${steps.length - 1}` : stepName(0), <button type="button" className="sb-scene-icon first" aria-label="All steps" onClick={() => setListed(true)}><Icon name="back" /></button>)}
          <div className="sb-scene-body">
            <Switch3D lift={lift} board={board} hands={hands} step={index} onAsk={ask} />
            {lift ? <>
              <div className="sb-scene-five" role="group" aria-label="Seen from"><Stops lift={lift} seen={{}} flat={false} onSet={set} onFlat={flat} /></div>
              <Looks lift={lift} dark={dark} auto={autoLook} onSet={set} />
              {wholeTalk || (byHand && backToAuto())}
            </> : <p className="sb-scene-hint">{board ? BOARD_2D : 'This step plays in 2D. In 3D you can turn its camera and set its light.'}</p>}
            {trouble}
            <p className="sb-scene-hint">Turn the camera freely on a larger screen.</p>
          </div>
        </>}
      </section>
    </div>
  )

  return (
    <div ref={root} className="sb-scenes" data-scene-editor data-scene-busy={busy || undefined} style={colors}>
      <div ref={over} className="sb-scene-over" data-scene-stage data-board={board || undefined} style={layout.stage}><Said key={added ?? 'first'} hands={hands} ready={Boolean(lift && free && (again || !lift.set) && !copying && !choosing)} words={again ? `The same view as ${stepName(index - 1).toLowerCase()}. Drag to turn it` : undefined} /></div>
      {layout.shapes && <SceneShapes seen={seen} box={layout.shapes} deck={deck} slate={slate} index={index} />}
      {layout.strip && <Strip steps={steps} current={index} boards={boards} thumbs={shown} leaning={leaning} copying={copying ?? choosing} any={Boolean(choosing)} box={layout.strip} onGo={(k) => player.current?.goTo(k)} onCheck={choosing ? mark : check}
        onJoint={(k) => { player.current?.goTo(k); setTab('Move') }}
        onFlip={flip} />}
      {layout.total && <p className="sb-scene-total" style={layout.total} title="How long it is when it plays by itself" data-scene-total><b>{lengthOf(steps)}</b><span>in all</span></p>}
      {picking && <NotePicker slate={slate} engine={engine} ground={ground} box={layout.stage} ids={picking.ids} hidden={hidden} onChange={(ids) => setPicking((was) => was && { ...was, ids })} />}
      {layout.tools && <div className="sb-scene-tools" role="group" aria-label="Which steps there are" style={layout.tools}>
        <button type="button" aria-pressed={picking?.kind === 'make'} disabled={busy} onClick={() => pick('make')} data-step-add title="One more after this one, on the notes you choose"><Icon name="add" size={15} />Add a step</button>
        <button type="button" aria-pressed={picking?.kind === 'show'} disabled={busy} onClick={() => pick('show')} data-step-notes title="Choose which notes this step shows"><Icon name="notes" size={15} />Its notes</button>
        <button type="button" aria-pressed={Boolean(choosing)} disabled={busy || steps.length < 2} onClick={() => { setCopying(null); setPicking(null); setChoosing(choosing ? null : new Set()) }} data-steps-choose title="Delete several steps at once"><Icon name="check" size={15} />Choose steps</button>
      </div>}
      <section className={`sb-scene-panel${layout.tight ? ' tight' : ''}${layout.tiny ? ' tiny' : ''}${layout.held ? ' held' : ''}${layout.snug ? ' snug' : ''}`} data-scene-panel tabIndex={-1} aria-label={ANGLE_AND_LIGHT} style={layout.panel}>
        {head(stepName(index))}
        {!picking && !choosing && <Switch3D lift={lift} board={board} hands={hands} step={index} onAsk={ask} />}
        {lift && !copying && !picking && !choosing && !layout.tight && wholeTalk}
        {picking ? <>
          <div className="sb-scene-body ruled">
            <div><h2>{picking.kind === 'make' ? 'Choose the notes of the new step' : `Choose what ${stepName(index).toLowerCase()} shows`}</h2><p className="sb-scene-hint">Press notes on the slate, or drag a frame around them.</p></div>
            <p className="sb-scene-hint" role="status" data-notes-chosen>{picking.ids.size ? `${picking.ids.size} note${picking.ids.size === 1 ? ' is' : 's are'} chosen.` : 'No note is chosen yet.'}</p>
            {picking.ids.size > 0 && <button type="button" className="sb-scene-plain" onClick={() => setPicking({ ...picking, ids: new Set() })}>Choose none</button>}
          </div>
          <footer>
            <button type="button" className="sb-scene-go" disabled={!picking.ids.size} onClick={showNotes} data-notes-show>{picking.kind === 'make' ? 'Add the step' : 'Show these notes'}</button>
            <button type="button" className="sb-scene-plain" onClick={() => setPicking(null)}>Cancel</button>
          </footer>
        </> : choosing ? <>
          <div className="sb-scene-body ruled">
            <div><h2>Delete steps</h2><p className="sb-scene-hint">Choose steps in the strip below. Their notes stay on the slate.</p></div>
            <button type="button" className="sb-scene-plain" onClick={() => take(steps.map((_one, k) => k).filter((k) => k !== index))} data-steps-one>Start with one step</button>
            <p className="sb-scene-hint">{`Keeps ${stepName(index).toLowerCase()} and deletes the ${steps.length === 2 ? 'other one' : `other ${steps.length - 1}`}. Undo brings them back.`}</p>
            {choosing.size === steps.length && <p className="sb-scene-hint" role="status">A presentation keeps at least one step.</p>}
          </div>
          <footer>
            <button type="button" className="sb-scene-go" disabled={!choosing.size || choosing.size === steps.length} onClick={() => take([...choosing].sort((a, b) => a - b))} data-steps-delete>{choosing.size ? `Delete ${choosing.size} step${choosing.size === 1 ? '' : 's'}` : 'Delete'}</button>
            <button type="button" className="sb-scene-plain" onClick={() => setChoosing(null)}>Cancel</button>
          </footer>
        </> : copying ? <>
          <div className="sb-scene-body ruled">
            <div><h2>Copy this scene to</h2><p className="sb-scene-hint">Choose steps in the strip below.</p></div>
            <button type="button" className="sb-scene-plain" onClick={() => setCopying(new Set(liftedSteps(steps).filter((k) => k !== index && !boards.has(k))))}>Choose all 3D steps</button>
            <ul className="sb-scene-checks">{['Angle', 'Light', 'What is behind'].map((what) => <li key={what}><Icon name="check" size={16} width={2.8} />{what}</li>)}</ul>
            <p className="sb-scene-hint">How close it is, where you moved its picture, and how the presentation gets there stay each step&apos;s own.{rising.length > 0 && ` ${stepNames(rising)} ${rising.length === 1 ? 'is' : 'are'} in 2D now and ${rising.length === 1 ? 'becomes' : 'become'} 3D.`}</p>
          </div>
          <footer>
            <button type="button" className="sb-scene-go" disabled={!copying.size} onClick={copy} data-scene-copy-now>{copying.size ? `Copy to ${copying.size} step${copying.size === 1 ? '' : 's'}` : 'Copy'}</button>
            <button type="button" className="sb-scene-plain" onClick={() => setCopying(null)}>Cancel</button>
          </footer>
        </> : lift ? <>
          <div className="sb-scene-tabs" role="tablist" aria-label="This scene">
            {['Angle', 'Light', 'Space', 'Move'].map((name, k, all) => <button key={name} type="button" role="tab" id={`sb-scene-tab-${name}`} aria-selected={tab === name} aria-controls="sb-scene-tab" tabIndex={tab === name ? 0 : -1} onClick={() => setTab(name)}
              onKeyDown={(event) => { const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key]; if (!by) return; event.preventDefault(); const next = all[(k + by + 4) % 4]; setTab(next); document.getElementById(`sb-scene-tab-${next}`)?.focus() }}>{name}</button>)}
          </div>
          <div className="sb-scene-body" role="tabpanel" id="sb-scene-tab" aria-labelledby={`sb-scene-tab-${tab}`}>
            {tab === 'Angle' && <>
              <div className="sb-scene-three" role="group" aria-label="Seen from"><Stops lift={lift} seen={hands.get()} onSet={set} onFlat={flat} /></div>
              {free === false ? <p className="sb-scene-hint">Turning the camera freely could not be loaded. Close this panel and open it to try again.</p> : <>
                <div className="sb-scene-dials"><Turntable hands={hands} /><LeanArc hands={hands} /></div>
                <Closer hands={hands} />
                {(layered || apart) && <button type="button" className="sb-scene-plain" title={apart ? 'Put the layers back on each other' : 'Each plate of this step rises above the one below it'} onClick={pull} data-scene-layers><Icon name="layers" size={15} />{apart ? 'Put the layers together' : 'Pull the layers apart'}</button>}
                {lift.x || lift.y
                  ? <button type="button" className="sb-scene-plain" title="Put the picture back in the middle" onClick={() => set({}, ['x', 'y'])} data-scene-center><Icon name="center" size={15} />Center</button>
                  : !apart && <p className="sb-scene-hint">Or drag the slate: the camera turns, the notes stay as they are. Shift and drag to move it, scroll to come closer.</p>}
              </>}
            </>}
            {tab === 'Light' && <><Looks lift={lift} dark={dark} auto={autoLook} onSet={set} />{free !== false && <><LightPad hands={hands} /><LightSliders hands={hands} /></>}</>}
            {tab === 'Space' && <Space key={`space-${index}`} lift={lift} slate={slate} ground={ground} hands={free ? hands : null} onSet={set} />}
            {tab === 'Move' && <Move key={`move-${index}`} lift={lift} step={index} playing={playing !== null} onSet={set} onPlay={play} />}
          </div>
          <footer>
            {trouble}
            <div className="sb-scene-two">
              {!low && <button type="button" className="sb-scene-plain" onClick={() => setCopying(new Set())} data-scene-copy><Icon name="copy" size={15} />Copy to steps</button>}
              <button type="button" className="sb-scene-plain" aria-disabled={!adds || undefined} onClick={add} title="These notes once more, from another side" data-scene-add><Icon name="add" size={15} />Add after</button>
            </div>
            {byHand && backToAuto()}
            {low && <p className="sb-scene-hint">Choose and copy steps on a larger screen.</p>}
            {!trouble && saved}
          </footer>
        </> : <>
          <p className="sb-scene-hint">{board ? BOARD_2D : 'This step plays in 2D. Choose 3D, or drag the slate, to turn the camera, set the light and choose what is behind.'}</p>
          {wholeTalk}
          {trouble}
        </>}
      </section>
    </div>
  )
}
