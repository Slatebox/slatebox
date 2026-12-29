// The Swap panel's state: what was there before beside what it could be, and which of the two the page shows. Every press is here
// and nothing of the page is: what draws, asks and saves comes in as `host`, so the tests press the same buttons.
import { SWAP_SAYS, SWAP_WORDS, swapBack, swapEnd, swapSaid } from '../../../api/common/design/swap.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'

const said = (error) => plainError(error, SWAP_SAYS.none)
const WAIT = 1000
/** More than this many misses in a row and the page stops asking. */
const LOST = 8

/**
 * host: { old() → the drawing that is there { title, svg, tokens, fit, … } or null, ours() → drawings of ours, start(words) → { id, free: whether it costs nothing when nothing comes of it },
 *   progress(id, seen), stop(id), show(art or null) (on the page, in the old one's place), use(art), undo() → whether it was, tell(line), wait(ms) }
 * change(state): it is something else now. kept: what leave() gave the last time it was open on this drawing.
 */
export function createSwap(host, { change = () => {}, kept = null, wait = host.wait ?? ((ms) => new Promise((resolve) => { setTimeout(resolve, ms) })) } = {}) {
  const old = host.old()
  let state = { old, ours: null, drawn: (kept?.drawn ?? []).filter(({ svg }) => svg !== old?.svg), words: kept?.words ?? '', picked: null, looking: 'now', run: null, problem: null, note: null, busy: null, done: null }
  let turn = 0, gone = false
  const set = (next) => { state = { ...state, ...next }; if (!gone) change(state) }
  const show = (art) => { try { host.show(art) } catch { /* the panel's own two pictures still say it */ } }
  const say = (line) => ({ line, at: ++turn })

  async function follow(id, mine, words) {
    let lost = 0
    for (;;) {
      await wait(WAIT)
      if (state.run?.mine !== mine) return
      let now
      try { now = await host.progress(id, state.run.here) } catch (error) {
        if (error?.error === 'unavailable' || (lost += 1) >= LOST) { if (state.run?.mine === mine) set({ run: null, problem: say(said(error)) }); return }
        continue
      }
      lost = 0
      if (state.run?.mine !== mine) return
      if (now.made?.length) {
        const first = !state.run.here
        set({ drawn: [...(first ? [] : state.drawn), ...now.made], run: { ...state.run, here: state.run.here + now.made.length } })
        // the first of them is shown at once, unless they chose or looked at something meanwhile
        if (first && !state.picked) choose(now.made[0].candidateId)
      }
      if (now.state === 'drawing') continue
      const here = state.run.here
      set({ run: null, problem: here ? null : say(now.problem ?? swapEnd(now.reason === 'close' ? 'close' : now.reason === 'stopped' ? 'stopped' : 'none', state.run.free)), note: here && now.close && here < 3 ? SWAP_SAYS.left : null, words })
      return
    }
  }

  const all = () => [...state.drawn, ...(state.ours ?? [])]
  const keyOf = (art) => art.candidateId ?? art.id
  function choose(key) {
    const art = all().find((one) => keyOf(one) === key)
    if (!art || state.busy || state.done) return
    set({ picked: art, looking: 'new', problem: null })
    show(art)
  }

  return {
    state: () => state,
    async open() {
      if (state.ours) return
      const ours = await Promise.resolve(host.ours()).catch(() => [])
      set({ ours: ours ?? [] })
    },
    choose,
    /** 'now' looks back at the old one on the page, 'new' at the one chosen. */
    look(at) {
      if (!state.picked || state.looking === at || state.busy) return
      set({ looking: at })
      show(at === 'new' ? state.picked : null)
    },
    /** Somebody else changed the drawing meanwhile: Before is what is there now, and the choice stands in its place. */
    changed() {
      if (state.busy || state.done) return
      const now = host.old()
      if (!now || JSON.stringify(now) === JSON.stringify(state.old)) return
      set({ old: now })
      if (state.picked && state.looking === 'new') show(state.picked)
    },
    type: (words) => set({ words: String(words).slice(0, SWAP_WORDS) }),
    /** Three from the agent. Nothing is drawn, and nothing counts, when it is refused. */
    async draw(words = state.words) {
      if (state.run || state.busy || state.done) return
      const mine = ++turn, asked = String(words).trim().slice(0, SWAP_WORDS)
      set({ run: { mine, id: null, words: asked, here: 0 }, problem: null, note: null, words: asked, picked: null, looking: 'now' })
      show(null)
      try {
        const { id, free = false } = await host.start(asked)
        // canceled, or closed, before it had a name
        if (state.run?.mine !== mine) { Promise.resolve(host.stop(id)).catch(() => {}); return }
        set({ run: { ...state.run, id, free } })
        await follow(id, mine, asked)
      } catch (error) { if (state.run?.mine === mine) set({ run: null, problem: { ...say(said(error)), error: error?.error ?? null, details: error?.details ?? null } }) }
    },
    cancel() {
      const { run } = state
      if (!run) return
      if (run.id) Promise.resolve(host.stop(run.id)).catch(() => {})
      set({ run: null, problem: run.here ? null : say(swapEnd('stopped', run.free)) })
    },
    /** The one chosen takes the place of the old one, as one step to undo. */
    async use() {
      const { picked, old } = state
      if (!picked || state.busy) return
      if (state.run?.id) Promise.resolve(host.stop(state.run.id)).catch(() => {})
      set({ busy: 'use', run: null, problem: null })
      const line = swapSaid(old.title, picked.title)
      try {
        await host.use(picked, line)
        show(null)
        set({ busy: null, done: { line, art: picked } })
        host.tell(line)
      } catch (error) { set({ busy: null, problem: say(error?.error === 'gone' ? SWAP_SAYS.gone : said(error)) }) }
    },
    async undo() {
      if (!state.done || state.busy) return
      set({ busy: 'undo' })
      const back = await Promise.resolve(host.undo()).catch(() => false)
      if (back === false) { set({ busy: null, problem: say('Your slate has changed since. Use Undo on the canvas to step back.') }); return }
      const line = swapBack(state.old.title)
      set({ busy: null, done: null, picked: null, looking: 'now', note: line })
      host.tell(line)
    },
    /** The panel goes, and what is not kept with it. → what is there again when it is opened next: the ones drawn for them. */
    leave() {
      const { run, drawn, words } = state
      if (run?.id) Promise.resolve(host.stop(run.id)).catch(() => {})
      show(null)
      state = { ...state, run: null, picked: null, looking: 'now' }
      return { drawn, words: drawn.length ? words : '' }
    },
    close() { gone = true },
  }
}
