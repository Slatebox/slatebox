// A finished page nobody has said anything for yet: every part it has room for, in words that say what goes there (EXAMPLES in
// api/common/design/samples.mjs). gallery.mjs shows and opens pages like this, and a page opened that way keeps them while it is
// changed by talking (make.mjs, record.example): what a person has said stands, and the rest still says what goes there. Pure.
import { EXAMPLES, inBrackets, sample } from '../../../imports/api/common/design/samples.mjs'
import { spotOf } from './complete.mjs'

const DRAWS = new Set(['thing', 'spot', 'about', 'label', 'sample', 'asks'])
/** Whether anything in it is theirs and no sample of ours. */
const said = (one) => (Array.isArray(one) ? one.some(said) : one && typeof one === 'object' ? !one.sample && Object.entries(one).some(([key, value]) => !DRAWS.has(key) && said(value)) : typeof one === 'string' && one.length > 0)
const words = (text, asks = null) => ({ text, sample: true, asks })
const DRAWN = ['mug', 'pencil', 'heart']
const SALE = new Set(['sale-flyer', 'garage-sale-sign']), OFFER = new Set(['service-flyer', 'hiring-flyer'])

/**
 * whole: complete()'s answer. content: what is theirs by now. → whole with the parts nobody gave filled.
 * lean: how much of it a page has no room for (complete()'s own): 1 fewer lines, 2 the least there can be.
 * again: the page is there already and is changed: a part that is gone from content was taken off by them, and no sample comes back for it.
 */
/** What a page is nothing without: taken off, it says again what goes there. */
const STAYS = { news: ['name'], event: ['title'], invite: ['title'], post: ['title'], list: ['host'], cover: ['title'], resume: ['name'], certificate: ['title', 'who'], program: ['title'], week: ['title'], voucher: ['title'] }
export function exampled(whole, { content = {}, family, kind, lean = 0, spots = [], again = false }) {
  const out = { ...whole }, put = (key, value) => { if (typeof content[key] !== 'string' || !content[key]) out[key] = again && !STAYS[family]?.includes(key) ? content[key] ?? null : value }, list = (key, items) => {
    if (again && !content[key]?.length) { out[key] = []; return }
    // what is theirs in a list stays among the samples it stood with; the samples leave first when it gets too much
    if (!content[key]?.some(said)) { out[key] = again ? out[key].slice(0, items.length) : items } else if (lean) out[key] = out[key].filter((_one, i) => said(content[key][i]))
  }
  if (family === 'news') {
    const lead = content.lead ?? {}
    put('name', words(EXAMPLES.newsletter, 'its name'))
    out.lead = { ...out.lead, ...(!lead.title && { title: words(EXAMPLES.story, 'the big story') }), ...(!lead.kicker && { kicker: again ? null : words(EXAMPLES.kicker) }) }
    list('stories', EXAMPLES.stories.slice(0, lean > 1 ? 2 : 3).map((title, i) => ({ title: words(title, 'the other stories'), body: words(EXAMPLES.body), thing: DRAWN[i], spot: spotOf(DRAWN[i], spots) })))
  }
  if (family === 'event') {
    // what each kind of flyer says: a lost cat has nothing to eat on it
    const lost = kind.id === 'lost-pet-flyer', { title, line, what, act } = lost ? { title: EXAMPLES.missing, line: EXAMPLES.known, what: EXAMPLES.marks, act: EXAMPLES.seen } : SALE.has(kind.id) ? { title: EXAMPLES.sale, line: EXAMPLES.line, what: EXAMPLES.goods, act: EXAMPLES.buy }
      : { title: OFFER.has(kind.id) ? EXAMPLES.offer : EXAMPLES.event, line: EXAMPLES.line, what: EXAMPLES.what, act: EXAMPLES.act }
    put('title', words(title, 'what it is'))
    for (const [part, name] of [['day', 'day'], ['time', 'time'], ['place', 'place']]) put(part, sample(name, 'en'))
    if (lost) { put('day', words(EXAMPLES.lastDay, 'the day')); put('time', null); put('place', words(EXAMPLES.lastPlace, 'the place')) }
    if (lean < 2) put('line', words(line))
    if (lean < 1) { list('what', what.map((text) => ({ text: words(text) }))); put('act', words(act)) }
    put('reach', sample('reach', 'en'))
  }
  if (family === 'invite') {
    put('lead', words(EXAMPLES.invited))
    put('title', words(EXAMPLES.occasion, 'what you are celebrating'))
    put('who', sample('who', 'en'))
    for (const name of ['day', 'time', 'place', 'rsvp']) put(name, sample(name, 'en'))
  }
  if (family === 'post') {
    put('title', words(EXAMPLES.post, 'your news'))
    if (lean < 2) put('line', words(EXAMPLES.more))
    put('host', sample('host', 'en'))
  }
  if (family === 'list') {
    const items = kind.id === 'price-list' ? EXAMPLES.services : EXAMPLES.dishes
    put('host', words(EXAMPLES.shop, 'the name of your place'))
    put('line', words(EXAMPLES.about))
    list('sections', EXAMPLES.groups.map((name, i) => ({ name: words(name), items: items.slice(0, 4 - i).map((text) => ({ name: words(text, i ? null : kind.id === 'price-list' ? 'what you offer' : 'the dishes'), more: lean < 1 && kind.id !== 'price-list' ? words(EXAMPLES.dish) : null, price: { ...sample('day0', 'en'), asks: 'the prices' } })) })))
    put('reach', sample('reach', 'en'))
  }
  // (what a card says is whole by itself; whose it is, is theirs to say)
  if (family === 'card') put('from', sample('from', 'en'))
  if (family === 'cover') {
    put('title', words(EXAMPLES.presentation, 'its title'))
    put('line', words(EXAMPLES.topic))
    put('who', sample('presenter', 'en'))
  }
  if (family === 'business') {
    for (const [part, name] of [['who', 'from'], ['role', 'trade'], ['phone', 'phone'], ['email', 'email']]) put(part, sample(name, 'en'))
    if (!out.host && !out.who && !out.role) out.who = sample('from', 'en')
  }
  if (family === 'certificate') {
    put('title', words(EXAMPLES.award, 'its title'))
    put('who', inBrackets(sample('who', 'en')))
    if (lean < 2) put('why', inBrackets(sample('reason', 'en')))
    put('host', inBrackets(sample('host', 'en')))
  }
  if (family === 'voucher') {
    put('title', words('Gift voucher', 'its name'))
    put('worth', sample('worth', 'en'))
    put('host', sample('host', 'en'))
  }
  if (family === 'week') {
    put('title', words(EXAMPLES.week, 'its name'))
    put('host', sample('host', 'en'))
    list('days', ['weekday1', 'weekday2', 'weekday3'].slice(0, lean ? 2 : 3).map((day, i) => ({ day: sample(day, 'en'), items: (i ? ['group1'] : ['group1', 'group2']).map((name) => ({ time: sample('slotTime', 'en'), name: sample(name, 'en') })) })))
  }
  if (family === 'program') {
    const day = kind.id === 'event-agenda'
    put('title', words(day ? EXAMPLES.daylong : EXAMPLES.evening, 'its name'))
    for (const part of ['host', 'day', 'time', 'place']) put(part, sample(part, 'en'))
    const things = (...names) => names.map((name) => ({ ...(day && { time: sample('slotTime', 'en') }), name: sample(name, 'en') })), all = day ? ['slot1', 'slot2', 'slot3', 'slot4'] : ['piece1', 'piece2', 'piece3', 'piece4']
    list('sections', lean ? [{ name: null, items: things(...all.slice(0, 3)) }] : (day ? EXAMPLES.parts : EXAMPLES.halves).map((half, i) => ({ name: words(half), items: things(...all.slice(i * 2, i * 2 + 2)) })))
  }
  if (family === 'resume') {
    for (const [part, name] of [['name', 'from'], ['role', 'trade'], ['phone', 'phone'], ['email', 'email'], ['place', 'town'], ['about', 'you']]) put(part, sample(name, 'en'))
    // (told or not, the page goes on being the form it was opened as: check.mjs)
    out.form = true
    const one = (name) => sample(name, 'en'), many = (n, make) => Array.from({ length: n }, make)
    list('jobs', many(lean ? 1 : 2, () => ({ title: one('job'), at: one('employer'), when: one('years'), did: many(2, () => ({ text: one('duty') })) })))
    list('school', [{ what: one('degree'), at: one('school'), when: one('years') }])
    list('skills', many(lean > 1 ? 3 : 4, () => ({ text: one('skill') })))
  }
  return out
}
