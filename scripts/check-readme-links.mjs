#!/usr/bin/env node
// Every link a published README sends people to must answer. The slatebox-mcp README once told
// people to download docs.slatebox.com/assets/downloads/slatebox-mcp-<version>.tgz, which the
// release never copied there, so 0.4.1 and 0.5.x answered 404 on npm and GitHub alike.
//
//   node scripts/check-readme-links.mjs packages/slatebox-mcp/README.md [more.md ...]
//
// A link with a #section must also land on that section: self-host/COMPOSE-KIT.md once sent
// people to docs.slatebox.com sections (and a release-tools archive) that no longer existed.
// CI (ci.yml, informational) checks README.md and self-host/COMPOSE-KIT.md on every push.
//
// The npm publish workflow runs this right after publishing (the GitHub Release for the tag is
// made by release.yml at the same moment, so a link is retried for a few minutes before it
// fails). Loopback and example addresses are placeholders, not links, and are skipped.
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

// 401 and 405 mean the address is there but wants a token or another method (the hosted /mcp
// endpoint answers a plain GET with 405). Anything else from 400 up, 404 above all, fails.
const answers = (status) => typeof status === 'number' && (status < 400 || status === 401 || status === 405)
// 429 is the host throttling this runner (github.com does it to Actions addresses), not an answer about the link:
// when every attempt is throttled the link is reported as not checked, never as passing and never as dead.
export const throttled = (status) => status === 429
/** → 'ok' | 'unchecked' (only throttled answers) | 'fail' for the last status of a link's attempts. */
export function verdict(status) {
  return answers(status) ? 'ok' : throttled(status) ? 'unchecked' : 'fail'
}
// claude.ai answers every script with 403 (a bot wall in front of the page; a browser gets the page), so its 403 says
// nothing about the link, like a 429: not checked, a warning. Any other answer from it (404 above all) still fails.
// The README links the Slatebox plugin's page in Claude's plugin directory (2026-12-14).
const BOT_WALLED = /^https:\/\/claude\.ai\//
export const botWalled = (link, status) => status === 403 && BOT_WALLED.test(link)
/** verdict() for one link: a bot-walled host's 403 is 'unchecked'. */
export function verdictFor(link, status) {
  return botWalled(link, status) ? 'unchecked' : verdict(status)
}
// A host without a dot (http://inference:8080) is a name on someone's own network, not a link.
const PLACEHOLDER = /^https?:\/\/(?:127\.0\.0\.1|localhost|\[::1\]|[a-z0-9-]+)(?:[:/]|$)|^https?:\/\/[^/]*\.example(?:\.com)?(?:[:/]|$)|[<>{}]/

/** The distinct http(s) links in a Markdown text, in order, without placeholders. Addresses in a
 * fenced code block are settings for an API (a provider's base URL), not pages to open. */
export function readmeLinks(text) {
  const links = []
  for (const [raw] of text.replace(/^```[^\n]*\n[\s\S]*?^```/gm, '').matchAll(/https?:\/\/[^\s)`"'<>\]]+/g)) {
    const link = raw.replace(/[.,;:]+$/, '')
    if (!PLACEHOLDER.test(link) && !links.includes(link)) links.push(link)
  }
  return links
}

/** The section a link names, or ''. A diagram link (/draw#d=1.<the diagram>) carries its drawing there, not a section. */
export function sectionOf(link) {
  const url = new URL(link)
  return url.pathname === '/draw' && /^#d=\d+\./.test(url.hash) ? '' : url.hash.slice(1)
}

/** Whether a fetched page has the section a #fragment names (GitHub prefixes "user-content-"). */
export function hasSection(html, fragment) {
  const id = decodeURIComponent(fragment).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`\\b(?:id|name)=["']?(?:user-content-)?${id}["'\\s>]`, 'i').test(html)
}

// npm's package pages refuse scripts (403); the registry answers for the same package.
const npmPage = /^https:\/\/www\.npmjs\.com\/package\/((?:@[^/]+\/)?[^/?#]+)\/?$/

async function status(link) {
  const pkg = link.match(npmPage)
  if (pkg) link = `https://registry.npmjs.org/${pkg[1]}`
  const fragment = sectionOf(link)
  if (fragment) {
    try {
      const res = await fetch(link, { redirect: 'follow', headers: { 'user-agent': 'slatebox-readme-link-check' } })
      if (!answers(res.status)) return res.status
      return hasSection(await res.text(), fragment) ? res.status : `${res.status}, no #${fragment}`
    } catch (error) {
      return String(error?.cause?.code || error?.message || error)
    }
  }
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
  const files = process.argv.slice(2)
  if (!files.length) files.push('packages/slatebox-mcp/README.md')
  let failedFiles = 0
  for (const file of files) if (!(await checkFile(file))) failedFiles++
  if (failedFiles) process.exit(1)
}

async function checkFile(file) {
  const attempts = Number(process.env.README_LINK_ATTEMPTS || 10)
  const waitMs = Number(process.env.README_LINK_WAIT_MS || 30000)
  const links = readmeLinks(await readFile(file, 'utf8'))
  const failed = []
  for (const link of links) {
    let last
    for (let i = 1; i <= attempts; i++) {
      last = await status(link)
      if (answers(last) || botWalled(link, last)) break
      if (i < attempts) await new Promise((resolve) => setTimeout(resolve, waitMs))
    }
    const said = verdictFor(link, last)
    const why = botWalled(link, last) ? 'the host refuses scripts' : 'throttled on every attempt'
    console.log(`${said === 'ok' ? 'ok  ' : said === 'unchecked' ? 'WARN' : 'FAIL'} ${last} ${link}${said === 'unchecked' ? ` (${why}: not checked)` : ''}`)
    if (said === 'unchecked') console.log(`::warning::${file}: ${link} answered ${last} (${why}); not checked`)
    if (said === 'fail') failed.push(link)
  }
  if (failed.length) {
    console.error(`::error::${file}: ${failed.length} link(s) do not answer: ${failed.join(' ')}`)
    return false
  }
  console.log(`${file}: all ${links.length} links answer.`)
  return true
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main()
