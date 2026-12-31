// Campaigns with more than ten links, laid out by a real browser on a phone (390) and a wide window (1440): the ten, then all.
import './pay-sheet-render-hooks.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { browserSkip } from './lib/test-skips.mjs'
import campaignActivity from '../web/app/server/growth/campaigns.mjs'
const { React, load, laidOut, chromium } = await import('./lib/render-in-chromium.mjs')
const { default: CampaignResults } = await load('imports/ui/pages/admin/CampaignResults.jsx')

const day = '2027-01-30', now = Date.parse(day + 'T20:00:00Z'), long = 'jan-the-weekly-planning-board-with-a-nam' // (40 letters, all that is kept of a tag)
const rows = Array.from({ length: 31 }, (_, i) => ['landing', 'signup'].map((step) => ({ day, step, source: i % 3 ? 'facebook' : 'linkedin', campaign: i === 4 ? long : 'jan-post-' + i, n: step === 'signup' ? i % 7 : 1200 - i }))).flat()
const activity = campaignActivity(rows, { since: '2027-01-01', now, subscriptions: [], signups: [] })
/** The card as it is, or once its button was pressed. */
const Card = ({ press }) => {
  React.useEffect(() => { if (press) [...document.querySelectorAll('button')].find((one) => one.textContent === 'Show all 31').click() }, [press])
  return React.createElement('div', { style: { padding: 16 } }, React.createElement(CampaignResults, { activity }))
}
const measure = () => {
  const box = (one) => one.getBoundingClientRect(), all = [...document.querySelectorAll('[data-campaign-results] summary')], last = [...document.querySelectorAll('[data-campaign-results] button')].at(-1)
  return {
    rows: all.length, words: last.textContent, open: last.getAttribute('aria-expanded'), below: box(last).top >= box(all.at(-1)).bottom,
    wide: [document.documentElement, ...document.querySelectorAll('[data-campaign-results], [data-campaign-results] *')].filter((one) => box(one).right > innerWidth + 0.5 || (one.clientWidth > 0 && one.matches('div,summary,details') && one.scrollWidth > one.clientWidth + 1)).map((one) => one.tagName + ' ' + one.textContent.slice(0, 40)),
    over: all.some((one, i) => i > 0 && box(one).top < box(all[i - 1]).bottom - 0.5),
  }
}

test('eleven and more: ten and a button under them, then every one, on a phone and in a wide window', { skip: browserSkip(!chromium && 'playwright is not installed'), timeout: 90000 }, async () => {
  const shots = process.env.SHOTS
  for (const [press, wanted] of [[false, { rows: 10, words: 'Show all 31', open: 'false' }], [true, { rows: 31, words: 'Show the 10 most opened', open: 'true' }]]) {
    if (shots) process.env.SHOTS = shots + (press ? '-all' : '-ten')
    const seen = await laidOut(React.createElement(Card, { press }), [390, 1440], measure)
    for (const width of [390, 1440]) assert.deepEqual(seen[width], { ...wanted, below: true, wide: [], over: false }, `${width}, ${press ? 'all' : 'ten'}`)
  }
})
