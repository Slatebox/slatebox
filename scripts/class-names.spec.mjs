// The Classes page when a school's roster gives an id another name, in a real browser with real clicks, at 1440 and 390:
// the teacher's question about one student, the admin's about many, what a printed card opens before and after, a reprint,
// and a first name put right. The words are the page's own (classes/school-signin.mjs), so a change there is read here too.
// An app and a database of its own on this machine only: the teacher's disposable account (.invalid) is removed at the end,
// the students' accounts have no address and go with the database.
//   cd scripts && SLATEBOX_ORIGIN=http://127.0.0.1:3796 SHOTS=<folder> npx playwright test class-names.spec.mjs
// The roster is a file here, so the school portal's own sign-in is not part of it (roster-same-student.test.mjs has that).
import { randomBytes, randomUUID } from 'node:crypto'
import { expect, test } from '@playwright/test'
import { CARD_STOPPED_LINE, namesWaitLine, namesWaitNote, printQuestion, renumberedNote, sameStudentNote } from '../web/app/imports/ui/classes/school-signin.mjs'
import { ASK_WHO, SAY_WHO } from '../web/app/server/roster/service.mjs'
import { CLASSES, ENROLLMENTS, USERS_11, sampleZip } from './fixtures/roster/oneroster-sample.mjs'
import { deleteDisposableAccounts } from './spec-cleanup.mjs'

const ORIGIN = process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3911'
test.skip(!['localhost', '127.0.0.1'].includes(new URL(ORIGIN).hostname), 'an app of its own on this machine only')
test.setTimeout(420000)
deleteDisposableAccounts(test)

const PASSWORD = randomBytes(12).toString('hex')
const CARD_BAD = 'That sign-in card does not work. Ask your teacher for a new one.'
const CLASS = 'Biology 1'
/** One class of 12. */
const START = [
  ['Ana', 'Lopez'], ['Cal', 'Reed'], ['Dee', 'Fox'], ['Eli', 'Marsh'], ['Fay', 'Olsen'], ['Gus', 'Perry'],
  ['Hal', 'Quinn'], ['Ivy', 'Stone'], ['Jan', 'Turner'], ['Kai', 'Usher'], ['Lou', 'Vance'], ['Mia', 'Walsh'],
]
const shown = ([first, last]) => `${first} ${last[0]}.`
/** The names a school could give all 12 ids next: each id the one of the student after it. */
const moved = (names) => names.map((_, i) => names[(i + 1) % names.length])

/** The sample school's file with these 12 in its Biology class. */
function file(names) {
  const [head, teacher] = USERS_11.split(/\r?\n/)
  const student = USERS_11.split(/\r?\n/).find((line) => line.startsWith('u1,'))
  const users = names.map(([first, last], i) => student.replace(/^u1,/, `n${i},`).replace('mrivera@students.mvsd.example', '').replace('mrivera', `n${i}`)
    .replace('Maya', first).replace('Rivera', last).replace(',S1,', `,N${i},`))
  const [seats, lead] = ENROLLMENTS.split(/\r?\n/)
  const [classes, bio] = CLASSES.split(/\r?\n/)
  return sampleZip({ overrides: {
    'users.csv': [head, teacher, ...users].join('\n'),
    'enrollments.csv': [seats, lead, ...names.map((_, i) => `s${i},active,,k-bio-3,s2,n${i},student,false,,`)].join('\n'),
    'classes.csv': [classes, bio].join('\n'),
  } })
}

for (const [width, height] of [[1440, 900], [390, 844]]) {
  test(`a school's ids under other names, at ${width}`, async ({ browser }) => {
    const size = { viewport: { width, height }, serviceWorkers: 'block' }
    const context = await browser.newContext(size)
    const page = await context.newPage()
    let step = 0
    const look = async (name, on = page) => {
      // nothing runs out of the side of the page
      expect(await on.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), `${name}: fits the width`).toBeLessThanOrEqual(1)
      if (process.env.SHOTS) await on.screenshot({ path: `${process.env.SHOTS}/${width}-${String(step += 1).padStart(2, '0')}-${name}.png`, fullPage: true })
    }

    // a teacher uploads the file
    await page.goto(`${ORIGIN}/login?probe=1`)
    await page.waitForFunction(() => window.Accounts && window.Meteor?.status().connected, null, { timeout: 60000 })
    await page.evaluate(([email, password]) => new Promise((ok, no) => {
      window.Accounts.createUser({ email, password, profile: { firstName: 'Tess', lastName: 'T' } }, (error) => (error ? no(error) : ok()))
    }), [`class-names-${randomUUID()}@qa.slatebox.invalid`, PASSWORD])
    await page.waitForFunction(() => Boolean(window.Meteor.userId() && window.Meteor.user()))
    // what each print answered is kept, to use its cards' links as a phone would read them
    await page.addInitScript(() => {
      const wrap = setInterval(() => {
        if (!window.Meteor?.callAsync) return
        clearInterval(wrap)
        const call = window.Meteor.callAsync
        window.Meteor.callAsync = async function (name, ...args) {
          const out = await call.call(this, name, ...args)
          if (name === 'classes.cards') window.printed = out
          return out
        }
      }, 5)
    })
    const cls = page.locator('[data-class]').filter({ hasText: CLASS })
    const roster = page.locator('[data-roster]')
    const open = async () => {
      await page.goto(`${ORIGIN}/classes`)
      await expect(cls).toBeVisible({ timeout: 60000 })
      await expect(roster).toBeVisible()
      await cls.getByRole('button', { name: 'Students', exact: true }).click()
      await expect(cls.getByRole('button', { name: 'Print sign-in cards' })).toBeVisible()
    }
    await page.goto(`${ORIGIN}/classes`)
    await page.locator('[data-cookie-notice] button').first().click({ timeout: 4000 }).catch(() => {})
    await page.getByRole('button', { name: /^Connect your school/ }).first().click()
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByText('Choose the zip').click()])
    await chooser.setFiles({ name: 'roster.zip', mimeType: 'application/zip', buffer: file(START) })
    await expect(cls).toBeVisible({ timeout: 60000 })
    await open()
    const connectionId = await roster.getAttribute('data-roster')
    let names = START
    /** The school's next file for the same connection (the page itself has no second upload), and the page read again. */
    const school = async (next) => {
      names = next
      await page.evaluate(([id, data]) => window.Meteor.callAsync('rosters.importCsv', { connectionId: id, data }), [connectionId, file(next).toString('base64')])
      await open()
    }
    const change = (i, name) => names.map((one, at) => (at === i ? name : one))
    /** The student's line in the class's list. */
    const line = (name) => cls.getByText(shown(name), { exact: true }).locator('xpath=ancestor::*[.//button[normalize-space()="Card"]][1]')

    /** Presses a print button. → the cards by student id, as printed in the window that opened. */
    const print = async (button) => {
      await page.evaluate(() => { window.printed = null })
      const [paper] = await Promise.all([page.waitForEvent('popup'), button.click()])
      await page.waitForFunction(() => window.printed)
      const cards = await page.evaluate(() => window.printed.cards)
      if (cards.length) await expect(paper.locator('.c')).toHaveCount(cards.length)
      await paper.close().catch(() => {})
      return Object.fromEntries(cards.map((card) => [card.studentId, card.link]))
    }
    const printAll = () => print(cls.getByRole('button', { name: 'Print sign-in cards' }))

    /** A student scans a card on a device of their own. → { id, name } of the account it opens, or { says } what the page says. */
    const scan = async (link, shot) => {
      const device = await browser.newContext(size)
      const at = await device.newPage()
      await at.goto(link.replace(/^https?:\/\/[^/]+/, ORIGIN))
      const alert = at.locator('[data-class-join] [role=alert]')
      await expect.poll(async () => /\/classes$/.test(new URL(at.url()).pathname) || await alert.count() > 0, { timeout: 60000 }).toBe(true)
      let out
      if (await alert.count()) out = { says: (await alert.innerText()).trim() }
      else {
        await at.waitForFunction(() => Boolean(window.Meteor.user()?.profile))
        out = await at.evaluate(() => ({ id: window.Meteor.userId(), name: window.Meteor.user().profile.firstName }))
      }
      if (shot) await look(shot, at)
      await device.close()
      return out
    }
    /** Presses a button that asks once more, and answers that. → what it asked. */
    const press = async (button, yes) => {
      let asked = null
      page.once('dialog', (dialog) => { asked = dialog.message(); return yes ? dialog.accept() : dialog.dismiss() })
      await button.click()
      await expect.poll(() => asked).not.toBeNull()
      return asked
    }

    let cards
    let ana
    await test.step('cards are printed, and one is used', async () => {
      cards = await printAll()
      expect(Object.keys(cards)).toHaveLength(12)
      ana = await scan(cards.n0)
      expect(ana.name).toBe('Ana')
    })

    await test.step('a first name put right asks nothing, and the card stays good', async () => {
      await school(change(1, ['Calvin', 'Reed']))
      await expect(line(['Calvin', 'Reed'])).toBeVisible()
      await expect(page.locator('[data-same-student]')).toHaveCount(0)
      await expect(cls.locator('[data-card-stopped]')).toHaveCount(0)
      expect((await scan(cards.n1)).name).toBe('Calvin')
    })

    await test.step('a card nobody used stops with its name; the list says so until it is printed again', async () => {
      await school(change(2, ['Gil', 'Hart']))
      await expect(page.locator('[data-same-student]')).toHaveCount(0)
      await expect(line(['Gil', 'Hart'])).toContainText(CARD_STOPPED_LINE)
      await expect(cls.locator('[data-card-stopped]')).toHaveCount(1)
      await look('unused-card-stopped')
      expect(await scan(cards.n2, 'unused-card-refused')).toEqual({ says: CARD_BAD })
      const again = await print(line(['Gil', 'Hart']).getByRole('button', { name: 'Card' }))
      await expect(cls.locator('[data-card-stopped]')).toHaveCount(0)
      expect((await scan(again.n2)).name).toBe('Gil')
      cards.n2 = again.n2
    })

    await test.step('a reprint: both cards work until the teacher answers', async () => {
      const second = await print(line(['Eli', 'Marsh']).getByRole('button', { name: 'Card' }))
      const words = printQuestion({ waiting: [{ name: 'Eli' }] })
      await expect(cls).toContainText(words.title)
      await expect(cls).toContainText(words.text)
      await look('reprint-asks')
      await cls.getByRole('button', { name: words.yes }).click()
      await expect(cls.getByText(words.title)).toHaveCount(0)
      expect(await scan(cards.n3)).toEqual({ says: CARD_BAD })
      expect((await scan(second.n3)).name).toBe('Eli')
      cards.n3 = second.n3
    })

    const question = page.locator('[data-class] [data-same-student]')
    await test.step('one student: the question, and nobody signs in until it is answered', async () => {
      await school(change(0, ['Ben', 'Ito']))
      const words = sameStudentNote({ now: 'Ben I.', was: 'Ana L.' })
      for (const text of [words.text, words.same, words.fresh]) await expect(question).toContainText(text)
      expect(await question.getByRole('button').allInnerTexts()).toEqual(['Same student', 'New student'])
      await look('one-student-asked')
      expect(await scan(cards.n0, 'card-waits')).toEqual({ says: ASK_WHO })
      const [paper] = await Promise.all([page.waitForEvent('popup'), line(['Ben', 'Ito']).getByRole('button', { name: 'Card' }).click()])
      await expect(cls).toContainText(SAY_WHO)
      await expect.poll(() => paper.isClosed()).toBe(true)
      expect(await press(question.getByRole('button', { name: 'New student' }), false)).toBe(words.sure)
      await expect(question).toBeVisible()
    })
    await test.step('the same student keeps the account and the card', async () => {
      await question.getByRole('button', { name: 'Same student' }).click()
      await expect(page.locator('[data-same-student]')).toHaveCount(0)
      expect(await scan(cards.n0)).toEqual({ id: ana.id, name: 'Ben' })
    })
    await test.step('a new student gets an account of their own, with a new card', async () => {
      await school(change(0, ['Hana', 'Kim']))
      await press(question.getByRole('button', { name: 'New student' }), true)
      await expect(page.locator('[data-same-student]')).toHaveCount(0, { timeout: 30000 })
      await open()
      await expect(line(['Hana', 'Kim'])).toContainText(CARD_STOPPED_LINE)
      expect(await scan(cards.n0)).toEqual({ says: CARD_BAD })
      cards.n0 = (await print(line(['Hana', 'Kim']).getByRole('button', { name: 'Card' }))).n0
      const hana = await scan(cards.n0)
      expect(hana.name).toBe('Hana')
      expect(hana.id).not.toBe(ana.id)
      ana = hana
    })

    const notice = roster.locator('[data-roster-notice="renumbered"]')
    const waits = cls.locator('[data-names-wait]')
    const before = names
    await test.step('much of a class: one question for the admin; a card from before still opens, nothing new does', async () => {
      await school(moved(before))
      const words = renumberedNote({ people: 12, classCount: 1, classes: [{ name: await cls.locator('h1,h2,h3,h4,h5,h6').first().innerText(), people: 12 }] })
      for (const text of [words.title, words.text]) await expect(notice).toContainText(text)
      expect(await notice.getByRole('button').allInnerTexts()).toEqual(['Same students, new names', 'These are new students'])
      await expect(waits).toHaveText(namesWaitLine(12))
      await expect(page.locator('[data-same-student]')).toHaveCount(0)
      await look('many-asked')
      expect(await scan(cards.n0)).toEqual(ana)
      // a card from before that nobody had used, too
      expect((await scan(cards.n4)).name).toBe('Fay')
      expect(await printAll()).toEqual({})
      await expect(cls).toContainText(namesWaitNote(Array(12).fill({})))
      await look('no-new-cards')
      expect(await press(notice.getByRole('button', { name: 'These are new students' }), false)).toBe(words.sure)
      await expect(notice).toBeVisible()
    })
    await test.step('a name picked with the class code waits as well', async () => {
      await cls.getByRole('button', { name: /class code$/ }).click()
      const link = (await cls.getByText(/\/c\/[^/#\s]+#/).innerText()).trim()
      const device = await browser.newContext(size)
      const at = await device.newPage()
      await at.goto(link.replace(/^https?:\/\/[^/]+/, ORIGIN))
      await at.getByRole('button', { name: 'Gus P.' }).click()
      await expect(at.locator('[data-class-join] [role=alert]')).toHaveText(ASK_WHO)
      await look('code-waits', at)
      await device.close()
    })
    await test.step('the list put right: the question goes by itself', async () => {
      await school(before)
      await expect(notice).toHaveCount(0)
      await expect(waits).toHaveCount(0)
      expect(await scan(cards.n0)).toEqual(ana)
    })
    await test.step('the same students: accounts and cards stay, under the new names', async () => {
      await school(moved(before))
      await notice.getByRole('button', { name: 'Same students, new names' }).click()
      await expect(notice).toHaveCount(0, { timeout: 30000 })
      expect(await scan(cards.n0)).toEqual({ id: ana.id, name: moved(before)[0][0] })
      await open()
      await expect(waits).toHaveCount(0)
      await expect(line(moved(before)[5])).toBeVisible()
    })
    await test.step('new students: every card from before stops, and the list says so', async () => {
      await school(moved(moved(before)))
      await press(notice.getByRole('button', { name: 'These are new students' }), true)
      await expect(notice).toHaveCount(0, { timeout: 60000 })
      await open()
      await expect(cls.locator('[data-card-stopped]')).toHaveCount(12)
      await look('many-new')
      expect(await scan(cards.n0)).toEqual({ says: CARD_BAD })
      expect(await scan(cards.n5)).toEqual({ says: CARD_BAD })
      cards = await printAll()
      await expect(cls.locator('[data-card-stopped]')).toHaveCount(0)
      const first = await scan(cards.n0)
      expect(first.name).toBe(moved(moved(before))[0][0])
      expect(first.id).not.toBe(ana.id)
    })
    await context.close()
  })
}
