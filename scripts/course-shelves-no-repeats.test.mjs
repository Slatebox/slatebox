import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { shelvesWithoutRepeats } from '../web/app/imports/ui/components/learn/catalog/catalogCopy.mjs'

const shelf = (id, ...ids) => ({ id, title: id, courses: ids.map((course) => ({ id: course })) })
const shown = (shelves) => shelvesWithoutRepeats(shelves).map((s) => [s.id, s.courses.map((c) => c.id).join('')])

test('no course is on two shelves in a row, and each shelf keeps its order', () => {
  assert.deepEqual(shown([shelf('picks', 'a', 'b', 'c'), shelf('trending', 'b', 'd', 'a', 'e'), shelf('new', 'e', 'a', 'f')]), [['picks', 'abc'], ['trending', 'de'], ['new', 'af']])
})

test('a shelf with only the courses above it is not drawn, and the next is compared with what is drawn', () => {
  assert.deepEqual(shown([shelf('picks', 'a', 'b'), shelf('trending', 'b', 'a'), shelf('new', 'a', 'c')]), [['picks', 'ab'], ['new', 'c']])
  assert.deepEqual(shown([]), [])
  assert.deepEqual(shown(undefined), [])
})

test('/courses draws them, See all still asks the server for the whole shelf', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Courses.jsx', import.meta.url), 'utf8')
  assert.match(page, /shelvesWithoutRepeats\(home\?\.shelves\)/)
  assert.match(page, /shelves\.slice\(0, shelvesShown\)\.map/)
  assert.match(page, /onSeeAll=\{\(\) => setFilters\(\{ shelf: shelf\.id, topic: null, q: '' \}\)\}/)
})
