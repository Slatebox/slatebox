// What npm shows for the slatebox package (agents A11, 2026-12-11): the README's opening is what npm search snippets and
// agents read first, so it says what Slatebox is (the one description, slatebox-description.mjs) before the install
// mechanics, and then gives the command. Nothing here publishes anything.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { SLATEBOX_DESCRIPTION } from '../../../web/app/imports/api/common/slatebox-description.mjs'

const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

test('the README opens with the one description in bold, then the one command', () => {
  const [title, opening, next, fence] = readme.split(/\n\n/)
  assert.equal(title, '# slatebox')
  assert.equal(opening, `**${SLATEBOX_DESCRIPTION}**`)
  assert.match(next, /^Run your own Slatebox with one command/)
  assert.equal(fence, '```sh\nnpx slatebox install\n```')
  // the canonical sentence says what it is: a team canvas and an online whiteboard, free and open source
  for (const words of ['free, open-source (MIT)', 'team canvas for people and agents', 'online whiteboard']) assert.ok(opening.includes(words), words)
})

test('npm sends the README, and the package says it is open source in its words and its license', () => {
  assert.ok(manifest.files.includes('README.md'))
  assert.equal(manifest.license, 'MIT')
  assert.match(manifest.description, /open-source whiteboard for your team and agents/)
  for (const keyword of ['whiteboard', 'open-source', 'self-hosted']) assert.ok(manifest.keywords.includes(keyword), keyword)
})
