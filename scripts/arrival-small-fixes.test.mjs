// The smaller arrival fixes (arrival-friction-2, LAUNCH-NICE), each from the HN and PH walks on PROD (2026-12-05/06):
//   - "How did you hear about Slatebox?" asked from scratch after a ref=hn visit, with no Hacker News choice;
//   - "School account blocked? See what to send your IT team" under the sign-up buttons for everyone;
//   - the share dialog read "Link permission edit";
//   - the AWS icon credit drawn as a 13-point note beside the architecture, counted as one of its notes, under the minimap.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { FOUND_US_CHOICES, FOUND_US_COPY, FOUND_US_HINTS, FOUND_US_LABELS, FOUND_US_LAUNCH_SOURCES, foundUsGuess, foundUsOrder, readFoundUsAnswer } from '../web/app/imports/api/common/found-us.mjs'
import { looksLikeSchoolEmail } from '../web/app/imports/ui/social/school-hint.mjs'
import { LINK_ROLE_LABELS, linkRoleLabel } from '../web/app/imports/ui/components/slate/link-roles.mjs'
import { CREDIT_NOTE_ID, CREDIT_NOTE_STYLE, CREDIT_NOTE_WIDTH, creditLegend, creditOperations, isCreditNote } from '../web/app/imports/api/common/vendor-icons/legend.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

test('found us: Hacker News and Product Hunt are choices, and a launch arrival starts with its own picked out', () => {
  assert.ok(FOUND_US_CHOICES.includes('hn') && FOUND_US_CHOICES.includes('producthunt'))
  assert.equal(FOUND_US_LABELS.hn, 'Hacker News')
  assert.equal(FOUND_US_LABELS.producthunt, 'Product Hunt')
  assert.doesNotMatch(FOUND_US_HINTS.social, /Hacker News|Product Hunt/)
  assert.deepEqual(readFoundUsAnswer({ choice: 'hn' }), { answer: { choice: 'hn' } })
  // the first-touch source as growth.mjs keeps it: our ref tags, or the site's host as the referrer
  for (const source of ['hn', 'show-hn', 'hackernews', 'news.ycombinator.com']) assert.equal(foundUsGuess(source), 'hn', source)
  for (const source of ['producthunt', 'ph', 'product-hunt', 'producthunt.com', 'www.producthunt.com']) assert.equal(foundUsGuess(source), 'producthunt', source)
  for (const source of ['slatebox.com', 'direct', 'google.com', '', null, undefined]) assert.equal(foundUsGuess(source), null, String(source))
  assert.deepEqual(foundUsOrder('hn').slice(0, 2), ['hn', 'agent'])
  assert.deepEqual(foundUsOrder(null), [...FOUND_US_CHOICES])
  assert.equal(FOUND_US_COPY.guessed.replace('{choice}', 'Hacker News'), 'Looks like Hacker News. Tap it to say so, or pick another.')
  // the same tags and sites as the launch welcome
  const route = app('imports/api/common/first-slate-route.mjs')
  for (const [key, { refs, hosts }] of Object.entries(FOUND_US_LAUNCH_SOURCES)) {
    assert.ok(route.includes(`${key}: { name: '${FOUND_US_LABELS[key]}', refs: ${JSON.stringify(refs).replace(/"/g, "'").replace(/,/g, ', ')}, hosts: ${JSON.stringify(hosts).replace(/"/g, "'").replace(/,/g, ', ')} }`), key)
  }
  const card = app('imports/ui/components/FoundUsCard.jsx')
  assert.match(card, /const guess = foundUsGuess\(readRemembered\(\)\?\.s\)/)
  assert.match(card, /\{foundUsOrder\(guess\)\.map\(\(value\) => \(/)
})

test('the school line shows only for a school\'s address', () => {
  for (const email of ['teacher@harvard.edu', 'kim@ox.ac.uk', 'a@district.k12.ca.us', 'b@hku.edu.hk', 'c@dadeschools.net', 'd@schools.nyc.gov', 'e@lincoln-school.org', 'f@stu.edu.cn']) {
    assert.equal(looksLikeSchoolEmail(email), true, email)
  }
  for (const email of ['dev@gmail.com', 'me@ycombinator.com', 'pat@acme.io', 'x@education-startup.com', '', 'not an address', null]) {
    assert.equal(looksLikeSchoolEmail(email), false, String(email))
  }
  const social = app('imports/ui/social/SocialSignIn.jsx')
  assert.match(social, /\{looksLikeSchoolEmail\(email\) && providers\.some\(/)
  assert.match(app('imports/ui/pages/Login.jsx'), /<SocialSignIn next=\{destination\} divider="or with email" email=\{typed\} \/>/)
  assert.match(app('imports/ui/common/Register.jsx'), /<SocialSignIn[\s\S]*?email=\{formVals\.email\.value\}/)
})

test('the share dialog says what the link lets people do, capitalized', () => {
  assert.deepEqual(LINK_ROLE_LABELS, { READ: 'Can view', COMMENT: 'Can comment', EDIT: 'Can edit' })
  assert.equal(linkRoleLabel('EDIT', 'edit'), 'Can edit')
  assert.equal(linkRoleLabel('OTHER', 'something'), 'Something')
  assert.match(app('imports/ui/components/slate/SlateSharing.jsx'), /<MenuItem key=\{item\.id\} value=\{item\.id\}>\{linkRoleLabel\(item\.id, item\.description\)\}<\/MenuItem>/)
})

test('the icon credit is a small locked credit under the drawing, never one of its notes', () => {
  assert.equal(CREDIT_NOTE_STYLE.fontSize, 9)
  assert.equal(CREDIT_NOTE_WIDTH, 300)
  const nodes = [
    { options: { id: 'a', xPos: 100, yPos: 100, width: 200, height: 100, text: 'S3', image: '/sbimages/icons/aws-icons/simple-storage-service.png' } },
    { options: { id: 'b', xPos: 900, yPos: 400, width: 200, height: 100, text: 'Kafka' } },
  ]
  const legend = creditLegend({ nodes, record: null })
  assert.equal(legend.kind, 'add')
  assert.deepEqual([legend.box.x, legend.box.y, legend.box.width], [100, 540, 300], 'under the drawing, at its left edge')
  const [add] = creditOperations(legend)
  assert.equal(add.style.locked, true)
  assert.equal(add.style.fontSize, 9)
  const update = creditOperations({ kind: 'update', text: 'Icon credits\nx' })
  assert.deepEqual(update.map((op) => op.changes), [{ locked: false, text: 'Icon credits\nx' }, { locked: true }])
  assert.equal(isCreditNote(CREDIT_NOTE_ID), true)
  assert.equal(isCreditNote('a'), false)
  // the preview's list and count leave it out (server/exec/conversation.mjs describeWrites)
  const exec = app('server/exec/conversation.mjs')
  assert.match(exec, /\(op\.ids \|\| \[\]\)\.some\(\(id\) => created\.has\(id\) && !isCreditNote\(id\)\)/)
  assert.match(exec, /if \(before\.has\(id\) && !isCreditNote\(id\)\) restyled\.add\(id\)/)
  assert.match(app('imports/ui/components/stylebar/iconCredits.js'), /isLocked: true,/)
})
