// What stands finished in the library beside "What should we make?": a course to take, and infographics, presentations,
// designs and boards to copy. Which reads each filter makes (the library's own, so its own rules on who sees what), what a
// card says, where it goes, and which finished ones the words in the box name. Loaded once the page has drawn; pure
// (ui/components/make/useReady.mjs reads, Ready.jsx draws).
import { minutesText } from '../learn/minutes-text.mjs'
import { QUICK_WORDS, quickRunPath } from '../learn/course-quick.mjs'
import { DRAWN } from './drawn-names.mjs'

export const READY = Object.freeze({
  now: 'Ready now', browse: 'Browse the library', copy: 'Open a copy', quick: 'Quick run, 10 min', start: 'Start course', fits: 'Finished already',
})
/** Each filter's finished ones: the heading over them, and the library with that filter chosen (boards: its slates hold the
 * designs and infographics too, so boards alone are asked for). */
export const READY_GROUPS = Object.freeze({
  courses: { heading: 'Or take a course', all: 'All courses', to: '/library?kind=course' },
  infographics: { heading: 'Or copy a finished one', all: 'All infographics', to: '/library?format=infographic' },
  presentations: { heading: 'Or copy a finished one', all: 'All presentations', to: '/library?kind=presentation' },
  designs: { heading: 'Or copy a finished one', all: 'All designs', to: '/library?kind=slate&category=make' },
  boards: { heading: 'Boards for your team', all: 'Browse the library', to: '/library?kind=slate&format=board' },
})
/** The page shows this many of a filter's finished ones, whole rows of four; a tablet two rows of three, a phone two of two. */
export const SHOWN = 8, TABLET_SHOWN = 6, PHONE_SHOWN = 4
/** The kinds whose lists the first screen reads: one of each stands under the choices, and the words in the box are looked for in them. */
export const ROW = Object.freeze(['courses', 'infographics', 'presentations'])

/** The best of the library's infographics and presentations, the first to show, each with a real picture of itself
 * (public/images/ready/<slug>.webp, 8 to 24 KB; taken from the running app, a presentation at a step of its middle). When one of
 * them changes, take its picture again (scripts/ready-pictures.mjs says how, and a test asks for it); one without a picture here is drawn from its content (Ready.jsx). */
export const BEST = Object.freeze({
  infographics: ['okrs-vs-kpis', 'how-mcp-works', 'phishing-kill-chain', 'a-sprint-one-page', 'soc-2-path-in-8-steps', 'c4-model-for-architecture', 'agent-workflow-patterns', 'how-a-transformer-reads-a-sentence'],
  presentations: ['how-deep-is-the-ocean', 'three-plans-one-station', 'eight-blocks-by-the-water', 'lantern-field-saturday', 'the-short-road-is-the-slow-one', 'murmur-one', 'what-we-grow-in-2027', 'forty-seven-minutes'],
})

// (as many as one answer holds, so the best are among them however many newer ones there are)
const LIMIT = 48
// (audience and shelf ready: what Slatebox has looked at, then the team's own, so newer ones that wait never fill a filter; boards:
// all of them, the smart ones and the slates, make/boards.mjs)
export const READS = Object.freeze({
  courses: [{ from: 'courses', shelf: 'ready', limit: LIMIT }],
  infographics: [{ kind: 'infographic', audience: 'ready', limit: LIMIT }],
  presentations: [{ kind: 'presentation', audience: 'ready', limit: LIMIT }],
  designs: [{ kind: 'slate', category: 'make', audience: 'ready', limit: LIMIT }],
  boards: [{ kind: 'component', audience: 'ready', limit: 48 }, { kind: 'slate', format: 'board', audience: 'ready', limit: 48 }],
})

const KIND = Object.freeze({ courses: 'Course', infographics: 'Infographic', presentations: 'Presentation', designs: 'Design', boards: 'Board' })
const SLUG = /^[A-Za-z0-9_-]{1,120}$/
const short = (value, most) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, most)
/** The first of each list, then the second of each, and so on. */
export const inTurn = (lists) => Array.from({ length: Math.max(0, ...lists.map((list) => list.length)) }, (_, i) => lists.map((list) => list[i]).filter(Boolean)).flat()

/**
 * A filter's cards from the answers to its READS, in the library's order. One that Slatebox has not looked at yet (published
 * at once by the person who made it: indexed or indexable false) waits in the library and is not put on the first page; what the
 * person's own team shared is theirs, and is.
 */
export function readyCards(group, answers = []) {
  const items = inTurn(answers.map((answer) => (Array.isArray(answer?.courses) ? answer.courses : Array.isArray(answer?.items) ? answer.items : [])
    .filter((item) => item && SLUG.test(String(item.slug ?? '')) && item.title && (item.indexed !== false || item.audience === 'team') && item.indexable !== false && !item.unlisted && (group === 'infographics' || item.format !== 'infographic'))))
  // designs: those whose page is drawn from here first, each as one page on its mat; the others show all their pages, small
  const drawn = ({ slug }) => DRAWN.includes(slug.replace(/^design-/, ''))
  if (group === 'designs') items.sort((a, b) => drawn(b) - drawn(a))
  const best = BEST[group] ?? [], place = ({ slug, origin }) => (origin === 'builtin' && best.includes(slug) ? best.indexOf(slug) : best.length)
  if (best.length) items.sort((a, b) => place(a) - place(b))
  return items.map((item) => {
    const title = short(item.title, 140), to = `/library/${item.slug}`, course = group === 'courses', quick = course && Boolean(item.quickRunUrl)
    const act = course ? { label: quick ? READY.quick : READY.start, says: quick ? QUICK_WORDS.offer : READY.start, to: quick ? quickRunPath(item.slug) : `${to}/play` } : { label: READY.copy, says: READY.copy, to: `${to}?copy=1` }
    return {
      id: String(item.id ?? item.slug), slug: item.slug, group, kind: KIND[group], title, to, act,
      small: course ? (quick ? 'Course, 10 min' : 'Course') : `${KIND[group]} to copy`,
      line: course ? [minutesText(item.minutes), item.badge?.name ? 'with a badge' : ''].filter(Boolean).join(', ') : short(item.summary, 200),
      words: wordsOf([item.title, ...(course ? item.tags ?? [] : [])].join(' ')).map(one), about: wordsOf(item.summary).map(one),
      ...(place(item) < best.length && { picture: `/images/ready/${item.slug}.webp` }),
      ...(group === 'boards' && { smart: item.kind === 'component', category: item.category ?? null, team: item.audience === 'team', builtin: item.origin === 'builtin', find: wordsOf([item.title, item.summary, ...(item.tags ?? [])].join(' ')) }),
      ...(course && { palette: item.palette ?? null, scene: item.scene ?? null }),
    }
  })
}
/** The one row under the first choices: a course, an infographic and a presentation, those this server has. */
export const readyRow = (lists) => ROW.map((group) => lists[group]?.[0]).filter(Boolean)

export const wordsOf = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}]+/u).filter(Boolean)
/** One of what a word says, so evals finds an eval and box finds boxes; whole words only: tea is not in teams. */
export const one = (word) => (word.length > 3 ? word.replace(/(ss|x|z|ch|sh)es$/, '$1').replace(/([^s])s$/, '$1') : word)
const SMALL = new Set(('a am an and are as at about be but by can could do does for from give go good he how i if in into no ok is it its like make me my need of on or our plan please short show so some something that the their them this to up us want we what why with write you your'
  + ' course courses lesson lessons training workshop learn teach infographic infographics poster presentation presentations slides slide deck keynote talk one page pager explain explaining works work new team people').split(' ').map(one))
const OF_KIND = Object.freeze({ course: 'courses', infographic: 'infographics', presentation: 'presentations' })
/** The words a sentence is about, without the small ones and the name of the thing asked for. */
export const topicOf = (text) => [...new Set(wordsOf(text).filter((word) => !SMALL.has(one(word)) && (word.length > 1 || /\d/.test(word))))]

/**
 * The finished ones the words in the box name, at most three: "infographic about rag" finds the one on RAG, "a course on
 * prompt injection" a course on it, or what else there is on it. Words that name another kind of thing (a wedding invitation,
 * a launch plan) find none, and neither do words of which only a part is met. One word alone is little to go by (a course on life is not
 * an incident's life cycle): it finds only the kind that was asked for, and of three or more two stand in the name. kind: what readMake read.
 */
export function readyFor(text, { kind = null, lists = {}, most = 3 } = {}) {
  if (kind && !OF_KIND[kind]) return []
  const topic = topicOf(text).slice(0, 8).map(one)
  if (!topic.length) return []
  const need = topic.length < 3 ? topic.length : Math.ceil(topic.length * .6)
  const found = ROW.flatMap((group) => (lists[group] ?? []).map((card, at) => {
    const named = topic.filter((word) => card.words.includes(word)).length
    const met = topic.filter((word) => card.words.includes(word) || card.about.includes(word)).length
    return { card, at, score: named >= (topic.length < 3 ? 1 : 2) && met >= need ? named * 2 + met : 0 }
  })).filter(({ score }) => score)
  const own = found.filter(({ card }) => card.group === OF_KIND[kind])
  return (own.length || (kind && topic.length < 2) ? own : found).sort((a, b) => b.score - a.score || a.at - b.at).slice(0, most).map(({ card }) => card)
}
