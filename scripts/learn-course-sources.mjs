#!/usr/bin/env node
// Fetches the page every fact of the library's courses names and looks for the phrase copied from it when the fact was
// written (imports/api/common/learn/library-courses, each fact's `check`). A course with a guided script (course v2)
// has its artifacts, quotes and videos checked too: each artifact's page must answer and hold its `check`, each quote
// must be on its source page, and each video's publisher must still answer for it with the same title and publisher
// (YouTube's and Vimeo's oEmbed) and its watch page must answer 200. Run it before changing a course and now and then
// after: a page that moved or changed its words is a fact to check again, or to drop. Needs the network, so it is not
// part of the test groups.
//
//   node scripts/learn-course-sources.mjs            every fact, artifact, quote and video, one line each; exits 1 when any is not confirmed
//   node scripts/learn-course-sources.mjs --write-fixture scripts/fixtures/learn-course-sources.json
//                                                    the same, and what each page and video answered, kept for the
//                                                    offline tests (scripts/learn-course-v2.test.mjs): no dead link ships
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { writeFileSync } from 'node:fs'

/** Every artifact a script cites, each once by its address. */
const scriptArtifacts = (script) => [...new Map(script.steps.flatMap((step) => (step.kind === 'exhibit' ? step.artifacts : step.kind === 'artifact' ? [step.artifact] : [])).map((a) => [a.url, a])).values()]

const fixtureAt = process.argv.includes('--write-fixture') ? process.argv[process.argv.indexOf('--write-fixture') + 1] : null
const fixture = { checkedAt: new Date().toISOString().slice(0, 10), facts: {}, artifacts: {}, quotes: {}, videos: {} }

const words = (html) => html
  .replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
  .replace(/<sup[^>]*class="reference[\s\S]*?<\/sup>/gi, '').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&#x27;|&#8217;|&rsquo;|’/g, "'").replace(/&quot;|&#8220;|&#8221;|“|”/g, '"')
  .replace(/&#8211;|&ndash;|–/g, '-').replace(/\s+/g, ' ')
const plain = (text) => String(text).replace(/[’‘]/g, "'").replace(/[“”]/g, '"')
const UA = { 'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36' }

const pages = new Map()
// a page behind a bot check now and then answers with a challenge: it is fetched again, up to three times
async function load(url) {
  for (let i = 0; i < 3; i += 1) {
    const got = await fetch(url, { headers: UA, signal: AbortSignal.timeout(25_000) })
      .then(async (res) => ({ status: res.status, text: words(await res.text()) }), (error) => ({ status: 0, text: '', error: error.message }))
    if (got.status === 200 && got.text.length > 600) return got
    if (i === 2) return got
    await new Promise((resolve) => setTimeout(resolve, 1500))
  }
}
const page = (url) => {
  if (!pages.has(url)) pages.set(url, load(url))
  return pages.get(url)
}

let missing = 0
const report = (ok, line) => {
  if (!ok) missing += 1
  console.log(`${ok ? 'ok     ' : 'MISSING'} ${line}`)
}

async function oembed(media) {
  const at = media.provider === 'vimeo' ? `https://vimeo.com/api/oembed.json?url=${encodeURIComponent(media.url)}` : `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(media.url)}`
  return fetch(at, { headers: UA, signal: AbortSignal.timeout(25_000) }).then((res) => (res.ok ? res.json() : null), () => null)
}

for (const course of LIBRARY_COURSES) {
  for (const step of course.steps) {
    for (const fact of step.facts || []) {
      const got = await page(fact.source)
      const ok = got.text.includes(plain(fact.check))
      fixture.facts[fact.source] = { status: got.status, confirmed: ok && (fixture.facts[fact.source]?.confirmed ?? true) }
      report(ok, `${course.slug} ${fact.id} ${got.status} ${fact.source}`)
    }
  }
  if (!course.script) continue
  for (const artifact of scriptArtifacts(course.script)) {
    const got = await page(artifact.url)
    const ok = got.status === 200 && got.text.includes(plain(artifact.check))
    fixture.artifacts[artifact.url] = { status: got.status, check: artifact.check, confirmed: ok }
    report(ok, `${course.slug} artifact ${artifact.id} ${got.status} ${artifact.url}`)
  }
  for (const step of course.script.steps) {
    if (step.kind === 'exhibit' && step.quote) {
      const got = await page(step.quote.source)
      const ok = got.text.includes(plain(step.quote.check))
      fixture.quotes[step.id] = { source: step.quote.source, status: got.status, confirmed: ok }
      report(ok, `${course.slug} quote ${step.id} ${got.status} ${step.quote.source}`)
    }
    if (step.kind === 'video') {
      const said = await oembed(step.media)
      const watch = await fetch(step.media.url, { headers: UA, signal: AbortSignal.timeout(25_000) }).then((res) => res.status, () => 0)
      const same = said && plain(said.title) === plain(step.media.title) && said.author_name === step.media.publisher
      fixture.videos[step.media.url] = { status: watch, title: said?.title ?? null, publisher: said?.author_name ?? null, confirmed: Boolean(same && watch === 200) }
      report(same && watch === 200, `${course.slug} video ${step.id} ${watch} ${step.media.url} ${said ? `"${said.title}" by ${said.author_name}` : 'no oEmbed answer'}`)
    }
  }
}
if (fixtureAt) writeFileSync(fixtureAt, JSON.stringify(fixture, null, 2) + '\n')
console.log(missing ? `${missing} not confirmed: check each page, then fix or drop it.` : 'Every fact, artifact, quote and video confirmed by its page.')
process.exit(missing ? 1 : 0)
