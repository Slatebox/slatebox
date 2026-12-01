#!/usr/bin/env node
// The recall eval for picture or document to diagram: the 20 diagrams of the eval set
// (web/app/server/ai-control/evals/vision-set.mjs), each rendered as a screenshot and as a hand-drawn
// sketch (40 pictures), sent to a running app's slates.importDiagram with planOnly (POST
// /api/v1/slates/import-diagram), so the model is whatever that app binds to "Turning pictures and
// documents into diagrams" in Admin › AI control; this script names no model and holds no key but the
// person's API token. Each draft it answers is scored for note and line recall (vision.mjs recallOf);
// the run passes when both means reach RECALL_BAR (notes 0.9, lines 0.75). Nothing is drawn: planOnly
// makes no slate. Each picture is one agent request on the token's account.
//
//   SLATEBOX_TOKEN=... node scripts/evals/picture-to-diagram/live.mjs --origin https://test.slatebox.com \
//     [--only signup,org] [--styles screenshot,sketch] [--concurrency 3] [--out report.json] [--shots dir]
// Exit code: 0 when the set passes, else 1.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { RECALL_BAR, VISION_SET, expectedOf, scoreSet, svgOf } from '../../../web/app/server/ai-control/evals/vision-set.mjs'
import { recallOf } from '../../../web/app/server/diagram-import/vision.mjs'

const { values: args } = parseArgs({
  options: {
    origin: { type: 'string', default: process.env.SLATEBOX_ORIGIN || 'http://127.0.0.1:3000' },
    only: { type: 'string', default: '' },
    styles: { type: 'string', default: 'screenshot,sketch' },
    concurrency: { type: 'string', default: '3' },
    out: { type: 'string', default: '' },
    shots: { type: 'string', default: '' },
  },
})
const token = process.env.SLATEBOX_TOKEN
if (!token) {
  console.error('Set SLATEBOX_TOKEN to an API token with slates:write (Profile › API tokens).')
  process.exit(2)
}
const sharp = createRequire(new URL('../../../web/app/package.json', import.meta.url))('sharp')
const only = new Set(args.only.split(',').filter(Boolean))
const items = VISION_SET.filter((item) => !only.size || only.has(item.id))
const cases = items.flatMap((item) => args.styles.split(',').filter(Boolean).map((style) => ({ item, style })))
if (args.shots) mkdirSync(args.shots, { recursive: true })

async function run({ item, style }) {
  const png = await sharp(Buffer.from(svgOf(item, style).svg)).png().toBuffer()
  if (args.shots) writeFileSync(join(args.shots, `${item.id}-${style}.png`), png)
  const started = Date.now()
  const res = await fetch(new URL('/api/v1/slates/import-diagram', args.origin), {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json', 'user-agent': 'slatebox-probe/1 picture-eval' },
    body: JSON.stringify({ fileName: `${item.id}.png`, data: png.toString('base64'), planOnly: true }),
  })
  const body = await res.json().catch(() => ({}))
  const ms = Date.now() - started
  if (!res.ok) return { id: item.id, style, ms, error: `${res.status} ${body.code || ''} ${body.detail || body.message || ''}`.trim(), recall: { notes: 0, lines: 0 } }
  const recall = recallOf(body.draft, expectedOf(item))
  return { id: item.id, style, ms, recall: { notes: recall.notes, lines: recall.lines }, missed: expectedOf(item).notes.filter((n) => !recall.foundNotes.includes(n)), cost: body.cost ?? null }
}

const results = []
const queue = [...cases]
await Promise.all(Array.from({ length: Math.max(1, Number(args.concurrency) || 1) }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const result = await run(next)
    results.push(result)
    console.log(`${result.id} ${result.style}: notes ${(result.recall.notes * 100).toFixed(0)}% lines ${(result.recall.lines * 100).toFixed(0)}% ${result.ms} ms${result.error ? ' ' + result.error : ''}`)
  }
}))
const score = scoreSet(results)
console.log(`\nmean note recall ${(score.notes * 100).toFixed(1)}% (bar ${RECALL_BAR.notes * 100}%), mean line recall ${(score.lines * 100).toFixed(1)}% (bar ${RECALL_BAR.lines * 100}%): ${score.passed ? 'PASS' : 'FAIL'}`)
if (args.out) writeFileSync(args.out, JSON.stringify({ origin: args.origin, at: new Date().toISOString(), score, results }, null, 2))
process.exit(score.passed ? 0 : 1)
