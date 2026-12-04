// Every sentence Slatebox Live shows or says (enterprise/common/live/words.mjs): US spelling, "agent"
// where it names us (never "AI", apart from the existing page name AI control), no all-caps
// placeholder tokens, and the self-hosted words and the UI words never name a plan or a price.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as words from '../enterprise/common/live/words.mjs'

const BRITISH = /\b(colour|behaviour|organis|summaris|recognis|prioritis|analys(e|ing)|favourite|centre|cancelled|labelled|licence|travelling|modelling|catalogue|dialogue|programme|whilst|amongst|enrol(?!l))\w*/i
const PRICE = /\$\d|\b(prices?|pay|paid|payments?|upgrade|plans?|subscriptions?)\b/i
const PLAN = /\b(Pro|Business)\b/
// a run of three or more capitals is a placeholder token (REPLACE BY ..., YOUR TOPIC HERE), not prose
const CAPS = /\b[A-Z]{3,}\b/

// every string a value holds, functions called with sample arguments
function strings(value, seen = new Set()) {
  if (typeof value === 'string') return [value]
  if (typeof value === 'function') {
    const out = []
    for (const args of [[3], [1], [0], ['Ana'], ['Deepgram', 'OpenAI'], [null, null], ['2:05']]) {
      try {
        const said = value(...args)
        if (typeof said === 'string') out.push(said)
      } catch { /* not that shape */ }
    }
    return out
  }
  if (value && typeof value === 'object' && !seen.has(value)) {
    seen.add(value)
    return Object.values(value).flatMap((v) => strings(v, seen))
  }
  return []
}

const all = () => [
  ...strings(words.LIVE_WORDS), ...strings(words.UI_WORDS), ...strings(words.NOTICE_PAGE_WORDS), ...strings(words.CLOSING_WORDS),
  ...strings(words.NOTICE_WORDS), ...strings(words.UPDATE_WORDS), ...strings(words.STEER_WORDS), ...strings(words.OPTOUT_WORDS), ...strings(words.SETTINGS_WORDS),
  ...strings(words.ZOOM_WORDS), ...words.ZOOM_WORDS.setupSteps({ origin: 'https://x.test' }), ...strings(words.TRACKED_UI_WORDS), ...strings(words.START_TILE_WORDS),
  words.roomNotice({ starter: 'Priya', noticeLink: 'https://x.test/live/notice', slateLink: 'https://x.test/canvas/a', optOutLink: 'https://x.test/live/optout/abcdefghjk' }),
  ...words.MESSAGE_CODES.flatMap((code) => [words.liveMessage(code, { cloud: true }), words.liveMessage(code, { cloud: false })]),
  ...['ended', 'budget', 'plan', 'blocked', 'idle'].flatMap((reason) => [words.closingMessage(reason, { cloud: true }), words.closingMessage(reason, { cloud: false })]),
]

test('every exported set of words is checked (a new export joins this test)', () => {
  const sets = Object.entries(words).filter(([, v]) => v && typeof v === 'object' && !Array.isArray(v)).map(([k]) => k).sort()
  assert.deepEqual(sets, ['CLOSING_WORDS', 'LIVE_WORDS', 'NOTICE_PAGE_WORDS', 'NOTICE_WORDS', 'OPTOUT_WORDS', 'SETTINGS_WORDS', 'START_TILE_WORDS', 'STEER_WORDS', 'TRACKED_UI_WORDS', 'UI_WORDS', 'UPDATE_WORDS', 'ZOOM_WORDS'])
  assert.ok(all().length > 150)
})

test('US spelling, "agent" not "AI", and no all-caps placeholder tokens', () => {
  for (const text of all()) {
    assert.equal(typeof text, 'string')
    assert.doesNotMatch(text, BRITISH, text)
    assert.doesNotMatch(text.replaceAll('AI control', ''), /\bAI\b/, text)
    assert.doesNotMatch(text, CAPS, text)
    assert.doesNotMatch(text, /\bartificial intelligence\b/i, text)
    assert.ok(text.trim() === text && text.length > 0, `trimmed and not empty: ${JSON.stringify(text)}`)
  }
})

test('the browser\'s words, the settings pages\', the notice page and the Zoom pieces\' never name a plan or a price (both editions show them)', () => {
  const none = (text, why) => { assert.doesNotMatch(text, PRICE, why); assert.doesNotMatch(text, PLAN, why) }
  for (const text of [...strings(words.UI_WORDS), ...strings(words.NOTICE_PAGE_WORDS), ...strings(words.SETTINGS_WORDS), ...strings(words.ZOOM_WORDS), ...words.ZOOM_WORDS.setupSteps({ origin: 'https://x.test' }), ...strings(words.TRACKED_UI_WORDS), ...strings(words.START_TILE_WORDS)]) none(text, text)
  for (const text of strings(words.LIVE_WORDS.selfHost)) none(text, text)
  for (const code of words.MESSAGE_CODES) none(words.liveMessage(code, { cloud: false }) || '', code)
})

test('the words the owner fixed are said exactly', () => {
  assert.equal(words.UI_WORDS.sourceTab, 'A call in another tab')
  assert.equal(words.UI_WORDS.sourceMic, 'My microphone')
  assert.equal(words.UI_WORDS.zoomPanel, 'Open Slatebox in Zoom\'s Apps panel')
  assert.equal(words.UI_WORDS.zoomWaiting, 'Listening inside Zoom is waiting on Zoom\'s review. Use a call tab or your microphone for now.')
  assert.equal(words.UI_WORDS.catchUpPrompt, 'Save what was said while paused')
  assert.equal(words.UI_WORDS.huddleListen, 'Listen to this huddle')
  assert.equal(words.LIVE_WORDS.cloud.tellTheRoom, 'Tell the room')
  assert.equal(words.LIVE_WORDS.cloud.listen, 'Listen to a call')
  assert.match(words.UI_WORDS.macZoom, /Join from the browser or use your microphone\.$/)
})
