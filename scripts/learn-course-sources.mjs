#!/usr/bin/env node
// Fetches the page every fact of the library's courses names and looks for the phrase copied from it when the fact was
// written (imports/api/common/learn/library-courses, each fact's `check`). Run it before changing a course and now and
// then after: a page that moved or changed its words is a fact to check again, or to drop. Needs the network, so it is
// not part of the test groups.
//
//   node scripts/learn-course-sources.mjs            every fact, one line each; exits 1 when any is not confirmed
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'

const words = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<sup[^>]*class="reference[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#8217;|&rsquo;|’/g, "'").replace(/&quot;|&#8220;|&#8221;/g, '"')
  .replace(/&#8211;|&ndash;|–/g, '-').replace(/\s+/g, ' ')

const pages = new Map()
async function page(url) {
  if (!pages.has(url)) {
    pages.set(url, fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (compatible; source-check/1.0)' }, signal: AbortSignal.timeout(25_000) })
      .then(async (res) => ({ status: res.status, text: words(await res.text()) }), (error) => ({ status: 0, text: '', error: error.message })))
  }
  return pages.get(url)
}

let missing = 0
for (const course of LIBRARY_COURSES) {
  for (const step of course.steps) {
    for (const fact of step.facts || []) {
      const got = await page(fact.source)
      const found = got.text.includes(fact.check.replace(/’/g, "'"))
      if (!found) missing += 1
      console.log(`${found ? 'ok     ' : 'MISSING'} ${course.slug} ${fact.id} ${got.status} ${fact.source}`)
    }
  }
}
console.log(missing ? `${missing} facts not confirmed: check each page, then fix or drop the fact.` : 'Every fact confirmed by its page.')
process.exit(missing ? 1 : 0)
