#!/usr/bin/env node
// Every link a published README sends people to must answer. The slatebox-mcp README once told
// people to download docs.slatebox.com/assets/downloads/slatebox-mcp-<version>.tgz, which the
// release never copied there, so 0.4.1 and 0.5.x answered 404 on npm and GitHub alike.
//
//   node scripts/check-readme-links.mjs packages/slatebox-mcp/README.md
//
// The npm publish workflow runs this right after publishing (the GitHub Release for the tag is
// made by release.yml at the same moment, so a link is retried for a few minutes before it
// fails). Loopback and example addresses are placeholders, not links, and are skipped.
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// 401 and 405 mean the address is there but wants a token or another method (the hosted /mcp
// endpoint answers a plain GET with 405). Anything else from 400 up, 404 above all, fails.
const answers = (status) => typeof status === 'number' && (status < 400 || status === 401 || status === 405)
const PLACEHOLDER = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?:[:/]|$)|^https?:\/\/[^/]*\.example(?:\.com)?(?:[:/]|$)|[<>{}]/

/** The distinct http(s) links in a Markdown text, in order, without placeholders. */
export function readmeLinks(text) {
  const links = []
  for (const [raw] of text.matchAll(/https?:\/\/[^\s)`"'<>\]]+/g)) {
    const link = raw.replace(/[.,;:]+$/, '')
    if (!PLACEHOLDER.test(link) && !links.includes(link)) links.push(link)
  }
  return links
}

async function status(link) {
  for (const method of ['HEAD', 'GET']) {
    try {
      const res = await fetch(link, { method, redirect: 'follow', headers: { 'user-agent': 'slatebox-readme-link-check' } })
      if (answers(res.status) || method === 'GET') return res.status
    } catch (error) {
      if (method === 'GET') return String(error?.cause?.code || error?.message || error)
    }
  }
}

async function main() {
  const file = process.argv[2] || 'packages/slatebox-mcp/README.md'
  const attempts = Number(process.env.README_LINK_ATTEMPTS || 10)
  const waitMs = Number(process.env.README_LINK_WAIT_MS || 30000)
  const links = readmeLinks(await readFile(file, 'utf8'))
  const failed = []
  for (const link of links) {
    let last
    for (let i = 1; i <= attempts; i++) {
      last = await status(link)
      if (answers(last)) break
      if (i < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
    const ok = answers(last)
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${last} ${link}`)
    if (!ok) failed.push(link)
  }
  if (failed.length) {
    console.error(`::error::${file}: ${failed.length} link(s) do not answer: ${failed.join(' ')}`)
    process.exit(1)
  }
  console.log(`${file}: all ${links.length} links answer.`)
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()
