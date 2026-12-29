// Puts the presenter at a second of a presentation's timetable. show(t) is all there is: the step that is on then, and how far
// its move is, are the film's to say (film.mjs), and what is drawn is made from the step before it at rest, that move and that
// moment alone. So any second, come to from anywhere, is the same picture; a slow machine leaves pictures out, and never the beat.
//
// It moves the presenter's own things (livePresenter.mjs `timed`): the slate's own notes and lines, its camera, and its 3D
// (timed/lift.mjs). On a canvas that is flat the camera's flights are worked out here (the engine's cameraBetween) and shown by
// the engine's composited camera, which lasts as long as one of its own flights does: `held` is such a flight, whose place
// is always the one worked out here.
import { cameraBetween } from 'slateboxjs'
import { plainBackground } from '../../../../api/common/svg-values.mjs'
import { LEAVE, createLift } from './lift.mjs'
import { easeBack, nearer, turned } from './look.mjs'
import { ease, onTheirGround } from './film.mjs'
import { createOver } from './over.mjs'

const clamp = (v) => Math.min(1, Math.max(0, v))
/** A step's words come in the last moments of its flight, and are as they stay when it lands; those of the step before go at once. In ms. */
const COME = 300, GO = 150
/** Less motion: a step is a finished picture that goes into the next, in this long. A picture in 3D that isn't there to be kept isn't waited for longer than PATIENCE. In ms. */
const FADE = 420, PATIENCE = 200
const AWAY = 1e9

/**
 * A step made for 3D may have a frame that only says where its words go, beside the slate: the 3D camera follows its notes. Without
 * 3D that frame shows nothing. → a frame of the same size or larger around the notes it holds, or null when its own shows them.
 */
function frameWithout3D(step, frame, boxes) {
  const words = new Set([...(step.own ?? []), ...(step.hide ?? [])].map(String))
  const held = (step.nodeIds ?? []).map(String).filter((id) => !words.has(id)).map((id) => boxes.get(id)).filter((b) => b?.width > 0 && b.height > 0)
  if (!held.length) return null
  const x = Math.min(...held.map((b) => b.x)), y = Math.min(...held.map((b) => b.y)), width = Math.max(...held.map((b) => b.x + b.width)) - x, height = Math.max(...held.map((b) => b.y + b.height)) - y
  const wide = Math.min(x + width, frame.x + frame.width) - Math.max(x, frame.x), high = Math.min(y + height, frame.y + frame.height) - Math.max(y, frame.y)
  if (wide > 0 && high > 0 && wide * high > width * height * 0.2) return null
  const w = Math.max(width * 1.12, frame.width), h = Math.max(height * 1.12, frame.height) // (some air round notes that fill it)
  return { x: x + width / 2 - w / 2, y: y + height / 2 - h / 2, width: w, height: h }
}

export function createDrive({ film: whole }) {
  return (stage) => {
    const { root, roll, camera, gpu, size, deck, surface, reduced, arc, nodeEl, lineEl, setOpacity, levelsOf, linesOf, cameraOf, targetOf, calm, liftOf, openSolid, boxes, options } = stage
    const doc = root.ownerDocument, win = doc.defaultView
    const film = whole.seen({ less: reduced, room: { frameOf: (k) => targetOf(k)?.bbox, boxOf: (id) => boxes.get(id) } })
    /** (less motion) The picture that goes, over the one that is there already: { began } or null. */
    const gone = doc.createElement('div')
    gone.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;opacity:0'
    gone.style.background = plainBackground(surface, 'transparent')
    gone.setAttribute('aria-hidden', 'true')
    root.append(gone)
    let fading = null, asked = null /* { at, picture }: the 3D's own picture, asked for before it goes */
    let lift = null, closed = false
    let now = film.at(0), on = null /* { k, leg } */, stale = true, playing = false
    const onStep = (k) => { if (k !== told) { told = k; stage.onStep(k); } }
    let told = -1
    let held = null, looking = null, late = -1
    let levels = new Map(), lines = new Map(), places = new Map(), changes = []
    const cached = (kept, make) => (k) => { if (!kept().has(k)) kept().set(k, make(k)); return kept().get(k) }
    /** What a step dims until its light comes on: note → how strong it is before that. */
    const dims = new Map()
    const levelsAt = cached(() => levels, (k) => {
      const all = new Map(levelsOf(k)), dimmed = new Map()
      for (const { ids, how } of film.comesIn[k]) if (how === 'light') for (const id of ids) if (all.get(id)) { dimmed.set(id, Math.min(all.get(id), deck.steps[k].dim ?? 0.12)); all.set(id, 1) }
      dims.set(k, dimmed)
      return all
    }), linesAt = cached(() => lines, linesOf), placeAt = cached(() => places, (k) => aside(k) ?? cameraOf(k))
    /** Whether a step is seen in 3D now. One that was on screen flat when its 3D came stays flat until it is left. */
    const solid = (k) => Boolean(lift && k >= 0 && k !== late && liftOf(k))
    /** Where the flat camera stands for a step made for 3D that is seen without it, when the step's own frame shows only its words' place; else null. */
    function aside(k) {
      if (solid(k) || !deck.steps[k]?.lift) return null
      const target = targetOf(k), bbox = frameWithout3D(deck.steps[k], target.bbox, boxes)
      return bbox && camera.resolve({ ...target, bbox, roll: 0 }, calm)
    }

    // ── what comes inside a step, and what the page draws itself (over.mjs) ──
    const over = film.plain ? null : createOver({ root, size, film, calm: reduced, noteOf: (id) => { const box = boxes.get(id); return box ? { box, options: options.get(id) ?? {}, el: nodeEl(id) } : null } })
    /** For the 3D: who comes in a step and when, who is dark until its light, whose words are not the slate's. */
    const mine = film.plain && !film.lit ? null : {
      shade: true,
      cast(k, cast) {
        const dark = new Set(film.comesIn[k].filter(({ how }) => how === 'light').flatMap(({ ids }) => ids)), quiet = film.quietIn[k].filter(({ box }) => !box).map(({ note }) => note)
        const own = onTheirGround(cast.lit, deck.steps[k].lit, boxes), lit = dark.size ? (own ?? [...options.keys()]).filter((id) => !dark.has(id)) : own
        return { ...cast, ...(lit && { lit }), comes: film.comesIn[k].map((one) => (reduced ? { ...one, ms: 1, how: one.how === 'stand' ? 'pop' : one.how } : one)), ...(quiet.length && { quiet }) }
      },
      muted: (k) => film.quietIn[k].filter(({ box }) => box).map(({ note }) => note),
      lights: () => film.lightsAt(now.t, reduced),
    }
    /** Each picture in 3D, in the turn it is drawn in: what the page draws goes over it, and one that is to be kept is read. */
    const drawn = !mine && !reduced ? null : (at, top, canvas) => {
      if (closed) return
      if (asked && !asked.picture) asked.picture = copyOf(canvas)
      if (over && inSolid()) again(over.draw(now, { at, top, flat: flatAt, color: (x, y) => over.sample(canvas, x, y) }))
    }
    const inSolid = () => solid(now.step) || Boolean(on?.leg && solid(now.step - 1))
    /** Where a place on the slate is on the screen, seen by a camera of the flat canvas. */
    const seenBy = ({ cx, cy, scale, roll: turn = 0, dy = 0 }) => { const { w, h } = size(), a = (turn * Math.PI) / 180, c = Math.cos(a) * scale, s = Math.sin(a) * scale; return (x, y) => ({ x: w / 2 + (x - cx) * c - (y - cy) * s, y: h / 2 + (x - cx) * s + (y - cy) * c + dy }) }
    const flatAt = (k) => seenBy(placeAt(k))
    const NOTHING = { t: 0, cues: [], hands: [] }
    /** A second gone to stands still: what the slate had not drawn yet when the page wrote over it is written in a picture or two on. */
    let asks = 0, tries = 0
    const again = (missing) => {
      if (!missing || playing || asks || tries > 30) return
      tries += 1; asks = win.requestAnimationFrame(() => { asks = 0; if (closed || playing) return; if (inSolid()) lift?.draw(); else drawOver() })
    }
    const drawOver = () => {
      if (!over) return
      if (inSolid()) { if (!lift.tells()) over.draw(NOTHING, {}) } else { const at = seenBy(looking ? looking.to : flatNow()); again(over.draw(now, { at, flat: flatAt, lights: true })) }
    }
    /** Of a step: the notes that come in it with their lines, those that are moved, and the words that are not the slate's yet. */
    const partsOf = cached(() => parts, (k) => {
      const comes = film.comesIn[k].map((one) => ({ ...one, notes: one.ids.flatMap((id) => { const el = levelsAt(k).get(id) ? nodeEl(id) : null; return el ? [{ id, el }] : [] }) })), out = []
      const bring = new Map(comes.filter(({ how }) => how !== 'light').flatMap((one) => one.ids.map((id) => [id, one])))
      if (bring.size) linesAt(k).forEach((level, i) => { const el = lineEl(i), ends = ['source', 'target'].map((end) => bring.get(el?.getAttribute(`data-${end}-node-id`))).filter(Boolean); if (level && ends.length) out.push({ el, id: `line:${i}`, level, ends }) })
      return { comes, lines: out, words: film.quietIn[k].flatMap(({ note, to, box }) => [...(nodeEl(note)?.querySelectorAll('text') ?? [])].map((el) => ({ el, to: box ? Infinity : to }))) }
    })
    let parts = new Map(), dressed = -1
    const move = (el, x, y) => { const to = x || y ? `${Math.round(x * 100) / 100}px ${Math.round(y * 100) / 100}px` : ''; if (el.style.translate !== to) el.style.translate = to }
    const shareOf = ({ at, ms }) => clamp((now.ms - at) / (reduced ? 1 : ms))
    /** The flat slate at this moment of its step: who has come, how far a dragged note is, and no word that is still being typed. */
    function dress(k) {
      if (dressed !== k) undress()
      const { comes, lines: joined, words } = partsOf(k)
      if (!comes.length && !words.length) return
      dressed = k
      for (const one of comes) {
        const u = shareOf(one)
        for (const { id, el } of one.notes) {
          if (one.how === 'move') { const left = reduced ? 0 : 1 - ease(u); move(el, -one.by[0] * left, -one.by[1] * left); continue }
          const full = levelsAt(k).get(id), from = one.how === 'light' ? dims.get(k).get(id) ?? 0 : 0
          setOpacity(el, id, Math.round((from + (full - from) * u) * 1000) / 1000)
        }
      }
      for (const { el, id, level, ends } of joined) setOpacity(el, id, Math.round(level * Math.min(...ends.map((one) => (one.how === 'move' ? Number(shareOf(one) >= 1) : shareOf(one)))) * 1000) / 1000)
      for (const { el, to } of words) { const hid = now.t < to ? 'hidden' : ''; if (el.style.visibility !== hid) el.style.visibility = hid }
    }
    /** On the flat slate: a step's own words at their own times, those of the step before too while it is left. */
    function speakFlat(k) {
      const own = new Set((deck.steps[k].own ?? []).map(String))
      for (const j of now.moving && k > 0 ? [k - 1, k] : [k]) {
        const to = film.wordsAt(j, now.t)
        if (to !== null) for (const id of deck.steps[j].own ?? []) if (j === k || !own.has(String(id))) { const el = nodeEl(id); if (el) setOpacity(el, id, Math.round((levelsAt(j).get(String(id)) ?? 1) * to * 1000) / 1000) }
      }
    }
    /** All of it has come: the step as it stays. */
    function undress() {
      if (dressed < 0) return
      const { comes, lines: joined, words } = partsOf(dressed), all = levelsAt(dressed)
      for (const { how, notes } of comes) for (const { id, el } of notes) if (how === 'move') move(el, 0, 0); else setOpacity(el, id, all.get(id))
      for (const { el, id, level } of joined) setOpacity(el, id, level)
      for (const { el } of words) el.style.visibility = ''
      dressed = -1
    }

    // ── the flat slate ──
    const swayed = (cam, near) => { const k = Math.exp(near); return near ? { ...cam, scale: cam.scale * k, dy: cam.dy * k } : cam }
    const flatNow = () => {
      const { step: k, ms, long, moving, sway } = now, to = placeAt(k)
      return swayed(moving && k > 0 ? cameraBetween(placeAt(k - 1), to, clamp(ms / long), size(), arc) : to, sway[2])
    }
    // The engine's flight puts its camera on every frame, and it hardly leaves where it set out from. Where ours is far closer by then, the
    // slate would be drawn again for its place and again for ours, every frame: while we hold a flight, what it puts there is ours.
    const own = Object.hasOwn(camera, 'apply'), was = camera.apply
    let there = null
    const put = (to) => { there = to; return was.call(camera, to) }
    /** (a slate that stands is not drawn again for the place it has) */
    const putNew = (to) => { if (!there || ['cx', 'cy', 'scale', 'roll', 'dy'].some((key) => to[key] !== there[key])) put(to) }
    camera.apply = (to) => put(held && !looking ? flatNow() : to)
    const letGo = (sharp) => { if (!held) return; held.abort(); held = null; if (sharp) gpu?.settle?.() }
    /** The engine's camera is on a flight of ours, so its frames go to the graphics card: the slate is drawn again when it ends. */
    function hold(k) {
      if (held?.k === k || !gpu) return
      letGo(false)
      const flight = held = Object.assign(new AbortController(), { k })
      void camera.flyTo({ state: placeAt(k) }, { arc: arc === 'direct' ? 'direct' : 'prezi', duration: AWAY, signal: flight.signal }).catch(() => {})
    }
    const paint = (k) => { levelsAt(k).forEach((level, id) => { const el = nodeEl(id); if (el) setOpacity(el, id, level) }); linesAt(k).forEach((level, i) => setOpacity(lineEl(i), `line:${i}`, level)) }
    /** What of the slate looks another way on step k than on the one before. */
    const changesTo = (k) => {
      const was = levelsAt(k - 1), had = linesAt(k - 1), out = [], words = new Set([k - 1, k].flatMap((j) => deck.steps[j].own ?? []).map(String))
      levelsAt(k).forEach((b, id) => { const a = was.get(id) ?? b, el = a !== b && nodeEl(id); if (el) out.push({ el, id, a, b, word: words.has(String(id)) }) })
      linesAt(k).forEach((b, i) => { const a = had[i] ?? b; if (a !== b) out.push({ el: lineEl(i), id: `line:${i}`, a, b }) })
      return out
    }
    function blend() {
      const { ms, long } = now, come = clamp((ms - Math.max(0, long - COME)) / Math.min(COME, long)), go = clamp(ms / Math.min(GO, long))
      // (the slate's own notes go into one another over the flight, so a long one is never over an empty slate; two steps' words never stand together)
      const over = ms / long, goes = ease(clamp((over - 0.2) / 0.55)), comes = ease(clamp((over - 0.1) / 0.6))
      for (const { el, id, a, b, word } of changes) { const u = word ? (b === 0 ? go : come) : b === 0 ? goes : comes; setOpacity(el, id, Math.round((a + (b - a) * u) * 1000) / 1000) }
    }

    // ── less motion: one picture goes over into the next ──
    const copyOf = (canvas) => { const out = doc.createElement('canvas'); out.width = canvas.width; out.height = canvas.height; out.getContext('2d').drawImage(canvas, 0, 0); return out }
    const clear = () => { asked = fading = null; if (gone.firstChild) gone.replaceChildren(); if (gone.style.opacity !== '0') gone.style.opacity = '0' }
    /** Whether the next step waits for a picture of the one in 3D: a canvas in 3D can be read in the turn it is drawn in, and no later. */
    function waits(next) {
      if (!playing || stale || !on || next.step === on.k || !solid(on.k) || !lift.tells()) return false
      if (!asked) { asked = { at: win.performance.now(), picture: null }; lift.draw(); return true }
      return !asked.picture && win.performance.now() - asked.at < PATIENCE
    }
    /** The picture of step k as it stands on screen, kept over the next one. */
    function keep(k) {
      const picture = asked?.picture, laid = root.querySelector('[data-over]'), all = []
      clear()
      if (solid(k)) { if (!picture) return; all.push(picture, lift.speech().cloneNode(true)) } else all.push(roll.cloneNode(true))
      if (laid?.width) all.push(copyOf(laid))
      for (const el of all) if (el.localName === 'canvas') el.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1'
      gone.replaceChildren(...all); gone.style.opacity = '1'; fading = { began: now.t }
    }
    function fade() {
      if (!fading) return
      const u = ((now.t - fading.began) * 1000) / FADE
      if (u >= 1 || u < 0) clear(); else gone.style.opacity = String(Math.round((1 - u) * 1000) / 1000)
    }

    // ── one step, one move ──
    function rest(k) {
      changes = []; undress()
      paint(k)
      if (solid(k)) { letGo(true); lift.rest(k) } else { lift?.hide(); put(swayed(placeAt(k), now.step === k ? now.sway[2] : 0)) }
      on = { k, leg: false }
    }
    function setOut(k, here) {
      const both = [k - 1, k].some(solid)
      undress()
      if (!here && !both) rest(k - 1)
      if (both) {
        letGo(true)
        if (!here) { lift.hide(); paint(k - 1); put(placeAt(k - 1)) }
        const { feel } = film.steps[k]
        lift.feel(feel ?? liftOf(k)?.glide?.feel)
        lift.leg(k - 1, k, { ms: now.long, here: here && solid(k - 1) })
        // the flat slate stands where the move ends, out of sight until then
        changes = []
        if (solid(k - 1)) { paint(k); put(placeAt(k)) }
      } else changes = changesTo(k)
      on = { k, leg: true }
    }
    function show(second, { play = false } = {}) {
      const next = film.at(second)
      playing = play; tries = 0
      if (reduced) { next.sway = [0, 0, 0]; if (!closed && !looking && waits(next)) return now }
      now = next
      if (closed || looking) return now
      if (reduced) {
        const k = now.step
        // (a second that stands is a finished picture; one that plays goes over into it)
        if (!play || stale || !on) clear(); else if (on.k !== k) keep(on.k)
        if (stale || on?.k !== k) { rest(k); stale = false }
        fade(); onStep(k)
        if (!solid(k)) { dress(k); speakFlat(k) }
        lift?.draw(); drawOver()
        return now
      }
      const { step: k, ms, long, moving } = now, tail = k > 0 && !solid(k) && solid(k - 1) && long > 0 && !moving && ms < long + LEAVE
      if (stale || on?.k !== k || (!on.leg && (moving || tail))) {
        // (played on from the step before, all of it is on screen already)
        const here = !stale && on?.k === k - 1 && !on.leg
        if (late >= 0 && k !== late) { late = -1; places = new Map() }
        if ((moving || tail) && k > 0) setOut(k, here); else rest(k)
        stale = false
      }
      const both = on.leg && [k - 1, k].some(solid)
      if (on.leg) {
        if (both) lift.at(ms); else blend()
        if (!moving && !tail) { on.leg = false; changes = []; if (both && !solid(k)) { lift.hide(); paint(k) } }
      }
      if (solid(k) || both) {
        if (both && solid(k) && !solid(k - 1) && ms < 80) put(swayed(placeAt(k - 1), now.sway[2])) // still seen under the picture that comes over it
        if (both && !solid(k) && !moving) put(flatNow())
        lift.draw()
      } else { if (play && (moving || now.sway[2])) hold(k); else letGo(!play); putNew(flatNow()) }
      if (!solid(k)) { dress(k); speakFlat(k) }
      drawOver()
      onStep(k)
      return now
    }

    // ── its 3D, which may come late or not at all ──
    /** → whether the steps in 3D are seen in 3D from now on. `within`: ms to wait; one that comes later is taken up at the next step. */
    async function open(within = 8000) {
      const first = deck.steps.findIndex((_step, k) => liftOf(k))
      if (first < 0) return false
      const ready = (async () => {
        const layer = await openSolid()
        if (!layer || closed) return false
        const made = createLift({ layer, roll, liftOf, clock: () => now.ms, sway: () => now.sway, said: (k) => film.wordsAt(k, now.t), own: mine, drawn })
        if (!await made.open(first) || closed || !liftOf(first)) return false
        lift = made; places = new Map(); if (playing) late = now.step; else stale = true
        if (!playing) show(now.t)
        void later(first)
        return true
      })().catch(() => false)
      return Promise.race([ready, new Promise((done) => { win.setTimeout(() => done(false), within) })])
    }
    /** The pictures of the steps after the first, one at a time while nothing moves. */
    async function later(first) { for (let k = first + 1; k < deck.steps.length && !closed; k += 1) if (liftOf(k)) await lift.warm(k) }

    // ── looking around while it stands ──
    const look = {
      on: () => Boolean(looking),
      /** A hand takes the camera, and nothing else. → what it can do here: 'turn' (3D) or 'move' (flat) */
      async take() {
        if (looking) return looking.how
        const k = now.step, up = solid(k), hands = up ? await lift.hands() : null
        if (looking || closed || playing) return looking?.how ?? null
        letGo(true)
        if (hands) { const from = hands.now(); looking = { how: 'turn', hands, from, to: from }; lift.hush(0) }
        else { if (up || on?.leg) { rest(k); if (!solid(k)) dress(k) } const from = flatNow(); looking = { how: 'move', from, to: from } }
        clear()
        return looking.how
      },
      /** x, y: pixels the hand went; near: how much closer (1: not); at: the point under it, from the middle of the screen. slide: move it, not turn it. */
      by({ x = 0, y = 0, near = 1, at = null, slide = false }) {
        if (!looking) return
        if (looking.how === 'turn') { looking.to = turned(looking.from, looking.to, { x, y, near, slide, at }, size()); looking.hands.hand(looking.to) } else { looking.to = nearer(looking.from, looking.to, { x, y, near, at }); put(looking.to); drawOver() }
      },
      /** Back to where it stood, in `ms`, and then exactly there. */
      async back(ms = 900) {
        if (!looking) return
        const { how, hands, from, to } = looking, began = win.performance.now()
        if (!reduced && to !== from) await new Promise((done) => {
          const step = (time) => {
            if (closed || !looking) { done(); return }
            const u = clamp((time - began) / ms), at = easeBack(from, to, u, how)
            looking.to = at
            if (how === 'turn') hands.hand(at); else { put(at); drawOver() }
            if (u < 1) win.requestAnimationFrame(step); else done()
          }
          win.requestAnimationFrame(step)
        })
        looking = null; stale = true
        show(now.t)
      },
      /** No way back: something else is shown next. */
      drop() { if (looking) { looking = null; stale = true } },
    }

    return {
      show, open, look, film, reduced,
      /** The picture in 3D of step k is made ready: for a film, which shows a step only once it is. → whether it can be shown */
      warm: async (k) => Boolean(lift && liftOf(k) && await lift.warm(k)),
      /** Then: which of its notes with words can't be read in a tall or a square picture. */
      out: (k) => (lift && liftOf(k) ? lift.out(k) : []),
      /** Where what step k is about stands on the screen, the camera gone on by `sway`: as it is now, or as it will be. null, for one in 3D: on the camera's way to it. [{ id, box, left, top, right, bottom }] */
      stands(k = now.step, sway = now.sway) {
        if (solid(k)) return lift.stands(k, sway)
        const { nodeIds = [], own: words = [], hide = [] } = deck.steps[k], away = new Set([...words, ...hide].map(String)), at = seenBy(k === now.step && sway === now.sway ? flatNow() : swayed(placeAt(k), sway[2]))
        return [nodeIds].flat().map(String).filter((id) => !away.has(id) && boxes.get(id)).map((id) => { const box = boxes.get(id), a = at(box.x, box.y), b = at(box.x + box.width, box.y + box.height); return { id, box, left: Math.min(a.x, b.x), top: Math.min(a.y, b.y), right: Math.max(a.x, b.x), bottom: Math.max(a.y, b.y) } })
      },
      now: () => now, solid: () => solid(now.step), aside: () => Boolean(aside(now.step)), has3D: () => Boolean(lift) && deck.steps.some((_step, k) => liftOf(k)),
      /** Another size of screen, or 3D that went away: measured again, and the same second drawn. */
      refit() {
        undress(); clear(); over?.forget()
        levels = new Map(); lines = new Map(); places = new Map(); parts = new Map(); stale = true; looking = null; there = null
        if (lift) { lift.forget(); if (!deck.steps.some((_step, k) => liftOf(k))) { lift.hide(); lift = null } }
        if (!playing) show(now.t)
        // (the 3D picture hears of its new size in a moment of its own, and is put right after it)
        win.requestAnimationFrame(() => { if (!closed && lift) { lift.forget(); stale = true; if (!playing) show(now.t) } })
      },
      destroy() { closed = true; letGo(false); if (own) camera.apply = was; else delete camera.apply; gone.remove(); over?.destroy() },
      /** The note the step that is on is about, for the way into the slate itself: the largest it holds, or null. */
      about() {
        const { nodeIds = [], own = [], hide = [] } = deck.steps[now.step], away = new Set([...own, ...hide].map(String)), big = (id) => { const b = boxes.get(id); return b ? b.width * b.height : 0 }
        return [nodeIds].flat().map(String).filter((id) => !away.has(id) && big(id) > 0).sort((a, b) => big(b) - big(a))[0] ?? null
      },
      /** Where a note is on the screen now, for what stands in its place: null in 3D, or while a hand has the camera. */
      placeOf(id) {
        const box = boxes.get(id), own = options.get(id)
        if (!box || looking || inSolid()) return null
        const at = seenBy(flatNow()), a = at(box.x, box.y), b = at(box.x + box.width, box.y + box.height), k = (b.x - a.x) / box.width
        return { left: a.x, top: a.y, width: b.x - a.x, height: b.y - a.y, scale: k, options: own ?? {} }
      },
    }
  }
}
