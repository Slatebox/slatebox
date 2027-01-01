// What the agent is asked for a finished page: three templates in order, and the words for their parts. Never a size, a place or a
// color, and nothing it draws. The words are the same for every template of a family (lib/families.mjs), so one answer fills them all.
// The instructions are AI control's published text (ai-control/prompts/design.mjs). Pure.
import { promptText } from '../../ai-control/prompts/index.mjs'
import { dateLine, datesAsked } from '../../../imports/api/common/design/request.mjs'
import { toolArgs } from '../../infographics/answer.mjs'
import { FAMILIES } from './lib/families.mjs'
import { THINGS } from '../things/index.mjs'
import { FACT_KINDS } from './samples.mjs'
import { numbered } from './gathered.mjs'

const object = (properties, description) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties, ...(description && { description }) })
const string = (description) => ({ type: 'string', ...(description && { description }) }), json = (value) => JSON.stringify(value)

// what each part is, where its name does not say it
const SAYS = {
  'news.name': 'a name for the newsletter itself, two to four words, warm and plain; never the word newsletter alone', 'news.from': 'whose it is, by the name they gave', 'news.lead': 'the main story: the thing they asked about',
  'news.lead.kicker': 'two or three words over the headline', 'news.lead.body': 'three to six short sentences: first everything they said of it, then two that speak to the reader about it: a question, an invitation, a wish', 'news.stories': 'one for each further piece of news they told, such as somebody new, a second event or a change; none when they told one thing. Never one about taking part, a thought or a thank-you of your own', 'news.stories.title': 'what it is about, in two to six words; not the whole sentence under it', 'news.stories.body': 'one to three short sentences made of what they said of it',
  'news.ask': 'what they want from the reader (help, an answer by a day, something sent in), in one sentence, with where to write or call when they gave it; empty when they want nothing',
  'news.facts': 'of the main story only, a few words each: when it is, where it is, what it costs, what they said to bring. A whole sentence belongs in the story; none when it is nothing people come to',
  'news.dates': 'only when they gave two days or more, each with what is on', 'news.reach': 'street, town and phone they gave', 'news.reach2': 'site or email they gave',
  'event.title': 'what it is in two to six plain words of theirs; the offer itself when something is sold for less', 'event.line': 'one short line under it, about this very subject; empty when the title says it all', 'event.what': 'what else there is, in short lines, only what they said and no other part says; none when they said nothing of it', 'event.act': 'what a reader does about it, in two to six words that belong to this very matter: "Give us a call" for a service, "Come and apply" for a job, "Come and listen" for music; empty when nothing fits', 'event.host': 'who holds it, by the name they gave',
  'invite.lead': 'a whole phrase that invites and stands by itself, such as "You are invited": some templates set the name under it, others the title, so it never runs on into the next line', 'invite.who': 'whose day it is, by the names they gave, both names whole for a couple', 'invite.title': 'what it is, whole by itself, in a few warm words', 'invite.line': 'one short line about this very occasion; empty when you have nothing to say', 'invite.rsvp': 'how to answer and by when, only what they gave',
  'post.title': 'the news itself in two to seven plain words, with the offer when there is one', 'post.facts': 'day, hours, place, price, each by itself, only what they gave and the title does not say', 'post.line': 'one short line that speaks to the reader about this very news: a question, an invitation, a nudge; it states nothing new', 'post.act': 'what to do now, with the phone, site or mail address they gave', 'list.host': 'the name of the place', 'list.line': 'one short line under the name', 'list.sections': 'their dishes or services in groups; a name for each group', 'list.special': 'only a special they named', 'list.notes': 'only notices they gave',
  'cover.title': 'the title', 'cover.line': 'what they told of it besides its title, in one line; empty when they told no more', 'cover.who': 'who presents or wrote it', 'card.front': 'two to seven words for the front, with the number of the birthday or the anniversary they gave', 'card.inside': 'two to four warm sentences to the person', 'card.name': 'who it is for', 'card.from': 'who it is from',
  'business.who': 'the person, by the name they gave', 'business.host': 'the business, by the name they gave', 'business.role': 'what they do, in the words they used, two to five words; their title when they gave one', 'business.line': 'one short line for the back that says what the work is, no praise, no promise; empty when nothing is known of it', 'business.offers': 'their services in two or three words each, only when they listed them',
  'certificate.title': 'what it is called, two to six words: the name of the award they gave, or Certificate of with what it is for; never the word certificate alone', 'certificate.who': 'the name of whoever it is for, whole, as they wrote it', 'certificate.why': 'what it is for, one or two sentences made only of what they told, no praise they did not give', 'certificate.more': 'hours, class, number or place they gave that no other part says', 'certificate.host': 'the school, company or group that gives it, by the name they gave', 'certificate.day': 'the date they gave for it', 'certificate.signs': 'who signs it, only people or offices they named; none when they named none', 'certificate.signs.role': 'their title, as they gave it',
  'voucher.host': 'whose voucher it is: the shop, place or person they named', 'voucher.title': 'what it is called, two to four words, such as Gift voucher or Gift certificate, or by the occasion they named', 'voucher.worth': 'what the person gets for it, as short as it goes: the amount with its sign, or the service in a few words; empty when they did not say', 'voucher.more': 'what that is or covers, only what they told; empty when they said nothing more',
  'voucher.to': 'who gets it, only when they gave a name', 'voucher.from': 'who gives it, only when they gave a name', 'voucher.until': 'the last day it is good, as they wrote it; empty when they gave none', 'voucher.number': 'its number, only when they gave one', 'voucher.notes': 'how it is used, or what does not go with it, only what they said', 'voucher.reach': 'where to come or call: the address, phone number or website they gave',
  'week.host': 'whose week it is: the club, school, studio or class they named', 'week.title': 'what it is called, in the words they used, two to five words; never the word schedule alone', 'week.line': 'one line under it, made only of what they told; empty when that is nothing', 'week.when': 'from when or for how long it holds, only when they said so', 'week.place': 'where, when it is one place for all of it',
  'week.days': 'the days they named, in the order of the week, each once with everything that is on then; never a day they did not name', 'week.days.day': 'the day as they wrote it, written out', 'week.days.more': 'what they said of a day with nothing on it, such as why; empty when they said nothing', 'week.days.items': 'each thing of that day in order of time; what comes on several days stands on each of them; empty for a day they said is free', 'week.days.items.time': 'when, as they wrote it, from and to when they gave both', 'week.days.items.name': 'the class, group or subject, written the same on every day', 'week.days.items.who': 'who leads it, only when they said so', 'week.days.items.where': 'its room, field or lanes, only when they said so', 'week.notes': 'what people are asked, and what happens when something changes', 'week.reach': 'one way to reach them they gave',
  'program.host': 'who gives the evening or holds the day: the choir, school, theater, company or teacher they named', 'program.title': 'what it is called, in the words they used, two to five words; never the word program alone', 'program.line': 'one line under it that says what the evening is, made only of what they told; empty when that is nothing', 'program.time': 'when it begins, when it ends if they said so, and when the doors open if they said so',
  'program.sections': 'what is on it, in their order and grouped as they grouped it: a choir, an act, a half, a morning, a track that runs beside another; one group without a name when they made none; what goes on at the same time as something else is a thing of its own with that same time; none when they named nothing that is played or happens, never a piece of your own', 'program.sections.name': 'the name of the group as they gave it', 'program.sections.more': 'its leader or players, when they gave them', 'program.sections.items.name': 'the piece, song, dance, scene or session, whole, as they wrote it; a break has a line of its own', 'program.sections.items.by': 'who wrote it, or who leads a session, only when they said so, even where everybody knows', 'program.sections.items.who': 'soloists or players of this piece alone', 'program.sections.items.time': 'only a time they gave for it', 'program.sections.items.room': 'only a room they gave for it',
  'program.people': 'who takes part, a group for each role they named, such as cast, choir, director or piano', 'program.people.role': 'the role in their words', 'program.people.names': 'every name they gave, none left out, in their order, with commas between', 'program.words': 'what they told about the evening or the piece, in their words', 'program.thanks': 'whom they thank, without the words thank you at its beginning', 'program.notes': 'what people are asked: phones, photos, the aisles, what to bring', 'program.reach': 'the next concert or how to reach them, when they gave it',
  'resume.role': 'the work they do or look for, in their words', 'resume.about': 'two or three plain sentences made only of what they told about themselves; empty when they told nothing', 'resume.jobs': 'the jobs they named, the newest first; none when they named none, never one of your own', 'resume.jobs.title': 'the title they gave', 'resume.jobs.at': 'the employer and the town they gave', 'resume.jobs.when': 'the years or months as they gave them', 'resume.jobs.did': 'what they said they did there, a line for each thing, beginning with what was done; none when they said nothing',
  'resume.school': 'schools, degrees and training they named', 'resume.skills': 'skills they named, a few words each', 'resume.languages': 'languages they said they speak', 'resume.more': 'licenses, courses, prizes and volunteer work they named', 'resume.link': 'a site or profile they gave', 'resume.place': 'the town they live in, when they gave it',
}
const EMPTY = 'only what they gave, in their words; empty when they gave none'
function partsSchema(parts, at) {
  const out = {}
  for (const [key, spec] of Object.entries(parts)) {
    const here = `${at}.${key}`
    if (Array.isArray(spec)) { if (spec[2] !== 'code') out[key] = string([SAYS[here], spec[2] === 'write' ? null : EMPTY, `${spec[0]} letters at most`].filter(Boolean).join('; ')) } else if (spec.most) out[key] = { type: 'array', description: [SAYS[here], `${spec.most} at most`].filter(Boolean).join('; '), items: object({ ...(key === 'facts' && at === 'news' && { about: { type: 'string', enum: FACT_KINDS } }), ...partsSchema(spec.of, here) }) }
    else out[key] = object(partsSchema(spec.of, here), SAYS[here])
  }
  return out
}
// What a whole list is shown with while they have named nothing for it: things of their trade, set lighter over a price of 0.00 (complete.mjs).
// (a list only: a skill or a news story of ours, left standing, would be a thing said of them)
const EXAMPLES_OF = {
  list: { type: 'array', description: 'examples to type over, only when they named no dish and no service at all; else none: two groups of four, or as many as they said, that such a place usually has, by their plain names', items: object({ name: string('a name for the group'), items: { type: 'array', description: 'four; no brand, no number, no price', items: string() } }) },
}
// what kind of matter it is decides what a reader is told to expect, and so what a page asks its owner for
const OCCASION = { type: 'string', enum: ['day', 'always', 'news'], description: 'day: people come to it on a day of its own or on several, such as a party, a sale, a class or a club that meets. always: something offered whenever somebody wants it, such as private lessons, a service, a place that is open. news: something told, and nobody has to come' }
const OCCASIONS = new Set(['news', 'event'])
/** The strict answer for a family. */
/** The sources this page is made of, named before a word is written (gathered.mjs). Only when there is more than the request. */
const aboutSchema = ({ sources, n }) => ({
  about: { type: 'array', description: 'the numbers of the sources this page is made of; the request is always one of them', items: { type: 'integer', enum: [...sources.map((one) => one.n), n] } },
  takesFrom: { type: 'array', description: 'the number of a source about something else, only when the request takes one thing over from it, as in "at the same place"; else none', items: { type: 'integer', enum: sources.map((one) => one.n) } },
  noLonger: { type: 'array', description: 'what a later source or the request put right, in the exact words of the earlier source, such as "8am" when they said "no, 9am" later; else none', items: string() },
  matter: string('what the page is for, letter for letter from one of its sources or the request, two to six words, such as "bake sale" or "we give away kittens"; never where it hangs or whom it is for, never a side thing; empty when nothing says it'),
})
// What of their words is owed to nobody: only one who understands them can tell it from a fact (gathered.mjs lostOf). Asked behind the words.
const ONLY_TO_US = { type: 'array', description: 'what of their words is only said to you and meant for no reader of the page: a greeting, a thanks, a worry, why they ask, how the page shall look or feel; each in their exact words, else none. What a reader has to know, such as "cash only", is never one of them', items: string() }
const NAMES = { message: 'earlierMessages', note: 'notesOnTheSlate', page: 'pagesOnTheSlate', file: 'fileWithTheRequest' }
const sourcesTold = ({ sources, n }) => ({ ...Object.fromEntries(Object.entries(NAMES).map(([kind, name]) => [name, sources.filter((one) => one.kind === kind).map((one) => ({ n: one.n, text: one.text, ...(one.selected && { selected: true }) }))]).filter(([, list]) => list.length)), requestNumber: n })
// What they want kept off, by the one who understands how they said it. Code holds the page to it, value by value (common/design/held-back.mjs).
const THING = object({ thing: string('the one thing itself, as it would stand on a page: the number, the address, the name; a few words where it is none of these'), said: string('their words that say so, letter for letter') })
export const KEEP_OFF = { type: 'array', description: 'each thing they ask to keep off the page, in any message; none when they ask nothing of the kind', items: THING }
export const MAY_PRINT = { type: 'array', description: 'each thing they kept off before and let on again later, in so many words; else none', items: THING }
// Two things in one request, told apart by the one who reads all of it. Code takes only words of theirs (another.mjs).
export const ANOTHER = { type: 'array', description: 'each further thing of its own that they ask you to make beside this page, for themselves or their helpers, such as a shift plan, a checklist, a list of costs or a seating chart, also when they give it no name (who does or brings what, told by the names of single people: "Tom drinks, Mia cake") or it is a letter or a note to other people than the readers of this page; none when they ask for this page alone, as most do. None of it is for the readers of this page: words says nothing of it and has none of its names, jobs, hours or amounts. Never something the page itself tells of, offers or sells (a raffle, a dinner afterwards, a class about budgets, the hours of its own program such as "9 am keynote, noon lunch", what all its guests or whole groups of them are told to bring or do), and never another size of the page', items: object({ called: string('what that thing is called, in their language and as they say it, with its article, two to six words, such as "a shift plan"'), words: string('every word of the request that belongs to it, letter for letter and in one piece, from the words that join it on to its last detail, such as "and on top of that a shift plan: Ann gate, Ben grill". Stop before anything a reader of the page has to know: what is in the food, allergies, whom to call, what a guest pays, who may come') }) }
export const fillTool = (family, before = null) => ({ name: 'design_fill', parameters: object({ ...(before && aboutSchema(before)), another: ANOTHER, keepOff: KEEP_OFF, mayPrint: MAY_PRINT, ...(OCCASIONS.has(family) && { occasion: OCCASION }), words: object(partsSchema(FAMILIES[family].parts, family)), ...(EXAMPLES_OF[family] && { examples: EXAMPLES_OF[family] }), onlyToUs: ONLY_TO_US, thing: string('one name from drawings that shows exactly what this is about, as anybody would draw it; empty when there is only something near it'), lang: string('the language of the page: en, es, pt, fr, de'), choices: { type: 'array', description: 'three templates by name, the best first, each with one of its scenes', items: object({ template: string(), scene: string('empty when it has none') }) } }) })
export const MEND = { name: 'design_mend', parameters: object({ parts: { type: 'array', items: object({ part: string('its name as given'), text: string('empty to leave it out') }) } }) }

// (says stands before sort: what a sentence tells has to be written down before it is judged)
export const CHECK = { name: 'design_check', parameters: object({ lines: { type: 'array', items: object({ n: { type: 'integer', description: 'its number' }, says: string('what it tells that is not in the request, in a few words; empty when nothing'), sort: { type: 'string', enum: ['told', 'anybody', 'known', 'new'] } }) }, facts: { type: 'array', description: 'one for each of the facts to check; none when none are given', items: object({ n: { type: 'integer', description: 'its number' }, from: string('the words of the request it stands in, letter for letter, long enough to show what it is of'), of: { type: 'string', enum: ['page', 'other', 'unsure'] } }) }, nowhere: { type: 'array', description: 'what the request tells for this page and no line of it says, in no other words either, each letter for letter from the request; none when nothing is missing', items: string('the words of the request, one thing at a time') } }) }

/** One short question about a value that stands on the page, when a sentence of theirs may ask to keep it off and nobody named it (common/design/held-back.mjs openOn). */
export const MAY = { name: 'design_may', parameters: object({ values: { type: 'array', description: 'one for each value', items: object({ n: { type: 'integer', description: 'its number' }, said: string('their sentence that decides it, letter for letter; empty when none speaks of it'), may: { type: 'string', enum: ['yes', 'no'], description: 'whether it may stand on the page' } }) } }) }
const strict = (tool, render) => ({
  functions: [{ ...tool, description: render(`tool.${tool.name}`) }], function_call: { name: tool.name }, responseFormat: { type: 'json_schema', json_schema: { name: tool.name, strict: true, schema: tool.parameters } },
  allowPlainText: true, sdkChat: true, capAnswer: true,
})
const user = (text) => ({ role: 'user', content: [{ type: 'text', text }] })
/** The wishes about the look, beside all of their words (wishes.mjs): the agent sees the request whole and knows what of it is no text. */
const told = ({ wishes }) => (wishes?.length ? { wishesAboutTheLookNeverPrinted: wishes } : {})
const SHOWN_AS = { cake: 'birthday cake', bread: 'loaf of bread', phone: 'smartphone', bag: 'shopping bag', hat: 'sun hat', cap: 'graduation cap', horse: 'head of a horse' }
let drawings = null
/** The request as data. offered: the templates code has kept, the likeliest first (choose.mjs). */
export function fillRequest({ design, kind, offered, now }) {
  // (by what each shows, "pottery wheel" and "birthday cake": "wheel" was taken for a water mill's)
  drawings ??= Object.values(THINGS).map(({ key, names }) => SHOWN_AS[key] ?? names[0]).join(', ')
  // (with sources beside it: the request as they wrote it, and what there is without a number)
  const before = numbered(design), source = design.gave?.source ?? design.gave, else_ = before ? [source.site, source.files?.trim() ? '' : source.told].filter((text) => text?.trim()).join('\n') : design.known, days = before ? datesAsked([...before.sources.map(({ text }) => text), before.request].join('\n').slice(0, 12_000), now) : design.dates
  return {
    ...(before && sourcesTold(before)), request: before ? before.request : design.words, ...told(design), ...(else_?.trim() && { [before ? 'alsoThere' : 'saidBefore']: else_.slice(-4000) }), kind: kind.name, page: design.page.said, today: now.toISOString().slice(0, 10),
    ...(days.length && { calendar: days.map(dateLine) }), ...(design.quoted.length && { exactWords: design.quoted }), ...(design.only && { onlyTheirWords: true }), ...(design.like && { moreLikeThis: design.like }),
    templates: offered.map(({ id, is, good, scenes }) => ({ template: id, is, for: good, ...(Object.keys(scenes).length && { scenes: Object.keys(scenes) }) })), drawings,
  }
}
export const askFill = ({ family, maxTokens, ...known }, render = promptText) => ({ system: numbered(known.design) ? `${render('design.fill')}\n\n${render('design.fill.earlier')}` : render('design.fill'), prompts: [user(render('design.fill.request', { request: json(fillRequest(known)) }))], ...strict(fillTool(family, numbered(known.design)), render), maxTokens })
/** The two fields alone, for a page that is made by rule: no words are written. */
export const APART = { name: 'design_apart', parameters: object({ another: ANOTHER }) }
export const askApart = ({ design, kind, maxTokens }, render = promptText) => ({
  system: render('design.apart'), prompts: [user(render('design.apart.request', { request: json({ request: design.words, page: kind.name }) }))], ...strict(APART, render), maxTokens,
})
export const readApart = (response) => toolArgs(response, 'another')?.another ?? null
/** The one second call: only the parts that were wrong, and what is nowhere. */
export const askMend = ({ design, content, bad, missing, held = null, maxTokens }, render = promptText) => ({
  system: render('design.fill'), prompts: [user(render('design.fill.mend', { problems: json({ request: design.words, ...told(design), words: content, wrong: bad.map(({ part, text, why }) => ({ part, text, why })), nowhereOnThePage: missing.map(({ said }) => said), ...keptOff(held) }) }))], ...strict(MEND, render), maxTokens,
})
const keptOff = (held) => (held?.values.length ? { keptOffAtTheirWish: held.values.map(({ value }) => value) } : {})
export const checkRequest = ({ design, kind, lines, facts = [], page = [], held = null }) => ({ request: design.words, ...keptOff(held), ...(design.known?.trim() && { saidBefore: design.known.slice(-4000) }), kind: kind.name, lines: lines.map(({ n, part, text }) => ({ n, part, text })), ...(facts.length && { facts: facts.map(({ n, key, text }) => ({ n, as: key, text })) }), ...(page.length && { page }) })
/** The sentences written for them, each asked about once: does it tell something they never said (claims.mjs). */
export const askCheck = ({ design, kind, lines, facts = [], page = [], held = null, maxTokens }, render = promptText) => ({
  system: render('design.check'), prompts: [user(render('design.check.request', { request: json(checkRequest({ design, kind, lines, facts, page, held })) }))], ...strict(CHECK, render), maxTokens,
})
export const mayRequest = ({ values, messages }) => ({ theyWrote: lastOf(messages, 6000), valuesOnThePage: values.map(({ value }, i) => ({ n: i + 1, value })) })
const lastOf = (messages, most) => { const out = []; let left = most; for (const text of [...messages].reverse()) { if (left <= 0) break; out.unshift(text.length > left ? text.slice(-left) : text); left -= text.length } return out }
export const askMay = ({ values, messages, maxTokens }, render = promptText) => ({
  system: render('design.may'), prompts: [user(render('design.may.request', { request: json(mayRequest({ values, messages })) }))], ...strict(MAY, render), maxTokens,
})
/** → what the answer says of each value: 'yes', 'no', or null where it says nothing. */
export const readMay = (response, values) => { const list = toolArgs(response, 'values')?.values, all = Array.isArray(list) ? list : []; return values.map((_, i) => { const may = all.filter((one) => one?.n === i + 1).map((one) => one.may); return may.includes('no') ? 'no' : may.includes('yes') ? 'yes' : null }) }
export const readFill = (response) => toolArgs(response, 'words')
export const readChecked = (response) => toolArgs(response, 'lines')
export const readMend = (response) => toolArgs(response, 'parts')?.parts ?? null
