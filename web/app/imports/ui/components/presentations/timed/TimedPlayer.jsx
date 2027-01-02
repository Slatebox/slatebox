// A published presentation that has a timetable, played by it (docs/presentation-timetable.md): the page's stage, its few
// controls, its captions, and, stopped, the line that says what is on screen with the way to try it. Fetched only for such a presentation.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Slatebox } from 'slateboxjs'
import '../../../../api/client/stickyShape'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import PauseIcon from '@mui/icons-material/Pause'
import ReplayIcon from '@mui/icons-material/Replay'
import ScenesIcon from '@mui/icons-material/FormatListBulleted'
import CaptionsIcon from '@mui/icons-material/ClosedCaption'
import NoCaptionsIcon from '@mui/icons-material/ClosedCaptionDisabled'
import SoundIcon from '@mui/icons-material/VolumeUp'
import NoSoundIcon from '@mui/icons-material/VolumeOff'
import FullIcon from '@mui/icons-material/Fullscreen'
import SmallIcon from '@mui/icons-material/FullscreenExit'
import CloseIcon from '@mui/icons-material/Close'
import { inFrame } from '../../../../api/common/made-with.mjs'
import { cleanTimetable } from '../../../../api/common/presentation-timetable.read.mjs'
import { solidsHere } from '../../../../api/common/solids/flag.mjs'
import { plainBackground, plainColor, plainFont } from '../../../../api/common/svg-values.mjs'
import { loadLift } from '../liftLoader.mjs'
import { mountLiveDeck } from '../livePresenter.mjs'
import { isTall } from '../presentationCamera.mjs'
import { isStacked } from '../presentationDrill.mjs'
import { publishedLook } from '../libraryPlay.mjs'
import { saysItself } from '../presentationBake.mjs'
import { createDrive } from './drive.mjs'
import { readFilm } from './film.mjs'
import { linesOf } from './lines.mjs'
import { createPlayer } from './player.mjs'
import './timed.css'

/** Playing, the controls leave the picture alone after this long, in ms. */
const QUIET = 2600
/** How long a press waits for the 3D of the first steps, in ms: later than that it begins flat. */
const WAIT = 9000
/** After a press that plays it, the picture takes no other one for this long, in ms: the second half of a double press is no Pause. */
const AGAIN = 700
/** How long it says that it can be stopped, in seconds; the second time not before LATER. */
const ASKS = 4, LATER = 10
const clockOf = (second) => { const s = Math.floor(second + 0.01); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }

/** A step as a screen held upright has it, where its timetable says so: seen another way, holding other notes, with other ones out of sight. */
const upright = (step, { lift, hold, hide = [], show = [] }) => ({ ...step, ...(hold && { nodeIds: hold }), ...(step.lift && lift && { lift: { ...step.lift, ...lift } }), hide: [...new Set([...(step.hide ?? []).map(String), ...hide])].filter((id) => !show.includes(id)) })
/** What of a row plays by a clock: { deck, film }, or null, and then it plays by its steps. tall: on a screen held upright. */
export function timedOf(row, tall = false) {
  if (!row?.timetable) return null
  const deck = publishedLook(row)?.deck, timetable = deck && cleanTimetable(row.timetable, row.deck?.steps ?? row.viewpoints, { given: true })
  if (!timetable || deck.steps.length !== timetable.steps.length || isStacked(deck, null)) return null
  return { deck: tall ? { ...deck, steps: deck.steps.map((step, k) => (timetable.steps[k].tall ? upright(step, timetable.steps[k].tall) : step)) } : deck, film: readFilm(timetable) }
}
const held = () => isTall({ w: window.innerWidth, h: window.innerHeight })
/** When somebody who hasn't stopped it yet is told that they can: as it begins, and once more in the step in 3D that is on longest. → [[from, to]…] */
const asksAt = (deck, { steps, seconds }) => {
  const long = steps.map(({ from }, k) => (deck.steps[k].lift && from > LATER && k < steps.length - 1 ? steps[k + 1].from - from : 0)), most = Math.max(...long), from = most > 0 ? steps[long.indexOf(most)].from : 0
  return [[0, Math.min(ASKS, seconds / 2)], ...(most > 0 ? [[from + 0.5, from + 0.5 + Math.min(ASKS, most - 0.5)]] : [])]
}
const notesOf = (slateJSON) => { try { return JSON.parse(slateJSON).nodes ?? [] } catch { return [] } }
/** The note at the end can be typed in where it stands, if it is this large there, in pixels, with letters of this size. */
const ROOM = { width: 150, height: 56, letters: 13 }

/** The slate itself, opened at what is on screen (note-focus.mjs, asks3d): all of a large slate at once shows nobody the part they asked for. */
const partOf = (href, stage) => {
  const note = href && stage && stage.about()
  return note && /^[\w.:-]{1,128}$/.test(note) ? `${href}?note=${encodeURIComponent(note)}${stage.solid() ? '&view=3d' : ''}` : href
}

const Button = ({ say, on, at, children, ...rest }) => <button ref={at} type="button" className="sbt-button" aria-label={say} title={say} aria-pressed={on} {...rest}>{children}</button>

/**
 * row: presentations.forPlayer's; slateHref: the slate itself, where anybody may open it, else null; ending: what the page has for its last moment
 * onFailed: it cannot be shown by its timetable (the page plays it by its steps then); onClose: null in a frame of another page
 * muted: whether this person silenced this presentation before; onSound(on): they turned its sound on or off
 */
export default function TimedPlayer({ row, slateHref = null, ending = null, muted = false, onSound = () => {}, onReady = () => {}, onFailed = () => {}, onClose = null }) {
  const [tall, setTall] = useState(held), timed = useMemo(() => timedOf(row, tall), [row, tall]), { deck, film } = timed || {}
  const { slateJSON, name = '' } = row
  const box = useRef(null), host = useRef(null), slider = useRef(null), clock = useRef(null), playButton = useRef(null), foot = useRef(null)
  const player = useRef(null), stage = useRef(null), sliding = useRef(false), left = useRef(null), pressed = useRef(0), knows = useRef(false), came = useRef(true), silent = useRef(muted)
  const [state, setState] = useState({ playing: false, started: false, sound: true })
  const [ready, setReady] = useState(false), [solid, setSolid] = useState(false)
  const [scene, setScene] = useState(-1), [step, setStep] = useState(0), [caption, setCaption] = useState(''), [spoken, setSpoken] = useState(false), [asks, setAsks] = useState(false)
  const [captions, setCaptions] = useState(true), [list, setList] = useState(false), [awake, setAwake] = useState(true), [full, setFull] = useState(false)
  const [words, setWords] = useState(''), [spot, setSpot] = useState(null)
  // What is said of each step, and which of it has to be written under the picture: words that stand on the slate aren't said again there.
  const lines = useMemo(() => (deck ? linesOf(deck.steps, row.showNarrative && !saysItself(deck) ? row.viewpoints?.map(({ narrative }) => narrative) : null, notesOf(slateJSON)) : []), [deck, row, slateJSON])
  const captioned = Boolean(film?.timetable.captions), written = captioned || lines.some((line) => line.written)
  const framed = useMemo(() => inFrame(), [])
  const scenes = film?.scenes ?? [], now = scenes[scene], hasSound = Boolean(film?.timetable.music || film?.timetable.hits)
  const hold = useRef({}); hold.current = { onReady, onFailed, state, list, ready }

  useEffect(() => {
    if (!timed) { hold.current.onFailed(); return undefined }
    let gone = false, mounted = null, sized = null
    setReady(false)
    const loading = hasSound ? import('./sound.mjs').catch(() => null) : null, was = {}
    void (async () => {
      // (a step with nothing written under its picture has the whole screen; the last one keeps clear of the bar when its note is typed in, unless its frame was made as the screen)
      const clear = (step, k) => captioned || lines[k].written || Boolean(film.timetable.end && k === deck.steps.length - 1 && !(step.camera?.fill >= 1))
      const seen = { ...deck, steps: deck.steps.map((step, k) => (clear(step, k) ? step : { ...step, camera: { ...step.camera, whole: true } })) }, asking = asksAt(deck, film)
      mounted = await mountLiveDeck({ host: host.current, Slatebox, slateJSON, deck: seen, name, timed: createDrive({ film }), lift: solidsHere() ? { load: loadLift, onLift: () => {} } : null })
      if (gone) { mounted.timed?.destroy(); mounted.destroy(); return }
      mounted.setLifts?.(deck.steps.map(({ lift }) => lift))
      const bar = foot.current?.querySelector('.sbt-bar')?.getBoundingClientRect()
      if (bar && seen.steps.some(({ camera }) => !camera?.whole)) mounted.setInset(Math.round(bar.height + 24))
      stage.current = mounted.timed
      const made = await loading
      if (gone) { mounted.timed.destroy(); mounted.destroy(); return }
      const Context = window.AudioContext || window.webkitAudioContext
      let sounds = null
      const time = (t) => {
        if (slider.current) { if (!sliding.current) slider.current.value = String(t); slider.current.style.setProperty('--sbt-at', String(t / film.seconds)); slider.current.setAttribute('aria-valuetext', `${clockOf(t)} of ${clockOf(film.seconds)}${scenes[film.sceneAt(t)] ? `, ${scenes[film.sceneAt(t)].title}` : ''}`) }
        if (clock.current && clock.current.textContent !== clockOf(t)) clock.current.textContent = clockOf(t)
        const here = stage.current.now(), at = film.sceneAt(t)
        if (was.at !== at) setScene(was.at = at)
        if (was.step !== here.step) setStep(was.step = here.step)
        if (was.caption !== here.caption) setCaption(was.caption = here.caption)
        const spoke = film.spokenAt(t), told = !knows.current && asking.some(([from, to]) => t >= from && t < to)
        if (was.spoke !== spoke) setSpoken(was.spoke = spoke)
        if (was.told !== told) setAsks(was.told = told)
      }
      player.current = createPlayer({ stage: stage.current, film, tell: (next) => { if (!gone) setState(next) }, onTime: time, sound: made && Context ? (second) => { try { return made.createSound({ timetable: film.timetable, sounds, ctx: new Context({ latencyHint: 'playback' }), second }) } catch { return null } } : null })
      if (silent.current) player.current.turnSound(false)
      setState(player.current.state())
      const second = left.current?.second ?? 0
      stage.current.show(second); time(second)
      hold.current.onReady()
      setSolid(await stage.current.open(WAIT))
      if (gone) return
      // (after the 3D, which the first press waits for; the first press doesn't wait for this)
      if (made && Context) sounds = made.makeSounds(film.timetable, { closed: () => gone })
      setReady(true)
      // (turned the other way, it is where it was)
      const back = left.current
      left.current = null
      if (back) { player.current.seek(back.second); if (back.playing) void player.current.play(); return }
      // the press that brought them here is the press that plays it
      const first = came.current
      came.current = false
      if (first && navigator.userActivation?.hasBeenActive && !framed && document.visibilityState === 'visible' && !hold.current.state.started) void player.current.play()
    })().catch((error) => { console.error('This presentation could not be played by its timetable:', error); if (!gone) hold.current.onFailed() })
    sized = new ResizeObserver(() => { mounted?.resize(); setTall(held()); measure.current() })
    sized.observe(host.current)
    return () => { gone = true; left.current ??= player.current?.state().started ? { second: player.current.second(), playing: player.current.state().playing } : null; sized.disconnect(); player.current?.destroy(); player.current = null; stage.current?.destroy(); stage.current = null; mounted?.destroy() }
  }, [timed])

  // ── the end: a note anybody can type in, where the slate has it ──
  const end = film?.timetable.end, open = Boolean(state.ended && end && !state.looking)
  const measure = useRef(() => {})
  measure.current = () => {
    const at = open ? stage.current?.placeOf(end.note) : null, letters = at ? Math.min(at.height / 4, (Number(at.options.fontSize) || 24) * at.scale) : 0, foots = foot.current?.getBoundingClientRect(), own = box.current?.getBoundingClientRect()
    const fits = at && own && at.width >= ROOM.width && at.height >= ROOM.height && letters >= ROOM.letters && at.left >= 0 && at.top >= 0 && at.left + at.width <= own.width && at.top + at.height <= (foots?.top ?? own.bottom) - own.top
    setSpot(fits ? { left: Number(at.left), top: Number(at.top), width: Number(at.width), height: Number(at.height), fontSize: Number(letters), background: plainBackground(at.options.backgroundColor, '#fff'), color: plainColor(at.options.foregroundColor, '#14262e'), fontFamily: at.options.fontFamily ? `"${plainFont(String(at.options.fontFamily).split(',')[0].replace(/["']/g, '').trim())}", sans-serif` : undefined } : null)
  }
  useEffect(() => { if (!open) { setSpot(null); return undefined } const frame = requestAnimationFrame(() => measure.current()); return () => cancelAnimationFrame(frame) }, [open, tall])

  // ── the controls: there while something is done, away while it plays ──
  const quiet = useRef(0)
  const wake = () => { setAwake(true); clearTimeout(quiet.current); quiet.current = setTimeout(() => setAwake(false), QUIET) }
  useEffect(() => { wake(); if (state.playing) setList(false); else if (state.started) { knows.current = true; setAsks(false) } return () => clearTimeout(quiet.current) }, [state.playing])
  useEffect(() => { const turned = () => setFull(document.fullscreenElement === box.current); document.addEventListener('fullscreenchange', turned); return () => document.removeEventListener('fullscreenchange', turned) }, [])
  const goFull = () => (document.fullscreenElement ? document.exitFullscreen() : box.current.requestFullscreen())?.catch?.(() => {})
  /** A press with the mouse leaves the keys to the presentation; one with the keys leaves them somewhere that is still there. */
  const press = (act) => (event) => { act(event); if (event.detail > 0) event.currentTarget.blur?.(); else if (!event.currentTarget.classList.contains('sbt-button')) playButton.current?.focus() }
  const toggle = () => hold.current.ready && player.current?.toggle()
  const begin = () => { pressed.current = performance.now(); void player.current?.play() }
  const turnSound = () => { if (!hasSound || !player.current) return; const on = !player.current.state().sound; player.current.turnSound(on); silent.current = !on; onSound(on) }
  const goTo = (at) => { player.current?.seek(at); setList(false) }

  useEffect(() => {
    const key = (event) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || !player.current) return
      const { target } = event, field = target.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')
      // (the time's own keys are its own)
      if (event.key === 'Escape' && hold.current.list) { setList(false); box.current.querySelector('[data-scenes]')?.focus(); return }
      if (field && (field !== slider.current || /^(Arrow|Home)/.test(event.key))) return
      const pressed = target.closest?.('button, a[href]'), still = !hold.current.state.playing
      const does = {
        ' ': toggle, Enter: () => { if (!hold.current.state.started && !pressed) { playButton.current?.focus({ preventScroll: true }); toggle() } }, k: toggle, c: () => setCaptions((on) => !on), m: turnSound, f: () => document.fullscreenEnabled && goFull(),
        Home: () => player.current.seek(0), '+': () => still && player.current.look({ near: 1.15 }), '=': () => still && player.current.look({ near: 1.15 }), '-': () => still && player.current.look({ near: 1 / 1.15 }),
        ArrowLeft: () => (event.shiftKey ? still && player.current.look({ x: -24 }) : player.current.scene(-1)), ArrowRight: () => (event.shiftKey ? still && player.current.look({ x: 24 }) : player.current.scene(1)),
        ArrowUp: () => event.shiftKey && still && player.current.look({ y: -24 }), ArrowDown: () => event.shiftKey && still && player.current.look({ y: 24 }),
      }[event.key.length === 1 ? event.key.toLowerCase() : event.key]
      if (!does || (/^( |Enter)$/.test(event.key) && pressed)) return
      event.preventDefault(); wake(); void does()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [ready])

  // ── a hand on the picture ──
  useEffect(() => {
    const el = host.current, down = new Map()
    let moved = 0, began = false
    const middle = () => { const all = [...down.values()], x = all.reduce((sum, p) => sum + p.x, 0) / all.length, y = all.reduce((sum, p) => sum + p.y, 0) / all.length; return { x, y, far: all.length > 1 ? Math.hypot(all[0].x - all[1].x, all[0].y - all[1].y) : 0 } }
    const from = (x, y) => { const r = el.getBoundingClientRect(); return { x: x - r.left - r.width / 2, y: y - r.top - r.height / 2 } }
    const start = (event) => { if (event.button > 0 && event.pointerType === 'mouse') return; if (!down.size) { moved = 0; began = false } down.set(event.pointerId, { x: event.clientX, y: event.clientY }); try { el.setPointerCapture(event.pointerId) } catch { /* gone already */ } }
    const move = (event) => {
      wake()
      if (!down.has(event.pointerId)) return
      const was = middle(); down.set(event.pointerId, { x: event.clientX, y: event.clientY }); const is = middle(), x = is.x - was.x, y = is.y - was.y
      moved += Math.hypot(x, y) + Math.abs(is.far - was.far)
      if (!began && moved < 6) return
      began = true
      void player.current?.look({ x, y, near: was.far && is.far ? is.far / was.far : 1, at: from(is.x, is.y), slide: down.size > 1 || event.shiftKey })
    }
    const end = (event) => { if (!down.delete(event.pointerId) || down.size || began || event.type === 'pointercancel') return; wake(); if (hold.current.list) setList(false); else if (!hold.current.state.ended && performance.now() - pressed.current > AGAIN) toggle() }
    const wheel = (event) => {
      if (!player.current || hold.current.state.playing) return
      event.preventDefault()
      const lines = event.deltaMode === 1 ? 16 : 1
      void player.current.look({ near: Math.exp(-event.deltaY * lines * (event.ctrlKey ? 0.01 : 0.0016)), at: from(event.clientX, event.clientY) })
    }
    const on = [['pointerdown', start], ['pointermove', move], ['pointerup', end], ['pointercancel', end], ['wheel', wheel]]
    for (const [type, act] of on) el.addEventListener(type, act, { passive: type !== 'wheel' })
    return () => { for (const [type, act] of on) el.removeEventListener(type, act) }
  }, [ready])

  if (!timed) return null

  const { playing, started, ended, returning } = state, stopped = started && !playing && !returning
  const aside = !film.timetable.captions && started && Boolean(stage.current?.aside()) // (without 3D its words may be out of the picture)
  const line = spoken ? lines[step] : null, heard = captioned ? caption : line?.said ?? '', said = captioned ? caption : line?.written || aside ? heard : ''
  const field = open && <textarea className={spot ? 'sbt-own sbt-there' : 'sbt-own'} style={spot ? { ...spot, fontSize: Math.max(ROOM.letters, spot.fontSize * Math.min(1, Math.sqrt(24 / (words.length || 1)))) } : undefined} aria-label={end.text ?? 'Your first note'} placeholder={end.text ?? 'Type your first note'} maxLength={300} rows={2} value={words} onChange={(event) => setWords(event.target.value)} />
  const go = now?.go, href = go?.to === 'new' ? `/new${go.say ? `?say=${encodeURIComponent(go.say)}` : ''}` : go?.to === 'slate' ? partOf(slateHref, stopped && stage.current) : null
  const shown = awake || !playing || list
  const PlayIcon = playing || returning ? PauseIcon : ended ? ReplayIcon : PlayArrowIcon
  return (
    <section ref={box} className={`sbt${shown ? ' sbt-awake' : ''}${stopped ? ' sbt-stopped' : ''}`} aria-label={name ? `Presentation: ${name}` : 'Presentation'} onPointerMove={wake} onFocus={wake} data-timed>
      <div ref={host} className="sbt-stage" />
      <p className="sbt-sr" aria-live="polite">{heard}</p>
      <p className="sbt-sr" role="status">{ended ? 'The end.' : stopped ? `Stopped${now ? `: ${now.text ?? now.title}` : ''}. Shift with the arrow keys looks around, plus and minus come closer and go back.${film.timetable.still ? ` ${film.timetable.still}` : ''}` : ''}</p>
      {spot && field}
      {!started && !left.current && (
        <button type="button" className="sbt-start" disabled={!ready} onClick={press(begin)}>
          <PlayArrowIcon aria-hidden /><span>{ready ? 'Watch' : 'Getting ready'}</span>
        </button>
      )}
      <div ref={foot} className="sbt-foot">
        {captions && said && !stopped && <p className="sbt-caption" aria-hidden>{said}</p>}
        {asks && playing && !list && <p className="sbt-asks" aria-hidden>Press anywhere to stop and look around</p>}
        {stopped && !list && (
          <div className="sbt-still" data-still>
            <div>
              {now && <p className="sbt-line">{now.text ?? now.title}</p>}
              {!ended && <p className="sbt-hint">{solid && stage.current?.solid() ? 'Drag to turn it, scroll or pinch to come closer' : 'Drag to move, scroll or pinch to come closer'}</p>}
              {!ended && film.timetable.still && <p className="sbt-hint sbt-told">{film.timetable.still}</p>}
            </div>
            {!spot && field}
            <div className="sbt-ways">
              {open && <a className="sbt-on" href={`/new${words.trim() ? `?say=${encodeURIComponent(words.trim())}` : ''}`} target="_blank" rel="noopener">{end.title}</a>}
              <button type="button" className={open ? 'sbt-go' : 'sbt-on'} onClick={press(begin)}>{ended ? 'Watch again' : 'Carry on'}</button>
              {href && !open && <a className="sbt-go" href={href} target="_blank" rel="noopener">{go.title ?? 'Open the slate'}</a>}
              {ended && ending?.({ replay: begin })}
            </div>
          </div>
        )}
        <div className="sbt-bar" role="group" aria-label="Controls">
          <span><input ref={slider} className="sbt-time" type="range" min="0" max={film.seconds} step="0.1" defaultValue="0" aria-label="Time" disabled={!ready} onChange={(event) => player.current?.seek(Number(event.target.value))} onPointerDown={() => { sliding.current = true }} onPointerUp={(event) => { sliding.current = false; event.currentTarget.blur() }} onPointerCancel={() => { sliding.current = false }} onLostPointerCapture={() => { sliding.current = false }} /></span>
          <Button at={playButton} say={playing || returning ? 'Pause' : ended ? 'Watch again' : 'Play'} data-play disabled={!ready} onClick={press(toggle)}><PlayIcon aria-hidden /></Button>
          <span className="sbt-clock" aria-hidden><span ref={clock}>0:00</span> / {clockOf(film.seconds)}</span>
          {scenes.length > 1 && <Button say="Scenes" data-scenes aria-expanded={list} disabled={!ready} onClick={press(() => setList((on) => !on))}><ScenesIcon aria-hidden /></Button>}
          {list && (
            <ol className="sbt-scenes" aria-label="Scenes">
              {scenes.map((one, k) => <li key={one.at}><button type="button" aria-current={k === scene ? 'true' : undefined} onClick={press(() => goTo(one.at))}><span>{one.title}</span><span>{clockOf(one.at)}</span></button></li>)}
            </ol>
          )}
          {(written || aside) && <Button say="Captions" on={captions} onClick={press(() => setCaptions((on) => !on))}>{captions ? <CaptionsIcon aria-hidden /> : <NoCaptionsIcon aria-hidden />}</Button>}
          {hasSound && <Button say="Sound" on={state.sound} onClick={press(turnSound)}>{state.sound ? <SoundIcon aria-hidden /> : <NoSoundIcon aria-hidden />}</Button>}
          {document.fullscreenEnabled && <Button say={full ? 'Leave full screen' : 'Full screen'} onClick={press(goFull)}>{full ? <SmallIcon aria-hidden /> : <FullIcon aria-hidden />}</Button>}
          {onClose && !framed && <Button say="Close" onClick={onClose}><CloseIcon aria-hidden /></Button>}
        </div>
      </div>
    </section>
  )
}
