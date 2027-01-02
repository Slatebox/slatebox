import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { loadTalkSound, rememberSound, soundHere, soundMemory } from './soundLoader.mjs'

const errorWords = (error) => error?.reason || error?.message || 'That did not work. Try again.'
/** How often a page asks whether somebody else's piece is there. */
const AGAIN_MS = 4000
/**
 * Whether this answer is to a press that Meteor sent once more after a lost connection, while its piece is still being made. The
 * server knows a press by its name for a minute (actions/idempotency.mjs); after that it only sees that the slate has one on the way.
 */
const stillMade = (error, pressed) => error?.error === 'request_in_progress' || (error?.error === 'music_making' && Date.now() - pressed > 50_000)
const NOT_MADE = 'The music could not be made just now. Your sound is as it was. You were not charged.'
/** With the project's link the page was opened by, and the name of one press, beside the question and never in it (server/actions/ddp.mjs). */
const asks = (projectKey) => (name, input, idempotencyKey) => Meteor.callAsync(name, input, ...(projectKey || idempotencyKey ? [{ ...(projectKey && { projectKey }), ...(idempotencyKey && { idempotencyKey }) }] : []))

/**
 * A slate's sound for one presenter: what the slate has, whether it is heard here, and what a press does. Off, or where
 * presentations have no sound, it is nothing at all. The rules of who starts muted are startsMuted's (slate-sound.mjs).
 *   → { hooks, talk, step, listen }    hooks: for the stage, from the start; talk: null until the slate's sound is known, then
 *     { sound, heard, busy, making, say, canEdit, toggle(), change(change), describe({ describe } | { vibe }), tryOut(id), playing,
 *       wanted, suggest(words), open(), bank, readBank(), tryMusic(piece), fetching }
 * bank: the music there is to choose from, once readBank was asked for it (null before, false when it could not be read).
 * hush({ remember: false }), play(sound): quiet for a while, and on again, which this browser does not take for a choice.
 * tryMusic: a few seconds of one of them; playing is then `music:<id>`, and while it is on the way fetching is.
 * making: a piece is being made, here or by somebody else. Everything but asking for another goes on meanwhile.
 * listen: Play was pressed, which is a press for the sound too: it is heard, unless this person muted this slate here before.
 * shareId: the slate; what this browser remembers is kept by it. address: what the page's address names, which can be the key of a
 * link somebody was given: the server is asked by that one.
 * library: the slug of a presentation of the library as it plays there, in place of a slate: its sound is what Slatebox gave it, and it is
 * silent until Play or the speaker is pressed, also for somebody who heard it here before.
 * open: the sheet, from a menu: the bar's button opens it.
 * suggest: words for the field that describes music, said elsewhere: the person still presses.
 * What is still loading or being made when the presentation is left is dropped here: nobody could turn it off any more.
 */
export default function useTalkSound({ shareId: slate, library = null, address = null, projectKey = null, canEdit = false }) {
  const shareId = library ? `library:${library}` : slate, on = soundHere() && Boolean(shareId), at = address || shareId, ask = useMemo(() => asks(projectKey), [projectKey])
  const [sound, setSound] = useState(null)
  const [heard, setHeard] = useState(false)
  const [busy, setBusy] = useState('')
  const [making, setMaking] = useState(false)
  const [wanted, setWanted] = useState(null)
  const [say, setSay] = useState('')
  const [playing, setPlaying] = useState(null)
  /** Which of the things to try was pressed last: an answer to an earlier press is not played any more. */
  const pressed = useRef(0)
  const [fetching, setFetching] = useState(null)
  const [bank, setBank] = useState(null)
  const talk = useRef(null)
  const now = useRef({ sound: null, heard: false })
  const stop = useRef(0)
  /** This presentation, for as long as it is open. Everything that waits asks afterwards whether it still is: const here = stay(). */
  const visit = useRef(null)
  const stay = useCallback(() => { const mine = visit.current; return () => Boolean(mine) && visit.current === mine }, [])
  /** How often it was silenced here: what was loading or being made then stays silent when it is there. */
  const hushes = useRef(0)
  /** Whether Play was pressed here (listen): sound that is known only after that is heard then. */
  const listens = useRef(false)
  /** Whether the drawing stands in 3D: sound that is turned on in the middle of a talk begins there. */
  const up = useRef(false)
  /** What is around the drawing: sound that is turned on later begins with it. */
  const air = useRef(null)
  now.current = { sound, heard }

  /** → the player, or null when the presentation was left while its code was on the way. */
  const engine = useCallback(async (here) => {
    if (!talk.current) {
      const { createTalkSound } = await loadTalkSound()
      if (here() && !talk.current) { talk.current = createTalkSound({ up: up.current, part: async (id, index) => (await (library ? ask('presentations.library.soundPart', { itemId: library, id, index }) : ask('presentations.soundPart', { shareId: at, id, index }))).data }); if (air.current) talk.current.hooks.onAir(air.current) }
    }
    return here() ? talk.current : null
  }, [ask, at, library])

  const play = useCallback(async (next, { quiet = false } = {}) => {
    const since = hushes.current, here = stay()
    setBusy('play')
    try {
      const made = await engine(here)
      if (!made || hushes.current !== since) return
      made.mute(false)
      const { ok, say: told } = await made.apply(next)
      if (!here() || hushes.current !== since) return
      // a browser that wants a press first: the button is lit, and that says it
      setSay(ok || !quiet ? told : '')
      setHeard(ok)
      if (ok) rememberSound(shareId, { heard: true, muted: false })
    } catch (error) { setSay(errorWords(error)); setHeard(false) } finally { setBusy('') }
  }, [engine, shareId, stay])
  const hush = useCallback(({ remember = true } = {}) => { hushes.current += 1; pressed.current += 1; setFetching(null); setPlaying((id) => (id?.startsWith('music:') ? null : id)); talk.current?.mute(true); setHeard(false); if (remember) rememberSound(shareId, { muted: true }) }, [shareId])

  useEffect(() => {
    if (!on) return undefined
    let alive = true
    visit.current = {}
    ;(library ? ask('presentations.library.getSound', { itemId: library }) : ask('presentations.getSound', { shareId: at })).then(async (got) => {
      if (!alive) return
      setSound(got)
      const { startsMuted } = await import('../../../api/common/slate-sound.mjs')
      // somebody who heard it here before, and pressed Present just now, hears it at once
      const mine = soundMemory(shareId)
      if (alive && ((!library && !startsMuted(got, mine)) || (listens.current && got.on && !mine?.muted)) && globalThis.navigator?.userActivation?.hasBeenActive !== false) await play(got, { quiet: true })
    }).catch(() => { /* a presentation without sound */ })
    return () => { alive = false; visit.current = null; clearTimeout(stop.current); talk.current?.close(); talk.current = null }
  }, [on, ask, at, library, shareId, play])

  // the stage keeps this one object for as long as it stands; before there is sound it changes nothing
  const hooks = useMemo(() => ({
    timeFor: (kind, usual, more) => (now.current.heard && talk.current ? talk.current.hooks.timeFor(kind, usual, more) : usual),
    onMove: (move) => { up.current = move.kind === 'lift' || move.kind === 'move' ? true : move.kind === 'settle' || (move.kind === 'cut' && move.up === false) ? false : move.kind === 'still' ? Boolean(move.up) : up.current; talk.current?.hooks.onMove(move) },
    // a talk that goes to each thing (player.mjs): its runs keep the beat, and what is called and seen is heard
    runFor: (count, usual, more) => (now.current.heard && talk.current ? talk.current.hooks.runFor(count, usual, more) : { each: usual, first: more?.first ?? usual }),
    onCall: (call) => { talk.current?.hooks.onCall(call) },
    onAir: (what) => { air.current = what; talk.current?.hooks.onAir(what) },
  }), [])

  const change = useCallback(async (what) => {
    const here = stay()
    if (what.piece || what.music || what.reuse || what.on === false) { clearTimeout(stop.current); pressed.current += 1; talk.current?.hush(); setPlaying(null); setFetching(null) }
    setBusy('save'); setSay('')
    try {
      const got = await ask('presentations.setSound', { shareId: at, ...what })
      if (!here()) return got
      setSound(got)
      if (!got.on) hush({ remember: false }); else if (now.current.heard || what.on || what.reuse) await play(got)
      return got
    } catch (error) { setSay(errorWords(error)); return null } finally { setBusy('') }
  }, [ask, at, play, hush, stay])
  const describe = useCallback(async (what) => {
    const since = hushes.current, here = stay(), had = now.current.sound?.made?.id, pressed = Date.now()
    setMaking(true); setWanted(null); setSay('')
    try {
      // One press is one piece and one price: Meteor sends a call again that a lost connection left without an answer, and by its
      // name the server knows it. When the piece is still being made by then, this page only looks whether it is there.
      const got = await ask('presentations.setSound', { shareId: at, ...what }, Random.id(24)).catch(async (error) => {
        if (!stillMade(error, pressed)) throw error
        for (;;) {
          await new Promise((done) => { setTimeout(done, AGAIN_MS) })
          if (!here()) return null
          const seen = await ask('presentations.getSound', { shareId: at }).catch(() => null)
          if (seen && !seen.making) { if (seen.made && seen.made.id !== had) return seen; throw new Error(NOT_MADE) }
        }
      })
      if (!here()) return got
      setSound(got)
      // whoever asked for it wants to hear it, unless they turned the sound off meanwhile
      const plays = got.on && (now.current.heard || hushes.current === since)
      if (plays) await play(got)
      if (got.say || !plays) setSay([got.say, plays ? '' : 'Your music is ready. Turn the sound on to hear it.'].filter(Boolean).join(' '))
      return got
    } catch (error) { setSay(errorWords(error)); return null } finally { setMaking(false) }
  }, [ask, at, play, stay])
  const suggest = useCallback((words) => setWanted(words ? { words } : null), []), open = useCallback(() => setWanted({ words: '' }), [])

  // somebody else's piece is being made: asked again until it is there, and then it plays here too, where sound is heard
  const waits = Boolean(on && sound?.making && !making)
  useEffect(() => {
    if (!waits) return undefined
    let alive = true
    const again = setInterval(() => {
      ask('presentations.getSound', { shareId: at }).then(async (got) => {
        if (!alive || got.making) return
        setSound(got)
        if (now.current.heard && got.on) await play(got)
      }).catch(() => { /* the next time, then */ })
    }, AGAIN_MS)
    return () => { alive = false; clearInterval(again) }
  }, [waits, ask, at, play])

  const toggle = useCallback(() => {
    const { sound: is, heard: hears } = now.current
    if (!is) return undefined
    if (hears) return hush()
    // the first press by somebody who may edit turns the slate's sound on; everybody else's only their own
    return is.on ? play(is) : canEdit ? change({ on: true }) : undefined
  }, [canEdit, change, hush, play])

  const listen = useCallback(() => {
    const { sound: is, heard: hears } = now.current
    listens.current = true
    if (is?.on && !hears && !soundMemory(shareId)?.muted) void play(is, { quiet: true })
  }, [play, shareId])

  const tryOut = useCallback(async (id) => {
    clearTimeout(stop.current); pressed.current += 1; setFetching(null)
    if (!id) { talk.current?.hush(); setPlaying(null); return }
    const here = stay()
    try {
      const made = await engine(here), seconds = await made?.tryOut({ ...now.current.sound?.effects, set: id })
      if (!here()) return
      setPlaying(id)
      stop.current = setTimeout(() => setPlaying(null), seconds * 1000)
    } catch { setPlaying(null) }
  }, [engine, stay])
  const tryMusic = useCallback(async (piece) => {
    clearTimeout(stop.current); talk.current?.hush(); setPlaying(null); setSay('')
    const here = stay(), mine = (pressed.current += 1), still = () => here() && pressed.current === mine
    setFetching(`music:${piece.id}`)
    try {
      const sample = piece.by ? ask('presentations.soundPart', { shareId: at, id: piece.part, index: 0, try: true }) : null
      sample?.catch(() => { /* said below, where it is waited for */ })
      const made = await engine(here)
      if (!still()) return
      const seconds = await made?.tryMusic({ piece: piece.id, sample, level: now.current.sound?.level })
      if (!still() || !seconds) return
      setPlaying(`music:${piece.id}`)
      stop.current = setTimeout(() => setPlaying(null), seconds * 1000)
    } catch (error) { if (still()) setSay(errorWords(error)) } finally { if (still()) setFetching(null) }
  }, [ask, at, engine, stay])
  const readBank = useCallback(async () => {
    const here = stay(), got = await ask('presentations.getSound', { shareId: at, bank: true }).catch(() => null)
    if (here()) setBank(got?.bank ?? false)
  }, [ask, at, stay])

  useEffect(() => {
    if (!on) return undefined
    const press = (event) => {
      if (event.key?.toLowerCase() !== 'm' || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return
      // a list to pick from takes no letters, and the focus stays on it after a pick
      if (event.target?.closest?.('input:not([type=radio], [type=checkbox]), textarea, select, [contenteditable="true"], [role="textbox"]')) return
      if (toggle()) event.preventDefault()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [on, toggle])

  const step = useCallback((index, count) => talk.current?.step(index, count), [])
  return { hooks: on ? hooks : null, step, listen, talk: on && sound ? { sound, heard, busy, making: making || Boolean(sound.making), say, canEdit, toggle, hush, play, change, describe, tryOut, playing, wanted, suggest, open, bank, readBank, tryMusic, fetching } : null }
}
