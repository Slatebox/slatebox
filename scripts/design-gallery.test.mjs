// Looking through the finished pages (Order S-4): by hand on the start page and in the library, by saying "Show me your newsletters", and
// for agents through designs.starters and designs.start. No agent runs, nothing is counted, every sample says it is one, and no
// template reaches a browser.
import './fixtures/design-on.mjs'
import './enterprise-resolve.mjs'
import '../web/app/imports/api/common/chat-intents/studio-rows.mjs'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { matchChatIntent, intentReply } from '../web/app/imports/api/common/chat-intents/index.mjs'
import { EXAMPLES, samplesLeft } from '../web/app/imports/api/common/design/samples.mjs'
import { makeOf } from '../web/app/imports/api/common/make/list.mjs'
import { firstAsk, paneGoal, paneNext } from '../web/app/imports/api/common/make/pane.mjs'
import { READY_PAGES } from '../web/app/imports/api/common/make/ready-list.mjs'
import { LOOKS, lookAsk, lookFor, pictureUrl } from '../web/app/imports/api/common/make/ready-look.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { KINDS_MADE, KINDS_READY } from '../web/app/server/actions/designs.mjs'
import { chatPrincipal } from '../web/app/server/chat-actions/run.mjs'
import { world as slateWorld } from './fixtures/design-world.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designConfig } from '../web/app/server/design/config.mjs'
import { inPlans } from '../web/app/server/design/page.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { makeReady, servedAgain } from '../web/app/server/design/ready/make.mjs'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { FAMILY_OF, contentFrom, galleryRows, pageOf, partsOf, putOn } from '../web/app/server/design/ready/gallery.mjs'
import { TEMPLATES } from '../web/app/server/design/ready/index.mjs'
import { inUse } from '../web/app/server/design/ready/in-use.mjs'
import { FAMILIES } from '../web/app/server/design/ready/lib/families.mjs'
import { applyReadable } from '../web/app/server/common/apply-readable.mjs'
import { designSlateContent } from '../web/app/server/first-slate-design.mjs'
import { rowOf } from './design-gallery-pictures.mjs'

const APP = fileURLToPath(new URL('../web/app/', import.meta.url)), read = (path) => readFileSync(`${APP}${path}`, 'utf8')
const now = new Date('2026-12-26T12:00:00Z')
beforeEach(() => { process.env.SLATEBOX_DESIGN = '1' })
function world(t) {
  const made = makeExecWorld(), kept = []
  t.after(() => made.close())
  let n = 0
  // (the world's own engine is a second copy, which was never offered the studio's fonts)
  Object.assign(made.deps, { applySlateOperationPlanToJSON: applyReadable(applyPlanToJSON), generateShareId: async () => `ready${++n}`, newId: () => `id${n}`, appOrigin: () => 'https://slatebox.test', loadUser: async (id) => made.users.docs.find((user) => user._id === id) ?? null, designPages: { save: async (row) => { kept.push(row) } } })
  return { ...made, made, kept }
}
const textsOf = (notes) => notes.map((note) => (note.options ?? note).text).filter(Boolean)
const wordsOf = (notes) => textsOf(notes).join(' | ').replace(/\s+/g, ' ')

test('designs.starters lists the newsletters with every part they have', async (t) => {
  const { made, registry = made.registry, principalFor = made.principalFor } = world(t), who = await principalFor()
  const { body } = await registry.run(who, 'designs.starters', { kind: 'newsletter' })
  assert.deepEqual(body.starters, [], 'no drawn starter is a newsletter')
  assert.equal(body.templates.length, galleryRows({ kind: 'newsletter' }).length)
  for (const one of body.templates) {
    assert.match(one.template, /^news\//); assert.equal(one.kind, 'newsletter'); assert.ok(one.is.length > 10); assert.ok(one.sizes.some(({ id }) => id === 'letter'))
    assert.deepEqual(one.parts.filter((part) => part.needed).map((part) => part.id), ['name', 'from', 'lead.title', 'lead.body'])
    assert.ok(one.parts.some((part) => part.id === 'stories.0.title'))
    assert.ok(one.parts.every((part) => !/undefined/.test(part.is)))
  }
  const all = (await registry.run(who, 'designs.starters', {})).body
  assert.equal(all.templates.length, galleryRows().length)
  assert.ok(all.templates.every((one) => one.parts === undefined), 'the parts come when a kind is named')
  // a kind made both ways is listed both ways
  const cards = (await registry.run(who, 'designs.starters', { kind: 'business-card' })).body
  assert.ok(cards.starters.length > 0); assert.equal(cards.templates.length, 5)
  assert.ok(cards.templates.every((one) => one.sizes.length === 2 && one.sizes.every(({ name }) => /^Business card/.test(name))))
})

test('every part has words that say what it is, in every family', () => {
  for (const family of new Set(Object.values(FAMILY_OF))) for (const part of partsOf(family)) assert.doesNotMatch(part.is, /undefined/, `${family} ${part.id}`)
})

test('designs.start takes a template and the words by part: they are on the page, a stranger is refused', async (t) => {
  const { made, kept } = world(t), who = await made.principalFor()
  const parts = { name: 'Mill Lane News', from: 'Mill Lane neighbors', 'lead.title': 'The garden is open', 'lead.body': 'We planted forty trees in October and every one of them made it through the frost.', 'stories.0.title': 'A new bus', 'stories.0.body': 'The 14 now stops at the school.' }
  const { status, body } = await made.registry.run(who, 'designs.start', { kind: 'newsletter', template: 'news/hillside', parts })
  assert.equal(status, 201)
  const slate = made.slate(body.shareId), on = wordsOf(slate.nodes)
  for (const said of Object.values(parts)) assert.ok(on.includes(said), `${said} is not in ${on}`)
  assert.doesNotMatch(on, /October 2027/, 'a month in a story is not the month of the newsletter')
  assert.equal(body.starter, 'news/hillside')
  assert.match(body.message, /stand-ins/)
  assert.ok(body.missing.length > 0)
  assert.equal(slate.options.openOn, body.pages[0].id); assert.equal(slate.options.name, 'Mill Lane News')
  // what the page was made of is kept under the slate it is on, so talking can lay it out again
  assert.deepEqual(kept.map(({ boardId, pageId, record }) => [boardId, pageId, record.template]), [[slate._id, body.pages[0].id, 'news/hillside']])

  const refused = async (input, pattern) => assert.rejects(made.registry.run(who, 'designs.start', input), (error) => { assert.equal(error.status, 400); assert.match(error.message, pattern); return true })
  await refused({ kind: 'newsletter', template: 'news/hillside', parts: { bogus: 'x' } }, /no part called bogus.*lead\.title/)
  await refused({ kind: 'newsletter', template: 'news/no-such' }, /news\/hillside/)
  await refused({ kind: 'newsletter', template: 'card/quiet' }, /No newsletter template/)
  await refused({ kind: 'newsletter', template: 'news/hillside', size: 'wide' }, /letter/)
  await refused({ kind: 'newsletter', template: 'news/hillside', parts: { name: 'A very long name for a newsletter that no page could hold on one line' } }, /name has \d+ letters and takes 34/)
  await refused({ kind: 'newsletter', starter: 'full-bloom' }, /template/)
  await refused({ kind: 'invitation', size: 'post' }, /template/)
})

test('lists by part: what is there, and dishes with their prices', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  const flyer = (await made.registry.run(who, 'designs.start', { kind: 'flyer', template: 'event/one-big-thing', parts: { title: 'Open day', day: 'Saturday, June 6', what: ['Clay tables', 'Tea'] } })).body
  assert.match(wordsOf(made.slate(flyer.shareId).nodes), /Clay tables.*Tea/)
  const menu = (await made.registry.run(who, 'designs.start', { kind: 'menu', template: 'list/bistro', parts: { host: 'Corner Kitchen', dishes: ['Tomato soup 7', 'Flatbread 4.50'] } })).body
  assert.match(wordsOf(made.slate(menu.shareId).nodes), /Corner Kitchen.*Tomato soup.*7.*Flatbread.*4\.50/)
})

test('a sentence is read onto the page, and the best page is found when none is named', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  const { body } = await made.registry.run(who, 'designs.start', { kind: 'flyer', template: 'event/over-the-hill', words: 'Summer fair, Saturday June 6, 2 pm, Mill Lane Park. Free entry. Cake stall and pony rides' })
  const on = wordsOf(made.slate(body.shareId).nodes)
  for (const said of ['Summer fair', 'June 6', '2 pm', 'Mill Lane Park', 'Free entry', 'pony rides']) assert.ok(on.toLowerCase().includes(said.toLowerCase()), `${said} is not in ${on}`)
  assert.deepEqual(body.left, [])
  const best = (await made.registry.run(who, 'designs.start', { kind: 'newsletter', words: 'A newsletter for our church, the parish of St. Anne' })).body
  assert.match(best.starter, /^news\//)
  assert.equal((await pageOf({ template: 'cover/lines', words: 'Quarterly results for the Harbor project, by Ana Ruiz', now })).left.length, 0)
})

test('beside what a slate holds, an agent\'s page waits for Keep like any change of its own', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  const first = (await made.registry.run(who, 'designs.start', { kind: 'newsletter', template: 'news/soft-arch' })).body
  const second = await made.registry.run(who, 'designs.start', { kind: 'newsletter', template: 'news/soft-arch', shareId: first.shareId })
  assert.ok([201, 202].includes(second.status), String(second.status))
  assert.notEqual(second.body.pages[0].id, first.pages[0].id, 'under ids of its own')
})

test('every template opens with nothing said: whole, with no fault, and every word on it is a sample', async () => {
  for (const { id, family } of TEMPLATES) {
    const made = await pageOf({ template: id, now }), texts = textsOf(made.notes)
    assert.deepEqual(made.faults, [], id)
    assert.ok(made.example && made.record.example, id)
    assert.ok(texts.length >= (family === 'card' ? 2 : 3), `${id} ${texts.length}`)
    const left = samplesLeft(made.notes.map((note) => ({ id: note.ids[0], text: note.text, ...(note.style.design && { slot: note.style.design.slot }) })))
    assert.ok(left, `${id}: the check before a download names what nobody replaced`)
    assert.match(made.say, /samples/)
    assert.doesNotMatch(texts.join(' '), /—|undefined|null/)
  }
})

test('an example never looks like a fact: no day, no number, no name', () => {
  for (const text of Object.values(EXAMPLES).flat()) { assert.doesNotMatch(text, /\d/); assert.doesNotMatch(text, /\b(?:Monday|Saturday|June|Street|\$)\b/) }
})

test('changed by talking, what a person said stands and the rest still says what goes there', async () => {
  const made = await pageOf({ template: 'news/hillside', now }), { plans, record } = putOn(made, { x: 300, y: 40, id: 'page' })
  const nodes = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, find = (all, words) => all.find(({ options }) => String(options.text).replace(/\s+/g, ' ').includes(words))?.options
  // they type one headline by hand, and ask for another
  find(nodes, 'A second story').text = 'New benches'
  const parts = [{ part: 'lead.title', text: 'The garden is open' }], words = 'make the big story The garden is open', shown = []
  const design = { ...designContext(designOf('design'), words, { nodes }, now, [{ message: record.words }]), page: record.page, again: { record, pageId: 'page', parts, nodes } }
  const result = await makeReady({ ask: async () => { throw new Error('nobody is asked') }, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design, config: designConfig(), routes: { idea: { none: true } }, served: servedAgain(record), count: 1, now })
  assert.equal(result.state, 'made', JSON.stringify(result.log))
  const next = inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes: structuredClone(nodes) }).nodes
  for (const one of ['The garden is open', 'New benches', 'Something people ask about', 'Somebody to thank', 'Your Newsletter']) assert.ok(find(next, one), one)
  assert.ok(!find(next, 'Your big story'))
  assert.equal(shown[0].ready.example, true)
})

test('the start page opens one as it was shown: its samples, its page, and what to say', async () => {
  let kept = null
  const content = await designSlateContent({ make: 'newsletter', starter: 'news/hillside', now, onRecord: (row) => { kept = row } })
  assert.equal(content.options.openOn, kept.pageId); assert.equal(content.options.made.template, 'news/hillside'); assert.equal(content.options.made.starter, undefined)
  assert.match(content.options.made.told, /samples/)
  assert.match(wordsOf(content.nodes), /Your Newsletter/)
  const worded = await designSlateContent({ make: 'invitation', starter: 'invite/sprig', text: 'Wren and Otis are getting married, Saturday June 6, 3 pm, in the orchard at Hill Farm', now })
  assert.match(wordsOf(worded.nodes), /Wren and Otis.*June 6.*3 pm.*orchard at Hill Farm/i)
  await assert.rejects(designSlateContent({ make: 'newsletter', starter: 'news/no-such', now }))
})

test('"Show me your newsletters" is read as a wish to look, and nothing else is', () => {
  const asks = { 'Show me your newsletters': 'news', 'what flyers do you have?': 'event', 'show me templates for an invitation': 'invite', 'do you have any menus': 'list', 'can you show me some invitations please': 'invite', 'show me your thank-you cards': 'card', 'show me the newsletter templates': 'news', 'Show me your business cards': 'business', 'what resumes do you have?': 'resume', 'show me business cards': 'business', 'show me your CV templates': 'resume' }
  for (const [text, family] of Object.entries(asks)) {
    assert.deepEqual(lookAsk(text), { family }, text)
    const intent = matchChatIntent(text)
    assert.deepEqual([intent.intent, intent.card, intent.actionId, intent.args.family], ['designs.look', 'ready', 'designs.start', family], text)
    assert.match(intentReply(intent), /samples/)
    assert.equal(firstAsk(text, { on: true }), null, `${text} is not answered with a question`)
  }
  assert.deepEqual(lookAsk('browse templates'), { family: null })
  for (const text of ['make a newsletter', 'show me the menu', 'open the menu', 'show my cards', 'show cards', 'open cards', 'view stories', 'show me a card', 'show me the cover', 'a newsletter for our school', 'show the poster', 'show me my resume', 'show resumes', 'what resumes are there', 'show me a business card', 'view cvs', 'show me how to make a newsletter', '']) assert.equal(lookAsk(text), null, text)
  process.env.SLATEBOX_DESIGN = ''
  assert.equal(matchChatIntent('Show me your newsletters'), null, 'where designs are off the agent answers as before')
})

test('the samples fit the flyer: a lost pet has no start time and nothing to eat, a sale names its goods', async () => {
  const lost = await pageOf({ template: 'event/photo-notice', now }), sale = await pageOf({ template: 'event/sale-window', now })
  assert.equal(lost.kind.id ?? lost.kind, 'lost-pet-flyer')
  for (const text of [EXAMPLES.missing, EXAMPLES.lastDay, EXAMPLES.lastPlace, EXAMPLES.seen]) assert.ok(wordsOf(lost.notes).includes(text), text)
  assert.doesNotMatch(wordsOf(lost.notes), /start time|something to (?:see|do|eat)|nobody should miss/i)
  assert.ok(wordsOf(sale.notes).includes(EXAMPLES.goods[0])); assert.doesNotMatch(wordsOf(sale.notes), /something to (?:see|do|eat)/i)
})

test('the card on an empty slate hands the wish to look on as it was said', () => {
  assert.match(read('imports/ui/components/make/useMakeTurn.mjs'), /else if \(lookAsk\(words\)\) send\(words\)/)
})

test('a newsletter that only says whose it is is asked for its story first, and the answer goes with it', () => {
  for (const words of ['a newsletter for my church', 'newsletter for Harbor Lane School', 'make me a monthly newsletter for our soccer club', 'boletín para mi iglesia']) {
    const goal = firstAsk(words, { on: true })
    assert.equal(goal?.need, 'story', words)
    assert.match(goal.question, /big story/)
    assert.ok(paneNext(goal, 'the january sledding tournament').send.endsWith(`${words}. the january sledding tournament`))
    assert.ok(paneNext(goal, 'show me designs first').ask.showing)
    // (an answer that says nothing of the story is no word for the page)
    for (const none of ['Start with samples', 'just make it', 'surprise me', 'make it up', 'nothing yet', 'skip']) assert.doesNotMatch(paneNext(goal, none).send, /sample|just|surprise|make it up|nothing|skip/i, none)
    assert.match(paneNext(goal, 'make it about the picnic').send, /picnic/)
  }
  // (what says anything of what is in it is made at once)
  for (const words of ['a newsletter for our january sledding tournament', 'a newsletter for our neighborhood, the new dog park opened', 'a newsletter about bees for my class', 'a newsletter for my church about the picnic', 'a flyer for my church']) assert.equal(firstAsk(words, { on: true }), null, words)
  // the start page hands it to Ask Slatebox, which asks it wherever the words came from
  assert.match(read('imports/ui/components/make/useMaker.mjs'), /missing && missing\.need !== 'story'/)
  assert.match(read('imports/ui/components/make/useMakeTurn.mjs'), /asks\?\.need === 'story'/)
})

test('a card with a back is one design: a new phone is put where the old one stands, whichever side is in hand', async () => {
  const made = await pageOf({ template: 'business/big-shapes', words: 'A business card for Nadia Bell, dog walker, 555-0142', kind: 'business-card', now }), { plans } = putOn(made, { x: 300, y: 40, id: 'page' })
  const nodes = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes, pages = readPages(nodes)
  assert.equal(pages.length, 2)
  assert.deepEqual(pages.map(({ set, index }) => [set, index]), [['page', 0], ['page', 1]])
  for (const { id } of pages) {
    const slate = slateWorld({ nodes: structuredClone(nodes), host: { pageInView: () => id } })
    await slate.ask('change the phone to 555-0163', [id])
    const said = slate.nodes().map(({ options }) => options.text).join(' ')
    assert.match(said, /555-0163/)
    assert.doesNotMatch(said, /555-0142/)
  }
})

test('asked what a newsletter is for, they may look first', () => {
  const goal = paneGoal(makeOf('newsletter'))
  assert.deepEqual(paneNext(goal, 'show me your newsletters'), { look: 'show me your newsletters' })
  assert.ok(paneNext(goal, 'show me designs first').ask.showing)
  assert.match(paneNext(goal, 'show me designs first').ask.question, /^Here they are/)
})

test('the list a browser has names every template, and every picture is there, small and up to date', async () => {
  assert.deepEqual(READY_PAGES.map(({ id }) => id).sort(), galleryRows().map(({ id }) => id).sort())
  let all = 0
  for (const row of READY_PAGES) {
    const file = pictureUrl(row).split('?')[0], path = `${APP}public${file}`
    assert.ok(existsSync(path), `${file}: run scripts/design-gallery-pictures.mjs`)
    all += statSync(path).size
    assert.ok(statSync(path).size < 60_000, `${file} is ${statSync(path).size} bytes`)
    assert.equal((await rowOf(row)).row.v, row.v, `${row.id} has changed: run scripts/design-gallery-pictures.mjs`)
    assert.ok(LOOKS.some((look) => look.id === row.family))
  }
  assert.ok(all < 1_200_000, `${all} bytes of pictures`)
  assert.equal(readdirSync(`${APP}public/finished`).length, READY_PAGES.length, 'no picture of a page that is gone')
})

test('kinds, families and what designs.start knows agree', () => {
  for (const look of LOOKS) for (const kind of look.kinds) { assert.equal(FAMILY_OF[kind], look.id); assert.ok(makeOf(kind)); assert.ok([...KINDS_MADE, ...KINDS_READY].includes(kind)); assert.equal(lookFor(kind), look.id) }
  assert.deepEqual(contentFrom('news', { 'lead.title': '<b>Hello</b>' }).content.lead, { title: 'bHello/b' })
  // (a family that is not in use yet has no place to be looked through: galleryRows leaves it out, too)
  for (const family of new Set(TEMPLATES.filter((one) => FAMILIES[one.family].kinds.some(inUse)).map((one) => one.family))) assert.ok(LOOKS.some((look) => look.id === family), `${family} has finished pages and nobody can look through them`)
  assert.equal(galleryRows({ kind: 'logo' }).length, 0)
})

test('no template reaches a browser, and the gallery is fetched only when it is asked for', () => {
  const files = (dir) => readdirSync(`${APP}${dir}`, { withFileTypes: true }).flatMap((one) => (one.isDirectory() ? files(`${dir}/${one.name}`) : [`${dir}/${one.name}`])).filter((path) => /\.(?:mjs|jsx?|tsx?)$/.test(path))
  for (const path of [...files('imports/ui'), ...files('imports/api/client')]) {
    const text = read(path)
    assert.doesNotMatch(text, /from ['"][^'"]*server\/design\/ready/, path)
    if (/ready-list\.mjs/.test(text)) assert.equal(path, 'imports/ui/components/make/ReadyGallery.jsx', 'only the gallery reads the list')
    if (/from ['"][^'"]*\/ReadyGallery['"]/.test(text)) assert.ok(['imports/ui/components/chat-cards/ReadyCard.jsx', 'imports/ui/components/make/MakeAsked.jsx', 'imports/ui/components/library/gallery/ReadyPages.jsx'].includes(path), `${path} takes it into its own part`)
  }
  assert.match(read('imports/ui/components/make/DoorPage.jsx'), /lazy\(\(\) => import\('\.\/ReadyGallery'\)\)/)
  assert.match(read('imports/ui/pages/Library.jsx'), /lazy\(\(\) => import\('\.\.\/components\/library\/gallery\/ReadyPages'\)\)/)
  assert.match(read('imports/ui/components/make/ReadyGallery.jsx'), /loading=\{eager \? 'eager' : 'lazy'\}/)
})

// ---- business cards and resumes, joined to the gallery ------------------------------------------------------------------------------

test('a business card by part and in a sentence: two sides, either size, and no phone made up', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  const { body } = await made.registry.run(who, 'designs.start', { kind: 'business-card', template: 'business/the-trade', size: 'business-card-eu', parts: { who: 'Nadia Bell', role: 'Dog walker', email: 'nadia@bell.example', offers: ['Walks', 'Visits'] } })
  const slate = made.slate(body.shareId), on = wordsOf(slate.nodes)
  assert.deepEqual(body.pages.map(({ name }) => name), ['Front', 'Back'])
  for (const said of ['Nadia Bell', 'Dog walker', 'nadia@bell.example', 'Walks', 'Visits']) assert.ok(on.includes(said), `${said} is not in ${on}`)
  assert.doesNotMatch(on, /phone/i); assert.deepEqual(body.missing, []); assert.deepEqual(body.left, [])
  assert.equal(slate.options.name, 'Nadia Bell')
  assert.ok(slate.nodes.some(({ options }) => options.page?.unit === 'mm' && options.page.w === 85))
  const said = await pageOf({ template: 'business/own-lines', words: 'Nadia Bell, dog walker, 555-0142', now }), texts = wordsOf(said.notes)
  for (const one of ['Nadia Bell', 'Dog walker', '555-0142']) assert.ok(texts.includes(one), `${one} is not in ${texts}`)
  assert.deepEqual(said.left, [])
})

test('a resume by part: jobs with their lines as a list, nothing of ours between them', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  const parts = { name: 'Ana Ruiz', role: 'Nurse', phone: '555-0142', 'jobs.0.title': 'Charge nurse', 'jobs.0.at': 'Mercy Hospital', 'jobs.0.when': 'since 2019', 'jobs.0.did': ['Plan the night shifts', 'Train new nurses'], 'jobs.1.title': 'Staff nurse', 'jobs.1.at': 'Ashby Clinic', 'jobs.1.when': '2015 to 2019', skills: ['Triage', 'Wound care'], 'school.0.what': 'Bachelor of Nursing', 'school.0.when': '2015' }
  const { body } = await made.registry.run(who, 'designs.start', { kind: 'resume', template: 'resume/clear-line', parts }), on = wordsOf(made.slate(body.shareId).nodes)
  for (const said of Object.values(parts).flat()) assert.ok(on.includes(said), `${said} is not in ${on}`)
  assert.deepEqual([body.missing, body.left], [[], []])
  const row = (await made.registry.run(who, 'designs.starters', { kind: 'resume' })).body.templates[0]
  assert.deepEqual(row.parts.filter((part) => part.needed).map((part) => part.id), ['name'], 'nobody is asked to make up a phone')
  await assert.rejects(made.registry.run(who, 'designs.start', { kind: 'resume', starter: 'full-bloom' }), /template/)
  // a request in a sentence is the form with what was said on it
  const form = await pageOf({ template: 'resume/side-column', words: 'A resume for a nurse', kind: 'resume', now })
  assert.deepEqual(form.faults, []); assert.match(wordsOf(form.notes), /Nurse/)
})

/** A page out of the gallery, changed by talking: parts as the agent sends them. → the words on it after */
async function talked(template, parts, words = 'change it') {
  const made = await pageOf({ template, now }), { plans, record } = putOn(made, { x: 300, y: 40, id: 'page' }), shown = []
  const nodes = plans.reduce((slate, plan) => applyPlanToJSON(slate, structuredClone(plan)).slate, { options: {}, nodes: [] }).nodes
  const design = { ...designContext(designOf('design'), words, { nodes }, now, [{ message: record.words }]), page: record.page, again: { record, pageId: 'page', parts, nodes } }
  const result = await makeReady({ ask: async () => { throw new Error('nobody is asked') }, picture: pictureOf, pixels: pixelsOf, publish: async (one) => { shown.push(one) } }, { design, config: designConfig(), routes: { idea: { none: true } }, served: servedAgain(record), count: 1, now })
  assert.equal(result.state, 'made', JSON.stringify(result))
  return wordsOf(inPlans(shown[0].change.operations).reduce((slate, operations) => applyPlanToJSON(slate, { message: 'x', operations: structuredClone(operations) }).slate, { options: {}, nodes: structuredClone(nodes) }).nodes)
}

test('a sample taken off by talking stays off', async () => {
  const flyer = await talked('event/one-big-thing', [{ part: 'time', text: '' }], 'drop the time')
  assert.doesNotMatch(flyer, /start time/i); assert.match(flyer, /day and date/i)
  const card = await talked('business/the-trade', [{ part: 'email', text: '' }], 'take the email off')
  assert.doesNotMatch(card, /your email/i); assert.match(card, /your phone number/i)
  const page = await talked('resume/clear-line', ['title', 'at', 'when', 'did.0.text', 'did.1.text'].map((part) => ({ part: `jobs.1.${part}`, text: '' })), 'one job is enough')
  assert.equal(page.match(/Job title/g).length, 1, page)
})

test('a resume and a card out of the gallery take what is said, and the rest still says what goes there', async () => {
  const page = await talked('resume/ledger', [{ part: 'name', text: 'Ana Ruiz' }, { part: 'jobs.0.title', text: 'Charge nurse' }, { part: 'phone', text: '555-0142' }], 'I am Ana Ruiz, charge nurse, 555-0142')
  for (const one of ['Ana Ruiz', 'Charge nurse', '555-0142', 'Your email', 'Employer, town', 'A skill', 'Degree or training']) assert.ok(page.includes(one), `${one} is not in ${page}`)
  const card = await talked('business/first-letters', [{ part: 'who', text: 'Nadia Bell' }], 'the name is Nadia Bell')
  for (const one of ['Nadia Bell', 'What you do', 'Your phone number']) assert.ok(card.includes(one), `${one} is not in ${card}`)
  assert.match(card, /\bNB\b/)
})

test('no part of a sentence goes missing without a word: what is not on the page is named', async () => {
  for (const [template, words, gone] of [
    ['resume/clear-line', 'A resume for Ana Ruiz, registered nurse in Dunmore. Since 2019 I am a charge nurse at Mercy Hospital, where I train new nurses and plan the night shifts. I speak Spanish and English.', [/train new nurses/, /speak Spanish and English/]],
    ['post/night', 'Mill Lane fair\nSaturday June 6\nBring a chair\nDogs welcome\nParking behind the hall', [/Bring a chair/, /Dogs welcome/, /Parking behind the hall/]],
    ['news/hillside', 'Sommerfest der Grundschule Ahornweg, Samstag, 6. Juni, 14 Uhr, Schulhof. Kuchen, Musik und Spiele', [/Schulhof/, /Kuchen/, /Musik und Spiele/]],
  ]) {
    const { notes, left } = await pageOf({ template, words, now }), all = `${wordsOf(notes)}\n${left.join('\n')}`
    for (const one of gone) assert.match(all, one, `${template}: ${one} is neither on it nor named`)
  }
  // and nothing is named that is on the page, or that only asks for it
  for (const [template, words] of [['business/own-lines', 'A business card for Nadia Bell, dog walker, 555-0142'], ['event/one-big-thing', 'Please make me a flyer for our church bake sale, Saturday 10 to 2 at Hollis Hall. Call Rosa 555-0142'], ['invite/sprig', 'I need an invitation for the wedding of Wren and Otis, June 6, 3 pm, at Hollis Barn'], ['event/one-big-thing', 'Hacer un volante para la feria de verano, 6 de junio, en el parque'], ['resume/ledger', 'A resume for a nurse']]) assert.deepEqual((await pageOf({ template, words, now })).left, [], words)
})

test('words as long as the box takes are read whole, and quickly, whatever they are made of', async () => {
  const long = `Mill Lane fair, Saturday June 6, 2 pm. ${'We thank everybody who baked, carried and swept. '.repeat(40)}Parking behind the old mill.`
  assert.ok(long.length > 1200)
  const slate = await designSlateContent({ make: 'event-flyer', starter: 'event/fairground', text: long, now })
  assert.equal(slate.options.made.text, long)
  assert.match(`${wordsOf(slate.nodes)} ${slate.options.made.told ?? ''}`, /Parking behind the old mill/)
  for (const [template, kind] of [['event/fairground', 'event-flyer'], ['resume/ledger', 'resume']]) for (const part of ['\n', ' \n', '    ', '• ', 'Ab ']) {
    const words = `make a ${part.repeat(6000)}`.slice(0, 5999), from = performance.now()
    await designSlateContent({ make: kind, starter: template, text: `${words}!`, now })
    assert.ok(performance.now() - from < 4000, `${template}: ${JSON.stringify(part)}`)
  }
})

test('a part named in a way no page has is refused, never a crash', () => {
  const { content, unknown } = contentFrom('news', JSON.parse('{"stories.title":"f","lead":"g","constructor":"b","__proto__":"a","stories.0.constructor":"d","stories.99.title":"e","":"h","name":"Mill Lane News"}'))
  assert.equal(content.name, 'Mill Lane News'); assert.deepEqual(unknown.sort(), ['', '__proto__', 'constructor', 'lead', 'stories.0.constructor', 'stories.99.title', 'stories.title'])
})

test('who may put a page on a slate: its editors; a reader and a guest without a slate are refused, and nothing is added', async (t) => {
  const { made } = world(t), who = await made.principalFor(), start = (input) => made.registry.run(who, 'designs.start', { kind: 'resume', template: 'resume/clear-line', ...input })
  const before = made.slate('theirs').nodes.length
  // (a public slate of somebody else's: read, not changed)
  await assert.rejects(start({ shareId: 'theirs' }), (error) => { assert.ok([403, 404].includes(error.status), String(error.status)); return true })
  assert.equal(made.slate('theirs').nodes.length, before)
  const load = made.deps.loadUser
  made.deps.loadUser = async (id) => ({ ...await load(id), _id: id, isAnonymous: true })
  await assert.rejects(start({}), /Create an account/)
  assert.ok([201, 202].includes((await start({ shareId: 'demo' })).status), 'on a slate they may change, a guest may')
  // (as their page asks it: a guest's own press, on their own slate alone)
  const guest = chatPrincipal(made.registry.get('designs.start'), { user: { _id: who.userId, isAnonymous: true }, connectionId: 'c1', scopes: who.scopes }), press = (input) => made.registry.run(guest, 'designs.start', { kind: 'resume', template: 'resume/clear-line', ...input })
  assert.equal(guest.kind, 'guest')
  await assert.rejects(press({}), /Create an account/)
  await assert.rejects(press({ shareId: 'theirs' }), (error) => [403, 404].includes(error.status))
  assert.equal((await press({ shareId: 'demo' })).status, 201)
})

test('tags in a sentence are words, on every page and in what is named', async () => {
  for (const { id } of TEMPLATES) {
    const { notes, left } = await pageOf({ template: id, words: '<img src=x onerror=alert(1)> Fair </text><script>alert(2)</script>, June 6', now })
    assert.doesNotMatch([...textsOf(notes), ...left].join('\n'), /[<>]/, id)
  }
})

test('a finished page is saved as it was shown: no note grows and pushes the ones below it', async (t) => {
  const { made } = world(t), who = await made.principalFor()
  for (const template of ['news/hillside', 'event/fairground']) {
    const shareId = 'demo', { plans: [plan] } = putOn(await pageOf({ template, now }), { x: 5000, y: 5000, id: template.split('/')[1] })
    const kept = await made.registry.run({ ...who, modelPlans: true }, 'slates.applyOperations', { shareId, plan, userMessage: 'a page', expectedRevision: made.slate(shareId).revision ?? 0, mode: 'save' }, { ownPage: true })
    assert.ok(kept.status < 300)
    const there = new Map((made.suggested?.(shareId) ?? made.slate(shareId).nodes).map(({ options }) => [options.id, options]))
    for (const op of plan.operations.filter(({ kind }) => kind === 'add_nodes')) {
      const o = there.get(op.ids[0])
      assert.deepEqual([o.xPos, o.yPos, o.width, o.height], [op.x, op.y, op.width, op.height], `${template}: ${op.text}`)
    }
  }
})
