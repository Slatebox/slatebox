// The screens of a certificate move (learn/certificate-move.mjs): My learning in a class account and in the student's
// own account (CertificateMove.jsx), the school's switch and the teacher's Delete and Disconnect words (Classes.jsx),
// and the learners table (CourseLearners.jsx). The tab's steps are pure (certificateMoveSteps.mjs); the wiring is
// checked in the source, as learn-courses-ui.test.mjs does.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { MOVE_KEY, bringAsked, heldMove, holdMove } from '../web/app/imports/ui/components/projects/certificateMoveSteps.mjs'

const ui = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), m } }

test('the tab holds one step: bring, or a request until its 15 minutes end; nothing else counts', () => {
  const s = memory()
  assert.equal(heldMove(s), null)
  holdMove(s, { step: 'bring' })
  assert.deepEqual(heldMove(s), { step: 'bring' })
  assert.equal(bringAsked(s, ''), true)
  const at = Date.parse('2026-12-23T10:00:00Z')
  holdMove(s, { step: 'confirm', token: 'x'.repeat(43), expiresAt: '2026-12-23T10:15:00Z' })
  assert.equal(heldMove(s, at).step, 'confirm')
  assert.equal(heldMove(s, at + 15 * 60_000), null, 'past its 15 minutes')
  assert.equal(bringAsked(s, ''), false)
  assert.equal(bringAsked(s, '?certificates=bring'), true, 'the address asks for it')
  s.setItem(MOVE_KEY, '{"step":"take-everything"}')
  assert.equal(heldMove(s), null)
  s.setItem(MOVE_KEY, 'not json')
  assert.equal(heldMove(s), null)
  holdMove(s, null)
  assert.equal(s.m.has(MOVE_KEY), false)
  assert.equal(heldMove(null), null, 'blocked storage')
})

test('My learning: nothing opens by itself; the ordinary Sign out; the page names where they go; in the app only', () => {
  const src = ui('components/projects/CertificateMove.jsx')
  // never opened by itself after sign-in: the only effect reads the status, every dialog opens from a click
  assert.match(src, /const \[open, setOpen\] = useState\(null\)/)
  const effects = [...src.matchAll(/useEffect\(\(\) => \{([\s\S]*?)\}, \[\]\)/g)].map((m) => m[1])
  assert.equal(effects.length, 1)
  assert.doesNotMatch(effects[0], /setOpen|previewMove|confirmMove|requestMove/)
  // the ordinary Sign out (it asks first when something is unsaved)
  assert.match(src, /import \{ signOut \} from '\.\.\/\.\.\/\.\.\/api\/client\/signOut'/)
  assert.doesNotMatch(src, /Meteor\.logout|logoutQuietly|signOutHere/)
  // the words
  assert.match(src, /This account belongs to your school\. Move your certificates to your own account while you can still sign in\./)
  assert.match(src, /They go to the account of \{open\.to\.name\}, \{open\.to\.signIn\}\./)
  assert.match(src, /This works for 15 minutes, in this tab only\./)
  // a sign-in linked to the class account lands there on the way to one's own: it says so
  assert.match(src, /if \(held\?\.step === 'bring'\) \{[\s\S]*?This sign-in belongs to your class account\. Use another one/)
  // the request lives in this tab only: sessionStorage, never localStorage
  assert.doesNotMatch(src + ui('components/projects/certificateMoveSteps.mjs'), /localStorage/)
  // My learning shows it, and a moved certificate says so instead of its link
  const mine = ui('components/projects/MyLearning.jsx')
  assert.match(mine, /<CertificateMove onMoved=/)
  assert.match(mine, /cert\.movedAway\s*\?\s*<Typography[^>]*>Moved to your own account</)
})

test('the school\'s switch, off at first, with its line; the teacher\'s words only where they apply', () => {
  const classes = ui('pages/Classes.jsx')
  assert.match(classes, /label="Students 13 and older may move their certificates to a personal account\." \/>/)
  assert.match(classes, /Turn this on only if your school allows it\./)
  assert.match(classes, /checked=\{row\.policy\.certificateMoves === true\}/)
  assert.match(classes, /\{student\.mayMove && <Typography[^>]*>Before you delete, they can move their certificates to a personal account from My learning, on Projects\.<\/Typography>\}/)
  assert.match(classes, /window\.confirm\(disconnectWords\(row\)\)/)
  assert.match(classes, /row\?\.policy\?\.certificateMoves === true \? `\$\{DISCONNECT_QUESTION\} Students can't move their certificates once they lose access\. Tell them before you disconnect\.` : DISCONNECT_QUESTION/)
  const learners = ui('components/projects/CourseLearners.jsx')
  assert.match(learners, /row\.moved && <span data-certificate-moved="">\{row\.revoked \? 'Revoked' : 'Moved to the student\\u2019s own account'\}<\/span>/)
})

test('the student privacy page and the draft agreement say it plainly', () => {
  const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replace(/\s+/g, ' ')
  assert.match(read('docs/education/student-privacy.md'), /A school can let students aged 13 or older move their certificates to their own personal account while they can still sign in to the class account\. This is off unless the school turns it on\./)
  assert.match(read('docs/education/student-privacy.md'), /A certificate you moved belongs to your own account and is deleted when you delete that account\./)
  assert.match(read('docs/education/student-privacy.md'), /Certificates that were not moved are deleted with the class account\./)
  assert.match(read('docs/education/dpa-template.md'), /A moved certificate belongs to the student's own account and is deleted when that account is deleted\./)
  assert.doesNotMatch(read('docs/education/student-privacy.md') + read('docs/education/dpa-template.md'), /after 30 days\. Where/)
  assert.match(read('docs/courses.md'), /Once the class account is deleted, the school can no longer revoke a moved certificate\./)
  assert.match(read('docs/courses.md'), /no agent, MCP tool, API key or script can ask for or confirm one/)
})

test('Not now in one\'s own account also drops ?certificates=bring, so the step stays away', () => {
  const src = readFileSync(new URL('../web/app/imports/ui/components/projects/CertificateMove.jsx', import.meta.url), 'utf8')
  assert.match(src, /const dismiss = \(\) => \{\s*keep\(null\)[\s\S]*?searchParams\.delete\('certificates'\)[\s\S]*?replaceState/)
  assert.match(src, /onClick=\{bring\}>Bring certificates<\/Button>\s*<Button size="small" onClick=\{dismiss\}>Not now<\/Button>/)
})

test('the school\'s switch: its own app-only action, never rosters.setPolicy', () => {
  const classes = readFileSync(new URL('../web/app/imports/ui/pages/Classes.jsx', import.meta.url), 'utf8')
  assert.match(classes, /Meteor\.callAsync\('rosters\.setCertificateMoves', \{ connectionId: row\.connectionId, on: e\.target\.checked \}\)/)
  assert.doesNotMatch(classes, /rosters\.setPolicy'[^)]*certificateMoves/)
})
