#!/usr/bin/env node
// The README's counts come from the manifest (agent surface audit 2026-12-14, C4). The published README said "about ten
// core typed tools" and named ten (show_course was the eleventh), "six prompts" (build_course was the seventh) and
// "26 typed slate tools" at /mcp/apps (the directory profile serves more). Each count now sits between two HTML comments
// (<!-- gen:NAME -->…<!-- /gen:NAME -->, hidden on npm and GitHub) and is written from generated/exec-tool.json and the
// directory profile's list (web/app/server/mcp/directory.mjs DIRECTORY_TOOLS).
//
//   node packages/slatebox-mcp/scripts/readme-counts.mjs           rewrite the README
//   node packages/slatebox-mcp/scripts/readme-counts.mjs --check   exit 1 when the README is out of date
//
// scripts/generate-action-contract.mjs runs it after it writes the generated files; test/packaging.test.js checks it.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = new URL('../', import.meta.url)
export const README = new URL('README.md', here)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
/** A count as the README says it: a word up to twelve, digits past it. */
export const countWord = (n) => WORDS[n] ?? String(n)
const listed = (items) => (items.length < 2 ? items.join('') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`)

/** The facts the README states, from the manifest (exec-tool.json's shape) and the directory profile's tool names. */
export function readmeFacts(tools, directoryNames) {
  const core = tools.typed.filter((tool) => tool.core).map((tool) => tool.name)
  return {
    'core-count': countWord(core.length),
    'core-names': listed(core.map((name) => `\`${name}\``)),
    'prompt-count': countWord(tools.prompts.length),
    // "Mind map of a topic" says itself as "mind map of a topic"
    'prompt-names': tools.prompts.map((prompt) => prompt.title.charAt(0).toLowerCase() + prompt.title.slice(1)).join(', '),
    'apps-count': String(directoryNames.length),
  }
}

/** The README with every gen span rewritten; throws when a span the facts name is missing. */
export function renderReadme(text, facts) {
  let out = text
  for (const [name, value] of Object.entries(facts)) {
    const span = new RegExp(`(<!-- gen:${name} -->)[\\s\\S]*?(<!-- /gen:${name} -->)`, 'g')
    if (!span.test(out)) throw new Error(`README.md has no <!-- gen:${name} --> span`)
    out = out.replace(span, (_, open, close) => `${open}${value}${close}`)
  }
  return out
}

/** The facts for this repository: the package's generated manifest and the hosted directory profile. */
export async function repoFacts() {
  const tools = JSON.parse(readFileSync(new URL('generated/exec-tool.json', here), 'utf8'))
  const { DIRECTORY_TOOLS } = await import('../../../web/app/server/mcp/directory.mjs')
  return readmeFacts(tools, DIRECTORY_TOOLS.map((tool) => tool.name))
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const text = readFileSync(README, 'utf8')
  const next = renderReadme(text, await repoFacts())
  if (process.argv.includes('--check')) {
    if (next !== text) {
      console.error('packages/slatebox-mcp/README.md: counts are out of date. Run node packages/slatebox-mcp/scripts/readme-counts.mjs')
      process.exit(1)
    }
  } else if (next !== text) writeFileSync(README, next)
}
