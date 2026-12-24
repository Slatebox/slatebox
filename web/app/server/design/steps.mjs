// One design, made in steps: idea, words set, roughs, a look at the true picture, the best one finished, then up to two
// rounds of repairs. The first whole design is there after the idea alone (type needs no drawing) and is shown at once;
// every later version takes its place only when it is better. Whatever goes wrong after that, a whole design is left.
//
//   words refused twice            nothing is made, and nothing is charged
//   one drawing fails              the run goes on with the others
//   the finished drawing fails     the rough is kept, and it is good enough to keep
//   the look fails or is off       code's own measures choose
//   the picture line is full       that look is skipped
//   money, calls or time run out   what is there is what they get
//   stopped                        the same
//
// With `choose` in deps a person picks: the roughs are shown side by side as each lands, no look is paid for to choose between
// them, and the one they take is finished. What they wait does not count against the run's time.
//
// Pure: everything outside comes in as deps, so the tests run the whole of it with a stand-in model.
import { askDrawing, askIdeas, askPick, askRepairs, askStranger, readIdeas, readPick, readRepairs, readSeen, said } from './asks.mjs'
import { createBudget } from './budget.mjs'
import { DrawingRefused, readDrawing, svgIn } from './drawing.mjs'
import { checkIdeas, chooseIdeas } from './idea.mjs'
import { hasLetters } from './layout.mjs'
import { boldness, clearOf, coveredBy, faultsOf } from './measure.mjs'
import { carryOut, chooseBest, newWins, oldWins, onDrawing, readOn, strangerSays } from './look.mjs'
import { composeDesign, placed } from './page.mjs'
import { pairOf } from './pairs.mjs'
import { checkWords, mendWords, questionOf } from './words.mjs'
import { takeName } from '../../imports/api/common/design/take-names.mjs'

export const STEPS = Object.freeze(['idea', 'draw', 'look', 'finish', 'repair', 'done'])
/** What is asked when their request can't be made into a design without something they left out. */
export const QUESTION = 'What should it say?'

class Stopped extends Error {}

/**
 * deps: {
 *   ask(step, request, { signal, timeoutMs }) → req.js's answer ({ message, toolCall, usage } or { abort, … })
 *   picture(notes, page) → draw({ width, hide, frame }) → PNG, pixels(png)
 *   choose() → { n } the version they took, or null when nobody did (absent: the look chooses),
 *   examples(request) → examplesFor's, publish(version) → shows a version, progress(step), signal (AbortSignal), now()
 * }
 * routes: { idea: { own, price }, draw, look: { own, price, sees } }. recent: the person's last ideas, a line each.
 * → { state: 'made' | 'question' | 'none', stopped, question, version, idea, ours, reason, log, spent }
 */
export async function makeDesign(deps, { design, config, routes, recent = [] }) {
  const now = deps.now ?? Date.now
  const started = now()
  let until = started + config.seconds * 1000
  const left = () => until - now()
  const signal = deps.signal ?? new AbortController().signal
  const budget = createBudget({ prices: { idea: routes.idea?.price, draw: routes.draw?.price, look: routes.look?.price }, ceilingMicros: config.ceilingMicros, calls: config.calls, tokens: config.tokens })
  const log = []
  let best = null
  let shown = 0
  let over = null // why no more calls are sent: 'time' or 'refused'
  let short = false // a call did not fit under the ceiling
  let missing = [] // names and notices of theirs that are on no version (words.mjs)

  const stopped = () => { if (signal.aborted) throw new Stopped() }
  const progress = async (step) => { try { await deps.progress?.(step) } catch { /* the run goes on */ } }
  const names = []
  const show = async (version, stage) => {
    best = version
    shown += 1
    const n = shown
    version.n = n
    if (stage === 'take') { version.name = takeName({ move: version.idea.move, says: version.drawing?.says, page: version.made.colors.page }, names); names.push(version.name.name) }
    await deps.publish?.({ n, stage, ...(stage === 'take' && { take: version.name }), notes: version.made.notes, words: version.words, idea: version.idea, left: missing })
  }

  /** One call, inside the money and the time that are left. null: it was not sent, or gave no answer. */
  async function ask(step, name, request, { least } = {}) {
    stopped()
    if (over) return null
    if (left() < 6000) { over = 'time'; return null }
    const taken = budget.take(step, request, least === undefined ? {} : { least })
    if (!taken) { short = true; log.push({ step, name, ms: 0, skipped: 'money' }); return null }
    const from = now()
    let answer = null
    try {
      answer = await deps.ask(step, { ...request, maxTokens: taken.maxTokens }, { signal, timeoutMs: Math.max(1000, Math.min(config.callSeconds * 1000, left())) })
    } catch (error) {
      answer = { abort: true, failure: error?.message?.slice(0, 120) || 'failed' }
    }
    const micros = budget.settle(taken, answer?.usage)
    log.push({ step, name, ms: now() - from, in: answer?.usage?.inputTokens ?? null, out: answer?.usage?.outputTokens ?? null, micros, ...(answer?.abort && { failed: String(answer.failure || answer.code || 'no answer').slice(0, 60) }) })
    stopped()
    if (!answer || answer.abort) {
      // the meter, an administrator or the request's own ceiling said no: nothing more is asked
      if (answer?.disabled || answer?.stop || answer?.unmetered) over = 'refused'
      return null
    }
    return answer
  }

  // ---- the idea ----------------------------------------------------------------------------------------------------

  async function think({ again = null, keep = null } = {}) {
    let examples = []
    // only a model this server is itself the customer of ever sees them (examples.mjs)
    if (routes.idea?.own === false) try { examples = (await deps.examples?.({ kind: design.id, label: design.label, page: design.page, words: design.words }) ?? []).slice(0, 2) } catch { examples = [] }
    if (examples.length) log.push({ step: 'idea', name: 'examples', count: examples.length })
    let retry = null
    let kept = null
    for (let turn = 0; turn < 2; turn += 1) {
      const answer = await ask('idea', turn ? 'idea again' : again ? 'fresh start' : 'idea', askIdeas({ design, count: config.ideas, ownLine: config.ownLine, recent, examples, again, retry, maxTokens: config.ideaTokens }))
      if (!answer) break
      const args = readIdeas(answer)
      if (args && !(Array.isArray(args.words) && args.words.length) && questionOf(args.question)) return { question: questionOf(args.question) }
      const read = keep ? { words: keep, wrong: [], soft: [] } : checkWords(args?.words, design, { ownLine: config.ownLine })
      const set = checkIdeas(args?.ideas, read.words, design, { count: config.ideas })
      if (!read.wrong.length && set.ideas.length) { if (!keep) missing = read.left; kept = { words: read.words, ideas: chooseIdeas(set.ideas, design, { count: config.ideas }) } }
      // wrong twice: what their own words say how to put right is put right here, and checked like any other answer
      const mended = turn && !kept && read.wrong.length ? mendWords(read.words, design) : null, whole = mended && checkWords(mended, design, { ownLine: config.ownLine })
      if (whole && !whole.wrong.length) {
        const ideas = checkIdeas(args?.ideas, whole.words, design, { count: config.ideas }).ideas
        if (ideas.length) { missing = whole.left; kept = { words: whole.words, ideas: chooseIdeas(ideas, design, { count: config.ideas }).map((one) => ({ ...one, places: new Map() })) }; log.push({ step: 'idea', name: 'mended' }) }
      }
      const problems = [...read.wrong, ...set.wrong, ...(turn ? [] : read.soft)]
      log.push({ step: 'idea', name: 'check', problems: problems.slice(0, 6) })
      if (!problems.length) return kept
      retry = { answer: said(answer).slice(0, 12_000), problems: problems.slice(0, 8) }
    }
    return kept
  }

  // ---- one version, built and measured -------------------------------------------------------------------------------

  /** Composes, draws and measures a version, putting right by code what code can. null: it can't be made. */
  async function build(version) {
    stopped()
    // where the drawing stood beside the words is measured anew for every drawing
    if (version.change?.art?.all || version.change?.art?.faint) version = { ...version, change: { ...version.change, art: { ...version.change.art, all: null, faint: null } } }
    let made
    try { made = composeDesign({ ...version, design }) } catch (error) {
      // a drawing that can't be made into notes, whatever the reason, is one version less
      if (!version.drawing && !(error instanceof DrawingRefused)) throw error
      log.push({ step: 'draw', name: 'refused', why: error.code ?? String(error?.message).slice(0, 60) })
      return null
    }
    if (!made) return null
    let next = { ...version, made, faults: faultsOf(made, { idea: version.idea, words: version.words, design }), draw: null }
    const wordIds = (notes) => notes.filter((note) => note.text && note.shape?.name === 'words').map((note) => note.ids[0])
    const frontId = (notes) => notes.map((note) => note.ids[0]).filter((id) => id === 'front')
    if (!paints) return { ...next, boldness: boldness(made, design) }
    try {
      // first the drawing beside the small words, when its edge runs through them
      if (made.parts.length && !version.change?.art?.main?.dx && !version.change?.art?.main?.dy) {
        const alone = await deps.pixels(await (await deps.picture(made.notes, design.page))({ width: 360, hide: [...wordIds(made.notes), 'back'] }))
        const all = clearOf(made, alone, { idea: version.idea, design })
        const change = { ...version.change, art: { ...version.change?.art, all } }
        const beside = all && composeDesign({ ...version, change, design })
        if (beside) { version = { ...version, change }; next = { ...next, change, made: beside } }
      }
      let crossed = 0
      for (let turn = 0; turn < 2; turn += 1) {
        const draw = await deps.picture(next.made.notes, design.page)
        const bare = await deps.pixels(await draw({ width: 360, hide: [...wordIds(next.made.notes), ...frontId(next.made.notes)] }))
        crossed = onDrawing(next.made, bare, design)
        let covered = null
        if (frontId(next.made.notes).length) covered = coveredBy(await deps.pixels(await draw({ width: 540 })), await deps.pixels(await draw({ width: 540, hide: ['front'] })), next.made.set.items, design.page)
        const faults = faultsOf(next.made, { idea: version.idea, words: version.words, design, bare, covered })
        next = { ...next, faults, draw }
        if (turn) break
        const hidden = faults.some(({ id }) => id === 'hidden')
        const hexes = readOn(next.made, faults, bare, design)
        if (!hidden && !hexes) break
        const change = { ...version.change, ...(hexes && { hexes: { ...version.change?.hexes, ...hexes } }), ...(hidden && { art: { ...version.change?.art, front: { gone: true } } }) }
        const again = composeDesign({ ...version, change, design })
        if (!again) break
        next = { ...next, change, made: again }
      }
      // a long list that still runs over the drawing, or words no color of theirs reads on over it and the page both: the
      // drawing is made fainter behind them, no more than it takes
      const unread = (faults) => faults.filter(({ id }) => id === 'contrast').length, long = next.made.set.items.length > 7
      const steps = !made.parts.length ? [] : long && (crossed > 3 || unread(next.faults)) ? [0.2] : !long && unread(next.faults) ? [0.7, 0.5, 0.35, 0.2] : []
      for (const share of steps) {
        const { hexes: _, ...rest } = next.change ?? {}, change = { ...rest, art: { ...rest.art, faint: share } }, faint = composeDesign({ ...version, change, design })
        if (!faint) continue
        const draw = await deps.picture(faint.notes, design.page), bare = await deps.pixels(await draw({ width: 360, hide: wordIds(faint.notes) }))
        const faults = faultsOf(faint, { idea: version.idea, words: version.words, design, bare, covered: null })
        if (long ? unread(faults) <= unread(next.faults) : unread(faults) < unread(next.faults)) next = { ...next, change, made: faint, faults, draw }
        if (!unread(next.faults)) break
      }
    } catch (error) {
      if (error instanceof Stopped) throw error
      log.push({ step: 'look', name: 'picture', failed: String(error?.code ?? error?.message ?? 'failed').slice(0, 60) })
      next = { ...next, draw: null }
    }
    return { ...next, boldness: boldness(next.made, design) }
  }
  const fatal = (version) => version.faults.some((fault) => fault.fatal)
  const png = async (version, width, frame) => {
    if (!version.draw) return null
    try { return await version.draw({ width, ...(frame && { frame }) }) } catch { return null }
  }

  // ---- drawing -------------------------------------------------------------------------------------------------------

  /** A drawing asked for once, and once more when the answer can't be used. → { svg, drawing } or null. */
  async function sketch(request, name, options, twice = true) {
    let retry = null
    for (let turn = 0; turn < (twice ? 2 : 1); turn += 1) {
      const answer = await ask('draw', turn ? `${name} again` : name, askDrawing({ ...request, retry }), options)
      if (!answer) return null
      try {
        const svg = svgIn(said(answer))
        return { svg, drawing: readDrawing(svg, design.page) }
      } catch (error) {
        if (!(error instanceof DrawingRefused)) throw error
        log.push({ step: 'draw', name: 'refused', why: error.code })
        retry = { problem: error.message }
      }
    }
    return null
  }
  /** `more`'s groups in place of the same ones in `rough`. Each file's clips keep to it: a name in both is told apart. */
  let marks = 0
  function merged(rough, main, rest) {
    if (!main && !rest) return null
    marks += 1
    const groups = { ...rough.drawing.groups }
    const clips = new Map(rough.drawing.clips)
    const take = (from, names, mark) => {
      if (!from) return
      const rename = (element) => ({ ...element, attrs: Object.fromEntries(Object.entries(element.attrs).map(([key, value]) => (key === 'clip-path' ? [key, value.replace(/#([\w.-]+)/, `#${mark}$1`)] : key === 'id' && element.name === 'clipPath' ? [key, mark + value] : [key, value]))), children: element.children.map(rename) })
      for (const [id, clip] of from.drawing.clips) clips.set(mark + id, rename(clip))
      for (const name of names) if (from.drawing.groups[name].length) groups[name] = from.drawing.groups[name].map(rename)
    }
    take(main, ['main'], `m${marks}-`)
    take(rest, ['back', 'small', 'front'], `r${marks}-`)
    return { ...rough.drawing, over: rough.drawing.over, groups, clips, says: main?.drawing.says || rough.drawing.says }
  }

  /** Two versions held side by side, both ways round. */
  async function compare(a, b) {
    const [one, two] = [await png(a, 480), await png(b, 480)]
    if (!one || !two) return { ab: null, ba: null }
    const [ab, ba] = await Promise.all([ask('look', 'pick', askPick({ a: one, b: two, design, maxTokens: config.lookTokens })), ask('look', 'pick', askPick({ a: two, b: one, design, maxTokens: config.lookTokens }))])
    return { ab: ab && readPick(ab), ba: ba && readPick(ba) }
  }

  // The letters no bundled font holds are drawn as boxes by the server and not by the canvas: nothing looks at those.
  let paints = true
  let sees = config.looks && routes.look?.sees !== false
  const picks = Boolean(deps.choose) && config.ideas > 1

  /** Ideas drafted, looked at and the best of them found: { version, ready, weakest, failed: [what a stranger saw] }. */
  async function draft(thought) {
    const { words, ideas } = thought
    paints = words.every((word) => ideas.every((idea) => hasLetters(pairOf(idea.pair)[word.level === 'headline' ? 'head' : 'body'], word.text)))
    sees = sees && paints
    const versions = []
    const quick = ideas.filter((idea) => idea.move === 'type')
    for (const idea of quick) {
      const version = await build({ idea, words, drawing: null, change: {} })
      if (!version) continue
      versions.push(version)
      if (picks ? !fatal(version) : !best && !fatal(version)) await show(version, picks ? 'take' : 'first')
    }
    const drawn = ideas.filter((idea) => !quick.includes(idea))
    if (drawn.length) {
      await progress('draw')
      const all = await Promise.all(drawn.map(async (idea) => {
        const plan = composeDesign({ idea, words, design })
        if (!plan) return null
        const picture = paints && routes.draw?.sees !== false ? await deps.picture(plan.notes, design.page).then((draw) => draw({ width: 480 })).catch(() => null) : null
        const rough = await sketch({ made: plan, idea, design, png: picture, task: 'rough', maxTokens: config.roughTokens }, 'rough')
        const version = rough && await build({ idea, words, drawing: rough.drawing, change: {} })
        const whole = version && { ...version, rough }
        if (whole && picks && !fatal(whole)) await show(whole, 'take')
        return whole
      }))
      versions.push(...all.filter(Boolean))
    }
    // one that fails the gate is never shown, also when there is no other
    const pool = versions.filter((version) => !fatal(version))
    if (!pool.length) return null
    if (!best) await show(pool[0], 'first')
    // theirs to choose, as soon as there are two: nothing looks at them first
    if (picks && pool.length > 1) {
      const from = now()
      const taken = await deps.choose()
      until += now() - from
      stopped()
      const version = taken && pool.find(({ n }) => n === taken.n)
      if (!version) return { left: true }
      best = version
      return { version, ready: false, weakest: '', failed: [], theirs: true }
    }
    const fallback = () => [...pool].sort((a, b) => a.faults.length - b.faults.length || b.boldness - a.boldness)[0]
    if (!sees || !pool.every((version) => version.draw)) return { version: fallback(), ready: false, weakest: '', failed: [] }
    await progress('look')
    const seen = await Promise.all(pool.map(async (version) => {
      const picture = await png(version, 400)
      const answer = picture && await ask('look', 'stranger', askStranger({ png: picture, maxTokens: config.lookTokens }))
      return strangerSays(answer && readSeen(answer), version)
    }))
    pool.forEach((version, i) => { version.misses = seen[i].misses; version.failed = seen[i].failed })
    const understood = pool.filter((version) => !version.failed)
    const failed = understood.length ? [] : pool.map((version) => ({ idea: version.idea.idea, seen: version.misses }))
    const field = understood.length ? understood : pool
    if (field.length === 1) return { version: field[0], ready: false, weakest: field[0].misses[0] ?? '', failed }
    const pairs = field.flatMap((_, i) => field.slice(i + 1).map((__, j) => [i, i + 1 + j]))
    const judged = await Promise.all(pairs.map(async ([a, b]) => ({ a, b, ...(await compare(field[a], field[b])) })))
    if (!judged.some(({ ab, ba }) => ab || ba)) return { version: [...field].sort((a, b) => a.faults.length + a.misses.length - b.faults.length - b.misses.length || b.boldness - a.boldness)[0], ready: false, weakest: '', failed }
    const { best: at, ready, weakest } = chooseBest(field, judged)
    return { version: field[at], ready, weakest, failed }
  }

  // ---- the run ---------------------------------------------------------------------------------------------------------

  const end = (more = {}) => ({
    state: best ? 'made' : 'none', stopped: signal.aborted, question: null, version: best, idea: best?.idea.idea ?? null, ours: best?.words.find((word) => word.by === 'ours' && !best.change?.gone?.includes(word.n))?.text ?? null,
    left: best ? missing : [], reason: over ?? (short ? 'money' : null), log, spent: { ...budget.spent, ms: now() - started }, ...more,
  })
  try {
    await progress('idea')
    const thought = await think()
    if (thought?.question) return end({ state: 'question', question: thought.question })
    if (!thought) return end({ reason: over ?? (short && !budget.spent.calls ? 'money' : 'words') })
    let found = await draft(thought)
    if (!found) return end({ reason: over ?? 'fit' })
    if (found.left) return end({ reason: 'unpicked' })
    if (found.failed.length && config.freshStart && left() > config.seconds * 450 && !over) {
      const again = await think({ again: found.failed, keep: thought.words })
      const other = again?.ideas && await draft(again)
      if (other && !other.failed.length) found = other
    }
    let { version, ready, weakest } = found
    if (version !== best) await show(version, 'chosen')

    // the rough that won, finished: one call for the main thing, one for the rest, both keeping to the rough
    if (version.rough && !over) {
      await progress('finish')
      const picture = await png(version, 480)
      const base = { made: version.made, idea: version.idea, design, png: routes.draw?.sees === false ? null : picture, rough: version.rough.svg }
      const others = ['back', 'small', 'front'].some((group) => version.rough.drawing.groups[group].length)
      const [main, rest] = await Promise.all([sketch({ ...base, task: 'main', maxTokens: config.mainTokens }, 'main', { least: 5000 }), others ? sketch({ ...base, task: 'rest', maxTokens: config.restTokens }, 'rest', { least: 2000 }, false) : null])
      // a part that ran too large, or lost its place, leaves the rough's own
      for (const [m, r] of [[main, rest], [main, null]]) {
        const drawing = merged(version.rough, m, r)
        const finished = drawing && await build({ ...version, drawing, change: version.change ?? {} })
        if (!finished || (fatal(finished) && !fatal(version))) continue
        const { ab, ba } = sees ? await compare(version, finished) : { ab: null, ba: null }
        if (oldWins(ab, ba)) break
        version = { ...finished, rough: { svg: m && r ? `${m.svg}\n${r.svg}` : m?.svg ?? version.rough.svg, drawing } }
        ready = Boolean(ab?.ready && ba?.ready)
        weakest = ab?.weakest || weakest
        await show(version, 'finished')
        break
      }
    }

    // rounds: the change that would help most, kept only when it is chosen both ways round
    for (let round = 0; round < config.rounds && sees && version.draw && !over; round += 1) {
      if (ready && round > 0) break
      await progress('repair')
      const whole = await png(version, 720)
      if (!whole) break
      const main = version.made.parts.find((part) => part.group === 'main')?.box
      const close = main ? await png(version, 900, { x: main.x, y: main.y, width: main.w, height: main.h }) : null
      const known = { idea: version.idea.idea, words: version.made.set.items.map(({ n, lines }) => ({ n, text: lines.join(' ') })), colors: version.made.colors, found: [...version.faults.map(({ part, say }) => `${part}: ${say}`), ...(version.misses ?? []), ...(weakest ? [weakest] : [])].slice(0, 8) }
      const answer = await ask('look', 'repairs', askRepairs({ png: whole, close, design, known, maxTokens: config.repairTokens }))
      const repairs = answer && readRepairs(answer)
      if (!repairs?.length) break
      const { change, redraw, did } = carryOut(repairs, version, design)
      if (!did.length) break
      let drawing = version.drawing
      let rough = version.rough
      if (redraw && version.rough) {
        const again = await sketch({ made: version.made, idea: version.idea, design, png: routes.draw?.sees === false ? null : whole, rough: version.rough.svg.slice(0, 60_000), redraw, maxTokens: redraw.group === 'main' ? config.mainTokens : config.restTokens }, `redraw ${redraw.group}`, { least: redraw.group === 'main' ? 5000 : 2000 }, false)
        const groups = again?.drawing.groups
        const own = groups && (groups[redraw.group].length ? groups[redraw.group] : groups.main)
        if (own?.length) {
          drawing = redraw.group === 'main' ? merged({ drawing }, { ...again, drawing: { ...again.drawing, groups: { ...groups, main: own } } }, null) : merged({ drawing }, null, { ...again, drawing: { ...again.drawing, groups: { back: [], small: [], front: [], [redraw.group]: own } } })
          rough = { svg: again.svg, drawing }
        } else if (did.length === 1) break
      }
      const next = await build({ ...version, drawing, change })
      log.push({ step: 'repair', name: did.join(', ').slice(0, 120) })
      // the gate first: a change that brings a new fault is not worth asking about
      if (!next?.draw || next.faults.length > version.faults.length || (fatal(next) && !fatal(version))) break
      const { ab, ba } = await compare(version, next)
      if (!newWins(ab, ba)) break
      version = { ...next, rough, misses: [] }
      ready = Boolean(ab.ready && ba.ready)
      weakest = ab.weakest
      await show(version, 'better')
    }
    await progress('done')
    return end()
  } catch (error) {
    if (error instanceof Stopped || signal.aborted) return end({ stopped: true })
    log.push({ step: 'run', failed: String(error?.message).slice(0, 200) })
    if (best) return end({ reason: 'failed' })
    throw error
  }
}

export { placed }
