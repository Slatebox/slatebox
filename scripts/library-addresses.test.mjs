// Short addresses into the library (app.slatebox.com/presentations answered 404, 2026-12-26): /presentations is the library
// with Presentations chosen, as /infographics is the library in the infographic format and /learn its Courses.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { pageRobots } from '../web/app/server/seo/noindex-routes.mjs'
import { readGalleryQuery } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

test('/presentations is a page, listed as /infographics is, never a 404', async () => {
  for (const path of ['/presentations', '/presentations/', '/infographics']) {
    assert.deepEqual(await pageRobots(path), { status: null, header: null, meta: '' }, path)
  }
})

test('/presentations opens the library with Presentations chosen, keeping a topic or search from the address', async () => {
  const { presentationsPath } = await import('../web/app/imports/ui/components/library/gallery/presentations-path.mjs')
  assert.equal(presentationsPath(''), '/library?kind=presentation')
  assert.equal(presentationsPath('category=plan'), '/library?category=plan&kind=presentation')
  assert.equal(presentationsPath('?q=okr&format=infographic&kind=course'), '/library?q=okr&kind=presentation', 'a search of their own is kept; another kind or format is not')
  assert.deepEqual(readGalleryQuery(presentationsPath('q=okr').split('?')[1]), { kind: 'presentation', category: null, sort: 'new', q: 'okr' })
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/presentations" element={<PresentationsCatalog \/>} \/>/)
  assert.match(routes, /function PresentationsCatalog\(\) {[^}]*presentationsPath\(params\.toString\(\)\)/)
})
