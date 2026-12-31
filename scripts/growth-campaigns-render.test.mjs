// Actual Growth screen and controls. Only the surrounding app layout and
// Meteor replies are replaced. No browser connection or account is needed.
import './pay-sheet-render-hooks.mjs'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { growthSummary } from '../web/app/server/growth/funnel-core.mjs'
import campaignActivity from '../web/app/server/growth/campaigns.mjs'

registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.endsWith('/admin/Growth.jsx')) {
      const stub = specifier === '../../common/AppPage' ? 'globalThis.__paySheetTest.page' :
        specifier === './AdminNavigation' ? '() => null' : null
      if (stub) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + stub), shortCircuit: true }
    }
    return next(specifier, context)
  },
})
const app = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = app('jsdom')
const dom = new JSDOM('<!doctype html><main></main>', { url: 'http://localhost/admin/growth', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'HTMLInputElement', 'SVGElement',
  'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver',
  'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
window.matchMedia = media => ({ media, matches: false, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let owner = 'operator'
const requests = []
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => owner,
  call: (method, options) => {
    assert.equal(method, 'admin.growth')
    if (options.report === 'courses') return Promise.resolve({ on: false })
    return new Promise((resolve, reject) => requests.push({ options, resolve, reject }))
  },
}
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
globalThis.__paySheetTest.page = ({ actions, children }) => React.createElement('div', null, actions, children)
const { default: Growth } = await import('../web/app/imports/ui/pages/admin/Growth.jsx')
const root = createRoot(document.querySelector('main'))
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})

const $ = selector => document.querySelector(selector)
const text = () => $('[data-growth-card="Campaigns"]').textContent
const button = name => Array.from(document.querySelectorAll('button')).find(btn => btn.textContent === name)
const click = name => act(async () => button(name).click())
const select = async (label, option) => {
  const combo = $('[role="combobox"][aria-label="' + label + '"]')
  // JSDOM has no layout. Give the popup a real anchor rectangle.
  combo.parentElement.getBoundingClientRect = () => ({ top: 20, left: 20, bottom: 60, right: 180, width: 160, height: 40 })
  await act(async () => combo.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 })))
  const choice = Array.from(document.querySelectorAll('[role="option"]')).find(el => el.textContent === option)
  assert.ok(choice, option)
  await act(async () => choice.click())
}
const reply = (i, data) => act(async () => requests[i].resolve(data))
const now = Date.parse('2026-12-30T16:00:00Z')
const day = '2026-12-30'

function report(weeks, campaign) {
  const first = { source: 'facebook', campaign }
  const rows = [
    { ...first, day, step: 'signup', n: 3 }, { ...first, day, step: 'landing', n: 4 },
    { ...first, day, step: 'paid', n: 1 }, { ...first, day, step: 'paid', kind: 'ownkey', n: 1 },
    { source: 'blog', campaign: 'story', day, step: 'signup', n: 7 },
  ]
  const summary = growthSummary(rows, { now, weeks })
  const signups = [
    { ...first, steps: { signup: day, activated: day } },
    { ...first, steps: { signup: day, share: day } },
  ]
  return { on: true, ...summary, subscriptions: [], campaignActivity: campaignActivity(rows, {
    since: summary.since, now, subscriptions: [], signups,
  }) }
}

test('compare a small campaign, keep the source and metric on range changes, and ignore late replies', async () => {
  await act(async () => root.render(React.createElement(Growth)))
  assert.deepEqual(requests[0].options, { weeks: 12 })
  await reply(0, report(12, 'fb-flyer'))
  assert.match(text(), /story/)
  await click('Facebook')
  assert.equal(button('Facebook').getAttribute('aria-pressed'), 'true')
  assert.doesNotMatch(text(), /story/)
  assert.match(text(), /fb-flyer/)
  const summary = $('[data-campaign-results] summary')
  await act(async () => summary.click())
  assert.ok($('[data-campaign-results] details[open]'))
  assert.match(text(), /Edited by hand 1 of 2 \(50%\)/)
  assert.match(text(), /Shared a slate 1 of 2 \(50%\)/)
  await select('Compare campaigns by', 'New Pro')
  assert.match(summary.textContent, /facebook0$/)

  await select('How many weeks of app activity', 'Last 4 weeks')
  assert.match(document.body.textContent, /Loading 4 weeks.*still cover 12 weeks/)
  await select('How many weeks of app activity', 'Last 26 weeks')
  assert.deepEqual(requests.map(r => r.options.weeks), [12, 4, 26])
  await reply(2, report(26, 'fb-new'))
  await reply(1, report(4, 'fb-late'))
  assert.match(text(), /fb-new/)
  assert.doesNotMatch(text(), /fb-late|story/)
  assert.equal($('[aria-label="Compare campaigns by"]').textContent, 'New Pro')

  await click('Refresh')
  await click('All sources')
  const older = report(26, 'fb-old-server')
  delete older.campaignActivity
  await reply(3, older)
  assert.match(text(), /fb-old-server/)
  assert.ok($('[data-growth-card="Campaigns"] table'))
  assert.equal($('[data-campaign-results]'), null)
  await click('Refresh')
  owner = 'different-operator'
  await reply(4, report(26, 'fb-wrong-user'))
  assert.doesNotMatch(text(), /fb-wrong-user/)
})

test('made-up tags never make the answer large: 500 rows of each list at most, the most opened, and no long name', () => {
  const rows = Array.from({ length: 20_000 }, (_, i) => ({ source: 'facebook', campaign: String(i).padStart(40, 'x'), day, step: 'landing', n: i + 1 }))
  for (const long of ['y'.repeat(41), 'z'.repeat(1_000_000)]) rows.push({ source: 'facebook', campaign: long, day, step: 'landing', n: 90_000 }, { source: long, campaign: 'post', day, step: 'landing', n: 90_000 })
  const activity = campaignActivity(rows, { since: day, now, subscriptions: [], signups: [] })
  for (const { total, rows: sent } of [activity.all, activity.facebook]) {
    assert.equal(total, 20_000, 'how many there are stays true')
    assert.deepEqual(sent.map(row => row.landing), Array.from({ length: 500 }, (_, i) => 20_000 - i))
  }
  assert.ok(JSON.stringify(activity).length < 400_000, `${JSON.stringify(activity).length} letters`)
})

test('ten campaigns, then all of them: the ten are the most opened, and every count stays as it was', async () => {
  const link = i => ({ source: i % 2 ? 'facebook' : 'linkedin', campaign: 'post-' + String(i).padStart(2, '0') })
  const made = many => {
    const rows = Array.from({ length: many }, (_, i) => [
      { ...link(i), day, step: 'landing', n: 1000 - i }, { ...link(i), day, step: 'signup', n: i + 1 },
    ]).flat()
    // (one without activity in the period is no campaign of it)
    rows.push({ source: 'facebook', campaign: 'post-before', day: '2026-01-02', step: 'landing', n: 900 })
    const summary = growthSummary(rows, { now, weeks: 26 })
    return { on: true, ...summary, subscriptions: [], campaignActivity: campaignActivity(rows, { since: summary.since, now, subscriptions: [], signups: [] }) }
  }
  const shown = () => Array.from(document.querySelectorAll('[data-campaign-results] summary'), row => row.textContent)
  const line = i => link(i).campaign + link(i).source + (i + 1)
  const lines = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => line(to - i))
  owner = 'operator'
  await click('Refresh')
  await reply(requests.length - 1, made(10))
  await select('Compare campaigns by', 'Signups')
  assert.deepEqual(shown(), lines(0, 9))
  assert.equal(button('Show all 10'), undefined, 'ten need no button')

  await click('Refresh')
  await reply(requests.length - 1, made(31))
  assert.deepEqual(shown(), lines(0, 9), 'the most opened, by the metric that was chosen')
  assert.match(text(), /Showing the 10 most opened campaigns of 31\./)
  assert.equal(button('Show all 31').getAttribute('aria-expanded'), 'false')
  await click('Show all 31')
  assert.deepEqual(shown(), lines(0, 30))
  assert.doesNotMatch(text(), /Showing the|post-before/)
  assert.equal(button('Show the 10 most opened').getAttribute('aria-expanded'), 'true')
  await click('Facebook')
  assert.deepEqual(shown(), lines(0, 30).filter(row => row.includes('facebook')))
  await click('Show the 10 most opened')
  assert.equal(shown().length, 10)
  assert.match(text(), /Showing the 10 most opened campaigns of 15\./)
  await click('All sources')

  // more than the server sends: 500 of them, the most opened, and how many there are
  const many = made(620)
  assert.deepEqual([many.campaignActivity.all.total, many.campaignActivity.all.rows.length], [620, 500])
  await click('Refresh')
  await reply(requests.length - 1, many)
  assert.match(text(), /Showing the 10 most opened campaigns of 620\./)
  await click('Show 500')
  assert.equal(shown().length, 500)
  assert.match(text(), /Showing the 500 most opened campaigns of 620\./)
  await click('Facebook')
  assert.equal(shown().length, 310)
  assert.doesNotMatch(text(), /Showing the/)
  await click('All sources')
  await click('Show the 10 most opened')

  // a server from before sends ten and says of how many
  const older = made(31)
  older.campaignActivity.all.rows.length = 10
  await click('Refresh')
  await reply(requests.length - 1, older)
  assert.match(text(), /Showing the 10 most opened campaigns of 31\./)
  assert.equal(button('Show all 10'), undefined)
})
