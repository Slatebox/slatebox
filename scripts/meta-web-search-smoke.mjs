#!/usr/bin/env node
// Live check of web search on Meta's Model API (not part of any test suite; it spends a few searches and tokens). It asks
// muse-ember-1.0 one question through plain-chat.mjs's 'meta-responses' mode, the same request course research sends,
// and prints only the HTTP status, the output item types and how many pages it cites: never the key, never the answer.
//
//   META_LLAMA_API_KEY=... node scripts/meta-web-search-smoke.mjs [--model muse-ember-1.0] [--save scripts/fixtures/meta-responses-web-search.json]
//
// --save writes Meta's reply (no key is in it) to refresh the recorded fixture the unit tests read.
import { writeFileSync } from 'node:fs'
import { plainChat, responsesCitations } from '../web/app/server/agent-reach/plain-chat.mjs'

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null }
const apiKey = process.env.META_LLAMA_API_KEY
if (!apiKey) {
  console.error('Set META_LLAMA_API_KEY in the environment.')
  process.exit(2)
}
const model = arg('--model') || 'muse-ember-1.0'
const save = arg('--save')
let status = null
let reply = null
// the real fetch, watched for its status and body (plainChat returns only what it parsed)
const fetchImpl = async (url, init) => {
  const response = await fetch(url, init)
  status = response.status
  reply = await response.clone().json().catch(() => null)
  return response
}
try {
  const out = await plainChat({
    connection: { type: 'meta', baseUrl: 'https://api.meta.ai/v1', apiKey, model },
    system: 'Answer in two sentences and cite the pages you used.',
    user: 'When did Apollo 11 land on the Moon? Search the web.',
    fetchImpl, search: 'meta-responses', maxUses: 2, maxTokens: 2000, retries: 0, timeoutMs: 120000,
  })
  console.log(JSON.stringify({
    status, responseStatus: reply?.status ?? null,
    outputTypes: (Array.isArray(reply?.output) ? reply.output : []).map((item) => item?.type),
    searches: out.searches, citations: out.citations.length, incomplete: out.incomplete,
  }))
} catch (error) {
  // plainChat scrubs the key from its errors
  console.log(JSON.stringify({ status, error: String(error?.message || error).slice(0, 200), citations: responsesCitations(reply).length }))
  process.exitCode = 1
}
if (save && reply) {
  writeFileSync(save, JSON.stringify(reply, null, 2) + '\n')
  console.log(`saved the reply to ${save}`)
}
