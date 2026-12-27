// Join by phone on the presenter's screen: the room chrome's rules (web/app/imports/ui/components/rooms/room-chrome.mjs)
// and how the Present menu loads it (CanvasToolbar.jsx: only while the switch is on, as a lazy chunk, so no page's
// first load carries it).
// Run: node --test scripts/rooms-presenter.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askForStep, badgeText, floatsFor, liveCount, opensOnArrival, questionQueue, personLabel } from '../web/app/imports/ui/components/rooms/room-chrome.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('badge: the code and how many are in', () => {
  assert.equal(badgeText('K7Q-4MZ', 0), 'K7Q-4MZ · 0 people')
  assert.equal(badgeText('K7Q-4MZ', 1), 'K7Q-4MZ · 1 person')
  assert.equal(badgeText(null, 12), '… · 12 people')
})

test('arriving at a step that asks the room opens it once; a revealed or open one is not asked again', () => {
  const asks = [{ askId: 'ask-one-aaaa', stepIndex: 2 }]
  assert.equal(askForStep(asks, 2).askId, 'ask-one-aaaa')
  assert.equal(askForStep(asks, 1), null)
  assert.equal(askForStep(asks, -1), null)
  const ask = asks[0]
  assert.equal(opensOnArrival({ status: 'open', activity: null }, ask), true)
  assert.equal(opensOnArrival({ status: 'open', activity: { id: 'other' } }, ask), true)
  assert.equal(opensOnArrival({ status: 'open', activity: { id: 'ask-one-aaaa', status: 'revealed' } }, ask), false)
  assert.equal(opensOnArrival({ status: 'ended', activity: null }, ask), false)
  assert.equal(opensOnArrival(null, ask), false)
})

test('reactions float one symbol per count, capped; the panel shows how many answered, never what', () => {
  const floats = floatsFor({ like: 2, clap: 1 })
  assert.equal(floats.length, 3)
  assert.ok(floats.every((f) => f.symbol && f.label))
  assert.equal(floatsFor({ like: 500 }).length, 24)
  assert.deepEqual(floatsFor({}), [])
  const count = liveCount({ activity: { status: 'open' } }, { counts: { responders: 7, c0: 5, c1: 2 } })
  assert.equal(count.text, '7 answers · answering')
  assert.ok(!JSON.stringify(count).includes('5'), 'no option counts')
  assert.equal(liveCount({ activity: null }, null), null)
})

test('the question queue: waiting ones first, then the most upvoted; hidden ones are not listed', () => {
  const queue = questionQueue([
    { _id: 'a', status: 'shown', votes: 1, at: 1 },
    { _id: 'b', status: 'pending', votes: 0, at: 2 },
    { _id: 'c', status: 'shown', votes: 5, at: 3 },
    { _id: 'd', status: 'hidden', votes: 9, at: 4 },
    { _id: 'e', status: 'answered', votes: 9, at: 5 },
  ])
  assert.deepEqual(queue.map((q) => q._id), ['b', 'c', 'a', 'e'])
  assert.equal(personLabel({ nickname: 'Blue Otter' }, 0), 'Blue Otter')
  assert.equal(personLabel({ nickname: null }, 2), 'Person 3')
})

test('the Present menu: Let people join and Ask the room only while the switch is on, the chrome a lazy chunk', () => {
  const toolbar = read('imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /const RoomChrome = lazy\(\(\) => import\('\.\/rooms\/RoomChrome'\)\)/)
  assert.doesNotMatch(toolbar, /^import RoomChrome|^import \{[^}]*\} from '\.\/rooms\/RoomChrome'/m, 'never a static import')
  assert.match(toolbar, /const rooms = Boolean\([^)]*roomsHere\(\)\)/)
  assert.match(toolbar, /rooms && \{ key: 'join', label: 'Let people join'/)
  assert.match(toolbar, /rooms && \{ key: 'ask-room', label: 'Ask the room'/)
  // The chrome is presenter chrome only: it never saves a note itself; the server's rooms.* actions draw.
  const chrome = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.doesNotMatch(chrome, /slates\.applyOperations|saveCore|slateEngine\.call/)
  assert.match(chrome, /'rooms\.showJoinCard'/)
  assert.match(chrome, /'rooms\.reveal'/)
})

// 2026-12-06 (audit: Live notes and the room badge overlap): off a presentation the badge rests above the corner dock
// (Undo/Redo, who is here, the Listening bar, Action items, the recipe row: --sb-corner-reserve); presenting, above the
// presenter's bar (2026-12-27: over it, it hid the title, and Play and Next in a narrow window), and the voice chip above it.
test('the room badge rests above the corner dock, and clear of the bar while presenting', async () => {
  const { badgeBottom, badgeAway, badgeRise, ROOM_BADGE_RISE_VAR } = await import('../web/app/imports/ui/components/rooms/room-chrome.mjs')
  assert.equal(badgeBottom(false), 'calc(var(--sb-canvas-bottom, 0px) + var(--sb-corner-reserve, 67px) + 8px)')
  assert.equal(badgeBottom(true), '16px')
  assert.equal(badgeBottom(true, 68), '76px', 'above the bar, in a narrow window too')
  assert.deepEqual([[true, true, true], [true, false, true], [false, true, true], [true, true, false]].map((of) => badgeAway(...of)), [true, false, false, false], 'out of the way of More in a narrow window only')
  assert.equal(badgeRise(true, 44, 68), 128)
  assert.equal(badgeRise(true, 44), 68)
  assert.equal(badgeRise(false, 44), 0, 'off a presentation the badge is not in the voice chip\'s place')
  assert.equal(badgeRise(true, 0), 0)
  const { readFileSync } = await import('node:fs')
  const chrome = readFileSync(new URL('../web/app/imports/ui/components/rooms/RoomChrome.jsx', import.meta.url), 'utf8')
  assert.equal((chrome.match(/bottom: badgeBottom\(presenting, bar\.height\)/g) || []).length, 2, 'the badge stack and its error both')
  assert.doesNotMatch(chrome, /position: .fixed., left: 16, bottom: 16/)
  const voice = readFileSync(new URL('../web/app/imports/ui/voice/VoiceControl.jsx', import.meta.url), 'utf8')
  assert.ok(voice.includes(`bottom: 'max(16px, var(${ROOM_BADGE_RISE_VAR}, 0px))'`))
})
