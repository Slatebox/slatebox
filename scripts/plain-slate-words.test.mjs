import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// Words that differed from page to page (design walk 2026-12-21).
const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')

test('deleting slates names what the buttons do and counts them in plain words', () => {
  for (const file of ['components/DisplaySlates.jsx', 'components/SlateMenu.jsx']) {
    assert.match(ui(file), /key: 'delete', label: 'Delete', return: true \}, \{ key: 'keep', label: [^}]*'Keep it'[^}]*, return: false/, file)
    assert.doesNotMatch(ui(file), /slate\(s\)/, file)
  }
})

test('a library search with no match says what was searched for', () => {
  assert.match(ui('pages/Library.jsx'), /`Nothing matches “\$\{filters\.q\}”` : 'Nothing here yet'/)
})
