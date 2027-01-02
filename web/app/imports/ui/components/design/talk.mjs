// Designs in Ask Slatebox: what a sentence does to a page, the three to choose from, what waits for Keep, Undo and the slider
// (docs: design/table.mjs has every action). One reading and one run with the bars (api/common/design/actions.mjs). Fetched once
// a slate has a page or a design is asked for (useDesignTalk.mjs). Pure: the slate, the server and the clock come in as `host`,
// so scripts/design-pane.test.mjs runs all of it without a browser.
//
// host: { shareId, nodes() as stored, selected() → ids or null, pageInView() → id or null, can, kit() → the brand kit, team() → the team this page shows, logo() → the logo in it as a photo of theirs { name, url, width, height, inks }, { notOurs: true } on a slate that is not their team's, or null (with { plate: true } on a plate),
//   apply(plans, label) one own step, undo(), canUndo(), mark() the slate as it is, to know whether it has changed since, settled(),
//   named(name) the slate's name, or gives it another, called(name) names one nobody named,
//   keep(id, n, label) saves a design of a run, look(box) brings a box into view, choose(id) selects a page, call(method, ...args), say(turnId, reply),
//   swap({ noteId, words }) opens the Swap panel on a drawing and has it draw,
//   prepare(plan) the part of the engine a plan needs, fetched; made() → { make, starter, text } what opened this slate; phone() → whether it is one,
//   cutOut(note) opens the cut-out on a photo and answers what to say (only where can.cutOut),
//   change(state) every change, watch: design/watch.mjs watchDesign,
//   memory: { last, made, wake() } what outlives Ask Slatebox being closed: a phone closes it as a design is kept, often before its
//   step is written down here. wake() says so to the conversation that is open by then, which calls recall() }
// state: { choice, last } · choice: { turn, source: 'ops'|'keep'|'run'|'ready'|'drawing', phase: 'making'|'choose'|'finishing', step, items,
//   chosen, marked (the key of the one under the ring), asked: [{ words, on: keys, all }] what was said of them meanwhile, message, yours } · last: { turn, slider, undo, others }
import { afterOps, canvasOf, keepShown, pageCopy, rowBeside, smallPage, takesBeside } from '../../../api/common/design/shown.mjs'
import { plainError } from '../../../api/common/plain-error.mjs'
import { asPage, inBox } from '../../../api/common/design/act.mjs'
import { byHand, matchDesignAction, runDesignAction, sentencesFor } from '../../../api/common/design/actions.mjs'
import { boxOf, optionsOf, pageSized, readPages, readSelected, setOf, sizeWords, spoken, wordAt, wordsOf } from '../../../api/common/design/pages.mjs'
import { asksChange, doorAsk, paletteWords, startAsk } from '../../../api/common/design/say.mjs'
import { dayClash } from '../../../api/common/design/day-clash.mjs'
import { lookFor, wordedLine } from '../../../api/common/make/ready-look.mjs'
import { askedOf, besideOf, withoutPlease } from '../../../api/common/make/pair.mjs'
import { colorsAsked, plainDesign } from '../../../api/common/design/request.mjs'
import { comesNext, designEndWords, notMadeYet } from '../../../api/common/chat-words.mjs'
import { designDrawingOf, pageInView } from '../../../api/common/design-art/brief.mjs'
import { SWAP_OPEN, swapSaid, thingName, titleOf } from '../../../api/common/design/swap.mjs'
import { NO_AGENT, designsPaused, readyFor, readyWhy } from '../../../api/common/design/ready-for.mjs'
import { daysOn, placeOn, timesOn } from '../../../api/common/design/facts.mjs'
import { langOf } from '../../../api/common/design/lang.mjs'
import { awayWords, langOfItems, moreLike, overItems, shortWords } from './choose-words.mjs'
import { differNote } from '../../../api/common/design/differ.mjs'
import { logoAlso, overlaps, roomSaid } from '../../../api/common/design/room.mjs'
import { notOurs } from '../../../api/common/brand-apply.mjs'
import { oneSize } from '../../../api/common/design/sizes-said.mjs'
import { anotherDesign, answersIt, forOthers, isKeepIt, KEEP_FIRST, newAsk, noneOfThem, somethingElse, takesMarked, wantsMore, whichOne } from './waiting.mjs'
import { slidesOf } from '../presentations/presentationPages.mjs'

export { boxOf, pageInView, readPages, readSelected, sentencesFor }
/** The page or the part that is selected, small, for its tag. */
export function smallOf(nodes, { kind, page, notes }) {
  if (kind === 'page' || kind === 'several') return smallPage(nodes, page)
  const [o] = notes, box = boxOf(o)
  return smallPage([{ options: o }], { id: o.id, options: page.options, box, parts: [o] })
}

/** On a phone that only shows the slate: whether these words ask for a change of a design on it, which starts with Edit. */
export function wantsEdit(nodes, words, view = null) {
  const pages = readPages(nodes)
  if (!pages.length) return false
  const found = matchDesignAction(String(words).trim(), { pages, selected: null, page: pageInView(nodes, view) ?? pages[0].id, last: [], now: new Date() })
  return found ? !['check', 'download', 'print', 'share', 'present', 'sendOut', 'start'].includes(found.id) : asksChange(words) || TO_DO.test(String(words).trim()) && !A_NEW_ONE.test(words) && !/^(?:show|give|get|open)(?!\p{L})/iu.test(String(words).trim())
}
export const TAP_EDIT = 'You are only looking at the slate, so nothing changed. Tap Edit, then say it again.'

// ("take that out?")
const OUT_IT_GOES = /^(?:(?:yes|yeah|ok|okay|sure)[,! ]*)?(?:leave|take|cut|drop) (?:it|that|them) (?:out|off)[.! ]*$/i
// said of what they see, and nothing to do
const CHAT = /^(?:(?:h+m+|wow|oh|ah|ooh+|nice|cool|great|lovely|beautiful|pretty|awesome|amazing|haha+|lol|thanks|thank you|so|very|these are|they are|love (?:it|them|these)|i (?:like|love) (?:it|them|these|all of them)|let me (?:see|think)|one (?:sec|moment|minute)|hold on|wait)[,.! ]*)+$/i
const YES = /^(?:(?:yes|yeah|ok|okay|sure|great)[,! ]*)?(?:just do it|do it|keep (?:it|them|that|this)|yes|looks? good|perfect|use (?:it|this one)|ja(?:,? bitte)?|behalt(?:e|en)?(?: es| sie)?|passt|sí|si|vale|guárdal[oa]s?|consérval[oa]s?)[.! ]*$/i
const NO = /^(?:no|none(?: of (?:them|these|those))?|neither|never ?mind|cancel|no thanks|discard(?: it| them)?|drop (?:it|them)|leave it(?: as it is)?|nein(?: danke)?|verwerfen|lieber nicht|no,? gracias|descartar)[.! ]*$/i
// what is told to be done is no line of a page
const TO_DO = /^(?:(?:can|could|would) (?:you|we)|please|let['’]?s|make|change|move|set|remove|delete|erase|take|get|drop|swap|switch|replace|raise|lower|increase|reduce|turn|rename|fix|update|use|try|give|show|put|new|we (?:changed|moved)|i (?:want|need))(?!\p{L})/iu
// (what is said about the design, and not on it: "its $14", "he's turning 8 not 7", "title: Launch night")
const ABOUT = /^(?:it|its|it['’]s|s?he|s?he['’]?s|that|that['’]?s|this is|sorry|wrong|oops|oh|actually|no,|not|don['’]?t|do not|keep|why|what|how|is|are|call it|title|headline|heading|(?:the |my |our |his |her |their )?(?:title|headline|heading|date|day|time|place|name)|ok|okay|thanks|(?:the )?(?:first|second|third|last|other|left|right|middle) one)(?![\p{L}])/iu
// what asks for something else to be made: no change of a page
const NO_CHANGE = /^I (?:couldn't turn that into a change|found nothing to change) on this slate/
const A_NEW_ONE = /^\s*(?:please\s+)?(?:make|create|build|draw|start|set up|give (?:me|us)|add)\s+(?:(?:me|us)\s+)?(?:an?|another|some)\s/i
// ... or what another part of Slatebox answers
const ELSEWHERE = /\?\s*$|^\s*(?:please\s+)?(?:import|export|share|invite|connect|present|download|how|what|who|where|why|when|open|show|help|feedback|plan|schedule|vote|find|search|save|send|sign)(?!\p{L})/iu
// what can be done to a design that is not on the slate yet, and what changes how one thing looks
const LOOKS = ['textSize', 'textStyle', 'font', 'color', 'move', 'align', 'recolorDrawing', 'resize', 'turn']
const ON_IT = [...LOOKS, 'fitWords', 'colors', 'background', 'order', 'fade', 'remove', 'space']
const CHOOSE = 'I did not understand that, so nothing changed. Choose one, or say “the first one”.'
const LOGO = 'A simple mark. Have a lawyer check a name or mark before you register it.'
const NTH = ['first', 'second', 'third']
const CHANGED = 'Your slate has changed since. Use Undo on the canvas to step back.'
const CARD = { check: 'design-check', download: 'design-file', photos: 'photos', pictures: 'pictures' }
// "draw two chairs under the tree": a drawing is the agent's, whoever asks ("draw attention to the date" is about the page)
const DRAWS = /^\s*(?:please\s+)?(?:(?:can|could|would|will)\s+you\s+)?(?:please\s+)?(?:draw|sketch|paint|illustrate)\s+(?!(?:(?:more|some)\s+)?attention(?!\p{L}))\S/iu
// (whose a picture is, is said by the card, once it knows the pictures: PicturesCard.jsx)
const CARD_SAYS = { photos: 'Choose the photo.', pictures: 'Choose a picture.' }
// (said wherever a print is asked about, so nobody takes “nothing wrong” for “ready for the print shop”)
const NO_BLEED = 'Bleed and cut lines are not here yet, so tell your printer it has none.'
const eitherOf = (count) => { const said = NTH.slice(0, count).map((n) => `“the ${n} one”`); return `${said.slice(0, -1).join(', ')} or ${said.at(-1)}` }
/** What a run said of their words, without what is said once: that a name was kept as they typed it. */
const saidOnce = (say) => say.replace(/, and kept “[^.]*” as you typed (?:it|them)(?=\.)/, '').replace(/(?:^| )I kept “[^.]*” as you typed (?:it|them)\./, '').trim()
const several = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0])
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })

// a plan that names a page, for host.prepare: with it the engine's design part comes
const ON_A_PAGE = { operations: [{ kind: 'add_nodes', count: 1, style: { design: { page: 'page' } } }] }

/** Offline, or a page from before a release. The conversation puts Try again under it. */
export const NOT_HERE = 'I couldn’t load what this needs, so nothing changed. Check your connection and try again. If it happens again, reload the page.'

export function createDesignTalk(host) {
  const memory = host.memory ?? {}
  let choice = null, last = memory.last ?? null, watch = null, gone = false, goesOn = null
  const madeHere = memory.made ??= new Map() // page id → { make, starter, text, more? }: the design it came from
  const toldOf = memory.toldOf ??= new Set() // what was said of their words as they chose
  const tell = () => { memory.last = last; if (gone) memory.wake?.(); else host.change({ choice, last }) }
  const setChoice = (next) => { choice = next; tell() }
  const leave = (later) => { watch?.leave(later); watch = null }
  const drop = () => { leave(); setChoice(null) }
  // the page that just landed, while what was said before it was chosen is done on it
  let landed = null
  // the question the last answer ended with, and what it offered to say
  let offer = null
  /** The view on a page of a design: the one that was spoken about, else one that goes with it. */
  function rest(id, mates = []) {
    const pages = readPages(host.nodes()), page = [id, ...mates].map((one) => pages.find((other) => other.id === one)).find(Boolean)
    if (page) host.look(page.box)
  }
  /** The page the ones to choose from were made of. A design of its own was made of none: the last one spoken about. */
  const madeOf = (one) => one?.found?.target?.page ?? one?.target ?? last?.found?.target?.page ?? last?.ids?.[0] ?? null
  /** Put away: the page they were made of is what is looked at, never the empty place where they stood. */
  function dropped() { const was = choice; if (!was) return drop(); const id = madeOf(was); drop(); rest(id) }

  function here() {
    const nodes = host.nodes(), pages = readPages(nodes), ids = landed ? [landed] : host.selected()
    return { nodes, pages, selected: ids ? readSelected(nodes, ids, pages) : null, page: landed ?? host.pageInView() }
  }
  const run = (id, input, { nodes, pages }, { target, named, kit = null, logo }) => runDesignAction(id, input, { slate: { nodes }, pages, target, named, kit, logo, can: host.can, slots: true, now: host.now?.() ?? new Date() })

  // ("a bit more", "even bigger", right after a line was made bigger: that line again)
  function again_(words, at) {
    if (last?.found?.id !== 'textSize' || !last.undo || last.ids.length !== 1 || (at.selected && at.selected.kind !== 'page')) return null
    const { way } = /^(?:(?:and |ok(?:ay)?,? |yes,? |make it |now )*)(?:(?:a )?(?:tiny |little )?(?:bit|lot|even|still|much) ?)*(?<way>more|bigger|larger|smaller|less)(?: (?:please|still))?[.! ]*$/iu.exec(words)?.groups ?? {}
    if (!way) return null
    at.selected = readSelected(at.nodes, last.ids, at.pages)
    const up = last.found.input.by !== 'smaller'
    return `make it ${/^(?:more|less)$/i.test(way) ? (up === /more/i.test(way) ? 'bigger' : 'smaller') : way.toLowerCase()}`
  }
  /**
   * What a sentence does here, or null when it is not a design's: { reply, attach? } said and done · { does } the agent makes it
   * for the page in view · { send, does? } other words to send. Nothing is charged for what this answers.
   */
  async function answer(message, { turn }) {
    // ("Shall I add “Sold out”?" is answered with yes, and "Earlier or later?" with earlier)
    // ("How big is a tote bag?" is answered with a size)
    const open = offer?.open, given = open && oneSize(message, pageOf(here(), offer.target))
    if (given) { const { target } = offer, { unknown, ...rest } = open; offer = null; return doIt({ id: 'sizes', input: { ...rest, sizes: [...open.sizes, { ...given, name: unknown.replace(/^\p{Ll}/u, (letter) => letter.toUpperCase()), as: `${/^[aeiou]/i.test(unknown) ? 'an' : 'a'} ${unknown}` }] }, target }, here(), { turn, message }) }
    const asked_ = offer?.choices.length || open ? offer : null, said_ = asked_ ? answersIt(String(message).trim(), asked_) : null
    offer = null
    if (said_?.none) return { reply: 'All right. Nothing changed.' }
    if (said_?.which && asked_.choices.length) { offer = asked_; return { reply: `Which one? Say “the first one” to ${asked_.choices[0]}, or “the second one” to ${asked_.choices[1]}.` } }
    if (said_?.say) message = said_.say
    const at = here(), more_ = again_(String(message).trim(), at), words = more_ ?? String(message).trim()
    // (a page that came is selected for them; once they select anything else, what is selected is their own)
    if (memory.given && at.selected && !(at.selected.kind === 'page' && at.selected.page.id === memory.given)) memory.given = null
    if (last?.slider) { last = { ...last, slider: null }; tell() }
    if (choice && choice.phase !== 'finishing') {
      const { source, items } = choice, yes = YES.test(words), marked = source === 'keep' ? null : takesMarked(words)
      if (source === 'keep' ? yes || choice.removes && OUT_IT_GOES.test(words) : yes && items.length === 1) return pick(items[0]?.key, { turn })
      // ("keep it", of a page of theirs in other colors: the one that is marked, or the page as it was?)
      if (source === 'ops' && isKeepIt(words)) return { reply: `Which one do you want to keep? Say ${eitherOf(items.length)}, or press it. “None” leaves your slate as it is.` }
      if (yes || marked) return items.length ? took(markedOf(choice), { turn, then: marked?.then ?? null }) : { reply: 'The first one is on its way. Say it again when you see it.' }
      if (NO.test(words)) { dropped(); return { reply: 'Gone. Nothing on your slate changed.' } }
      // ("number two", "no, the first one", "the dark one")
      const which = choice.phase === 'choose' && ['run', 'ready', 'ops'].includes(source) ? whichOne(words, items, darkOf) : null
      if (which === -1 && source !== 'ops') return { reply: `Which one do you mean? Say ${eitherOf(items.length)}, or press it.`, attach: { type: 'design' } }
      if (which !== null && which >= 0) return pick(items[which].key, { turn })
      if (choice.phase === 'choose' && source === 'run' && wantsMore(words)) return more(null, { turn, message: words })
    }
    const choosing = choice && ['making', 'choose'].includes(choice.phase) ? choice.items.map(({ name, also }) => ({ name, also })) : null
    // what is said while a drawing waits is about that drawing, unless it names something else on the page
    const drawn = choice?.source === 'drawing' && choice.phase === 'choose' ? choice : null
    if (drawn && /^(?:(?:draw )?another(?: one| take)?|try again|three more|more|draw it again)[.! ]*$/i.test(words)) return more(null, { turn })
    // (while the view is on the ones to choose from, the page they were made from is the page meant, not one of its own that shows beside them)
    const from = choice ? at.pages.find(({ id }) => id === (choice.found?.target?.page ?? choice.target)) : null, ours = from && (!at.page || matesOf(at.pages, from).some(({ id }) => id === at.page))
    const read = (among) => matchDesignAction(words, { pages: at.pages, selected: at.selected, page: ours ? from.id : at.page ?? null, given: memory.given ?? null, choosing: among, chosen: Boolean(last?.others), last: last?.ids ?? [], now: host.now?.() ?? new Date() })
    // (a line to take out waits for a yes and is no choice among designs: a correction is read as it is with nothing waiting)
    const found = read(choosing) ?? (choice?.source === 'keep' ? read(null) : null)
    if (ours && found?.input?.chose === 'view') found.input.chose = 'last'
    // another design altogether: the ones that wait are put away once it is on its way (follow), and this says so
    const next = choice && choice.phase !== 'finishing' && ['run', 'ops', 'ready'].includes(choice.source) && !['pick', 'more', 'sizes'].includes(found?.id) ? anotherDesign(words) : null
    if (next) return { send: next }
    if (drawn && !(found && (found.named || ['pick', 'undo', 'draw', 'start'].includes(found.id)))) return redrawn(words, { turn })
    // finished designs to choose from: what plainly asks for something else is made, and they go on waiting (stillWait)
    if (choice?.source === 'ready' && !found && newAsk(words)) return null
    // finished designs to choose from, and no agent: what is said is about all of them, as it would be about the one
    if (choice?.source === 'ready' && !['pick', 'more', 'start'].includes(found?.id)) return await onEach(words, found, { turn }) ?? stillWaiting(words)
    // ... and while an agent's own wait, the words are kept for the one they choose
    if (choice?.source === 'run' && choice.phase !== 'finishing' && !['pick', 'more'].includes(found?.id)) return ofTheirs(words, found, { turn })
    if (!found && choice?.source === 'ops') return stillWaiting(words)
    if (!choice && !(at.selected && at.selected.kind !== 'page')) { const two = await together(words, at, { turn }); if (two) return two
      // ("change Open day to Open house, make it blue and bigger": what else is asked for is never printed. The agent reads the whole)
      const put = !/["“”]/.test(words) && ['words', 'addWords'].includes(found?.id) ? [found.input.to, found.input.text].find((one) => typeof one === 'string') : null
      if (put && put.split(PARTS).slice(1).some((one) => asksChange(one) || TO_DO.test(one) && matchDesignAction(one, { pages: at.pages, selected: null, page: at.page ?? null, last: [] }))) return null }
    if (!found && !choice) { const more_ = await toldMore(words, at, { turn }); if (more_) return more_ }
    if (!found || found.id === 'start') return null
    if (found.id === 'pick') return pick(found.input.n ? choice.items.at(found.input.n > 0 ? found.input.n - 1 : found.input.n)?.key : markedOf(choice)?.key, { turn, then: found.input.then })
    if (found.id === 'more') return found.input.back ? others({ turn }) : more(found.input.like ?? null, { turn, message: words })
    if (found.ask) return { reply: 'Which page? Press it on the slate, then say it again.' }
    if (!choice) return doIt(found, at, { turn, message: words })
    const page = found.target?.page ?? madeOf(choice), was = choice
    drop()
    const done = await doIt(found, at, { turn, message: words }), again = !choice && was.source === 'ops' && !['undo', was.found.id].includes(found.id) && last?.turn === turn && last.undo ? offered(was, { turn }) : null
    if (again) return { ...done, reply: `${done.reply} ${again} still wait. Which one?` }
    if (!choice) rest(page, matesOf(at.pages, at.pages.find(({ id }) => id === page)).map(({ id }) => id))
    return done
  }

  /** How dark the paper of one of them is, 0 to 1; null when it has no plain color. */
  const darkOf = ({ nodes }) => {
    const [, hex] = /^#([0-9a-f]{6})/i.exec(readPages(nodes ?? [])[0]?.shape?.options?.backgroundColor ?? nodes?.[0]?.options?.backgroundColor ?? '') ?? []
    return hex ? 1 - [0.299, 0.587, 0.114].reduce((sum, part, i) => sum + part * parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255, 0) : null
  }
  /** The marked one, taken because they said so and not which: its name first. */
  async function took(item, how) {
    const out = await pick(item.key, how)
    return /^Done/.test(out?.reply ?? '') && how.then === null ? { ...out, reply: `${called(item)} it is. ${out.reply}` } : out
  }
  const markedOf = ({ items, marked }) => items.find(({ key }) => key === marked) ?? items[0]
  const MANY = ['None', 'The one', 'Both', 'All three']
  /** Other colors or fonts of a page that has changed meanwhile, worked out on it as it is now, and still to be chosen from. */
  function offered(was, { turn }) {
    const at = here(), page = pageOf(at, was.found.target), out = page && run(was.found.id, was.found.input, at, was.found)
    const takes = out?.takes?.filter(({ id }) => was.items.some(({ key }) => key === id)) ?? []
    if (takes.length < 2) return null
    const items = takesBeside(around(at.nodes), page, takes.map((take) => ({ ...take, also: paletteWords[take.id] ?? [] }))).map((one, i) => (takes[i]?.words ? { ...one, words: takes[i].words } : one))
    setChoice({ ...was, turn, items, yours: page.box, texts: textsOf(at.nodes, takes.flatMap(({ ops }) => ops)) })
    return `The ${COUNTED[items.length]}`
  }
  const COUNTED = ['none', 'one', 'two', 'three']
  /** Words nobody read while some wait to be chosen: they are said to wait, and nothing else is started over them. Null: another part of Slatebox answers. */
  function stillWaiting(words) {
    if (forOthers(words)) return null
    if (noneOfThem(words)) return { reply: 'Say “three more” for other ones, or “none” to leave your slate as it is.', attach: { type: 'design' } }
    const n = choice.items.length, wait_ = `${n > 1 ? `The ${COUNTED[n]} still wait` : 'It still waits'}: say “you choose”${n > 1 ? ', “the second one”' : ''} or “none”.`
    return { reply: `${somethingElse(words) ? 'One thing at a time, so nothing changed.' : 'I did not understand that, so nothing changed.'} ${wait_}`, keep: true, attach: { type: 'design' } }
  }

  // ("change the time to 2 and make it pink": two changes in one sentence, one step to undo)
  const PARTS = /(?:,? and (?:then |also )?|,? then |,? (?:also|plus) |[.,;] )(?=(?:please )?(?:make|change|move|put|take|remove|delete|add|give|create|do|i (?:also )?need|we (?:also )?need|also|swap|switch|turn|set|start|use|drop|align|cent(?:er|re)|rename|call|paint|colou?r|copy|duplicate|enlarge|shrink|it['’]?s|its|the \p{L}+ (?:is|should))(?!\p{L}))|,? und (?:dann )?(?=(?:mache?|änder[en]?|ändre|färbe?|setze?|gib)(?!\p{L}))|,? y (?:luego )?(?=(?:haz|hazlo|pon|ponlo|cambia|dame)(?!\p{L}))/iu
  const together = (words, at, { turn }) => withLogo((logo, now) => allOf(words, now ?? at, { turn, logo }))
  async function allOf(words, at, { turn, logo }) {
    // ("make the date red and bigger")
    const [, start, a, b] = /^((?:please |can you )?make (?:the |my |our |her |his )(?!page |whole |design |flyer |poster |card |invitation )[\p{L}' ]+? )(\p{L}+) and (?:a (?:bit|little) )?(\p{L}+)[.!]*$/iu.exec(words) ?? []
    const parts = (a && !(colorsAsked(a).asked.length && colorsAsked(b).asked.length) ? `${start}${a}. ${start}${b}` : words).split(PARTS).map((one) => one.trim()).filter(Boolean)
    if (parts.length < 2 || parts.length > 4 || /["“”]/.test(words)) return null
    const done = await inTurn(parts, at, { logo })
    if (!done || done.need) return done
    const { plans, told, notes, page, made } = done, found = { target: { ids: [...new Set(notes)], page } }
    if (!made) return land(plans, { say: told.join(' ') }, { turn, found })
    // (other sizes are among them: all of it waits for one Keep, and is one step to undo)
    setChoice({ turn, source: 'keep', phase: 'choose', items: keepShown(around(at.nodes), plans.flat(), [page, ...made]), chosen: null, message: words, found, parts, ops: plans.flat(), say: told.join(' '), yours: null, removes: false })
    return { reply: `${told.join(' ')} It waits for your Keep.`, attach: { type: 'design' } }
  }
  /** Several changes one after the other, each on the page as the last one left it: { plans, told, notes, page, made: the new pages' ids or null }, or { need: 'logo' } (withLogo). Null when one of them is not read, or lands another way. */
  async function inTurn(said_, at, { logo } = {}) {
    let nodes = at.nodes, about = at.selected
    let question = null, made = null
    const plans = [], told = [], notes = [], page = at.selected?.page?.id ?? at.page ?? at.pages[0]?.id ?? null
    // ("… and give me a story": a size of this design, made last, of the page as it is by then)
    const sizeOfIt = (text) => { if (matchDesignAction(text, { pages: at.pages, selected: null, page, last: [] })?.id === 'size') return null; const one = matchDesignAction(`${text} too`, { pages: at.pages, selected: null, page, last: [] }); return one?.id === 'sizes' && !one.ask ? text : null }
    const last_ = said_.filter(sizeOfIt), parts = [...said_.filter((one) => !last_.includes(one)), ...last_.map((one) => `${one} too`)]
    for (const said of parts) {
      const now = { ...at, nodes, pages: readPages(nodes) }
      const found = matchDesignAction(said, { pages: now.pages, selected: about ? readSelected(nodes, about.ids, now.pages) : null, page, last: [], now: host.now?.() ?? new Date() })
      const out = found && !found.ask ? roomMade(run(found.id, found.input, now, { ...found, logo }), { ...found, logo }, now) : null
      if (out?.need === 'logo') return out
      // (one of them has two readings: the others are done, and that one is asked)
      if (out?.ask && !out.ops && !question) { question = out.ask; continue }
      // (one of them is so already: that is said, and the rest is done)
      if (['sizes', 'align', 'move', 'renamePage'].includes(found?.id) && !found.ask && /(?<!\p{L})already(?!\p{L})/iu.test(out?.say ?? '') && !out.ops && !out.ask) { told.push(out.say); continue }
      if (found?.id === 'sizes' && out?.say && !out.ops && !out.ask) { told.push(out.say); continue }
      if (!out?.ops?.length || (out.lands ?? 'now') !== 'now' && found.id !== 'sizes' || out.missing) return null
      if (found.id === 'sizes') made = [...(made ?? []), ...out.pages]
      for (const operations of out.plans ?? [out.ops]) { await host.prepare?.({ operations }); nodes = afterOps(nodes, operations); plans.push(operations) }
      told.push(out.say); notes.push(...(out.notes ?? found.target.ids))
      // ("make the title bigger and make it red": the title)
      const [on] = LOOKS.includes(found.id) && found.target.ids.length === 1 ? found.target.ids : []
      about = on ? readSelected(nodes, [on]) : at.selected
    }
    if (!plans.length || clashes(at.nodes, plans)) return null
    if (question) told.push(question)
    return { plans, told, notes, page, made }
  }

  const matesOf = (pages, page) => (page ? [page, ...pages.filter((one) => one.id !== page.id && page.set && one.set === page.set)] : [])
  const madeFor = (page) => { const made = madeHere.get(page.id) ?? host.made?.(); return made?.starter ? made : null }
  /** What was added, said back: the lines themselves, the pages that have them, and whether others moved. */
  function addedWords({ words, pages: on, moved, smaller }, page) {
    const said = [...new Set(words.map((text) => text.replace(/\s+/g, ' ')))].slice(0, 3).map((text) => `“${text}”`), others_ = [...new Set(on.filter((one) => one.id !== page.id).map(({ name }) => spoken(name)))]
    return `${several(said)} ${said.length > 1 ? 'are' : 'is'} on it now.${others_.length ? ` The ${others_.length > 2 ? 'other pages have' : `${others_.join(' and the ')} ${others_.length > 1 ? 'have' : 'has'}`} it too.` : ''}${moved ? roomSaid(smaller) : ''}`
  }
  /** What a design was still without, in a sentence only its maker can place ("photographer, 12 Mill Lane"). Null when it is something else. */
  async function toldMore(words, { pages, selected, page: seen }, { turn }) {
    const page = selected?.page ?? pages.find(({ id }) => id === seen) ?? (pages.length === 1 ? pages[0] : null)
    if (!page || (selected && selected.kind !== 'page')) return null
    const made = madeFor(page)
    if (!made) return null
    const mates = matesOf(pages, page), more_ = await (await host.starters())?.moreSaid?.(made, words, mates)
    if (!more_) return null
    for (const one of mates) madeHere.set(one.id, more_.made)
    return land(more_.plans, { say: addedWords(more_, page) }, { turn, found: { target: { ids: [page.id], page: page.id } } })
  }
  /** Facts its page had no place for: where the design has one for them, else as lines of their own. One step, with what else changed. */
  async function placeFacts(out, found, at, { turn }) {
    const page = pageOf(at, found.target), mates = matesOf(at.pages, page), made = madeFor(page), lib = made && await host.starters()
    const after = out.ops.length ? readPages(afterOps(at.nodes, out.ops)) : at.pages, now = mates.map((one) => after.find(({ id }) => id === one.id) ?? one)
    const more_ = await lib?.moreSaid?.(made, out.missing, now)
    if (more_) {
      const next = readPages(afterOps(out.ops.length ? afterOps(at.nodes, out.ops) : at.nodes, more_.plans.flat()))
      // (a page somebody has set another way may have other words where the designer's place is)
      if (now.every((one) => overlaps(next.find(({ id }) => id === one.id)) <= overlaps(one))) {
        for (const one of mates) madeHere.set(one.id, more_.made)
        return land([...(out.ops.length ? [out.ops] : []), ...more_.plans], { say: [out.say, addedWords(more_, page)].filter(Boolean).join(' ') }, { turn, found })
      }
    }
    const lines = runDesignAction(found.id, found.input, { slate: { nodes: at.nodes }, pages: at.pages, target: found.target, can: host.can, slots: false })
    // (on one of our designs it is said the way it is said when the design has a place for it)
    return lines.ops ? land([lines.ops], lib ? { ...lines, say: lines.say.replace(/^Added (“[^”]+”)\.(?=$| )/, '$1 is on it now.') } : lines, { turn, found }) : { reply: said(lines) }
  }
  /** An answer that changes nothing. What a question offers to say is kept: a yes is about that. */
  function told(out, target = null) {
    const choices = (out.ask && out.choices || []).filter((words) => !/…/.test(words))
    offer = choices.length || out.open ? { ask: out.ask, choices, ...(out.open && { open: out.open, target }) } : null
    return { reply: said(out) }
  }
  const said = (out) => [out.ask ?? out.say, out.choices?.length ? `You can say: ${out.choices.join(', or ')}.` : ''].filter(Boolean).join(' ')

  /**
   * What needs their team's logo is worked out again once it is here, on the slate as it is then: people go on working meanwhile.
   * work(logo, at) → { need: 'logo' }, or what it came to. at: null the first time.
   */
  async function withLogo(work) {
    let logo, at = null, why = ''
    for (;;) {
      const out = await work(logo, at)
      if (out?.need !== 'logo') return why && out?.card ? { ...out, why } : out
      if (logo === undefined) logo = await host.logo?.() ?? null
      else {
        // (a page has its colors: it comes on a plate, or as it is where none could be made)
        const plated = await host.logo({ plate: true })
        logo = plated?.notOurs ? plated : plated ? { ...logo, plated } : { ...logo, inks: undefined, faint: true }
      }
      // (a slate that is not their team's: they choose the file, and are told why it did not come by itself)
      if (logo?.notOurs) { logo = null; why = notOurs('logo') }
      at = here()
    }
  }
  /** No room for the logo: a smaller headline is offered only where the logo has a place after it. */
  function roomMade(out, found, at) {
    if (out?.need !== 'room') return out
    const words = 'make the headline smaller', smaller = matchDesignAction(words, { pages: at.pages, selected: null, page: found.target?.page ?? at.page ?? null, last: [], now: host.now?.() ?? new Date() })
    const ops = smaller && !smaller.ask ? run(smaller.id, smaller.input, at, smaller)?.ops : null, nodes = ops?.length ? afterOps(at.nodes, ops) : null
    const fits = nodes && run(found.id, found.input, { ...at, nodes, pages: readPages(nodes) }, found)?.ops?.length
    return fits ? { ask: 'There is no quiet place for your logo here. Shall I make the headline smaller?', choices: [`${words} and put our logo on it`] } : { say: out.say }
  }

  /** One action, read or pressed, on the slate as it is. */
  async function doIt(found, at, { turn, message }) {
    const relaid = message && !found.named ? await anew(found, at) : null
    if (relaid) return follow(relaid, { turn, message })
    let out = await withLogo((logo, now) => { at = now ?? at; return roomMade(run(found.id, found.input, at, { ...found, logo }), { ...found, logo }, at) })
    if (out?.need === 'brand') {
      const kit = await host.kit()
      if (kit?.refused) return { reply: kit.refused }
      out = run(found.id, found.input, at, { ...found, kit })
    }
    if (!out) return null
    const calendar = !found.named && out.ops?.length && message ? clashes(at.nodes, out.plans ?? [out.ops]) : null
    if (calendar) return { send: `${message} (${calendar})` }
    // it opens at the drawing and draws there, beside the one that is there (SwapPanel.jsx)
    if (out.agent?.does === 'redraw' && host.swap) {
      const old = found.target?.ids?.length === 1 ? optionsOf(at.nodes).find(({ id }) => id === found.target.ids[0]) : null
      if (old && designDrawingOf(old)) { host.swap({ noteId: found.target.ids[0], words: out.agent.to ?? (found.input?.how ? `${thingName(titleOf(old))}, ${found.input.how}` : '') }); return { reply: SWAP_OPEN } }
    }
    if (out.agent) return ['rewrite', 'addWords', 'addPage'].includes(out.agent.does) ? { does: out.agent.does } : null
    if (out.run?.kind === 'undo') return undo({ typed: true })
    if (out.run?.kind === 'look') return { send: lookWords(at.pages.find(({ id }) => id === out.run.page), out.run.feel) }
    // (the photo's own card opens over the slate: nothing has changed until they keep the cut-out there)
    if (out.run?.kind === 'cutOut') return { reply: host.cutOut(out.run.note) }
    if (out.run) return null
    if (out.missing) return placeFacts(out, found, at, { turn })
    if (out.card) return card(out, at, { turn, message })
    if (out.takes) {
      const page = pageOf(at, found.target)
      if (!out.takes.length) return { reply: 'I have no other for that. Say a color, a font or a feeling.' }
      if (!page) return land([out.takes[0].ops], { ...out, say: `${out.takes[0].name}. Say “another” for a different one.` }, { turn, found })
      const items = takesBeside(around(at.nodes), page, out.takes.map((take) => ({ ...take, also: paletteWords[take.id] ?? [] }))).map((one, i) => (out.takes[i]?.words ? { ...one, words: out.takes[i].words } : one))
      setChoice({ turn, source: 'ops', phase: 'choose', items, chosen: null, message, found, yours: page.box, texts: textsOf(at.nodes, out.takes.flatMap(({ ops }) => ops)), seen: [...(found.input.skip ?? []), ...out.takes.map(({ id }) => id)] })
      return { reply: out.say, attach: { type: 'design' } }
    }
    if (out.ops?.length && out.lands === 'keep') {
      const items = keepShown(around(at.nodes), out.ops, out.pages ?? [pageOf(at, found.target)?.id].filter(Boolean))
      setChoice({ turn, source: 'keep', phase: 'choose', items, chosen: null, message, found, ops: out.ops, say: out.say, yours: null, removes: ['remove', 'removePage'].includes(found.id) })
      return { reply: `${out.say.replace(/ (?:is|are) gone\.(?=$| The .* still ha(?:s|ve) it\.$)/, (gone) => (/ are /.test(gone) ? ': take them out?' : ': take that out?'))} ${items.length ? 'It waits for your Keep.' : 'Say “do it”, or press Keep.'}`, attach: { type: 'design' } }
    }
    if (out.ops?.length) return land(out.plans ?? [out.ops], out, { turn, found })
    return told(out, found.target)
  }
  /** One other size of a page the server made from a template: laid out anew by it, or null (then the page's own parts are moved, as on any page). */
  async function anew({ id, input, target }, at) {
    const page = pageOf(at, target), asked = id === 'size' ? input : id === 'sizes' && input.sizes.length === 1 ? input.sizes[0] : null
    if (!page || !asked || !/^design-page(?:-of\d+)?$/.test(page.id) || !host.call) return null
    const { size: now } = page, box = asked.turn ? ((asked.turn === 'wide') === now.w > now.h ? null : inBox({ ...now, w: now.h, h: now.w })) : inBox(asked.page ?? asPage(asked))
    const near = (one, two) => Math.abs(one.width - two.width) < 1 && Math.abs(one.height - two.height) < 1
    if (!box || near(box, page.box) || setOf(at.pages, page).some((one) => near(one.box, box))) return null
    return host.call('canvasConversation.designSize', host.shareId, page.id, { width: box.width, height: box.height, said: sizeWords(box.page), ...(asked.name && { name: asked.name }) }).catch(() => null)
  }
  /** What the calendar says, when a change by rule would print a weekday beside a date that is another. */
  const clashes = (nodes, plans) => {
    if (!plans.some((ops) => ops.some((op) => op.changes?.text !== undefined || op.kind === 'add_nodes'))) return null
    const texts = (page) => (page?.parts ?? []).map((o) => String(o.text ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean), after = readPages(plans.reduce(afterOps, nodes)), now = host.now?.() ?? new Date()
    return readPages(nodes).map((page) => dayClash(texts(page), texts(after.find(({ id }) => id === page.id)), now)).find(Boolean) ?? null
  }
  /** What the notes said whose words a change replaces. */
  function textsOf(nodes, ops) {
    const ids = new Set(ops.filter((op) => op.changes?.text !== undefined).flatMap((op) => op.target.ids))
    return Object.fromEntries(optionsOf(nodes).filter((o) => ids.has(o.id)).map((o) => [o.id, o.text]))
  }
  /** The slate's notes and what its boards draw, which are not among them: what a new page stands beside. */
  const around = (nodes) => [...nodes, ...(host.boards?.() ?? [])]
  const pageOf = ({ pages }, target) => pages.find(({ id }) => id === target?.page) ?? pages.find((page) => target?.ids?.some((id) => id === page.id || page.parts.some((o) => o.id === id))) ?? null

  /** Onto the slate as one step to undo. */
  async function land(plans, { say, slider = null, pages = [], notes = null }, { turn, found = null, others = null, look = null }) {
    offer = null
    const was = looksNow(), before = readPages(host.nodes()), about = look ?? found?.target?.page ?? null, beside = matesOf(before, before.find(({ id }) => id === about)).map(({ id }) => id)
    await host.apply(plans, say)
    await host.settled()
    await renamed(was)
    last = { turn, say, was, slider, found, ids: notes ?? found?.target?.ids ?? pages, others, undo: true, at: host.mark() }
    if (pages.length || look) { const page = readPages(host.nodes()).find(({ id }) => id === (pages[0] ?? look)); if (page) { if (pages.length) { memory.given = page.id; host.choose(page.id) } host.look(page.box) } }
    // the page itself was taken out: one that goes with it is what is looked at
    else if (about && !readPages(host.nodes()).some(({ id }) => id === about)) rest(null, beside)
    // a phone shows a part of the page over the conversation: what changed is brought into it
    else if (host.phone?.()) { const page = pageOf(here(), found?.target ?? { ids: last.ids }); if (page) host.look(page.box) }
    tell()
    return { reply: say, attach: { type: 'design' } }
  }

  /** What an agent's answer comes to: the action it named, landed as a press would, or a run that makes designs. */
  async function take(answered, { turn, message }) {
    if (answered.drawing) return drawingFor(answered, { turn, message })
    if (answered.action) {
      const at = here(), { id, input, target } = answered.action
      return (await doIt({ id, input, target, named: true }, at, { turn, message })) ?? { reply: byHand(at.selected, host) }
    }
    return follow(answered, { turn, message })
  }

  // ---- the three to choose from ----------------------------------------------------------------------------------------

  // The board they asked for with this design, where this page makes it by itself once the design is on the slate (host.board): { part, whole },
  // or null. The start page's plan makes its own (host.planned). It goes with the choice (too), never with the others brought back: one board.
  const boardToo = (message, turn) => { const beside = message && host.board && !host.planned?.(turn) ? besideOf(message) : null; return beside && { part: beside.part, whole: message } }
  /** The server's word that it is not made yet, as it is here: it comes next, or (made) nothing of it. */
  const withComes = (say, too, lang) => (too ? String(say ?? '').replace(notMadeYet(too.part, lang), comesNext(too.part, lang)) : say)
  const withoutComes = (say, message, lang) => { const too = say && message ? besideOf(message) : null; return too ? say.replace(comesNext(too.part, lang), '').trim() : say }
  const runItem = (one, i) => ({ key: `n${one.n}`, n: one.n, name: one.name || `The ${NTH[i] ?? 'last'} one`, also: one.also ?? [], ours: one.ours ?? null, left: one.left ?? [], lang: one.lang ?? 'en', say: one.say ?? '', ...(one.on && { on: one.on }), nodes: one.canvas.nodes, page: one.canvas.design, small: smallRun(one.canvas) })
  function smallRun({ nodes, design }) {
    const [page, ...parts] = optionsOf(nodes)
    return smallPage(nodes, { id: page.id, options: page, box: design, parts })
  }
  function chooseWords(items) {
    for (const { say } of items) if (say) toldOf.add(say)
    return overItems(items)
  }
  /** What still says what goes there on a page that was just made, to go to with one press: [{ id, label }], four at most. */
  const toFill = (page) => { const said = new Set(); return (page?.parts ?? []).filter((o) => { const text = wordsOf(o); return o.slot === 'words' && /\p{L}/u.test(text) && !said.has(text) && said.add(text) }).slice(0, 4).map((o) => ({ id: o.id, label: wordsOf(o).length > 26 ? `${wordsOf(o).slice(0, 25).trimEnd()}…` : wordsOf(o) })) }

  /** A run followed until there is one to look at: what it says then. It goes on after that, by itself. */
  // (extra(lang): what goes before it, once the language of the pages is known)
  async function follow(answered, { turn, message, extra = () => '', asked = [], more: same = false }) {
    leave()
    const waited = !same && ['run', 'ops', 'ready'].includes(choice?.source) ? choice.items.length : 0
    if (waited) { extra = (lang) => awayWords(waited, lang); host.say(turn, `${extra()} The new ones are on their way.`) }
    last = null
    const logo = /\blogo\b/i.test(answered.title ?? '')
    // on an empty slate the one there is to have is on it at once: with nothing to choose from, there is nothing to ask
    const lands = Boolean(host.empty?.())
    let landing = null
    const too = boardToo(message, turn)
    setChoice({ turn, source: 'run', id: answered.id, label: answered.title, phase: 'making', step: 'idea', items: [], chosen: null, message, yours: null, asked, too })
    const mine = host.watch({ call: host.call, shareId: host.shareId, id: answered.id, onState(now) {
      if (watch !== mine || !choice) return
      // (one that something was said of stays as that left it)
      const items = (now.takes?.length ? now.takes : now.n ? [{ ...now, n: now.n }] : []).map(runItem).map((one) => ({ ...one, say: withComes(one.say, too, one.lang) })).map((one) => choice.items.find(({ key, made }) => made && key === one.key) ?? one)
      if (choice.phase === 'finishing') {
        if (now.canvas && now.n) setChoice({ ...choice, step: now.step, items: [{ ...choice.items[0], ...runItem(now, 0), name: choice.items[0].name, ...(choice.items[0].made && { nodes: choice.items[0].nodes, small: choice.items[0].small }) }] })
        else setChoice({ ...choice, step: now.step })
        const { turn: asked } = choice
        if (!now.running) keepRun(choice.items[0], choice).then(({ reply }) => host.say(asked, reply), (error) => host.say(asked, plainError(error)))
        return
      }
      const phase = now.running && now.state !== 'choose' ? 'making' : 'choose'
      setChoice({ ...choice, phase, step: now.step, items })
      catchUp().catch(() => {})
      if (lands && !now.running && items.length === 1 && phase === 'choose') {
        landing = keepRun(items[0], choice, { byItself: true })
        landing.then(({ reply }) => host.say(turn, reply), (error) => host.say(turn, plainError(error)))
      } else if (items.length && phase === 'choose') host.say(turn, [extra(langOfItems(items)), chooseWords(items), logo ? LOGO : ''].filter(Boolean).join(' '))
      if (!now.running) watch = null
    } })
    watch = mine
    // (this chat went while the answer was on its way to here)
    if (gone) leave(goesOn)
    const now = await mine.first
    if (!now.n && !now.takes?.length) {
      // (put away before there was one, or this chat gave way to another: nothing to say of it here, and no ready-made ones)
      if (now.gone) return { left: true, reply: designEndWords({ reason: 'stopped' }), failed: true }
      if (watch === mine) watch = null
      if (choice?.turn === turn) setChoice(null)
      // (it did not hold all they said: asked once more, the usual way, by whoever sent it, NativeCanvasConversation)
      if (now.reason === 'unfit') return { unfit: answered.id }
      const over = now.state === 'question' || now.reason === 'stopped'
      // it did not finish one: the ready-made ones in their words, and nothing of theirs is used up for it
      const made = over ? null : await ready(message, { turn, why: readyWhy({ error: 'draft-unavailable' }), loose: true, agent: true }).catch(() => null)
      if (made) return made
      return { reply: designEndWords({ ...now, label: answered.title }), failed: !over }
    }
    if (landing) return landing
    return { reply: choice?.phase === 'choose' ? [extra(langOfItems(choice.items)), chooseWords(choice.items), logo ? LOGO : ''].filter(Boolean).join(' ') : [extra(), 'Here is the first. More are on their way.'].filter(Boolean).join(' '), attach: { type: 'design' } }
  }
  // ---- one drawing for the page ------------------------------------------------------------------------------------------

  /** A drawing the agent made for a page: the page with it on, beside the page as it is. Each take and each change joins the others. */
  function drawingFor(shown, { turn, message }) {
    const { drawing } = shown, at = here(), page = at.pages.find(({ id }) => id === drawing.on?.pageId)
    if (!page) return { reply: 'That page is gone, so the drawing went with it.' }
    const placed = new Map((drawing.on.placed ?? []).map((one) => [one.candidateId, one.operations]))
    const takes = drawing.candidates.filter((one) => placed.has(one.candidateId)).slice(-3).map((one) => ({ id: one.candidateId, name: one.title, ops: placed.get(one.candidateId) }))
    const items = takesBeside(around(at.nodes), page, takes).map((one, i) => ({ ...one, name: takes.filter(({ name }) => name === one.name).length > 1 ? `${one.name} ${i + 1}` : one.name }))
    if (!items.length) return { reply: 'That drawing does not fit on the page. Say it another way.' }
    setChoice({ turn, source: 'drawing', id: shown.id, picked: drawing.picked, phase: 'choose', items, chosen: null, message, yours: page.box, target: page.id, own: Boolean(drawing.own) })
    return { reply: items.length > 1 ? 'Here they are, on your page, beside yours. Which one? Or say what to change.' : 'Here it is, on your page, beside yours. Use it, or say what to change.', attach: { type: 'design' } }
  }
  async function redrawn(change, { turn }) {
    const was = choice
    const shown = await host.call('canvasConversation.redraw', host.shareId, was.id, change)
    return choice === was ? drawingFor(shown, { turn, message: was.message }) : { reply: 'You went on to something else, so that drawing was left.' }
  }
  const drawingsOn = (page) => optionsOf(host.nodes()).filter((o) => o.pageId === page).flatMap((o) => { const art = designDrawingOf(o); return art ? [{ id: o.id, svg: art.svg, title: titleOf(o) }] : [] })
  /** The drawing they chose, saved by the server as an ordinary note of the page and drawn here as their own step. */
  async function keepDrawing(item, { turn, id, picked, target }) {
    const before = host.mark(), had = drawingsOn(target)
    if (item.key !== picked) await host.call('canvasConversation.pickDrawing', host.shareId, id, item.key)
    leave()
    setChoice(null)
    await host.keep(id, null)
    for (let i = 0; i < 40 && host.mark() === before; i += 1) await wait(host.beatMs ?? 150)
    await host.settled()
    // (what changed, when it took the place of one that was there)
    const now = drawingsOn(target), was = had.find((one) => now.some(({ id, svg }) => id === one.id && svg !== one.svg))
    const say = was ? swapSaid(was.title, item.name.replace(/ \d$/, '')) : `${item.name}. Done, and on your page.`
    last = { turn, say, slider: null, ids: [target], undo: host.mark() !== before, at: host.mark(), others: null }
    rest(target)
    tell()
    return { reply: say, attach: { type: 'design' } }
  }

  /** One of them, chosen by a press, its number or its name. then: what else they said ("in green"), done right after. */
  async function pick(key, { turn = choice?.turn, then = null } = {}) {
    const was = choice, item = was?.items.find((one) => one.key === key)
    if (was?.source !== 'keep' && !item) return { reply: 'I do not see that one. Press the one you want.' }
    if (was.phase === 'finishing') return { reply: 'That one is being finished now.' }
    if (was.source === 'drawing') return keepDrawing(item, { ...was, turn })
    const others = was.items.filter((one) => one !== item)
    if (was.source === 'run') {
      const how = watch ? await host.call('canvasConversation.designPick', host.shareId, was.id, item.n) : 'made'
      if (how === 'finish') {
        setChoice({ ...was, turn, phase: 'finishing', step: 'finish', chosen: key, items: [item], others, then })
        watch.now?.()
        return { reply: `${item.name} it is. I am finishing it now.`, attach: { type: 'design' } }
      }
      return keepRun(item, { ...was, turn, others, then, chosen: key })
    }
    drop()
    if (was.source === 'ready') return landReady(item, { turn, others, then })
    const now = textsOf(host.nodes(), Object.keys(was.texts ?? {}).map((id) => ({ changes: { text: '' }, target: { ids: [id] } })))
    const typed = Object.keys(was.texts ?? {}).find((id) => now[id] !== was.texts[id])
    if (typed) return { reply: now[typed] === undefined ? 'Those words were taken out meanwhile, so I changed nothing.' : `Somebody changed those words meanwhile. They say “${wordsOf({ text: now[typed] }).slice(0, 60)}” now, so I left them. Ask again and I start from that.` }
    if (was.parts) {
      const again = await withLogo((logo, now) => inTurn(was.parts, now ?? here(), { logo }))
      return again?.plans.length ? land(again.plans, { say: again.told.join(' '), pages: again.made ?? [] }, { turn, found: { target: { ids: [...new Set(again.notes)], page: again.page } }, look: again.page }) : { reply: 'That page has changed. Ask for it again.' }
    }
    const at = here(), source = was.source === 'keep' ? run(was.found.id, was.found.input, at, was.found) : null
    // worked out again on the page as it is now: somebody may have changed it while this waited
    const fresh = source ?? run(was.found.id, was.found.input, at, was.found)
    const ops = was.source === 'keep' ? fresh?.ops : fresh?.takes?.find(({ id }) => id === key)?.ops ?? item.ops
    if (!ops?.length) return { reply: fresh?.say ?? 'That page has changed. Ask for it again.' }
    const done = await land(fresh?.plans ?? [ops], { ...(was.source === 'keep' ? fresh : {}), say: was.source === 'keep' ? fresh.say.replace(/ It waits.*$/, '') : `${item.name}. Done, and on your slate.` },
      { turn, found: was.source === 'keep' ? { ...was.found } : null, others: others.length && was.source === 'ops' ? { ...was, turn, items: others } : null, look: was.found.target?.page ?? null })
    if (last && was.source === 'ops') last.ids = was.found.target.ids
    return then ? andThen(then, done, pageOf(here(), was.found.target)?.id) : done
  }

  /** A design of a run, saved by the server as ordinary notes and drawn here as this person's own step. */
  let onSlate = false // whether the run that was kept last is on the slate
  async function keepRun(item, how, options) {
    onSlate = false
    const done = await landRun(item, how, options), too = onSlate ? how.too : null
    if (!too) return done
    // (a request of its own, with an Undo of its own: a real board beside the page. Another board may have come here meanwhile: then it is named as not made)
    const make = host.board
    make?.(too.part, too.whole)
    return { ...done, reply: `${done.reply.replace(/ Say what to change, or press any part of it\.$/, '')} ${make ? comesNext(too.part, item.lang, { now: true }) : notMadeYet(too.part, item.lang)}` }
  }
  async function landRun(item, { turn, id, label, others = [], then = null, message, asked: said_ = [], chosen = null }, { byItself = false } = {}) {
    const asked = saidFor(said_, chosen ?? item.key), later = said_.filter(({ agent }) => agent)
    const before = new Set(readPages(host.nodes()).map((page) => page.id))
    leave()
    // the one they chose stays in sight until it is on the slate, so the slate is never empty in between
    setChoice({ ...choice, turn, source: 'run', id, label, message, phase: 'finishing', step: 'keep', items: [item], chosen: item.key })
    const shown = choice
    let page = null
    try {
      if (await host.keep(id, item.n, label, { byItself, turn }) === false) {
        // somebody has something on the slate by now: it is theirs to take or leave, as ever
        setChoice({ ...shown, phase: 'choose', step: null, chosen: null })
        return { reply: chooseWords([item]), attach: { type: 'design' } }
      }
      for (let i = 0; i < 120 && !page; i += 1) {
        // (a page that was changed where it is, is there already)
        page = readPages(host.nodes()).find((one) => (item.on ? one.id === item.on : !before.has(one.id))) ?? null
        if (!page) await wait(host.beatMs ? host.beatMs : 50)
      }
      if (page) { await host.settled(); host.choose(page.id) }
    } finally {
      if (choice === shown) setChoice(null)
      if (page) host.look(page.box)
    }
    await host.settled()
    const own = withoutComes(item.say && toldOf.has(item.say) ? saidOnce(item.say) : item.say, message, item.lang)
    const say = `Done, and on your slate.${item.ours ? ` “${item.ours}” is mine. The rest is yours.` : ''}${own ? ` ${own}` : ''} Say what to change, or press any part of it.`
    last = { turn, say, slider: null, ids: page ? [page.id] : [], undo: Boolean(page), at: host.mark(), fill: toFill(page), others: others.length ? { turn, source: 'run', id, label, message, asked: said_, phase: 'choose', items: others } : null }
    if (page) { memory.given = page.id; nameIt(message, label); onSlate = true }
    tell()
    const done = { reply: say, attach: { type: 'design' } }
    if (!page) return done
    const also = asked.length ? await doneOn(page.id, asked, { turn, say }) : done
    if (later.length) return handedOn(later, then ? await andThen(then, also, page.id) : also)
    if (!then) return also
    const more_ = await andThen(then, also, page.id)
    return asked.length && more_ !== also ? { ...more_, reply: `${also.reply} ${more_.reply.replace(/^Done, and on your slate\. /, '')}` } : more_
  }

  /** What no rule read while the design waited: sent to the agent now that its page is there, as if they had said it now. */
  function handedOn(later, done) {
    const sent = later.map(({ agent }) => agent), named = several(later.map(({ words }) => `“${words}”`)), reply = done.reply.replace(/ Say what to change, or press any part of it\.$/, '')
    if (!host.agent) return { ...done, reply: `${reply} I could not do ${named} with it: say it again now that it is there.` }
    host.agent(sent.length > 1 ? sent.map((words) => words.replace(/[.!\s]*$/, '.')).join(' ') : sent[0])
    return { ...done, reply: `${reply} Next: ${named}.` }
  }

  /** One of theirs with what was said of it meanwhile done on it again, from how it was made. */
  async function redone(item, asked) {
    const own = item.made ?? { nodes: item.nodes, small: item.small }, mine = asked.filter(({ on }) => on.includes(item.key))
    if (!mine.length) return { ...item, ...own, made: null, changed: false }
    const { nodes, last: answer, changed } = await saidOf(own.nodes, mine.map(({ words }) => words)), page = readPages(nodes)[0]
    return { ...item, made: own, nodes, small: page ? smallPage(nodes, page) : own.small, answer, changed }
  }
  async function saidOf(from, list) {
    const one = { nodes: structuredClone(from) }
    const { ask } = talkOn({ get: () => one.nodes, draw: async (operations) => { await host.prepare?.({ operations }); one.nodes = afterOps(one.nodes, operations) } })
    let answer = null
    for (const said of list) answer = await ask(said)
    return { nodes: one.nodes, last: answer, changed: Boolean(answer?.changed) }
  }
  const saidFor = (asked, key) => (asked ?? []).filter(({ on }) => on.includes(key)).map(({ words }) => words)
  /** One more came while the others had something said of all of them: that is done on it too. */
  async function catchUp() {
    const was = choice, late = was?.source === 'run' && was.phase !== 'finishing' ? was.items.filter((one) => !one.made && was.asked?.some(({ all, on }) => all && !on.includes(one.key))) : []
    for (const item of late) {
      const words = choice?.asked?.filter(({ all }) => all) ?? [], next = await redone(item, words.map((one) => ({ ...one, on: [item.key] })))
      if (choice?.id !== was.id || choice.phase === 'finishing' || !next.changed) return
      setChoice({ ...choice, asked: choice.asked.map((one) => (one.all ? { ...one, on: [...one.on, item.key] } : one)), items: choice.items.map((one) => (one.key === item.key ? next : one)) })
    }
  }
  /**
   * What is said while the agent's own wait to be chosen, seen on them at once and done again on the one that is chosen. A fact ("3 pm",
   * "add Black tie") is true of all of them; how something looks is about the one that is marked. Never null for what may be about them.
   */
  async function ofTheirs(words, found, { turn }) {
    const was = choice, asked = was.asked ?? [], many = was.items.length > 1, which = many ? 'Which one?' : 'Use it?'
    if (found?.id === 'undo') {
      if (!asked.length) return { reply: `Nothing was changed on ${many ? 'them' : 'it'} yet. ${which}`, attach: { type: 'design' } }
      const rest_ = asked.slice(0, -1), items = []
      for (const item of was.items) items.push(await redone(item, rest_))
      if (choice?.id !== was.id || choice.phase === 'finishing') return { reply: 'You went on to something else, so nothing changed.' }
      setChoice({ ...choice, turn, asked: rest_, items: merged(items) })
      return { reply: `“${asked.at(-1).words}” is off again. ${which}`, attach: { type: 'design' } }
    }
    if (!was.items.length) return forOthers(words) ? null : { reply: 'The first one is on its way. Say it again when you see it.', keep: true }
    const marked = markedOf(was), now = marked.nodes, pages = readPages(now)
    const how = matchDesignAction(words, { pages, selected: null, page: pages[0]?.id ?? null, last: [], now: host.now?.() ?? new Date() })
    if (!how && noneOfThem(words)) return { reply: `Say “three more” for other ones, or what should be different.`, attach: { type: 'design' } }
    if (!how && (forOthers(words) || somethingElse(words))) return stillWaiting(words)
    const wordsOut = how?.id === 'remove' && how.target?.ids?.length && how.target.ids.every((id) => optionsOf(now).some((o) => o.id === id && String(o.text ?? '').trim()))
    // (what it says is a fact, and is so on all of them: "take out the address")
    const all = Boolean(how && !how.input.told && (['words', 'addWords'].includes(how.id) || wordsOut))
    // (a size, a file, a picture of their own: there has to be a page first)
    if (how && !all && !how.input.told && !ON_IT.includes(how.id)) return { reply: `That is for when it is on your slate. Say “use it” to take ${called(marked)}, then say it again.`, keep: true, attach: { type: 'design' } }
    const tried = []
    for (const item of all ? [marked, ...was.items.filter((one) => one !== marked)] : [marked]) { const out = await saidOf(item.nodes, [words]); tried.push({ item, ...out }) }
    if (choice?.id !== was.id || choice.phase === 'finishing') return { reply: 'You went on to something else, so nothing changed.' }
    const changed = tried.filter((one) => one.changed), first = changed[0]?.last ?? null
    if (!first) {
      const reply = tried.map(({ last: answer }) => answer?.reply).find(Boolean)
      if (reply) { setChoice({ ...choice, turn }); offer = tried.map(({ last: answer }) => answer).find((answer) => answer?.reply)?.offer ?? null; return { reply, attach: { type: 'design' } } }
      if (CHAT.test(words)) return { reply: which, attach: { type: 'design' } }
      // what no rule reads is the agent's, on the one they choose (keepRun)
      setChoice({ ...choice, turn, asked: [...asked, { words, on: [], all: false, agent: tried.map(({ last: answer }) => answer?.told).find(Boolean) ?? words }] })
      return { reply: many ? 'I will do that on the one you choose. Which one?' : 'I will do that when it is on your slate. Use it?', attach: { type: 'design' } }
    }
    const on = changed.map(({ item }) => item.key), next = new Map(changed.map(({ item, nodes }) => { const page = readPages(nodes)[0]; return [item.key, { made: item.made ?? { nodes: item.nodes, small: item.small }, nodes, small: page ? smallPage(nodes, page) : item.small }] }))
    setChoice({ ...choice, turn, marked: marked.key, asked: [...asked, { words, on, all }], items: choice.items.map((one) => (next.has(one.key) ? { ...one, ...next.get(one.key) } : one)) })
    if (all) await catchUp()
    const done = first.took ? 'Done.' : first.reply.replace(/ It waits.*$/, ''), without = all ? choice.items.filter(({ key }) => !choice.asked.at(-1).on.includes(key)) : []
    const where = !many ? '' : !all ? ` That is on ${called(marked)}.` : without.length ? ` Not on ${several(without.map(called))}: there is no place for it.` : ` ${MANY[choice.items.length]} have it.`
    return { reply: `${done}${where} ${all ? which : many ? 'Use it, or say what else.' : which}`, attach: { type: 'design' } }
  }
  const called = ({ name }) => `“${name}”`
  /** Newer pictures of the same ones, among those that came meanwhile. */
  const merged = (items) => choice.items.map((one) => items.find(({ key }) => key === one.key) ?? one)
  /** What was said while it waited, on the page that landed: each a step of its own, and each owned up to. */
  async function doneOn(page, asked, { turn, say }) {
    const others = last?.others ?? null, replies = []
    landed = page
    try {
      for (const words of asked) {
        let out = await answer(words, { turn })
        if (choice) out = await pick(choice.items[0]?.key, { turn })
        replies.push(out?.reply ?? `I could not do “${words}” with it: say it again now that it is there.`)
      }
    } finally { landed = null }
    last = { ...last, others }
    tell()
    return { reply: `${say.replace(/ Say what to change, or press any part of it\.$/, '')} ${replies.join(' ')}`, attach: { type: 'design' } }
  }

  /** A slate nobody named is called what was made on it is for, as one picked at the door is. */
  function nameIt(message, label) {
    const kind = plainDesign(message ?? '')?.id ?? startAsk(message ?? '')?.id ?? null
    if (host.called) Promise.resolve(kind && host.starters()).then((lib) => host.called((kind && lib?.calledFrom(kind, lib.startersFit(kind, message).said)) || label)).catch(() => {})
  }

  /** "The second one, in green": the rest of the sentence, on the page that just landed, as a step of its own. */
  async function andThen(then, done, pageId) {
    const at = here(), said = then.replace(/^(?:but|and) /i, '').replace(/[.!]+$/, ''), others = last?.others ?? null, turn = last?.turn
    const tries = [said, `make it ${said}`, `in ${said}`, `put it in ${said}`, `make the names ${said}`]
    const found = tries.map((text) => matchDesignAction(text, { pages: at.pages, selected: readSelected(at.nodes, [pageId], at.pages), page: pageId, last: [] })).find((one) => one && !one.ask)
    const colors = found ? null : paletteFor(said)
    const out = found ? run(found.id, found.input, at, found) : colors ? run('colors', { palette: colors }, at, { target: { ids: [pageId], page: pageId } }) : null
    const ops = out?.ops ?? out?.takes?.[0]?.ops
    if (!ops?.length) return { ...done, reply: `Done, and on your slate. I could not do “${said}” with it: say it again now that it is there.` }
    await land([ops], { say: out.ops && ['words', 'addWords', 'remove'].includes(found?.id) ? `Done, and on your slate. ${out.say}` : `Done, and ${out.ops ? said : `${said}: ${out.takes[0].name}`}.` }, { turn, others })
    return { reply: last.say, attach: { type: 'design' } }
  }
  const paletteFor = (said) => Object.keys(paletteWords).find((id) => id === said.toLowerCase() || paletteWords[id].includes(said.toLowerCase())) ?? null

  /** Three more: of a run, a request of its own like the first; of colors or fonts, others than were shown. */
  async function more(n = null, { turn = choice?.turn, message } = {}) {
    const was = choice
    if (!was) return null
    if (was.source === 'run') {
      const like = n ? was.items[n - 1] ?? null : null
      const next = await host.call('canvasConversation.designMore', host.shareId, was.id, like?.n ?? null, { teamId: host.team?.() })
      return follow({ ...next, title: next.title ?? was.label }, { turn, message: was.message, more: true, asked: (was.asked ?? []).filter(({ all, agent }) => all || agent).map((one) => ({ ...one, on: [] })), extra: (lang) => (like ? moreLike(like.name, lang) : '') })
    }
    if (was.source === 'drawing') return redrawn(null, { turn })
    if (was.source === 'ops') {
      const at = here()
      const found = { ...was.found, input: { ...was.found.input, skip: was.seen, ...(was.found.id === 'colors' && { feel: was.found.input.feel ?? null }) } }
      const reply = await doIt(found, at, { turn, message: message ?? was.message })
      return choice === was ? { reply: 'Those are all I have. Say a color, a font or a feeling.' } : reply
    }
    return { reply: 'Those are all I have ready-made.' }
  }

  /** A slate that is called by what its design says ("Leo, invitation") goes on being, after a change and after its Undo. A name somebody gave it stays. */
  async function renamed(was) {
    const from = String(host.named?.() ?? '').trim(), made = host.made?.() ?? [...madeHere.values()][0]
    if (!from || !made) return
    const lib = await host.starters(), given = lib?.calledFrom?.(made.make, lib.startersFit(made.make, made.text ?? '').said)
    if (from !== given && from !== memory.called) return
    const line = (words) => String(words ?? '').replace(/\s+/g, ' ').trim(), says = (one) => line(JSON.parse(one?.says ?? '[""]')[0]).replace(/^& /, '')
    const now = looksNow(), pageOf = new Map(optionsOf(host.nodes()).map((o) => [o.id, o.pageId])), changes = []
    for (const [id, one] of now) {
      const [old, said] = [says(was.get(id)), says(one)]
      if (!old || !said || old === said) continue
      // the words that changed, whole: "Leo" for "Teo", and "Otis" for "Otto" inside a line
      const [a, b] = [old, said].map((words) => words.split(' ')), head = a.findIndex((word, i) => word !== b[i]), tail = [...a].reverse().findIndex((word, i) => word !== b[b.length - 1 - i])
      const piece = head < 0 || tail < 0 ? '' : a.slice(head, a.length - tail).join(' '), next = b.slice(head, b.length - tail).join(' ')
      const [x, y] = [[old, said], [piece, next]].find(([x, y]) => x && y && /\p{L}{2}/u.test(x) && wordAt(from, x) >= 0) ?? []
      if (!x) continue
      const places = []
      for (let at = wordAt(from, x), past = 0; at >= 0; at = wordAt(from.slice(past), x)) { places.push(past + at); past += at + x.length }
      // two of one name on a page and in the slate's name: the first is the first, the second the second
      const alike = [...now.keys()].filter((other) => pageOf.get(other) === pageOf.get(id) && wordAt(says(was.get(other)), x) >= 0), nth = Math.min(alike.indexOf(id), places.length - 1)
      // read from the name as it was, each place once: what every page of a design says is one change of its name
      places.forEach((at, i) => { if (Math.min(i, alike.length - 1) === nth && !changes.some((one) => at < one.end && one.at < at + x.length)) changes.push({ at, end: at + x.length, y }) })
    }
    const to = changes.sort((a, b) => b.at - a.at).reduce((name, { at, end, y }) => name.slice(0, at) + y + name.slice(end), from)
    if (to === from || to.length > 80) return
    memory.called = to
    host.named(to)
  }

  // ---- after it landed ---------------------------------------------------------------------------------------------------

  /** What every note says, where it is and its colors: to know whether an Undo brought all of it back. */
  const looksNow = () => new Map(optionsOf(host.nodes()).map((o) => { const { x, y } = boxOf(o); return [o.id, { x, y, says: JSON.stringify([o.text ?? '', o.backgroundColor, o.foregroundColor, o.fontFamily, o.image]) }] }))
  const sameLooks = (a, b) => a.size === b.size && [...a].every(([id, one]) => { const two = b.get(id); return two && one.says === two.says && Math.abs(one.x - two.x) < 3 && Math.abs(one.y - two.y) < 3 })
  /** Undo below the reply, "undo that", or the slider's own. */
  async function undo({ typed = false } = {}) {
    if (last?.undo && host.mark() === last.at) {
      const { turn, others, was, found, ids } = last, before = looksNow(), were = readPages(host.nodes())
      await host.undo()
      await host.settled()
      last = { turn, others, ids: [], undo: false, slider: null }
      // (pages that went again leave their place empty, whatever of the design still shows at the edge of the view)
      const now = new Set(readPages(host.nodes()).map(({ id }) => id))
      if (!host.pageInView() || were.some(({ id }) => !now.has(id))) rest(found?.target?.page ?? ids?.[0])
      tell()
      await renamed(before)
      // (a teammate's change that came in with it is theirs, and stays)
      return { reply: was && !sameLooks(was, looksNow()) ? 'Your change is undone. What somebody else changed since is still there.' : 'Back as it was.', turn }
    }
    if (typed && host.canUndo()) { const before = looksNow(); await host.undo(); last = null; tell(); await renamed(before); return { reply: 'Undone.' } }
    return { reply: typed ? 'There is nothing of yours to undo.' : CHANGED, turn: last?.turn }
  }
  /** The same action with another number, in place of the step it made. */
  async function slide(value) {
    const { slider, found, turn } = last ?? {}
    if (!slider || host.mark() !== last.at) return { reply: CHANGED, turn }
    await host.undo()
    await host.settled()
    const at = here(), out = run(found.id, { ...slider.input, [slider.key]: value }, at, found)
    if (!out?.ops?.length) { last = { ...last, undo: false, at: host.mark(), slider: { ...slider, value } }; tell(); return { reply: 'As it was.', turn } }
    await land(out.plans ?? [out.ops], { say: out.say, slider: { ...slider, value } }, { turn, found })
    return { reply: out.say, turn }
  }
  /** The ones not chosen, beside what is there now. */
  function others({ turn = null } = {}) {
    const back = last?.others
    if (!back) return { reply: 'There are no others to bring back.', turn }
    const nodes = host.nodes()
    const items = back.source === 'ops' ? takesBeside(around(nodes), pageOf(here(), back.found.target) ?? { box: back.yours, parts: [] }, back.items.map(({ key, name, also, ops }) => ({ id: key, name, also, ops }))) : rowBeside(around(nodes), back.items).map((one, i) => (one.made ? { ...one, made: { ...one.made, nodes: rowBeside(around(nodes), back.items.map((item) => ({ ...item, nodes: item.made?.nodes ?? item.nodes })))[i].nodes } } : one))
    if (!items.length) return { reply: 'That page is gone, so they went with it.', turn: last.turn }
    last = { ...last, others: null }
    setChoice({ ...back, turn: turn ?? back.turn, phase: 'choose', items, chosen: null })
    return { reply: items.length > 1 ? 'Here are the others again. Yours stays.' : 'Here is the other one again. Yours stays.', turn: turn ?? back.turn, attach: { type: 'design' } }
  }

  // ---- no agent here -----------------------------------------------------------------------------------------------------

  /** A kind that has finished pages and no drawn starter (a resume, a newsletter): the pages to choose from, and a press puts their words on one. */
  function finished(kind, message, why) {
    const family = kind && lookFor(kind)
    return family ? { reply: `${why} ${wordedLine(family)}`, attach: { type: 'intent', intent: { intent: 'designs.look', actionId: 'designs.start', card: 'ready', args: { family, words: message.trim() } } } } : null
  }
  /** Finished designs in their words, when there is nobody to make one: null when there are none of this kind. */
  async function ready(words, { turn, why = readyWhy({ error: 'ai-unavailable' }), loose = false, agent = false }) {
    // (a board they asked for beside it is no line on the page: it is named, unless the start page's plan makes it)
    const beside = besideOf(words), message = withoutPlease(beside?.text ?? words), things = askedOf(words).things, notYet = host.planned?.(turn) ? '' : notMadeYet([...things.filter((one) => !(beside && (beside.part.startsWith(one) || one.startsWith(beside.part)))), ...(beside ? [beside.part] : [])], langOf(words) ?? 'en')
    // loose: with no page to be about, what only tells of an occasion ("Wren and Otis are getting married") is what it is for
    const kind = (plainDesign(message) ?? startAsk(message) ?? (loose ? doorAsk(message) : null))?.id ?? null
    const lib = kind && await host.starters()
    const { said, names } = lib ? lib.startersFit(kind, message) : { names: [] }
    if (!names?.length) return finished(kind, message, why)
    const nodes = host.nodes(), found = []
    for (const name of names.slice(0, 3)) {
      const starter = await lib.loadStarter(name)
      if (!starter) continue
      const one = lib.wordStarter(starter, kind, said), worded = { ...one, made: { make: kind, starter: name, text: message, ...one.keep }, lang: langOf(message) ?? 'en' } // (never a whole resume on a card they share)
      const only = worded.starter.pages.find(({ shape }) => shape.id === worded.page) ?? worded.starter.pages[0]
      found.push({ key: name, name: starter.title ?? name, also: [], worded, only, small: only, page: { x: 0, y: 0, width: only.shape.width, height: only.shape.height }, nodes: [] })
    }
    if (!found.length) return null
    const items = []
    for (const one of rowBeside([{ options: { xPos: 0, yPos: 0, width: 1, height: 1 } }, ...around(nodes)], found)) items.push(shownAs(one, await dressed(lib, one, [], one.page), []))
    const waited = ['run', 'ops', 'ready'].includes(choice?.source) ? choice.items.length : 0
    setChoice({ turn, source: 'ready', phase: 'choose', items, chosen: null, message, yours: null, agent })
    return { reply: `${waited ? `${waited > 1 ? `The ${COUNTED[waited]} before are` : 'The one before is'} put away. ` : ''}${why}${notYet && ` ${notYet}`} Change anything by hand. Small changes work here too: “make it warmer”.${SIDES.includes(kind) ? ` You see the front. ${kind === 'card' ? 'The other sides come' : 'The back comes'} with it.` : ''}${kind === 'logo' ? ` ${LOGO}` : ''}`, attach: { type: 'design' } }
  }
  let nth = 0
  // (a card is its four sides and a business card its two: the front is shown, and what is on the others comes with it)
  const SIDES = ['card', 'business-card']
  const plansOf = (lib, { worded, only }, { x, y }) => lib.pagedPlans({ ...worded.starter, ...(!SIDES.includes(worded.made.make) && { pages: [only] }) }, { at: { x, y }, first: only.shape.id, prefix: `made${Date.now().toString(36)}${(nth += 1)}_` }).plans

  /** The same reading and the same bars as on the slate, on a slate that is only this design: get() → its notes, draw(operations) changes them. */
  function talkOn({ get, draw, made = null }) {
    const page = readPages(get())[0]?.id, nothing = () => {}
    const inner = createDesignTalk({ ...host, memory: {}, nodes: get, selected: () => null, pageInView: () => page, made: () => made, phone: () => false, mark: get, canUndo: () => false, settled: async () => {},
      change: nothing, look: nothing, choose: nothing, say: nothing, called: null, apply: async (list) => { for (const operations of list) await draw(operations) } })
    return { inner, page, async ask(words) {
      const was = get()
      let answer = await inner.answer(words, { turn: 'each' })
      const shown = inner.state().choice, one = shown?.items[0]
      if (shown) answer = shown.source === 'keep' ? await inner.pick(one?.key ?? null) : one ? { ...(await inner.pick(one.key)), took: true } : null
      const told = answer?.send
      if (answer?.does || answer?.send || answer?.attach?.type === 'intent' || answer?.attach?.type === 'sharePresent') answer = null
      answer = { ...answer, changed: get() !== was, offer: inner.offered(), ...(told && { told }) }
      return answer.changed || answer.reply ? answer : { ...answer, instead: (await inner.refused({ error: 'ai-unavailable' }, words, { turn: 'each' }))?.reply ?? null }
    } }
  }
  /** A finished design laid out at a place, with what was asked of it while it stood among the others done again: { steps, nodes, made, answer }. */
  async function dressed(lib, item, asked, at) {
    const { made } = item.worded, steps = []
    let nodes = [], answer = null
    const draw = async (operations) => { await host.prepare?.({ operations }); nodes = afterOps(nodes, operations); steps.push(operations) }
    for (const { operations } of plansOf(lib, item, at)) await draw(operations)
    if (!asked.length) return { steps, nodes, made, answer }
    const { inner, page, ask } = talkOn({ get: () => nodes, draw, made })
    for (const words of asked) answer = await ask(words)
    return { steps, nodes, made: inner.madeFor(page) ?? made, answer }
  }
  /** One of the finished designs as it is shown: the page they asked for, the words of theirs it has no room for beside it. */
  function shownAs(item, { nodes }, asked) {
    const page = readPages(nodes)[0]
    return { ...item, asked, small: asked.length && page ? smallPage(nodes, page) : item.only, short: shortOf(item, nodes), nodes: page ? pageCopy(nodes, page, { prefix: `ready${(nth += 1)}-` }) : nodes }
  }
  const plain = (text) => ` ${String(text).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `
  /** Their words that are not on it, whichever side: what they added since is. */
  const leftOf = ({ worded }, nodes) => { const all = plain(optionsOf(nodes).map((o) => o.text ?? '').join(' ')); return [...(worded.left ?? []), ...(worded.looks ?? [])].filter((words) => !all.includes(plain(words))) }
  const shortOf = (item, nodes) => { const left = leftOf(item, nodes).map((words) => { const line = words.replace(/\s+/g, ' '); return `“${line.length > 60 ? `${line.slice(0, 52).replace(/\s+\S*$/, '')}…` : line}”` }); return shortWords(left, { rest: Boolean(item.worded.resume), lang: item.worded.lang }) }

  /** What is said while the finished designs wait to be chosen, done on each of them: "3 pm", "make it warmer", "move it to the barn". */
  async function onEach(words, found, { turn }) {
    const was = choice, lib = await host.starters()
    if (found?.id === 'undo') {
      if (!was.before) return { reply: 'There is nothing of yours to undo.' }
      setChoice({ ...was.before, turn, items: inClear(was.before.items) })
      return { reply: 'Back as it was. Which one?', attach: { type: 'design' } }
    }
    // (something else to be made is a request of its own)
    if (!found && (startAsk(words) || plainDesign(words))) return null
    const all = []
    for (const item of was.items) all.push(await dressed(lib, item, [...(item.asked ?? []), words], item.page))
    if (choice !== was) return { reply: 'You went on to something else, so nothing changed.' }
    const changed = was.items.filter((_, i) => all[i].answer?.changed), others = was.items.filter((item) => !changed.includes(item)), first = all.find(({ answer }) => answer?.changed)?.answer ?? null
    if (!first) {
      const said = all.map(({ answer }) => answer?.reply).find(Boolean)
      // (an agent that did not finish one may still know what they mean, and Slatebox does more than designs)
      if (!said && (was.agent || A_NEW_ONE.test(words) || ELSEWHERE.test(words))) return null
      setChoice({ ...was, turn })
      offer = all.find(({ answer }) => answer?.reply)?.answer.offer ?? null
      return { reply: said ?? all[0].answer?.instead ?? CHOOSE, attach: { type: 'design' }, ...(!said && { keep: true }) }
    }
    setChoice({ ...was, turn, before: was, items: was.items.map((item, i) => (changed.includes(item) ? shownAs(item, all[i], [...(item.asked ?? []), words]) : item)) })
    const names = (list) => several(list.map(({ name }) => `“${name}”`)), done = first.took ? 'Done.' : first.reply.replace(/ The [^.“”]* (?:says?|ha(?:s|ve)) (?:so|it) too\./g, '').replace(/ I (?:moved|set) the other lines[^.]*\./g, '').replace(/ There is no room for it on the [^.“”]*\./g, '')
    const each = !others.length ? (was.items.length > 1 ? ` ${was.items.length === 3 ? 'All three have' : 'Both have'} it.` : '') : ` ${names(others)} ${others.length > 1 ? 'have' : 'has'} no room for it and ${others.length > 1 ? 'stay as they were' : 'stays as it was'}.`
    return { reply: `${done}${each} ${was.items.length > 1 ? 'Which one?' : 'Use it?'}`, attach: { type: 'design' } }
  }
  /** The finished ones as they stand, or moved beside what has come where they stood. */
  function inClear(items) {
    const all = around(host.nodes()), taken = optionsOf(all).filter((o) => Number(o?.width) > 0).map(boxOf)
    return items.some(({ page: p }) => taken.some((b) => b.x < p.x + p.width && p.x < b.x + b.width && b.y < p.y + p.height && p.y < b.y + b.height)) ? rowBeside(all, items) : items
  }
  /** Something else was made while the finished ones waited: they stand clear of it. */
  function stepAside() {
    if (choice?.source !== 'ready' || choice.phase !== 'choose') return
    const items = inClear(choice.items)
    if (items !== choice.items) setChoice({ ...choice, items })
  }
  async function landReady(item, { turn, others, then }) {
    const lib = await host.starters(), nodes = host.nodes()
    const all = around(nodes), [placed] = rowBeside(all, [item]), asked = item.asked ?? [], out = await dressed(lib, item, asked, all.length ? placed.page : item.page)
    const ids = readPages(out.nodes).map(({ id }) => id), left = leftOf(item, out.nodes), { worded } = item
    // (what was said since is on it: only what still is not there is named)
    const told = asked.length ? (left.length || worded.cut || worded.resume ? lib.toldOf({ filled: true, missing: [], added: [], left: (worded.left ?? []).filter((words) => left.includes(words)), looks: (worded.looks ?? []).filter((words) => left.includes(words)), cut: worded.cut, resume: worded.resume && { ...worded.resume, ...(!plain(optionsOf(out.nodes).map((o) => o.text ?? '').join(' ')).includes(' your name ') && { asks: null }) } }) : 'Say what else to change.')
      // (one page of it is on the slate: what another size has no room for is nobody's business here)
      : lib.toldOf({ ...worded, ...(!SIDES.includes(worded.made.make) && { crowded: [] }) })
    const done = await land(out.steps, { say: `Done, and on your slate. ${told}`, pages: ids.slice(0, 1) }, { turn, others: others.length ? { turn, source: 'ready', message: '', items: others } : null }), [id] = ids
    host.called?.(worded.called)
    for (const one of ids) madeHere.set(one, out.made)
    return then && id ? andThen(then, done, id) : done
  }

  /**
   * What to say when the server turned a request down because no agent is here: ready-made ones, how to do it by hand, or, for what
   * nobody read, what can be said. keep: nothing changed, and their words go back in the box. Null: the refusal says it all.
   */
  async function refused(error, message, { turn }) {
    const guest = error?.error === 'guest' && !readyFor(error), none = guest || NO_AGENT.includes(error?.error)
    if (!readyFor(error) && !guest) return null
    const { selected, pages, page: seen } = here(), page = selected?.page ?? pages.find(({ id }) => id === seen) ?? (pages.length === 1 ? pages[0] : null)
    const made = guest ? null : await ready(message, { turn, why: readyWhy(error), loose: !page, agent: error.error === 'draft-unavailable' })
    // (the agent is here and did not answer: its own words, and Try again)
    if (!made && choice?.source === 'ready' && error.error !== 'draft-unavailable' && !designsPaused(error) && !newAsk(message) && !A_NEW_ONE.test(message) && !startAsk(message) && !plainDesign(message)) { setChoice({ ...choice, turn }); return { reply: CHOOSE, attach: { type: 'design' }, keep: true } }
    if (made || !page) return made
    // (a miss of the agent's on a design: nothing changed, and what can be said of this page, not where else to ask. What else went wrong it says itself)
    const missed = error.error === 'draft-unavailable'
    if (missed && !NO_CHANGE.test(error.reason ?? '')) return null
    // something else to be made (a retro, a plan) is not the page's business: the usual words say it
    if (A_NEW_ONE.test(message) || DRAWS.test(message) || startAsk(message) || plainDesign(message)) return null
    if (none && selected && (selected.kind !== 'page' || asksChange(message))) return { reply: `That needs the agent, and it is not on for you here. ${byHand(selected, host)}`, keep: true }
    return { reply: `${missed ? 'Nothing changed.' : 'I did not understand that, so nothing changed.'} You can say ${sayable(message, page, here())}.`, keep: true }
  }
  /** What can be said of a page instead: their own words as a line of it, then what it really has. Only what would do something. */
  function sayable(message, page, at) {
    // ("add Sorry!" is Sorry!; what starts with another verb is no line of a page)
    const words = String(message).trim().replace(/[.\s]+$/, '').replace(/["“”]/g, '').replace(/^(?:(?:please|and|also|plus|oh),? )*(?:(?:add|write|put|include|mention)(?: in)? )?(?=\S)/i, ''), ctx = { pages: at.pages, page: page.id, now: host.now?.() ?? new Date() }
    const does = (text) => { const found = matchDesignAction(text, ctx), out = found && run(found.id, found.input, at, found); return Boolean(out?.ops?.length || out?.takes?.length || out?.missing) }
    const theirs = words.length <= 60 && !/[?\n]/.test(words) && !TO_DO.test(words) && !ABOUT.test(words) && !/ to match$|(?<!\p{L})(?:logo|bigger|larger|smaller|bolder|brighter|darker|lighter)(?!\p{L})/iu.test(words) ? [`add “${words}”`] : []
    // ("he is turning 6", where nothing says how old: the words that would)
    const [aged] = /(?<!\p{L})(?:turning|turns) \p{L}*\d*(?= |$)/iu.exec(words) ?? []
    if (aged && !/(?<!\p{L})not(?!\p{L})/iu.test(words)) theirs.push(`add “${aged}”`)
    const own = [timesOn(page).length && 'it starts at 7 pm', placeOn(page) && 'change the place to The Mill', daysOn(page).length && 'change the date to June 12']
    const first = page.parts.map((o) => String(o.text ?? '').trim()).find((text) => text && text.length <= 24 && !/\n/.test(text))
    const list = [...theirs, ...own, first && `change “${first}” to “…”`, 'make it warmer'].filter(Boolean).filter(does).slice(0, 3).map((text) => (/“/.test(text) ? text : `“${text}”`))
    return list.length > 1 ? `${list.slice(0, -1).join(', ')} or ${list.at(-1)}` : list[0]
  }

  /** A page's exact words in a message that asks for it another way. */
  function lookWords(page, feel) {
    const kind = startAsk(`make a ${page.name}`)?.label ?? 'poster', said = page.parts.map(wordsOf).filter(Boolean).map((text) => `“${text}”`)
    return `Make ${/^[aeiou]/i.test(kind) ? 'an' : 'a'} ${kind}, ${sizeWords(page.size)}, ${/look/.test(feel) ? 'in another look' : feel}. It says exactly ${said.join(', ')}`
  }

  /** What is said over the check and the files: which page it is, by its size, and that it was chosen here when nobody said which. */
  function handOver(name, args, pages, chose) {
    const page = pages.find(({ id }) => id === args.page), its = pageSized(page), screen = page.size.unit === 'px', other = chose ? setOf(pages, page).find((one) => one.id !== page.id && (one.size.unit === 'px') === screen) ?? setOf(pages, page).find((one) => one.id !== page.id) : null
    const verb = name === 'check' ? 'check' : args.print ? 'print' : 'download', why = { paper: 'the page made for paper', last: 'the page we were on' }[chose] ?? 'the page in view'
    const took = chose ? `I took ${its}, ${why}.` : null, more = other ? ` For another one, say “${verb} ${pageSized(other).replace(/,? \d.*$/, '').replace(/ page$/, '')}”.` : ''
    if (name === 'check') return `${took ?? `I looked at ${its}.`}${args.print && !screen ? ` ${NO_BLEED}` : ''}${more}`
    if (!args.print) return `${took ? `${took} Here is the file.` : pages.length > 1 ? `Here is the file of ${its}.` : 'Here is the file.'}${more}`
    const sheet = args.perSheet ? ' It is one to a sheet: a print shop can set several on one.' : ''
    if (screen) return `${took ?? `This is ${its}.`} It is a size for a screen, so a print of it may look soft. For paper, say “a flyer of this” first.${sheet}${more}`
    return `${took ?? `This is ${its}.`} A PDF at its real size, sharp enough to print. ${NO_BLEED}${sheet}${more}`
  }

  function card(out, { pages, page, selected }, { turn }) {
    const { card: name, props, chose } = out
    if (name === 'photos' && props.note) host.photos({ noteId: props.note })
    if (name === 'share') return { reply: `Here is who can see it.${differNote(pages, pages.find(({ id }) => id === (selected?.page?.id ?? page)) ?? pages[0])}`, attach: { type: 'sharePresent', match: { intent: props.anyone ? 'share.public' : 'share.copyLink', params: props.anyone ? {} : { role: 'view', copy: true }, typed: true } } }
    if (name === 'present') return { reply: slidesOf(pages).length > 1 ? 'One slide for each page.' : 'One slide.', attach: { type: 'sharePresent', match: { intent: 'present.create', params: { brief: 'One slide for each page.' }, typed: true } } }
    if (name === 'send') return { reply: 'Where should it go?', attach: { type: 'intent', intent: { intent: 'export.saveTo', card: 'save-to', args: { to: props.to } } } }
    // a found picture goes into the photo it was asked for, or the page's first empty place for one
    if (name === 'pictures' && !props.note) {
      const on = pages.find(({ id }) => id === (selected?.page?.id ?? page))
      const place = selected?.kind === 'photo' ? selected.notes[0] : on?.parts.find((o) => o.slot === 'picture' && !o.image && !o.isLocked)
      if (place && !place.isLocked) props.note = place.id
    }
    const args = Object.fromEntries(Object.entries(props).filter(([, value]) => ['string', 'number', 'boolean'].includes(typeof value)))
    const reply = ['check', 'download'].includes(name) ? handOver(name, args, pages, chose) : props.behind ? 'Choose the photo, then say “put it behind the words”.' : props.logo ? `Choose the picture file of your logo.${props.note ? '' : ` It lands where the page has room${logoAlso(pages, pages.find(({ id }) => id === props.page))}, and you can drag it anywhere.`}` : CARD_SAYS[name] ?? 'Here it is.'
    return { reply: [out.why, reply].filter(Boolean).join(' '), attach: { type: 'intent', intent: { intent: `design.${name}`, card: CARD[name] ?? name, args } }, turn }
  }

  // Many of these try a change out before it lands (afterOps: the day beside a date, what is shown to choose from), which takes the engine's
  // design part. A design that was copied from the library has not fetched it (partSoon.mjs does, once the page is idle): every way in waits
  // for it. Without it nothing is begun, so nothing changes and no agent is asked.
  const first = (way) => async (...args) => {
    try { await host.prepare?.(ON_A_PAGE) } catch (error) { console.warn('[designs] the design part did not come:', error?.message); throw new Error(NOT_HERE) }
    return way(...args)
  }
  return {
    /** What a page here was made from, as it is by now. */
    madeFor: (id) => madeHere.get(id) ?? null,
    /** The one under the ring, which “you choose” and “looks good” take. */
    mark: (key) => { if (choice) choice.marked = key },
    answer: first(answer), take: first(take), pick: first(pick), more: first(more), ready: first(ready), refused: first(refused), undo, slide, others, drop: dropped, here,
    /** An action pressed on a bar that has something to choose, to wait for or to say. */
    press: first((id, input, target, turn) => doIt({ id, input, target }, here(), { turn, message: '' })),
    /** What the canvas draws of it, or null. */
    canvas: () => (choice?.items.length ? { ...canvasOf(choice.items, choice.phase === 'finishing' ? choice.items[0].key : null), ...(choice.yours && { yours: choice.yours }) } : null),
    stepAside,
    /** Stop, pressed on another ask: finished designs that waited before it go on waiting. */
    stopped() { if (choice?.source === 'ready' && choice.phase === 'choose') leave(); else dropped() },
    /** Said with the answer to something else, while finished designs wait: "The three designs still wait." turn: the one it stands in. */
    keepFirst: (words) => (choice?.source === 'ready' && (whichOne(String(words).trim(), choice.items, darkOf) ?? -1) >= 0 ? KEEP_FIRST : null),
    stillWait: (turn) => (choice?.source === 'ready' && choice.phase === 'choose' && choice.items.length && choice.turn !== turn ? (choice.items.length > 1 ? `The ${COUNTED[choice.items.length]} designs still wait.` : 'The design still waits.') : null),
    /** "Keep it as it is", while one is being finished. */
    enough: () => watch?.stop(),
    leave() { leave(); choice = null },
    /** This chat is gone. later: another one may go on with what is being made (useHandOver.js leaves). */
    close(later) { gone = true; goesOn = later; leave(later) },
    recall() { last = memory.last ?? null; tell() },
    state: () => ({ choice, last }),
    offered: () => offer,
  }
}
