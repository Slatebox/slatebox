import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { standingLines, noticeAfter, noticeKeeper, savingWatch, heldNotice, firstHearing, SAVING_SAID_MS } from '../web/app/imports/api/common/workshop-notice.mjs'

const map = (cardLane, outcomes = {}) => ({
  lanes: [
    { id: 'welcome', label: 'Welcome!', station: { outcome: outcomes.welcome ?? 'Welcome!' } },
    { id: 'next', label: 'Next step', station: { outcome: outcomes.next ?? 'Next step' } },
  ],
  cards: [{ id: 'c', label: 'asdfasdfasdfasdfasdfaasdfasdfasdfasdfasdfasdfasdfasdfasdfasdfasdfasdf', laneId: cardLane }],
})

test('a move that only says where a card now is shows nothing: the board already shows it', () => {
  const before = standingLines(map('welcome'), [])
  const after = standingLines(map('next'), [])
  assert.equal(noticeAfter(before, after), null)
})

test('a move into a stop that says what happens there shows that, once, without the card\'s own text', () => {
  const outcomes = { next: 'The customer sent 50 rows. Three are missing an owner.' }
  const notice = noticeAfter(standingLines(map('welcome', outcomes), []), standingLines(map('next', outcomes), []))
  assert.deepEqual(notice, { place: 'Next step', text: 'The customer sent 50 rows. Three are missing an owner.' })
  // Nothing new: nothing to show.
  assert.equal(noticeAfter(standingLines(map('next', outcomes), []), standingLines(map('next', outcomes), [])), null)
})

test('a placement outcome that changes is shown; one that stays is not', () => {
  const board = { lanes: [{ id: 'a', label: 'A' }], cards: [] }
  const before = standingLines(board, [{ id: 's', label: 'Owner', text: 'Still in the interview notes.' }])
  const after = standingLines(board, [{ id: 's', label: 'Owner', text: 'Mara will test whether Jo can import a list.' }])
  assert.deepEqual(noticeAfter(before, after), { place: 'Owner', text: 'Mara will test whether Jo can import a list.' })
})

test('the canvas no longer echoes the last moved card in a line under the board; the words stay for screen readers', () => {
  const chrome = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopChrome.jsx', import.meta.url), 'utf8')
  // The regions a screen reader follows are kept, inside a visually hidden box.
  assert.match(chrome, /aria-label="Where things stand" aria-live="polite"/)
  assert.match(chrome, /aria-label="Placement outcomes" aria-live="polite"/)
  assert.match(chrome, /visuallyHidden/)
  // A long card name or reason never stretches a bar: words break and the notice holds two lines.
  assert.match(chrome, /WebkitLineClamp: 2/)
  // A refusal shows whole when tapped or focused: it can take focus, and focus lifts the clamp.
  assert.match(chrome, /'&:focus': \{ display: 'block', overflow: 'visible', WebkitLineClamp: 'none' \}/)
  assert.equal((chrome.match(/role="alert" tabIndex=\{0\}/g) || []).length, 2)
  // Placement outcomes, drawn nowhere on the board, are listed from a button at its corner.
  assert.match(chrome, /aria-expanded=\{listed\}/)
})

test('a notice goes when the card leaves the stop it names, even before its time is up', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const outcomes = { next: '47 records are ready' }
  const shown = []
  const keeper = noticeKeeper((notice) => shown.push(notice), 6000)
  const atWelcome = standingLines(map('welcome', outcomes), [])
  const atNext = standingLines(map('next', outcomes), [])
  keeper.change(atWelcome, atNext)
  assert.deepEqual(shown.at(-1), { place: 'Next step', text: '47 records are ready' })
  // Undone two seconds later: the card is back at Welcome!, which adds nothing, and the notice goes now.
  t.mock.timers.tick(2000)
  keeper.change(atNext, atWelcome)
  assert.equal(shown.at(-1), null)
  // Nothing comes back later either.
  const count = shown.length
  t.mock.timers.tick(10000)
  assert.equal(shown.length, count)
})

test('a notice left alone goes after its time; a newer one restarts the time; leaving the board stops it', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const board = { lanes: [{ id: 'a', label: 'A' }], cards: [] }
  const say = (text) => standingLines(board, [{ id: 's', label: 'Owner', text }])
  const shown = []
  const keeper = noticeKeeper((notice) => shown.push(notice), 6000)
  keeper.change(say('one'), say('two'))
  t.mock.timers.tick(5000)
  keeper.change(say('two'), say('three'))
  t.mock.timers.tick(5000)
  assert.deepEqual(shown.at(-1), { place: 'Owner', text: 'three' })
  t.mock.timers.tick(1000)
  assert.equal(shown.at(-1), null)
  keeper.change(say('three'), say('four'))
  keeper.stop()
  const count = shown.length
  t.mock.timers.tick(10000)
  assert.equal(shown.length, count)
})

// Owner's corner, 2026-12-24: "Saving…" only once a save takes a moment; the line before it stands through a quick one.
test('"Saving…" is said only after 0.4 s, and goes as soon as the save ends', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const said = []
  const watch = savingWatch((on) => said.push(on))
  assert.equal(SAVING_SAID_MS, 400)
  watch.saving(true)
  t.mock.timers.tick(399)
  assert.deepEqual(said, [], 'nothing before 0.4 s')
  t.mock.timers.tick(1)
  assert.deepEqual(said, [true])
  watch.saving(false)
  assert.deepEqual(said, [true, false])
  // a quick save says nothing at all
  said.length = 0
  watch.saving(true)
  t.mock.timers.tick(250)
  watch.saving(false)
  t.mock.timers.tick(1000)
  assert.deepEqual(said, [false])
  watch.saving(true)
  watch.stop()
  t.mock.timers.tick(1000)
  assert.deepEqual(said, [false])
})

test('during a quick save the line before it stands; after it, the board\'s own line', () => {
  const before = { text: 'Give Pros a limit of 2.', at: 1, rule: true }
  let kept = heldNotice(null, { saving: false, notice: before })
  assert.equal(kept, before)
  // the save clears the board's line at once: the strip still shows the one before
  kept = heldNotice(kept, { saving: true, notice: null })
  assert.equal(kept, before)
  kept = heldNotice(kept, { saving: false, notice: null })
  assert.equal(kept, null)
  const after = { text: 'Saved, with a warning: Pros is full.', at: 2 }
  assert.equal(heldNotice(kept, { saving: false, notice: after }), after)
})

test('each thing that happened is written into Ask Slatebox once: also after reopening the panel and reloading', () => {
  const rows = new Map()
  const storage = { getItem: (k) => (rows.has(k) ? rows.get(k) : null), setItem: (k, v) => rows.set(k, String(v)) }
  assert.equal(firstHearing(storage, 'slate-a', 111), true)
  assert.equal(firstHearing(storage, 'slate-a', 111), false, 'reopened: the same notice')
  assert.equal(firstHearing(storage, 'slate-b', 111), true, 'another slate')
  assert.equal(firstHearing(storage, 'slate-a', 222), true, 'a new thing')
  assert.equal(firstHearing(storage, 'slate-a', 0), false, 'nothing happened')
  const blocked = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('blocked') } }
  assert.equal(firstHearing(blocked, 'slate-a', 1), true)
  const talk = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopConversation.jsx', import.meta.url), 'utf8')
  assert.match(talk, /if \(!board\.notice \|\| !firstHearing\([^)]*sessionStorage, storageKey, board\.notice\.at\)\) return\s*append\(\{ role: 'assistant', content: board\.notice\.text \}\)/)
  assert.doesNotMatch(talk, /heard\.current === board\.notice\.at/)
})

test('a change that worked is in the ordinary text color; a refusal or warning has a sign as well as a color', () => {
  const chrome = readFileSync(new URL('../web/app/imports/ui/components/workshop/WorkshopChrome.jsx', import.meta.url), 'utf8')
  const status = chrome.split('export function WorkshopStatus')[1].split('export function WorkshopOutcomes')[0]
  assert.doesNotMatch(chrome, /warning\.dark|color="error" role="alert"/, 'no colored words (warning.dark is 3.75:1 on the strip)')
  assert.match(status, /notice\.rule\s*\? <Typography variant="body2" role="status">\{notice\.text\}<\/Typography>/)
  assert.match(status, /<WarningAmberOutlined color="warning" aria-hidden="true" sx=\{sign\} \/><Typography variant="body2" role="status">\{notice\.text\}/)
  assert.equal((status.match(/<ErrorOutlineIcon color="error" aria-hidden="true" sx=\{sign\} \/><Typography variant="body2" role="alert"/g) || []).length, 2)
  assert.match(chrome, /savingWatch\(setSlow\)/)
  assert.match(status, /last\.current = heldNotice\(last\.current, \{ saving, notice: board\.notice \}\)/)
})
