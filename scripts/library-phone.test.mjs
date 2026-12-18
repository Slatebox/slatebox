// A library item on a phone (growth tick 56; owner 2026-12-03: phones make slates with simple edits and share). Before
// this, a phone that opened a smart component's page (or followed slatebox.com's "Open a copy" link, ?copy=1) was told
// "Open this on a larger screen to use it" and got no copy. Now every kind opens as the person's own copy there (a
// component's on a new slate of its own), with one calm line about what works best on a larger screen and Copy link /
// Email me the link to carry the page there. And the funnel counts library pages opened and copies made by screen.
// phoneView.mjs (phoneLibraryPlan, libraryItemUrl, libraryMailto), LibraryItem.jsx, components/library/libraryGrowth.js,
// growth.mjs (LIBRARY_STEPS), server/growth/funnel-core.mjs and meteor.js (growth.library).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { PHONE_LIBRARY_COPY, libraryItemUrl, libraryMailto, phoneLibraryPlan } from '../web/app/imports/ui/common/phoneView.mjs'
import { DRAW_STEPS, DRAW_STEP_LABELS, LIBRARY_STEPS, LIBRARY_STEP_LABELS, SIDE_STEPS, STEPS, libraryStepKind } from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-05T12:00:00Z')

// --- a small in-memory stand-in for the three raw collections -------------------------------
function get(doc, path) {
  return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
}
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
    return have === want
  })
}
function collection() {
  const rows = new Map()
  let next = 0
  const indexes = []
  return {
    rows,
    indexes,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        if (filter._id !== undefined && rows.has(filter._id)) { const e = new Error('dup'); e.code = 11000; throw e }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne(filter) { const d = [...rows.values()].find((x) => matches(x, filter)); if (d) rows.delete(d._id); return { deletedCount: d ? 1 : 0 } },
    async deleteMany(filter) { let n = 0; for (const d of [...rows.values()]) if (matches(d, filter)) { rows.delete(d._id); n += 1 } return { deletedCount: n } },
    async createIndex(spec, options) { indexes.push({ spec, options }) },
  }
}


function setup({ accounts = {} } = {}) {
  const stores = { events: collection(), days: collection(), people: collection() }
  const io = { account: async (id) => accounts[id] ?? null, state: async () => ({ slate: false, share: false, invite: false, paid: {} }), keepFirstTouch: async () => {} }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => true, now: () => T0, log: { warn() {} } })
  const count = (step, kind) => [...stores.days.rows.values()].filter((r) => r.step === step && (r.kind ?? null) === kind).reduce((n, r) => n + r.n, 0)
  return { funnel, stores, count }
}

test('phoneLibraryPlan: on a phone every kind opens a copy, a component without the slate picker; a larger screen is unchanged', () => {
  for (const kind of ['slate', 'presentation', 'infographic', 'component', 'recipe', 'course']) assert.equal(phoneLibraryPlan({ phone: false, kind }), null, kind)
  assert.equal(phoneLibraryPlan(), null)
  const board = phoneLibraryPlan({ phone: true, kind: 'component' })
  assert.deepEqual(board, {
    action: 'Open a copy',
    pick: false,
    later: 'Rearranging a smart board’s lanes and rules works best on a larger screen.',
    caption: 'Your copy is a new slate, private to you until you share it. Here you can view it, add and edit notes, ask Slatebox and share it.',
  })
  assert.equal(phoneLibraryPlan({ phone: true, kind: 'presentation' }).later, 'Changing a presentation’s steps works best on a larger screen.')
  assert.equal(phoneLibraryPlan({ phone: true, kind: 'presentation' }).caption, null, 'the page\'s own words under the button')
  for (const kind of ['slate', 'infographic']) {
    const plan = phoneLibraryPlan({ phone: true, kind })
    assert.equal(plan.action, 'Open a copy', kind)
    assert.equal(plan.later, null, `${kind}: nothing waits for a larger screen, so no line`)
  }
  // a recipe keeps its own button (Use this recipe: the install wizard works on a phone)
  assert.equal(phoneLibraryPlan({ phone: true, kind: 'recipe' }).action, null)
  assert.equal(phoneLibraryPlan({ phone: true, kind: 'recipe' }).later, null)
})

test('continue on a larger screen: the item page\'s address (never ?copy=1) and a mail draft the person sends themselves', () => {
  assert.equal(libraryItemUrl('https://app.slatebox.com/', 'sales-pipeline'), 'https://app.slatebox.com/library/sales-pipeline')
  assert.equal(libraryItemUrl('https://app.slatebox.com', 'a b/c'), 'https://app.slatebox.com/library/a%20b%2Fc')
  assert.doesNotMatch(libraryItemUrl('https://x', 'y'), /copy=/)
  const mail = libraryMailto({ url: 'https://app.slatebox.com/library/sales-pipeline', title: 'Sales pipeline' })
  assert.ok(mail.startsWith('mailto:?subject='), 'no address filled in: the person picks their own')
  const params = new URLSearchParams(mail.slice('mailto:?'.length))
  assert.equal(params.get('subject'), 'Sales pipeline on Slatebox')
  assert.equal(params.get('body'), 'Open this on a larger screen: https://app.slatebox.com/library/sales-pipeline')
  assert.equal(new URLSearchParams(libraryMailto({ url: 'u', title: '  ' }).slice(8)).get('subject'), 'A library item on Slatebox')
})

test('the phone words say agent, never AI, use US spelling, and are calm (no all-caps, no exclamation)', () => {
  const words = [PHONE_LIBRARY_COPY.open, ...Object.values(PHONE_LIBRARY_COPY.later), ...Object.values(PHONE_LIBRARY_COPY.caption), PHONE_LIBRARY_COPY.copyLink,
    PHONE_LIBRARY_COPY.copied, PHONE_LIBRARY_COPY.emailLink, PHONE_LIBRARY_COPY.mailSubject('X'), PHONE_LIBRARY_COPY.mailBody('u'), ...Object.values(LIBRARY_STEP_LABELS)]
  for (const text of words) {
    assert.doesNotMatch(text, /\bAI\b/, text)
    assert.doesNotMatch(text, /colour|behaviour|organis|centre|favourite/i, text)
    assert.doesNotMatch(text, /!|\b[A-Z]{3,}\b/, text)
  }
})

test('library steps: side steps with a known "<screen>-<item kind>" kind only, never in the funnel\'s shares', () => {
  assert.deepEqual(LIBRARY_STEPS, ['library-open', 'library-copy'])
  for (const step of LIBRARY_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.ok(LIBRARY_STEP_LABELS[step], step)
  }
  assert.equal(libraryStepKind('phone-component'), 'phone-component')
  assert.equal(libraryStepKind('wide-presentation'), 'wide-presentation')
  for (const junk of ['phone', 'phone-', 'tablet-slate', 'phone-integration', 'phone-slate-x', 'phone.slate', 'PHONE-slate', null, 3, 'tim@x.com']) assert.equal(libraryStepKind(junk), null, String(junk))
})

test('the funnel: an account counts once per step and kind; a visitor with no account by the day; junk, crawlers and Do Not Track never', async () => {
  const { funnel, stores, count } = setup()
  // a visitor with no account (a phone on a library page before anything is made)
  assert.equal(await funnel.anonymousStep({ step: 'library-open', kind: 'phone-component', source: 'news.ycombinator.com' }), true)
  assert.equal(await funnel.anonymousStep({ step: 'library-open', kind: 'phone-component', source: 'news.ycombinator.com' }), true, 'by the day: the page sends it once per item in a tab')
  assert.equal(count('library-open', 'phone-component'), 2)
  assert.equal(await funnel.anonymousStep({ step: 'library-open', kind: 'phone-integration' }), false, 'an unknown kind is not counted')
  assert.equal(await funnel.anonymousStep({ step: 'library-open' }), false)
  assert.equal(await funnel.anonymousStep({ step: 'library-copy', kind: 'wide-slate', headers: { dnt: '1' } }), false, 'Do Not Track')
  assert.equal(await funnel.anonymousStep({ step: 'library-copy', kind: 'wide-slate', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }), false, 'a crawler')
  // our own probe is kept apart, never in the counts
  assert.equal(await funnel.anonymousStep({ step: 'library-copy', kind: 'phone-component', probe: true }), true)
  assert.equal(count('library-copy', 'phone-component'), 0)
  assert.equal([...stores.events.rows.values()].filter((r) => r.step === 'library-copy' && r.probe === true).length, 1)
  // an account the beacon reported: once per step and kind
  await stores.people.insertOne({ _id: 'g1', source: 'news.ycombinator.com', campaign: null, firstDay: '2026-12-05', steps: {} })
  assert.equal(await funnel.step({ userId: 'g1', step: 'library-copy', kind: 'phone-component' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'library-copy', kind: 'phone-component' }), false, 'once')
  assert.equal(await funnel.step({ userId: 'g1', step: 'library-copy', kind: 'wide-component' }), true, 'another screen is another kind')
  assert.equal(await funnel.step({ userId: 'g1', step: 'library-copy', kind: 'junk' }), false)
  assert.equal(count('library-copy', 'phone-component'), 1)
  assert.equal(count('library-copy', 'wide-component'), 1)
})

test('the item page on a phone: a copy of every kind, the deep link runs there, a component on a new slate, no dead control', () => {
  const page = read('web/app/imports/ui/pages/LibraryItem.jsx')
  assert.doesNotMatch(page, /Open this on a larger screen to use it/)
  assert.doesNotMatch(page, /phoneWaits/)
  // slatebox.com's ?copy=1 opens the copy on a phone too; crawlers still never make one (growth tick 42)
  assert.match(page, /if \(automatedBrowser\(\)\) return[\s\S]{0,700}if \(!item \|\| !copyAsked\.current\) return/)
  // a component on a phone: Open a copy, straight to a new slate (use(null), no slate picker), no Branch off
  assert.match(page, /item\.kind === 'component' && !phonePlan \? \([\s\S]{0,200}setPicking\(true\)/)
  assert.match(page, /onClick=\{\(\) => use\(null\)\} \{\.\.\.warmCanvasProps\} disabled=\{busy\} data-library-use>\{busy \? 'Opening…' : \(phonePlan\?\.action \|\| actionLabel\(item\.kind\)\)\}/)
  assert.match(page, /\{item\.kind === 'component' && !phonePlan && \(\s*<Button[^\n]*CallSplitIcon/)
  // Add to project stays off a phone
  assert.match(page, /drives\?\.length > 0 && !phoneView && \(/)
  // the one line, with two working ways on: Copy link (clipboard, or a prompt to copy by hand) and a mail draft
  assert.match(page, /\{phonePlan\?\.later && \([\s\S]{0,200}data-library-phone=""[\s\S]{0,200}\{phonePlan\.later\}/)
  assert.match(page, /onClick=\{copyItemLink\}[^\n]*data-library-copy-link=""/)
  assert.match(page, /navigator\.clipboard\.writeText\(itemUrl\)[\s\S]{0,200}window\.prompt\(PHONE_LIBRARY_COPY\.copyLink, itemUrl\)/)
  assert.match(page, /component="a" href=\{libraryMailto\(\{ url: itemUrl, title: item\.title \}\)\}[^\n]*data-library-email-link=""/)
  assert.match(page, /sx=\{\{ minHeight: 44 \}\}/, 'a thumb-sized control')
  // the course page comes first and is untouched (its player plays on a phone)
  assert.ok(page.indexOf("if (item?.kind === 'course') {") < page.indexOf('const phonePlan = item ? phoneLibraryPlan('))
  // the funnel: the page opened, and a copy made, by screen
  assert.match(page, /reportLibraryStep\('open', body\.item, \{ phone: phoneView \}\)/)
  assert.match(page, /const made = await libraryApi\.fork\([^\n]*\n\s*reportLibraryStep\('copy', item, \{ phone: phoneView \}\)/)
})

test('the page\'s report: Cloud only, never with Do Not Track or from a crawler, open once per item in a tab; the server rate-limits it', () => {
  const client = read('web/app/imports/ui/components/library/libraryGrowth.js')
  assert.match(client, /if \(!kind \|\| !item\?\.id \|\| !growthOn\(Meteor\.settings\) \|\| privacySignal\(\)\) return/)
  assert.match(client, /if \(uncountedBrowser\(\{ location: window\.location, remembered \}\)\) return/)
  assert.match(client, /sessionStorage\.getItem\(seenKey\(item\.id\)\)/)
  assert.match(client, /probe: remembered\?\.p === 1/)
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /async \[CONSTANTS\.methods\.growth\.library\]\(input\) \{\n\s*if \(!on\(\) \|\| !input/)
  assert.match(server, /if \(this\.userId\) return growth\.step\(\{ userId: this\.userId, step, kind \}\)/)
  assert.match(server, /name: CONSTANTS\.methods\.growth\.library, connectionId: \(\) => true \}, 10, 60000\)/)
  assert.match(server, /name: CONSTANTS\.methods\.growth\.library, clientAddress: \(\) => true \}, 60, 60000\)/)
  assert.match(read('web/app/imports/api/common/constants.js'), /library: 'growth\.library',/)
})

test('a diagram link\'s steps (/draw): opened, edited, shared; counted the same way, with nothing about the diagram', async () => {
  assert.deepEqual(DRAW_STEPS, ['draw-open', 'draw-edit', 'draw-share'])
  for (const step of DRAW_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step) && DRAW_STEP_LABELS[step], step)
  }
  const { funnel, stores, count } = setup()
  assert.equal(await funnel.anonymousStep({ step: 'draw-open', source: 'github', kind: 'checkout-architecture' }), true)
  assert.equal(count('draw-open', null), 1, 'a kind is never kept')
  assert.doesNotMatch(JSON.stringify([[...stores.days.rows.values()], [...stores.events.rows.values()]]), /checkout/)
  assert.equal(await funnel.anonymousStep({ step: 'draw-edit', headers: { dnt: '1' } }), false, 'Do Not Track')
  assert.equal(await funnel.anonymousStep({ step: 'draw-edit', headers: { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1)' } }), false, 'a crawler')
  await stores.people.insertOne({ _id: 'g1', source: 'github', campaign: null, firstDay: '2026-12-05', steps: {} })
  assert.equal(await funnel.step({ userId: 'g1', step: 'draw-share', kind: 'checkout' }), true)
  assert.equal(await funnel.step({ userId: 'g1', step: 'draw-share' }), false, 'once')
  assert.equal(count('draw-share', null), 1)
  // the page sends the step and the source, and nothing it read from the link
  const page = read('web/app/imports/ui/common/drawLinkGrowth.js')
  assert.match(page, /growth\.drawLink, \{ step, source: send\.source, campaign: send\.campaign, probe: send\.probe === true \}\)/)
  assert.match(read('web/app/server/growth/meteor.js'), /const step = \{ open: 'draw-open', edit: 'draw-edit', share: 'draw-share' \}\[input\.step\]/)
})
