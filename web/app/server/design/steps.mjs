// One design, made in steps: idea, words set, roughs, a look at the true picture, the best one finished, then up to two
// rounds of repairs. The first whole design is there after the idea alone (type needs no drawing) and is shown at once;
// every later version takes its place only when it is better. Whatever goes wrong after that, a whole design is left.
//
//   words refused twice            nothing is made, and nothing is charged
//   an answer is cut off           it is asked for once more, with less thinking
//   one drawing fails, or shows    the run goes on with the others; where a person picks, a design of type and our own shapes
//   what nobody knows              takes its place at once (shapes.mjs), so there are still three
//   the finished drawing fails     the rough is kept, and it is good enough to keep
//   the look fails or is off       code's own measures choose
//   the picture line is full       that look is skipped
//   money, calls or time run out   what is there is what they get
//   stopped                        the same
//
// With `choose` in deps a person picks out of three. Up to six are made for them (offer): an idea about a thing we have a drawing
// of gets ours at once, the model draws only what we lack, and each is looked at by somebody who knows the request and says
// whether they would use it as it is. The first yes is shown at once, and after FIRST_MS the best there is; a no is never offered while there
// is a better one. The one they take is finished. What they wait does not count against the run's time.
//
// Pure: everything outside comes in as deps, so the tests run the whole of it with a stand-in model.
import { askDrawing, askIdeas, askJudge, askPick, askRepairs, askSame, askStranger, readIdeas, readJudge, readPick, readRepairs, readSame, readSeen, said } from './asks.mjs'
import { CANDIDATES, createBudget } from './budget.mjs'
import { pagesFor } from './compose.mjs'
import { DrawingRefused, readDrawing, svgIn } from './drawing.mjs'
import { checkIdeas, chooseIdeas } from './idea.mjs'
import { formatsSay } from './formats.mjs'
import { hasLetters } from './layout.mjs'
import { boldness, clearOf, coveredBy, faultsOf, hardToSee, onPage } from './measure.mjs'
import { carryOut, chooseBest, drawingWrong, namedIt, newWins, oldWins, onDrawing, readOn, seeIt, standing, strangerSays } from './look.mjs'
import { composeDesign, placed } from './page.mjs'
import { pairOf } from './pairs.mjs'
import { aboutOne, photoIdeas } from './photo-place.mjs'
import { askedPicture } from './picture-of.mjs'
import { langOf } from './ready/make.mjs'
import { noPictureSaid } from './ready/reply.mjs'
import { wantsPhoto } from './route.mjs'
import { spareIdea } from './shapes.mjs'
import { nextToOffer, subjectOf } from './things/fit.mjs'
import { canDraw, thingOf, unwanted } from './things/pick.mjs'
import { checkWords, letDoubtsBe, mendWords, questionOf, takenOff } from './words.mjs'
import { drawnThing, takeName } from '../../imports/api/common/design/take-names.mjs'
import { agentOut } from '../methods/ai/abort-words.mjs'

export const STEPS = Object.freeze(['idea', 'draw', 'look', 'finish', 'repair', 'done'])
/** What is asked when their request can't be made into a design without something they left out. */
export const QUESTION = 'What should it say?'
/** How long after the drawings began one is still asked for again: later, a design of ours takes its place instead. */
const AGAIN_MS = 30_000
/** The longest a stranger's look at one drawing holds it back. */
const SEEN_MS = 10_000
/** How long after the idea the first design is shown at the latest, looked at or not. */
const FIRST_MS = 4000
/** The least of a drawn thing that is on the page. */
const WHOLE = 0.7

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
  // a page for a photo of theirs: about one real thing or being, or because they asked for the place (photo-place.mjs)
  const photo = aboutOne(design) || wantsPhoto(design)
  if (photo) design = { ...design, photoPlace: true }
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
  let lost = false // the last call got no answer, through no fault of theirs (abort-words.mjs agentOut)
  let missing = [] // names and notices of theirs that are on no version (words.mjs)
  const also = formatsSay(design)
  let saying = '' // what the reply says of their words (words.mjs)
  let beside = '' // the one question about what a reader will miss: asked beside the page, never in its place
  // (what they wanted a picture of: a version that shows none of it says so)
  const pictured = askedPicture(design), lacks = (version) => (pictured && (!version.drawing || (version.ours && String(version.shape).split(':')[0] !== pictured.thing)) ? noPictureSaid(pictured.what, langOf(design.words)) : '')

  const stopped = () => { if (signal.aborted) throw new Stopped() }
  const progress = async (step) => { try { await deps.progress?.(step) } catch { /* the run goes on */ } }
  const names = []
  const show = async (version, stage) => {
    best = version
    shown += 1
    const n = shown
    version.n = n
    if (stage === 'take') { version.name = takeName({ move: version.idea.photo ? 'photo' : version.idea.move, photo: version.idea.photo?.name, says: version.drawing?.says, page: version.made.colors.page }, names); names.push(version.name.name) }
    await deps.publish?.({ n, stage, ...(stage === 'take' && { take: version.name }), notes: version.made.notes, words: version.words, idea: version.idea, left: missing, ...((design.told || saying || also || beside || lacks(version)) && { say: [design.told, lacks(version), saying, also, beside].filter(Boolean).join(' ') }) })
  }

  /** One call, inside the money and the time that are left. null: it was not sent, or gave no answer (`gone.cut`: it stopped at its cap). */
  async function ask(step, name, request, { least, most = Infinity, gone = {} } = {}) {
    stopped()
    if (over) return null
    if (left() < 6000) { over = 'time'; return null }
    const taken = budget.take(step, request, least === undefined ? {} : { least })
    if (!taken) { short = true; log.push({ step, name, ms: 0, skipped: 'money' }); return null }
    const from = now()
    let answer = null
    try {
      answer = await deps.ask(step, { ...request, maxTokens: taken.maxTokens }, { signal, timeoutMs: Math.max(1000, Math.min(config.callSeconds * 1000, most, left())) })
    } catch (error) {
      answer = { abort: true, failure: 'infra', why: error?.message?.slice(0, 120) || 'failed' }
    }
    const micros = budget.settle(taken, answer?.usage)
    log.push({ step, name, ms: now() - from, in: answer?.usage?.inputTokens ?? null, out: answer?.usage?.outputTokens ?? null, micros, ...(request.thinkLess && { less: true }), ...(answer?.abort && { failed: String(answer.cut ? 'cut off' : answer.why || answer.failure || answer.code || 'no answer').slice(0, 60) }) })
    stopped()
    lost = agentOut(answer)
    if (!answer || answer.abort) {
      // the meter, an administrator or the request's own ceiling said no: nothing more is asked
      if (answer?.disabled || answer?.stop || answer?.unmetered) over = 'refused'
      gone.cut = answer?.cut === true && !over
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
    let less = false
    for (let turn = 0; turn < 2; turn += 1) {
      const request = askIdeas({ design, count: config.ideas, ownLine: config.ownLine, recent, examples, again, retry, maxTokens: config.ideaTokens }), gone = {}
      let answer = await ask('idea', turn ? 'idea again' : again ? 'fresh start' : 'idea', less ? { ...request, thinkLess: true } : request, { gone })
      // cut off before it was whole: what it lacked is room, so the same once more with less thinking
      if (!answer && gone.cut && !less) { less = true; answer = await ask('idea', 'idea after a cut', { ...request, thinkLess: true }) }
      if (!answer) break
      const args = readIdeas(answer)
      // (a question with no words in place of a page: once more, for the page; the same again, and it is asked)
      const asks = args ? questionOf(args.question) : null
      if (asks && !(Array.isArray(args.words) && args.words.length)) { if (turn) return { question: asks } } else if (!keep) beside = asks ?? ''
      const read = keep ? { words: keep, wrong: [], soft: [] } : checkWords(args?.words, design, { ownLine: config.ownLine })
      const set = checkIdeas(args?.ideas, read.words, design, { count: config.ideas })
      // a piece that is new has no place of the model's, and the others' leave it no room
      if (read.moved) set.ideas = set.ideas.map((one) => ({ ...one, places: new Map() }))
      if (!read.wrong.length && set.ideas.length) { if (!keep) { missing = read.left; saying = read.say ?? '' } kept = { words: read.words, ideas: chooseIdeas(set.ideas, design, { count: config.ideas }) } }
      // wrong twice: what their own words say how to put right is put right here, and checked like any other answer
      const mended = turn && !kept && read.wrong.length ? mendWords(read.words, design) : null, whole = mended && checkWords(mended, design, { ownLine: config.ownLine })
      if (whole && !whole.wrong.length) {
        const ideas = checkIdeas(args?.ideas, whole.words, design, { count: config.ideas }).ideas
        if (ideas.length) { missing = [...new Set([...takenOff(read.words, whole.words, design), ...whole.left])].slice(0, 5); saying = whole.say ?? ''; kept = { words: whole.words, ideas: chooseIdeas(ideas, design, { count: config.ideas }).map((one) => ({ ...one, places: new Map() })) }; log.push({ step: 'idea', name: 'mended' }) }
      }
      // still not right, and nothing invented that somebody would act on (a number, a price, a date, an address): the design is made, and the reply
      // names what to look at and what is not on it. Never nothing
      const doubted = turn && !kept ? [read, whole].filter((one) => one?.look).sort((a, b) => a.wrong.length - b.wrong.length)[0] : null
      if (doubted) {
        const ideas = checkIdeas(args?.ideas, doubted.words, design, { count: config.ideas }).ideas
        if (ideas.length) { missing = doubted === whole ? [...new Set([...takenOff(read.words, whole.words, design), ...whole.left])].slice(0, 5) : doubted.left; saying = [doubted.say, letDoubtsBe(doubted, design)].filter(Boolean).join(' '); kept = { words: doubted.words, ideas: chooseIdeas(ideas, design, { count: config.ideas }).map((one) => (doubted === whole || doubted.moved ? { ...one, places: new Map() } : one)) }; log.push({ step: 'idea', name: 'in doubt', look: doubted.look.slice(0, 3) }) }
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
      // then the drawing against what is behind it: black on dark green is a hole in the page
      let seen = null
      if (next.made.parts.some(({ group }) => group === 'main')) {
        const over = ['front', 'small', 'small-front'], notMain = (made) => [...wordIds(made.notes), ...over]
        const against = async (made) => { const draw = await deps.picture(made.notes, design.page), [on, off] = [await draw({ width: 300, hide: notMain(made) }), await draw({ width: 300, hide: [...notMain(made), 'main'] })]; return hardToSee(await deps.pixels(on), await deps.pixels(off)) }
        seen = await against(next.made)
        for (const more of seen.hard ? seeIt(seen, next.made, design) : []) {
          const change = { ...next.change, art: { ...next.change?.art, ...((more.lift || more.tint) && { main: { ...next.change?.art?.main, ...more } }), ...(more.ground && { ground: more.ground }) } }
          const other = composeDesign({ ...version, change, design }), now = other && await against(other)
          if (!now || now.hard) continue
          version = { ...version, change }
          next = { ...next, change, made: other }
          seen = now
          break
        }
      }
      let crossed = 0
      for (let turn = 0; turn < 2; turn += 1) {
        const draw = await deps.picture(next.made.notes, design.page)
        const bare = await deps.pixels(await draw({ width: 360, hide: [...wordIds(next.made.notes), ...frontId(next.made.notes)] }))
        crossed = onDrawing(next.made, bare, design)
        next.crossed = crossed
        let covered = null
        if (frontId(next.made.notes).length) covered = coveredBy(await deps.pixels(await draw({ width: 540 })), await deps.pixels(await draw({ width: 540, hide: ['front'] })), next.made.set.items, design.page)
        const faults = faultsOf(next.made, { idea: version.idea, words: version.words, design, bare, covered, seen })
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
  // a drawing that leaves words hard to read is not offered while there is something better to offer
  const poor = (version) => fatal(version) || (version.drawing && !version.ours && (version.faults.some(({ id }) => id === 'contrast') || onPage(version.made, design.page) < WHOLE))
  const png = async (version, width, frame) => {
    if (!version.draw) return null
    try { return await version.draw({ width, ...(frame && { frame }) }) } catch { return null }
  }

  // ---- drawing -------------------------------------------------------------------------------------------------------

  /**
   * A drawing asked for once, and once more when the answer can't be used. One that was cut off, before its end or before anything
   * was written, is asked for with less thinking: that is what took its room. → { svg, drawing } or null.
   */
  async function sketch(request, name, options, twice = true) {
    let retry = null
    let less = false
    const from = now()
    for (let turn = 0; turn < (twice ? 2 : 1); turn += 1) {
      const gone = {}
      if (turn && now() - from > AGAIN_MS) return null
      const answer = await ask('draw', turn ? `${name} again` : name, { ...askDrawing({ ...request, retry }), ...(less && { thinkLess: true }) }, { ...options, gone })
      if (!answer && gone.cut) { less = true; retry = { problem: 'it was cut off before anything was drawn' }; continue }
      if (!answer) return null
      try {
        const svg = svgIn(said(answer))
        return { svg, drawing: readDrawing(svg, design.page) }
      } catch (error) {
        if (!(error instanceof DrawingRefused)) throw error
        log.push({ step: 'draw', name: 'refused', why: error.code })
        less = error.code === 'cut-off'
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

  /**
   * What a stranger who sees only the picture says is drawn: { seen, wrong: why the drawing goes, or null }. No answer is no
   * complaint. `most`: how long it may hold a design back, both questions together.
   */
  async function lookedAt(version, most = Infinity) {
    const from = now()
    const picture = await png(version, 400)
    const answer = picture && await ask('look', 'stranger', askStranger({ png: picture, maxTokens: config.lookTokens }), { most })
    const seen = answer ? readSeen(answer) : null
    if (!seen || !version.drawing || version.ours) return { seen, wrong: null }
    let same = seen.known === 'nothing' ? null : namedIt(seen.drawn, drawnThing(version.drawing.says))
    if (same === null && !drawingWrong(seen) && seen.drawn && seen.known !== 'nothing') {
      const told = await ask('look', 'the same thing', askSame({ meant: [version.idea.picture, version.drawing.says].filter(Boolean).join('; '), seen: seen.drawn, maxTokens: config.lookTokens }), { most: most - (now() - from) })
      same = told ? readSame(told) : null
    }
    const wrong = drawingWrong(seen, same)
    if (wrong) log.push({ step: 'look', name: 'drawing dropped', why: wrong })
    return { seen, wrong }
  }

  /** What is on show already: our shapes, the colors of the pages, and the pages by name (compose.mjs). */
  const usedBy = (ideas) => ({ shapes: [], pages: ideas.map((idea) => idea.colors.page), layouts: ideas.map(({ layout }) => layout) })
  /** One of ours, for an idea or in a fallen one's place, built; null when there is no other to make. used: usedBy's, on show or made. */
  async function ourOne(from, words, used, how = {}) {
    // (the drawing says itself what is left for the words: nothing of the page the idea was to have)
    const { layout: _layout, room: _room, spot: _spot, zone: _zone, ...idea } = from, laid = (one) => pagesFor([one], design, words, used)[0]
    const fits = (one) => Boolean(composeDesign({ idea: laid(one), words, design }))
    for (let one = spareIdea(idea, design, words, used, { ...how, fits }); one; one = spareIdea(idea, design, words, used, { ...how, fits })) {
      used.shapes.push(one.name)
      let drawing = null
      try { drawing = one.svg && readDrawing(one.svg, design.page) } catch (error) {
        if (!(error instanceof DrawingRefused)) throw error
        log.push({ step: 'draw', name: 'refused', why: `${one.name} ${error.code}` })
        continue
      }
      const own = laid(one.idea)
      used.layouts.push(own.layout)
      const version = await build({ idea: own, words, drawing, change: {}, ours: true, shape: one.name })
      if (!version || fatal(version)) continue
      used.pages.push(version.idea.colors.page)
      log.push({ step: 'draw', name: 'ours', why: one.name })
      return version
    }
    return null
  }

  /** Whether somebody who knows the request would use a design as it is: 2 yes, 1 nearly, 0 no (look.mjs standing). */
  async function judged(version) {
    const picture = sees && await png(version, 480)
    const answer = picture && await ask('look', 'judge', askJudge({ png: picture, design, maxTokens: config.lookTokens }), { most: SEEN_MS })
    const found = standing(answer ? readJudge(answer) : null)
    if (found.stands < 2 && found.why) log.push({ step: 'look', name: found.stands ? 'nearly' : 'no', why: `${subjectOf(version)}: ${found.why}` })
    return found.stands
  }

  /** Up to six designs made and judged, and the best three that differ shown, as each is ready: the versions on show. */
  async function offer({ words, ideas }) {
    const used = usedBy(ideas)
    const all = [], work = []
    let drawing = 0
    const shown = () => all.filter(({ taken }) => taken)
    // (marked before it is awaited: two that are ready at once never take the same place)
    const take = async (one) => { one.taken = true; await show(one.version, 'take') }
    // (one that fails while another is awaited ends the run where that one is, not the server)
    const doing = (task) => { task.catch(() => {}); work.push(task); return task }
    const add = (version, { most = 2, landed = () => {} } = {}) => {
      const one = { version, stands: 1 }
      all.push(one)
      // a yes is shown at once, while there is room beside what is still being drawn; type alone waits for the pictures
      return doing((async () => {
        one.stands = Math.min(await judged(version), most)
        landed()
        const next = shown().length < config.ideas - drawing && nextToOffer(all.filter((other) => other.version.idea.move !== 'type'), { least: 2 })
        if (next) await take(next)
      })())
    }
    const pictures = ideas.filter((idea) => idea.move !== 'type'), first = pictures[0] ?? ideas[0]
    const theirs = pictures.map((idea) => { const key = idea.thing === null ? null : thingOf(idea); return { idea, key: key && !unwanted(design, key) ? key : null } })
    // nothing to see after a while: the best there is by what code can measure
    let late = null
    const soon = new Promise((resolve) => { late = setTimeout(resolve, FIRST_MS) }).then(async () => { const one = !shown().length && nextToOffer(all); if (one) await take(one) })
    try {
      await progress('draw')
      for (const { idea, key } of theirs) {
        if (key || !canDraw(idea.picture)) continue
        drawing += 1
        doing((async () => {
          const version = await drawn(idea, words)
          const { wrong } = version && !poor(version) && sees ? await lookedAt(version, SEEN_MS) : { wrong: null }
          const landed = () => { drawing -= 1 }
          if (version && !poor(version) && !wrong) return add(version, { most: version.crossed ? 0 : 2, landed })
          landed()
          if (version && !wrong) log.push({ step: 'draw', name: 'dropped', why: [...version.faults.filter(({ fatal: ends, id }) => ends || id === 'contrast').map(({ id }) => id), ...(onPage(version.made, design.page) < WHOLE ? ['cut'] : [])].join(', ') })
          return null
        })())
      }
      for (const { idea, key } of theirs) {
        if (!key && canDraw(idea.picture)) continue
        // (two ideas about one thing are two pictures of it: the second is about another)
        const version = await ourOne(idea, words, used, { keep: true, thing: key && !used.shapes.some((name) => name.startsWith(`${key}:`)) ? key : null })
        if (version) add(version)
      }
      for (const idea of ideas.filter((each) => each.move === 'type').slice(0, 1)) {
        const version = await build({ idea, words, drawing: null, change: {} })
        if (version && !fatal(version)) add(version)
      }
      const more = async () => { const version = await ourOne(first, words, used); if (version) await add(version); return Boolean(version) }
      while (all.length + drawing < CANDIDATES - 1) { const version = await ourOne(first, words, used); if (!version) break; add(version) }
      // (a drawing that lands adds its own judging to the list)
      for (let done = 0; done < work.length; done += 1) await work[done]
      // what is still to fill: a yes, one more try for one, then nearly, and a no only where there is nothing else
      while (shown().length < config.ideas) {
        const yes = nextToOffer(all, { least: 2 })
        if (yes) { await take(yes); continue }
        if (all.length < CANDIDATES && !over && await more()) continue
        const next = nextToOffer(all, { least: 1 }) ?? nextToOffer(all, { least: 1, strict: false }) ?? (await more() ? nextToOffer(all, { least: 1 }) : null) ?? nextToOffer(all) ?? nextToOffer(all, { strict: false })
        if (!next) break
        await take(next)
      }
    } finally { clearTimeout(late) }
    soon.catch(() => {})
    for (const one of all) one.version.stands = one.stands
    return shown().map(({ version }) => version)
  }

  /** The model's drawing of an idea, on its page; null when it came to nothing. */
  async function drawn(idea, words) {
    const plan = composeDesign({ idea, words, design })
    if (!plan) { log.push({ step: 'draw', name: 'dropped', why: 'its words did not fit' }); return null }
    const picture = paints && routes.draw?.sees !== false ? await deps.picture(plan.notes, design.page).then((draw) => draw({ width: 480 })).catch(() => null) : null
    const rough = await sketch({ made: plan, idea, design, png: picture, task: 'rough', maxTokens: config.roughTokens }, 'rough')
    const version = rough && await build({ idea, words, drawing: rough.drawing, change: {} })
    return version && { ...version, rough }
  }

  /** Ideas drafted, looked at and the best of them found: { version, ready, weakest, failed: [what a stranger saw] }. */
  async function draft(thought) {
    const { words } = thought
    // the page each is laid out as, no two the same (compose.mjs)
    const ideas = pagesFor(photo ? photoIdeas(thought.ideas, design, words, { count: config.ideas, asked: wantsPhoto(design) }) : thought.ideas, design, words)
    paints = words.every((word) => ideas.every((idea) => hasLetters(pairOf(idea.pair)[word.level === 'headline' ? 'head' : 'body'], word.text)))
    sees = sees && paints
    const versions = []
    if (picks && !photo && !design.noPictures) versions.push(...await offer({ words, ideas }))
    else {
      const used = usedBy(ideas)
      const quick = ideas.filter((idea) => idea.move === 'type')
      for (const idea of quick) {
        const version = await build({ idea, words, drawing: null, change: {} })
        if (!version) continue
        versions.push(version)
        if (picks ? !fatal(version) : !best && !fatal(version)) await show(version, picks ? 'take' : 'first')
      }
      const rest = ideas.filter((idea) => !quick.includes(idea))
      if (rest.length) {
        await progress('draw')
        const made = await Promise.all(rest.map(async (idea) => {
          const key = idea.thing === null ? null : thingOf(idea)
          return key && !unwanted(design, key) ? await ourOne(idea, words, used, { keep: true, thing: key }) : await drawn(idea, words)
        }))
        versions.push(...made.filter(Boolean))
      }
      // the answer held fewer ideas than were asked for, or one of type alone could not be set
      if (picks) while (versions.filter((version) => !fatal(version)).length < config.ideas) {
        const version = await ourOne(ideas.at(-1), words, used)
        if (!version) break
        versions.push(version)
        await show(version, 'take')
      }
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
    // with nobody to choose, a page for a photo of theirs has its place: a look would count it as an empty part
    if (photo && !picks) return { version: pool.find(({ idea }) => idea.photo) ?? pool[0], ready: true, weakest: '', failed: [] }
    const fallback = () => [...pool].sort((a, b) => a.faults.length - b.faults.length || b.boldness - a.boldness)[0]
    if (!sees || !pool.every((version) => version.draw)) return { version: fallback(), ready: false, weakest: '', failed: [] }
    await progress('look')
    const seen = await Promise.all(pool.map(async (version) => {
      const { seen: answer, wrong } = await lookedAt(version)
      const says = strangerSays(answer, version)
      return wrong ? { misses: [...says.misses, wrong], failed: true } : says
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
    left: best ? missing : [], say: best ? [design.told, lacks(best), saying, also, beside].filter(Boolean).join(' ') : '', reason: over ?? (short ? 'money' : null), log, spent: { ...budget.spent, ms: now() - started }, ...more,
  })
  try {
    await progress('idea')
    const thought = await think()
    if (thought?.question) return end({ state: 'question', question: thought.question })
    if (!thought) return end({ reason: over ?? (short && !budget.spent.calls ? 'money' : lost ? 'out' : 'words') })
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
        const [{ ab, ba }, { wrong }] = sees ? await Promise.all([compare(version, finished), lookedAt(finished)]) : [{ ab: null, ba: null }, { wrong: null }]
        // finishing added what the thing does not have: the rough was understood, so it stays
        if (oldWins(ab, ba) || wrong || (picks && poor(finished) && !poor(version))) break
        version = { ...finished, rough: { svg: m && r ? `${m.svg}\n${r.svg}` : m?.svg ?? version.rough.svg, drawing } }
        ready = Boolean(ab?.ready && ba?.ready)
        weakest = ab?.weakest || weakest
        await show(version, 'finished')
        break
      }
    }

    // rounds: the change that would help most, kept only when it is chosen both ways round
    // (one of ours that was judged good as it is stays as they saw it)
    const settled = version.ours && version.stands === 2
    for (let round = 0; !settled && round < config.rounds && sees && version.draw && !over; round += 1) {
      if (ready && round > 0) break
      await progress('repair')
      const whole = await png(version, 720)
      if (!whole) break
      const main = version.made.parts.find((part) => part.group === 'main')?.box
      const close = main ? await png(version, 900, { x: main.x, y: main.y, width: main.w, height: main.h }) : null
      const known = { idea: version.idea.idea, words: version.made.set.items.map(({ n, lines }) => ({ n, text: lines.join(' ') })), colors: version.made.colors, found: [...version.faults.map(({ part, say }) => `${part}: ${say}`), ...(version.misses ?? []), ...(weakest ? [weakest] : [])].slice(0, 8) }
      const answer = await ask('look', 'repairs', askRepairs({ png: whole, close, design, known, maxTokens: config.repairTokens }))
      // our own drawings have their place and their size already: only the words beside them may change
      const repairs = (answer && readRepairs(answer))?.filter(({ part }) => !version.ours || !['back', 'main', 'small', 'front'].includes(part))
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
