// Join by phone, the join card (rooms.showJoinCard, rooms.rotateCode; server/rooms/join-card.mjs): the QR, read back
// by an independent reader (scripts/qr-read.mjs), holds the /j link with its #k; the typed code is always on the
// card beside it; a new code draws the card again with the new code, in place, and the old picture goes.
// Run: node --test scripts/rooms-join-card.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { SHARE, roomsWorld } from './rooms-test-world.mjs'
import { readQr } from './qr-read.mjs'
import { qrPng, shortLinkOf } from '../web/app/server/rooms/join-card.mjs'
import { joinCardPlan, joinCardPrefix } from '../web/app/imports/api/common/rooms/layout.mjs'

const fileOf = (w, url) => w.files.get(url.replace(/^\/files\//, ''))
const cardNotes = (w, roomId) => w.current().nodes.filter((n) => n.options.id.startsWith(joinCardPrefix(roomId)))

test('the QR picture reads back as the /j link with #k (any host, http or https)', async () => {
  for (const link of ['https://app.slatebox.com/j/K7Q4MZ#k=abcdefghijklmnopqrstuv', 'https://acme-industries.slatebox.team/j/ZZZ222#k=AAAAAAAAAAAAAAAAAAAAAA', 'http://localhost:3000/j/ABCDEF#k=0123456789abcdefghij-_']) {
    const png = await qrPng(link)
    assert.equal(await readQr(png.bytes), link)
    assert.equal(png.width, png.height)
  }
  assert.equal(shortLinkOf('https://a.example/j/ABCDEF#k=x'), 'https://a.example/j/ABCDEF')
  await assert.rejects(qrPng('javascript:alert(1)'), TypeError)
})

test('the card is never drawn without the typed code beside the QR', () => {
  const qr = { url: '/files/x.png', width: 296, height: 296 }
  assert.throws(() => joinCardPlan({ roomId: 'r1', code: '', shortLink: 'https://a/j/X', qr }), /typed code/)
  assert.throws(() => joinCardPlan({ roomId: 'r1', code: 'K7Q-4MZ', shortLink: 'https://a/j/X', qr: null }), /QR/)
  const plan = joinCardPlan({ roomId: 'r1', code: 'K7Q-4MZ', shortLink: 'https://a.example/j/K7Q4MZ', qr, at: { x: 0, y: 0 } })
  const photo = plan.operations.find((op) => op.photo)
  const code = plan.operations.find((op) => op.text === 'K7Q-4MZ')
  assert.ok(photo && code)
  // Beside: the code starts to the right of the QR, its rows overlapping the QR's.
  assert.ok(code.x >= photo.x + 296 && code.y < photo.y + 320 && code.y + code.height > photo.y)
  assert.match(photo.photo.alt, /K7Q-4MZ/)
  assert.ok(plan.operations.some((op) => /a\.example\/j\/K7Q4MZ/.test(op.text || '')))
  assert.ok(!JSON.stringify(plan).includes('#k='), 'the short link on the card has no secret')
})

test('showJoinCard: notes on the first step, the QR decodes to the room\'s link, the typed code beside it', async () => {
  const w = roomsWorld()
  const opened = await w.run('rooms.open', { shareId: SHARE })
  const roomId = opened.room.roomId
  const before = w.saves.length
  const drawn = await w.run('rooms.showJoinCard', { roomId, code: opened.code, link: opened.link })
  assert.equal(w.saves.length - before, 1)
  assert.equal(drawn.stepIndex, 0)
  const notes = cardNotes(w, roomId)
  assert.equal(notes.length, 5)
  const qrNote = notes.find((n) => n.options.photo)
  assert.equal(await readQr(fileOf(w, qrNote.options.photo.url).bytes), opened.link)
  assert.ok(notes.some((n) => n.options.text === opened.code), 'the typed code is on the card')
  assert.ok(notes.every((n) => w.deck.viewpoints[0].nodeIds.includes(n.options.id)), 'the first step frames the card')
  // Only the current code and link draw it.
  await assert.rejects(w.run('rooms.showJoinCard', { roomId, code: 'ZZZ-ZZZ', link: opened.link }), { status: 409, code: 'stale_code' })
  await assert.rejects(w.run('rooms.showJoinCard', { roomId, code: opened.code, link: opened.link.replace(/#k=.*/, '#k=AAAAAAAAAAAAAAAAAAAAAA') }), { status: 409, code: 'stale_code' })
  // A reader of the slate who did not open the room gets nothing.
  await assert.rejects(w.run('rooms.showJoinCard', { roomId, code: opened.code, link: opened.link }, w.person('reader')), { status: 404 })
})

test('rotation replaces the card\'s code: drawn again in place with the new code and QR, the old picture removed', async () => {
  const w = roomsWorld()
  const opened = await w.run('rooms.open', { shareId: SHARE })
  const roomId = opened.room.roomId
  await w.run('rooms.showJoinCard', { roomId, code: opened.code, link: opened.link, stepIndex: 1 })
  const first = cardNotes(w, roomId)
  const oldPicture = first.find((n) => n.options.photo).options.photo.url
  const rotated = await w.run('rooms.rotateCode', { roomId })
  assert.notEqual(rotated.code, opened.code)
  assert.equal(rotated.card.stepIndex, 1)
  const notes = cardNotes(w, roomId)
  assert.equal(notes.length, first.length, 'the card is replaced, not added to')
  assert.ok(notes.some((n) => n.options.text === rotated.code))
  assert.ok(!notes.some((n) => n.options.text === opened.code), 'the old code is gone from the slate')
  const qrNote = notes.find((n) => n.options.photo)
  assert.equal(await readQr(fileOf(w, qrNote.options.photo.url).bytes), rotated.link)
  assert.ok(w.removedFiles.includes(oldPicture.replace(/^\/files\//, '')), 'the old QR picture is removed')
  // The same place as before.
  const at = (list) => list.find((n) => n.options.id.endsWith('-card')).options
  assert.deepEqual([at(notes).xPos, at(notes).yPos], [at(first).xPos, at(first).yPos])
  // Old code refused for drawing; joining with it refused too.
  await assert.rejects(w.run('rooms.showJoinCard', { roomId, code: opened.code, link: opened.link }), { code: 'stale_code' })
  await assert.rejects(w.rooms.join({ code: opened.code, bucket: 'x' }), { code: 'room_not_found' })
  // A room with no card on its slate rotates with nothing drawn.
  const other = roomsWorld()
  const plain = await other.run('rooms.open', { shareId: SHARE })
  const saves = other.saves.length
  assert.equal((await other.run('rooms.rotateCode', { roomId: plain.room.roomId })).card, null)
  assert.equal(other.saves.length, saves)
})
