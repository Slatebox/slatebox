// What an import or a move to Slatebox Cloud says when it left something out (2026-12-27: a team export came in with nearly
// every slate left out; the import page said "Slates: hash_mismatch", the move said "a few items" or "Everything arrived"):
// which slate, item or presentation, why in plain words, where it still is and what to do. Never a code, never a success.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { browserSkip } from './lib/test-skips.mjs'
import { missing, phonePage } from './lib/phone-page.mjs'
import { catalogList, catalogPreset } from 'slateboxjs/catalog'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import { proposeBoardChange } from '../web/app/imports/api/common/board-chat.mjs'
import { SPEC_KINDS, specBoard } from '../web/app/imports/api/common/component-add.mjs'
import { EXERCISE_TEMPLATE_IDS, buildExerciseBoard } from '../web/app/imports/api/common/learn/exercises.mjs'
import { proposeDirectMapEdit } from '../web/app/imports/api/common/map-direct-edits.mjs'
import { RULES_BACK_ON, STAYS_BEHIND } from '../web/app/imports/api/common/team-move-words.mjs'
import { switchRulesOff } from '../web/app/server/team-export/format.mjs'
import { LEFT_OUT } from '../web/app/imports/api/common/left-out.mjs'
import { importLeftOut, leftOutLine, toFinish, unfinished } from '../web/app/imports/api/common/import-left-out.mjs'
import { leftNotice, pickWords } from '../web/app/imports/api/common/slates-again.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const SKIPPED = ['was skipped', 'were skipped']
const CODE = /[a-z]+_[a-z_]+/

const ROWS = [
  { section: 'slates', id: 's1', name: 'Roadmap 2027', reason: 'hash_mismatch' },
  { section: 'slates', id: 's2', name: '', reason: 'left_out_by_export:too_large' },
  { section: 'presentations', id: 'p1', name: 'Quarterly review', reason: 'slate_missing' },
  { section: 'versions', id: 'v1', reason: 'slate_missing' },
  { section: 'versions', id: 'v2', reason: 'slate_missing' },
  { section: 'comments', id: 'c1', reason: 'slate_missing' },
  { section: 'events', id: 'e1', reason: 'not_kept' },
]
const SECTIONS = { team: { created: 1, skipped: 0 }, slates: { created: 2, skipped: 2 }, presentations: { created: 1, skipped: 1 }, versions: { created: 3, skipped: 2 }, comments: { created: 0, skipped: 1 }, events: { created: 0, skipped: 9 }, tokens: { created: 0, skipped: 1 } }

test('each thing left out has its name and a plain reason; what never moves by design is no loss', () => {
  const left = importLeftOut({ sections: SECTIONS, skipped: ROWS })
  assert.equal(leftOutLine(left, SKIPPED), '2 slates and 1 presentation were skipped.')
  assert.deepEqual(left.named.map(({ name, why }) => [name, why]), [
    ['Roadmap 2027', "It didn't arrive whole, so it wasn't imported."],
    ['Untitled slate', "It is too large, so it wasn't imported."],
    ['Quarterly review', "Its slate wasn't imported, so it wasn't either."],
  ])
  assert.deepEqual([left.also, left.more, left.still, left.again], ['2 saved versions and 1 comment', 0, 'all', true])
  assert.equal(importLeftOut({ sections: { slates: { created: 2, skipped: 0 }, events: { created: 0, skipped: 9 }, tokens: { created: 0, skipped: 1 }, sharedLinks: { created: 0, skipped: 2 } }, skipped: [{ section: 'events', id: 'e', reason: 'x' }, { section: 'sharedLinks', id: 's', reason: 'left_out_by_export:stays_here' }] }), null)
  assert.equal(importLeftOut(undefined), null)
})

test('a report from before names were kept, one with more than it lists, a move whose counts differ, and one of each', () => {
  const old = importLeftOut({ sections: { slates: { created: 0, skipped: 5 } }, skipped: [{ section: 'slates', id: 's1', reason: 'hash_mismatch' }] })
  assert.deepEqual([old.words, old.named[0].name, old.more], ['5 slates', 'One slate (the report has no name for it)', 4])
  assert.equal(importLeftOut({ sections: { slates: { sent: 4, arrived: 1, skipped: 1 } }, skipped: [ROWS[0]] }).words, '3 slates', 'neither arrived nor skipped is missing too')
  assert.equal(leftOutLine(importLeftOut({ skipped: [ROWS[0]] }), SKIPPED), '1 slate was skipped.')
  assert.equal(leftOutLine(importLeftOut({ skipped: [ROWS[5]] }), SKIPPED), '1 comment was skipped.')
  assert.equal(importLeftOut({ ai: { skipped: [{ name: 'own', reason: 'not_public' }] } }).words, '1 agent connection')
  // a picture that was gone there already: nothing is still there, and another try brings nothing
  const gone = importLeftOut({ skipped: [{ section: 'files', id: 'https://files.example.test/2026/11/plan.png', reason: 'left_out_by_export:missing' }] })
  assert.deepEqual([gone.named[0].name, gone.still, gone.again], ['plan.png', 'none', false])
  // pictures that could not be kept: no success either
  assert.equal(leftOutLine(importLeftOut({ warnings: [LEFT_OUT] }), SKIPPED), LEFT_OUT)
  assert.ok(!importLeftOut({ skipped: [ROWS[0]], warnings: [LEFT_OUT] }).warnings.join().includes('Everything else is here'))
})

test('every reason the import and the export give has words of its own or the plain sentence, never its code', () => {
  const source = read('web/app/server/team-export/import-core.mjs') + read('web/app/server/team-export/export-core.mjs')
  const codes = new Set([...source.matchAll(/(?:skip\('\w+', [^,]+, |reason: |return )'([a-z_]+)'/g)].map(([, code]) => code))
  for (const known of ['hash_mismatch', 'invalid_board', 'too_large', 'slate_missing', 'unsafe_keys']) assert.ok(codes.has(known), known)
  for (const code of codes) for (const section of ['slates', 'presentations', 'library', 'members', 'files']) {
    const { named: [{ name, why }] } = importLeftOut({ skipped: [{ section, id: 'x', name: 'A name', reason: code }] })
    assert.equal(name, 'A name')
    assert.match(why, /^[A-Z].*\.$/, code)
    assert.doesNotMatch(why, CODE, code)
  }
})

test('quizzes without their answers and rules switched off are said with where they are and what to do; with neither, nothing', () => {
  assert.equal(toFinish({ rulesSwitchedOff: 0, quizzesWithoutAnswers: 0, slates: [{ name: 'Plan', rulesSwitchedOff: 0 }] }), null)
  assert.equal(toFinish(undefined), null)
  const report = { rulesSwitchedOff: 5, quizzesWithoutAnswers: 1, slates: [{ name: 'Launch plan', rulesSwitchedOff: 2 }, { name: '', rulesSwitchedOff: 1, quizzesWithoutAnswers: 1 }, { name: 'Notes', rulesSwitchedOff: 0 }], library: [{ title: 'Retro', kind: 'slate', rulesSwitchedOff: 1 }, { title: '', kind: 'slate', rulesSwitchedOff: 1 }] }
  const { quizzes, rules } = toFinish(report)
  assert.deepEqual([rules.line, rules.names], ['5 board rules are switched off here', ['Launch plan (2)', 'Untitled slate', 'Retro', 'Untitled library item']])
  assert.equal(rules.todo, `To turn a board's rules on, open its slate and type "Turn the rules back on" to Slatebox.`)
  assert.deepEqual([quizzes.line, quizzes.names], ["1 quiz came without its answers, so it can't check what people answer yet", ['Untitled slate']])
  assert.match(quizzes.todo, /^The answers are still in the team it came from\./)
  // a move keeps the rows only (service.mjs verify), and says the same
  assert.deepEqual(toFinish({ rulesSwitchedOff: 5, quizzesWithoutAnswers: 1, slates: { sent: 3, arrived: 3 }, unfinished: unfinished(report) }), { quizzes, rules })
  assert.match(toFinish({ quizzesWithoutAnswers: 2 }).quizzes.line, /^2 quizzes came without their answers, so they can't/)
  assert.deepEqual(toFinish({ links: { withKey: 3 } }), { quizzes: null, rules: null, links: { line: '3 links with a key still open the old server', names: [], todo: "Copy them again from the slate's Share window here." } })
  assert.equal(toFinish({ links: { withKey: 1 } }, 'on Slatebox Cloud').links.line, '1 link with a key still opens the old server')
})

// what chat and an agent build a component from, one for each kind they can
const SPECS = {
  timeline: { title: 'Our launches', range: [2020, 2026], unit: 'year', chips: ['Beta', 'GA', 'Mobile'] },
  estimate: { title: 'How many signups in week one?', scale: 'log', min: 10, max: 100000, unit: 'number' },
  spectrum: { title: 'Ready to ship?', labels: ['Not yet', 'Ship it'] },
  rank: { title: 'What to fix first', items: ['Onboarding', 'Search', 'Billing'], top: 2 },
  tree: { title: 'Our product', root: 'Product', parents: [{ label: 'Web' }, { label: 'Mobile' }], cards: [{ label: 'Editor', under: 'Web' }, { label: 'Sync', under: 'Mobile' }] },
  pipeline: { title: 'How we ship', stations: [{ label: 'Build' }, { label: 'Review' }, { label: 'Release' }], pieces: ['Build', 'Review', 'Release'] },
}

test('"Turn the rules back on" switches on every rule an import switched off, on every kind of board', () => {
  const boards = [...catalogList().map(({ id }) => catalogPreset(id, undefined, catalogSamples)), ...SPEC_KINDS.map((kind) => specBoard(kind, SPECS[kind])), ...EXERCISE_TEMPLATE_IDS.map((id) => buildExerciseBoard(id))]
  let switched = 0
  let stations = 0
  for (const board of boards) {
    const held = { workshop: structuredClone(board) }
    switchRulesOff(held, validateWorkshop)
    const off = validateWorkshop(held.workshop)
    if (board.lanes.some((lane) => lane.station)) {
      // a pipeline keeps its rules in a move: its chat says they are on
      assert.equal(proposeDirectMapEdit(off, RULES_BACK_ON).reply, off.behaviour ? 'The rules on this board are already on.' : 'This board has no rules.', board.title)
      stations += 1
      continue
    }
    const said = proposeBoardChange(off, RULES_BACK_ON)
    if (!off.behaviour?.rules?.length) { assert.deepEqual(said, { reply: 'This board has no rules.' }, board.title); continue }
    assert.ok(said.workshop.behaviour.rules.every((rule) => rule.on), board.title)
    assert.deepEqual(said.workshop.cards, off.cards, board.title)
    assert.deepEqual(proposeBoardChange(said.workshop, RULES_BACK_ON), { reply: 'The rules on this board are already on.' }, board.title)
    switched += 1
  }
  assert.ok(stations >= 3 && switched >= 20, `${stations} pipelines, ${switched} boards with rules`)
  const poll = { workshop: structuredClone(catalogPreset('quick-poll', undefined, catalogSamples)) }
  switchRulesOff(poll, validateWorkshop)
  for (const text of ['Turn the rules on', 'turn on the rules', 'Switch all the rules back on.', 'Please turn this board’s rules on again', 'Turn the rules back on, please']) assert.ok(proposeBoardChange(poll.workshop, text)?.workshop, text)
  // off is never read as on
  for (const text of ['Turn the rules off', 'turn off the rules', 'Turn the rules']) assert.equal(proposeBoardChange(poll.workshop, text)?.workshop, undefined, text)
})

test('nothing says that an export holds everything a team has: the page, the docs and the command name what stays behind', () => {
  const page = read('web/app/imports/ui/components/teams/ExportEverything.jsx')
  assert.doesNotMatch(page, /everything your team owns/i)
  assert.match(page, /STAYS_BEHIND\.map/)
  assert.match(read('web/app/imports/ui/components/selfhost/MoveToCloudPanel.jsx'), /What stays on this server for now[\s\S]{0,80}STAYS_BEHIND\.join/)
  const docs = read('docs/team-export.md')
  for (const stays of STAYS_BEHIND) assert.ok(docs.includes(`- ${stays}.`), stays)
  assert.doesNotMatch(read('packages/slatebox/README.md'), /quiz scores move/)
  // the words a token, and the sign-in of a move, are allowed with
  for (const path of ['web/app/imports/api/common/token-permissions.mjs', 'web/app/server/oauth/device.mjs']) assert.doesNotMatch(read(path), /everything (?:my|your) team owns/i, path)
})

const SHOTS = process.env.PHONE_SHOTS || ''
const SIZES = [['390', { width: 390, height: 844 }], ['1440', { width: 1440, height: 900, touch: false }]]
const REPORT = {
  team: { name: 'Acme' }, source: { instance: 'https://boards.acme.test', exportedAt: '2026-12-26' }, sections: SECTIONS, skipped: ROWS, people: [], links: { rewritten: 4 }, rulesSwitchedOff: 12, quizzesWithoutAnswers: 2, slates: Array.from({ length: 12 }, (_, at) => ({ name: `Board ${at + 1}`, rulesSwitchedOff: 1, ...(at < 2 && { quizzesWithoutAnswers: 1 }) })), ai: { imported: [], skipped: [] }, tokens: [],
}
const flow = (state, more = {}) => ({
  _id: 'f'.repeat(24), kind: 'move', state, updatedAt: 1, importId: 'M1', members: 2, slates: 4, others: 1, report: { team: 'Acme' }, cloudUrl: 'https://app.slatebox.com/',
  verify: { ok: true, people: 2, files: 0, slates: { sent: 4, arrived: 2 }, sections: { slates: { sent: 4, arrived: 2, skipped: 2 }, events: { sent: 9, arrived: 0, skipped: 9 } }, skipped: ROWS.slice(0, 2), ...more },
})
const shot = async (page, name) => {
  if (!SHOTS) return
  await page.waitForFunction(() => [...document.querySelectorAll('.MuiDialog-container')].every((el) => getComputedStyle(el).opacity === '1')) // the window has faded in
  await page.screenshot({ path: `${SHOTS}/left-out-${name}.png`, fullPage: true })
}
const fits = (page) => page.evaluate(() => [...document.querySelectorAll('[data-testid="left-out"], [data-testid="left-out"] *')].every((el) => { const box = el.getBoundingClientRect(); return box.left >= 0 && box.right <= window.innerWidth + 0.5 && el.scrollWidth <= el.clientWidth + 1 }) && document.documentElement.scrollWidth <= window.innerWidth)

test('the import page names what was left out, why, where it is and what to do, with no code on it', { skip: browserSkip(missing), timeout: 240000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('left-out.jsx')
  try {
    for (const [size, at] of SIZES) {
      const { page, errors, close } = await app.open({ ...at, world: { report: REPORT } })
      await page.getByRole('button', { name: 'Report', exact: true }).click()
      await page.getByTestId('import-report').waitFor()
      const words = await page.getByTestId('import-open').innerText()
      await shot(page, `import-${size}`)
      assert.match(words, /2 slates and 1 presentation weren't imported\./, size)
      for (const said of ["Roadmap 2027: It didn't arrive whole", 'Untitled slate: It is too large', 'Quarterly review: Its slate', 'still in the team it came from', 'update this server and import the file again', 'info@slatebox.com']) assert.ok(words.includes(said), `${size}: ${said}`)
      for (const said of ['2 quizzes came without their answers', 'Board 1, Board 2. The answers', '12 board rules are switched off here: Board 1, ', 'Board 8 and 4 more.', 'Turn the rules back on']) assert.ok(words.includes(said), `${size}: ${said}`)
      for (const stays of STAYS_BEHIND) assert.ok(words.includes(stays), `${size}: ${stays}`)
      assert.doesNotMatch(words, CODE, size)
      assert.ok(await fits(page), `${size}: nothing runs past the edge`)
      const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('left-out-report').click()])
      assert.match(await readFile(await file.path(), 'utf8'), /hash_mismatch/, 'the report file keeps the codes for us')
      assert.deepEqual(errors, [])
      await close()
    }
  } finally { await app.close() }
})

test('the move says how many were skipped, their names behind one press, before and after it goes live; whole, it says so', { skip: browserSkip(missing), timeout: 240000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('left-out.jsx')
  try {
    for (const [size, at] of SIZES) for (const state of ['review', 'moved']) {
      const { page, errors, close } = await app.open({ ...at, world: { move: flow(state) } })
      const box = page.getByTestId(state === 'review' ? 'move-review' : 'move-done')
      await box.waitFor()
      const where = `${size}, ${state}`
      assert.match(await box.innerText(), /2 slates were skipped\./, where)
      assert.doesNotMatch(await box.innerText(), /Everything arrived|a few items|Roadmap 2027/, where)
      assert.equal(await box.locator('.MuiAlert-colorSuccess, .MuiAlert-standardSuccess').count(), 0, `${where}: no success`)
      const [result, stays] = await Promise.all([box.getByTestId('left-out').boundingBox(), page.getByTestId('move-stays').boundingBox()])
      assert.ok(stays.y > result.y, `${where}: what was skipped is read before what never moves`)
      await shot(page, `move-${state}-${size}`)
      await page.getByTestId('left-out-show').click()
      const words = await box.innerText()
      await shot(page, `move-${state}-${size}-open`)
      for (const said of ["Roadmap 2027: It didn't arrive whole", 'Untitled slate: It is too large', 'still in the team it came from', 'info@slatebox.com']) assert.ok(words.includes(said), `${where}: ${said}`)
      assert.doesNotMatch(words, CODE, where)
      assert.ok(await fits(page), `${where}: nothing runs past the edge`)
      assert.deepEqual(errors, [])
      await close()
    }
    const whole = await app.open({ width: 390, height: 844, world: { move: flow('review', { slates: { sent: 4, arrived: 4 }, sections: { slates: { sent: 4, arrived: 4, skipped: 0 }, events: { sent: 9, arrived: 0, skipped: 9 } }, skipped: [] }) } })
    await whole.page.getByTestId('move-review').waitFor()
    assert.match(await whole.page.getByTestId('move-review').innerText(), /Everything arrived\./)
    assert.equal(await whole.page.getByTestId('left-out').count(), 0)
    await whole.close()
    // all slates came, but a quiz has no answers: not "everything". Only rules switched off: said beside it
    for (const [name, more] of [['quiz', { ok: false, quizzesWithoutAnswers: 1, rulesSwitchedOff: 3, unfinished: [{ name: 'Safety check', rulesSwitchedOff: 2, quizzesWithoutAnswers: 1 }, { name: 'Roadmap', rulesSwitchedOff: 1 }] }], ['rules', { rulesSwitchedOff: 3, unfinished: [{ name: 'Safety check', rulesSwitchedOff: 2 }, { name: 'Roadmap', rulesSwitchedOff: 1 }] }]]) for (const [size, at] of SIZES) for (const state of ['review', 'moved']) {
      const one = await app.open({ ...at, world: { move: flow(state, { slates: { sent: 4, arrived: 4 }, sections: { slates: { sent: 4, arrived: 4, skipped: 0 } }, skipped: [], ...more }) } })
      const box = one.page.getByTestId(state === 'review' ? 'move-review' : 'move-done')
      await box.waitFor()
      const words = await box.innerText()
      assert.equal(/Everything arrived/.test(words), name === 'rules' && state === 'review', `${name}, ${size}, ${state}`)
      assert.equal(words.includes('1 quiz came without its answers'), name === 'quiz')
      assert.equal(await box.locator('.MuiAlert-colorSuccess, .MuiAlert-standardSuccess').count(), name === 'quiz' ? 0 : 1, `${name}, ${size}, ${state}: a success only when nothing is missing`)
      assert.ok(words.includes('3 board rules are switched off on Slatebox Cloud: Safety check (2), Roadmap.'))
      await shot(one.page, `move-${name}-${state}-${size}`)
      assert.deepEqual(one.errors, [])
      await one.close()
    }
  } finally { await app.close() }
})

// what service.mjs leftSlates answers
const SLATES = Array.from({ length: 24 }, (_, i) => ({ _id: `s${i}`, name: i === 1 ? '' : `Launch plan ${i + 1}` }))
const leftOf = (total, named, more = {}) => ({ total, known: named === total, slates: SLATES.slice(0, named), more: false, team: 'Acme', notice: true, flow: null, ...more })

test('the notice of an older move says how many slates did not come, and names those its administrator can open', () => {
  assert.deepEqual(leftNotice(leftOf(2, 2)), { line: "2 slates didn't come along when Acme moved to Slatebox Cloud.", still: 'They are still here.', again: 'Send them again', names: 'Launch plan 1, Untitled slate.' })
  assert.deepEqual([leftNotice(leftOf(1, 1)).still, leftNotice(leftOf(1, 1)).again], ['It is still here.', 'Send it again'])
  assert.match(leftNotice(leftOf(34, 20)).line, /^34 slates/)
  assert.match(leftNotice(leftOf(34, 20)).names, /^The first 20: Launch plan 1, .*Launch plan 20\.$/)
  assert.match(leftNotice(leftOf(24, 24)).names, /^The first 20: /, 'never a longer list')
  assert.match(leftNotice(leftOf(3, 2)).names, /^Among them: /)
  assert.equal(leftNotice(leftOf(3, 0)).names, '', 'none of them can be opened: the number alone')
  for (const none of [null, leftOf(0, 0), leftOf(2, 2, { notice: false })]) assert.equal(leftNotice(none), null)
  assert.equal(pickWords(leftOf(2, 2, { known: true })).line, '2 slates are still only on this server.')
  assert.equal(pickWords(leftOf(3, 2, { known: true })).closed, "You can't open 1 of them on this server, or it is in the trash.")
  assert.match(pickWords(leftOf(34, 20)).line, /^34 slates were skipped, and this server can't name them all\./)
})

test('slates are sent again from the panel: all of them when they are known, else picked by name; and one notice that closes', { skip: browserSkip(missing), timeout: 240000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('left-out.jsx')
  const inside = (page, id) => page.getByTestId(id).evaluate((el) => [el, ...el.querySelectorAll('*')].filter((one) => !one.closest('[role=progressbar]')).every((one) => { const box = one.getBoundingClientRect(); return box.left >= 0 && box.right <= window.innerWidth }))
  try {
    for (const [size, at] of SIZES) {
      const known = await app.open({ ...at, world: { move: flow('moved'), left: leftOf(3, 2, { known: true }) } })
      const box = known.page.getByTestId('slates-again')
      await box.scrollIntoViewIfNeeded()
      assert.match(await box.innerText(), /3 slates are still only on this server\. You can't open 1 of them/, size)
      assert.equal(await box.getByRole('checkbox', { checked: true }).count(), 2, 'all of them are ticked')
      await shot(known.page, `again-known-${size}`)
      await box.getByRole('checkbox', { name: 'Untitled slate' }).click()
      await box.getByRole('button', { name: 'Send 1 slate again' }).click()
      await known.page.getByText('Packing up the slates').waitFor()
      assert.deepEqual((await known.page.evaluate(() => window.asked)).find(([method]) => method === 'selfhost.sendSlates'), ['selfhost.sendSlates', ['s0']])
      assert.ok(await inside(known.page, 'slates-again'), size)
      assert.deepEqual(known.errors, [])
      await known.close()

      const pick = await app.open({ ...at, world: { move: flow('moved'), left: leftOf(34, 1), found: { slates: SLATES, more: true } } })
      const list = pick.page.getByTestId('slates-again')
      await list.getByRole('checkbox', { name: 'Launch plan 24' }).waitFor()
      assert.equal(await list.getByRole('checkbox', { checked: true }).count(), 1, 'only what is known to be missing is ticked')
      await list.getByLabel('Find a slate').fill('plan 24')
      await pick.page.waitForFunction(() => document.querySelectorAll('[data-testid="slates-again"] [type=checkbox]').length === 1)
      await list.getByRole('checkbox', { name: 'Launch plan 24' }).click()
      await list.getByLabel('Find a slate').fill('')
      await list.getByRole('button', { name: 'Send 2 slates again' }).waitFor()
      await list.scrollIntoViewIfNeeded()
      await shot(pick.page, `again-pick-${size}`)
      assert.ok(await inside(pick.page, 'slates-again'), size)
      assert.deepEqual(pick.errors, [])
      await pick.close()

      for (const state of ['signing_in', 'review', 'moved', 'failed']) {
        const again = { ...flow(state, { slates: { sent: 2, arrived: 2 }, sections: { slates: { sent: 2, arrived: 2, skipped: 0 } }, skipped: [] }), kind: 'slates', report: { intoName: 'Acme' }, ...(state === 'signing_in' && { signIn: { userCode: 'ABCD-EFGH', verificationUriComplete: 'https://app.slatebox.com/device?code=ABCD-EFGH' } }), ...(state === 'failed' && { failure: { code: 'other_account', message: 'Sign in on Slatebox Cloud with the account that moved this team there.' } }) }
        const step = await app.open({ ...at, world: { move: flow('moved'), left: leftOf(state === 'moved' ? 0 : 2, state === 'moved' ? 0 : 2, { flow: again }) } })
        const part = step.page.getByTestId('slates-again')
        await part.scrollIntoViewIfNeeded()
        const words = await part.innerText()
        assert.match(words, { signing_in: /ABCD-EFGH/, review: /2 slates arrived on Slatebox Cloud\. Nobody sees them in Acme until you make them live\./, moved: /2 slates went live in Acme on Slatebox Cloud\./, failed: /the account that moved this team there/ }[state], `${size}, ${state}`)
        assert.equal(await part.getByTestId('slates-again-send').count(), 0, `${state}: one thing at a time`)
        assert.ok(await inside(step.page, 'slates-again'), `${size}, ${state}`)
        await shot(step.page, `again-${state}-${size}`)
        assert.deepEqual(step.errors, [])
        await step.close()
      }

      const moved = { moved: { url: 'https://app.slatebox.com/', teamName: 'Acme' } }
      const told = await app.open({ ...at, world: { left: leftOf(34, 20), banner: moved } })
      const notice = told.page.getByTestId('left-notice')
      await notice.waitFor()
      assert.equal(await told.page.getByTestId('moved-banner').count(), 0, 'one at a time')
      await shot(told.page, `notice-${size}`)
      assert.ok(await inside(told.page, 'left-notice'), size)
      await notice.getByRole('button', { name: 'Close' }).click()
      await told.page.getByTestId('moved-banner').waitFor()
      assert.equal(await notice.count(), 0)
      assert.ok((await told.page.evaluate(() => window.asked)).some(([method]) => method === 'selfhost.closeLeftNotice'), 'remembered on the server')
      await shot(told.page, `banner-${size}`)
      await told.page.getByTestId('moved-banner').getByRole('button', { name: 'Close' }).click()
      assert.equal(await told.page.getByTestId('moved-banner').count(), 0, 'the banner closes too')
      assert.deepEqual(told.errors, [])
      await told.close()
    }
  } finally { await app.close() }
})

test('the page a team is exported from names what the file does not hold', { skip: browserSkip(missing), timeout: 240000 }, async () => {
  if (SHOTS) mkdirSync(SHOTS, { recursive: true })
  const app = await phonePage('left-out.jsx')
  try {
    for (const [size, at] of SIZES) {
      const { page, errors, close } = await app.open({ ...at, world: { exports: true } })
      const words = await page.getByTestId('export-stays').innerText()
      await shot(page, `export-${size}`)
      for (const stays of STAYS_BEHIND) assert.ok(words.includes(stays), `${size}: ${stays}`)
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${size}: nothing runs past the edge`)
      assert.deepEqual(errors, [])
      await close()
    }
  } finally { await app.close() }
})
