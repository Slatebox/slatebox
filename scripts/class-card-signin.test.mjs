// A sign-in card replaces whoever is signed in on a shared device. Before it does, the page can show whose card it is
// (classes.lookupCard → service cardName): the first name only, no session opened, nothing claimed, and a bad card
// refused exactly as signing in would. ClassJoin asks first when someone is already signed in — and never signs anyone
// out for a card that turns out not to work, nor for their own card (crash-reviewer FIX FIRST, 2026-12-24).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { feedWorld } from './fixtures/roster/school.mjs'
import { isStudentAccount } from '../web/app/imports/api/common/classroom.mjs'

const as = (userId) => ({ kind: 'person', userId })
const parse = (link) => { const [, cardId, secret] = /\/c\/card\/([^#]+)#s=(.+)$/.exec(link); return { cardId, secret } }

async function cardWorld() {
  const w = await feedWorld()
  const row = await w.stores.classes.findOne({ externalId: 'k-bio-3' }) // an under-13 class: it signs in by card
  const teacher = row.teacherUserId
  const cards = (await w.service.cards(as(teacher), row._id)).cards
  assert.ok(cards.length >= 2, 'the class has printed cards')
  return { w, cards }
}

test('cardName gives the student first name on a valid card, and nothing else happens', async () => {
  const { w, cards } = await cardWorld()
  const card = cards[0]
  const ident = await w.stores.identities.findOne({ externalId: card.studentId })
  const claimedBefore = ident.claimedAt ?? null
  const out = await w.service.cardName(parse(card.link))
  assert.equal(out.name, ident.first, 'the first name on the card')
  assert.ok(typeof out.name === 'string' && out.name.length > 0)
  // a preview opens no session and claims nothing: the card is still exactly as it was
  const after = await w.stores.identities.findOne({ externalId: card.studentId })
  assert.equal(after.claimedAt ?? null, claimedBefore, 'cardName never claims the card')
  // and a real sign-in still works afterwards
  assert.ok((await w.service.signInWithCard(parse(card.link))).userId, 'the card still signs in')
})

test('a wrong secret is refused just like signing in — no name leaks from a guess', async () => {
  const { w, cards } = await cardWorld()
  const mine = parse(cards[0].link)
  const other = parse(cards[1].link)
  await assert.rejects(w.service.cardName({ cardId: mine.cardId, secret: other.secret }), (e) => e.code === 'not_found')
  await assert.rejects(w.service.signInWithCard({ cardId: mine.cardId, secret: other.secret }), (e) => e.code === 'not_found')
})

test('cardName tells the caller when the card is their own account, without ever creating one', async () => {
  const { w, cards } = await cardWorld()
  const card = parse(cards[0].link)
  const users0 = await w.stores.users.countDocuments({})
  // before the card is used its account does not exist: mine is false, and the lookup creates nothing
  assert.equal((await w.service.cardName({ ...card, caller: 'nobody' })).mine, false, 'no account yet: not mine')
  assert.equal(await w.stores.users.countDocuments({}), users0, 'cardName never creates an account')
  // once the card has signed in its account exists; now the owner is known
  const { userId } = await w.service.signInWithCard(card)
  assert.equal((await w.service.cardName({ ...card, caller: userId })).mine, true, 'the card is this caller\'s own account')
  assert.equal((await w.service.cardName({ ...card, caller: 'someone-else' })).mine, false, 'a different caller is not the owner')
  assert.equal((await w.service.cardName(card)).mine, false, 'no caller: not mine')
})

test('the card name lookup goes direct, never through the class-code limiter', () => {
  // A card's 192-bit secret is not guessed, so class-login.mjs signs a card in without the limiter; the name lookup does
  // the same. Through joinLimiter.typed, a school address that had used up its wrong class-code tries would be refused
  // BEFORE the lookup ran — locking its own signed-in students out of the card question (crash-reviewer FIX FIRST).
  const src = readFileSync(new URL('../web/app/server/roster/meteor.js', import.meta.url), 'utf8')
  const i = src.indexOf("'classes.lookupCard'")
  const body = src.slice(i, src.indexOf('\n  },', i)) // the whole method, to its closing brace
  const code = body.split('\n').filter((line) => !line.trim().startsWith('//')).join('\n') // code only, not the comment
  assert.match(code, /return rosters\.cardName\(\{ cardId, secret, caller: this\.userId \|\| null \}\)\.catch/, 'cardName is called directly, with the caller')
  assert.doesNotMatch(code, /joinLimiter/, 'the card lookup is not behind the class-code limiter')
})

test('a card cardName refuses is a card signInWithCard refuses — no name leaks, so ClassJoin never signs anyone out for it', async () => {
  // roster-reviewer FIX FIRST: cardName must validate no less than signInWithCard, or the page shows "Sign in as
  // <name>?", one press signs out whoever is there, and only THEN is the card refused (and a disconnected school's
  // card leaks the student's name). Each row below: both calls must refuse, with the same code.
  const codeOf = async (p) => { try { await p; return null } catch (e) { return e.code } }
  // 1. the school's connection is disconnected
  {
    const { w, cards } = await cardWorld()
    const card = parse(cards[0].link)
    await w.service.signInWithCard(card)
    const ident = await w.stores.identities.findOne({ _id: card.cardId })
    await w.stores.connections.updateOne({ _id: ident.connectionId }, { $set: { status: 'disconnected' } })
    const signIn = await codeOf(w.service.signInWithCard(card))
    assert.ok(signIn, 'disconnected: signInWithCard refuses')
    assert.equal(await codeOf(w.service.cardName(card)), signIn, 'disconnected: cardName gives the same refusal, no name')
  }
  // 2. the account is no longer a student account the roster made (the person made it their own)
  {
    const { w, cards } = await cardWorld()
    const card = parse(cards[0].link)
    const { userId } = await w.service.signInWithCard(card)
    await w.stores.users.updateOne({ _id: userId }, { $set: { createdByRoster: false } })
    const signIn = await codeOf(w.service.signInWithCard(card))
    assert.ok(signIn, 'own account: signInWithCard refuses')
    assert.equal(await codeOf(w.service.cardName(card)), signIn, 'own account: cardName gives the same refusal, no name')
  }
  // 3. the account is gone
  {
    const { w, cards } = await cardWorld()
    const card = parse(cards[0].link)
    const { userId } = await w.service.signInWithCard(card)
    await w.stores.users.deleteOne({ _id: userId })
    const signIn = await codeOf(w.service.signInWithCard(card))
    assert.ok(signIn, 'account gone: signInWithCard refuses')
    assert.equal(await codeOf(w.service.cardName(card)), signIn, 'account gone: cardName gives the same refusal, no name')
  }
})

test('ClassJoin asks first, signs nobody out for a bad card, and goes straight on for the student\'s own card', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8')
  // waits for a silently resuming login to settle before deciding
  assert.match(src, /Tracker\.autorun[\s\S]*?Meteor\.loggingIn\(\)/, 'it waits out a resuming login')
  // the decision to sign out is made on an id (what signInAs acts on), never on the account, which may not have loaded
  assert.match(src, /if \(!Meteor\.userId\(\)\) \{ setChecking\(false\); cardSignIn\(\); return \}/, 'no id signed in: one step')
  assert.match(src, /classes\.lookupCard/, 'it looks up the card student for the confirm')
  // the student's own card again: straight on, no sign-out, no question
  assert.match(src, /if \(out\?\.mine\) \{ navigate\('\/classes', \{ replace: true \}\); return \}/, 'own card goes straight on')
  // a card that fails the lookup only shows a message — it never offers a switch, which would sign the person out first
  assert.match(src, /\.catch\(\(error\) => \{\s*\n\s*setChecking\(false\)[\s\S]*?setProblem\(/, 'a failed lookup sets a problem, stays signed in')
  assert.ok(src.indexOf('setConfirm({ you') > src.indexOf('if (out?.mine)'), 'the confirm is only reached when the lookup succeeded')
  assert.match(src, /Sign in as \{confirm\.student\} instead\?/)
  // which button leads is decided by the signed-in account's own mark, not its name
  assert.match(src, /youStudent: isStudentAccount\(current\)/, 'the mark, not the name, decides')
  // the two buttons are ordered, filled and focused by that mark (see the per-case tests below)
  assert.match(src, /return confirm\.youStudent \? \[switchBtn, stayBtn\] : \[stayBtn, switchBtn\]/, 'student: switch leads; otherwise: stay leads')
  assert.match(src, /variant=\{confirm\.youStudent \? 'contained' : 'outlined'\} autoFocus=\{confirm\.youStudent\}/, 'switch is filled+focused only for a student account')
  assert.match(src, /variant=\{confirm\.youStudent \? 'outlined' : 'contained'\}[\s\S]*?data-class-card-stay/, 'stay is filled only when it leads')
  // both buttons full width and 44px high, so they read at 390
  assert.ok((src.match(/fullWidth sx=\{\{ minHeight: 44 \}\}/g) || []).length === 2, 'both buttons are full width and 44px')
  // a status line while the login settles and the card is looked up
  assert.match(src, /\(busy \|\| checking\)[\s\S]*?Signing you in…/, 'it says it is signing you in while it waits')
})

test('case 1 — a school-made student account is signed in: switching leads and is focused', () => {
  // the mark: class cards sign students in, so the signed-in account carries classroom.student
  assert.equal(isStudentAccount({ classroom: { student: true } }), true, 'a student account is marked')
  // the component maps that mark to: switch first, filled, focused (the next child\'s turn)
  const src = readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8')
  assert.match(src, /return confirm\.youStudent \? \[switchBtn, stayBtn\]/, 'switch leads for a student')
  assert.match(src, /autoFocus=\{confirm\.youStudent\}/, 'and it is focused for a student')
})

test('case 2 — any other account is signed in: staying leads and nothing is focused', () => {
  // email / Google / a guest with slates: never marked a student account
  for (const other of [{ isAnonymous: true }, { emails: [{ address: 'a@b.com' }] }, { username: 'ada' }, {}, null]) {
    assert.equal(isStudentAccount(other), false, JSON.stringify(other))
  }
  const src = readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8')
  // the safe choice leads (filled), and autoFocus is false (confirm.youStudent is false), so a held Enter/Space
  // carried over from the page before cannot switch the account
  assert.match(src, /: \[stayBtn, switchBtn\]/, 'stay leads for any other account')
  // the only autoFocus in the file is the conditional one on the switch button; nothing is ever force-focused
  assert.equal((src.match(/autoFocus/g) || []).length, 1, 'exactly one autoFocus, and it is the conditional one')
  assert.match(src, /autoFocus=\{confirm\.youStudent\}/, 'focus follows the mark, so for any other account it is off')
})

test('the question names the person who is signed in, never a made-up username', async () => {
  const { signedInName } = await import('../web/app/imports/ui/classes/signed-in-name.mjs')
  const student = { username: 'class-jw3dthzwhsqx', classroom: { student: true }, profile: { firstName: 'Ava', lastName: 'M' } }
  assert.equal(signedInName(student), 'Ava')
  assert.equal(signedInName({ ...student, profile: {} }), 'your account')
  assert.equal(signedInName({ profile: { firstName: 'Lena', lastName: 'Park' }, emails: [{ address: 'lena@example.com' }] }), 'Lena Park')
  assert.equal(signedInName({ emails: [{ address: 'lena@example.com' }] }), 'lena@example.com')
  assert.equal(signedInName(null), 'your account')
  assert.equal(signedInName({ username: 'class-jw3dthzwhsqx' }), 'your account') // a roster's teacher with neither name nor address
  assert.equal(signedInName({ username: 'ada' }), 'ada')
  assert.match(readFileSync(new URL('../web/app/imports/ui/pages/ClassJoin.jsx', import.meta.url), 'utf8'), /const you = signedInName\(current\)/)
})
