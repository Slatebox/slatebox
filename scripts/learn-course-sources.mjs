#!/usr/bin/env node
// Fetches the page every fact of the library's courses names and looks for the phrase copied from it when the fact was
// written (imports/api/common/learn/library-courses, each fact's `check`). A course with a guided script (course v2)
// has its artifacts, quotes and videos checked too: each artifact's page must answer and hold its `check`, each quote
// must be on its source page verbatim (25 words or fewer), and each video's publisher must still answer for it with the
// same title and publisher (YouTube's and Vimeo's oEmbed), its watch page must answer 200, and the publisher must be an
// organization the course's confirmed artifacts name or one on the allowlist. The checking is
// web/app/server/learn/source-verify.mjs, the same checker the public course builder uses, so there is one. Run it
// before changing a course and now and then after: a page that moved or changed its words is a fact to check again, or
// to drop. Needs the network, so it is not part of the test groups.
//
//   node scripts/learn-course-sources.mjs            every fact, artifact, quote and video, one line each; exits 1 when any is not confirmed
//   node scripts/learn-course-sources.mjs --write-fixture scripts/fixtures/learn-course-sources.json
//                                                    the same, and what each page and video answered, kept for the
//                                                    offline tests (scripts/learn-course-v2.test.mjs): no dead link ships
//   node scripts/learn-course-sources.mjs --only <slug> [--only <slug>] --merge-fixture scripts/fixtures/learn-course-sources.json
//                                                    just these courses, their answers merged into the fixture (the other
//                                                    courses keep the answers they were checked with)
// A code card (an exhibit's code) is checked too: its file is fetched as published and every line on the card must be
// that file's line, character for character, from the card's first line number on (no line is ever retyped).
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { createSourceVerifier } from '../web/app/server/learn/source-verify.mjs'
import { readFileSync, writeFileSync } from 'node:fs'

/** Every artifact a script cites, each once by its address. */
const scriptArtifacts = (script) => [...new Map(script.steps.flatMap((step) => (step.kind === 'exhibit' ? step.artifacts : step.kind === 'artifact' ? [step.artifact] : [])).map((a) => [a.url, a])).values()]

const argAfter = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null)
const only = process.argv.flatMap((arg, i) => (arg === '--only' ? [process.argv[i + 1]] : []))
const mergeAt = argAfter('--merge-fixture')
const fixtureAt = argAfter('--write-fixture') || mergeAt
const fixture = { checkedAt: new Date().toISOString().slice(0, 10), facts: {}, artifacts: {}, quotes: {}, videos: {}, code: {} }
const verifier = createSourceVerifier()

let missing = 0
const report = (ok, line) => {
  if (!ok) missing += 1
  console.log(`${ok ? 'ok     ' : 'MISSING'} ${line}`)
}

for (const course of LIBRARY_COURSES.filter((entry) => !only.length || only.includes(entry.slug))) {
  for (const step of course.steps) {
    for (const fact of step.facts || []) {
      const seen = await verifier.checkFact(fact)
      fixture.facts[fact.source] = { status: seen.status, confirmed: seen.confirmed && (fixture.facts[fact.source]?.confirmed ?? true) }
      report(seen.confirmed, `${course.slug} ${fact.id} ${seen.status} ${fact.source}`)
    }
  }
  if (!course.script) continue
  const citedOrgs = []
  for (const artifact of scriptArtifacts(course.script)) {
    const seen = await verifier.checkArtifact(artifact)
    if (seen.confirmed && artifact.org) citedOrgs.push(artifact.org)
    fixture.artifacts[artifact.url] = { status: seen.status, check: artifact.check, confirmed: seen.confirmed }
    report(seen.confirmed, `${course.slug} artifact ${artifact.id} ${seen.status} ${artifact.url}`)
  }
  for (const step of course.script.steps) {
    if (step.kind === 'exhibit' && step.quote) {
      const seen = await verifier.checkQuote(step.quote)
      fixture.quotes[step.id] = { source: step.quote.source, status: seen.status, confirmed: seen.confirmed }
      report(seen.confirmed, `${course.slug} quote ${step.id} ${seen.status} ${step.quote.source}${seen.reason === 'quote_long' ? ' (over 25 words)' : ''}`)
    }
    if (step.kind === 'exhibit' && step.code) {
      const seen = await verifier.checkCode(step.code)
      fixture.code[step.id] = { url: step.code.url, from: step.code.from, lines: step.code.lines.length, status: seen.status, confirmed: seen.confirmed }
      report(seen.confirmed, `${course.slug} code ${step.id} ${seen.status} ${step.code.url} lines ${step.code.from}-${step.code.from + step.code.lines.length - 1}${seen.line ? ` (line ${seen.line} differs)` : ''}`)
    }
    if (step.kind === 'video') {
      const seen = await verifier.checkVideo(step.media, { citedOrgs })
      fixture.videos[step.media.url] = { status: seen.status, title: seen.title, publisher: seen.publisher, confirmed: seen.confirmed }
      const said = seen.title ? `"${seen.title}" by ${seen.publisher}` : 'no oEmbed answer'
      report(seen.confirmed, `${course.slug} video ${step.id} ${seen.status} ${step.media.url} ${said}${seen.reason === 'publisher_unknown' ? ' (publisher not cited and not on the allowlist)' : ''}`)
    }
  }
}
if (fixtureAt) {
  // merging: the courses checked now replace their own answers; every other course keeps what it was checked with
  const kept = mergeAt ? JSON.parse(readFileSync(mergeAt, 'utf8')) : {}
  const out = mergeAt ? { ...kept } : fixture
  if (mergeAt) for (const part of ['facts', 'artifacts', 'quotes', 'videos', 'code']) out[part] = { ...(kept[part] || {}), ...fixture[part] }
  writeFileSync(fixtureAt, JSON.stringify(out, null, 2) + '\n')
}
console.log(missing ? `${missing} not confirmed: check each page, then fix or drop it.` : 'Every fact, artifact, quote, video and code card confirmed by its page.')
process.exit(missing ? 1 : 0)
