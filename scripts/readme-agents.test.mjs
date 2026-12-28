// The repository README leads with agents (growth/github-stars-1216): the first lines say what Slatebox gives an
// agent, the badges show stars, npm and the license, a plain line asks for a star, the Connect your agent table
// has a one-line install for every client people ask about (with honest directory status), and the What agents can
// do table names only tools the MCP server really serves.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { sectionOf } from './check-readme-links.mjs'
import { DIRECTORY_TOOLS } from '../web/app/server/mcp/directory.mjs'

const root = new URL('../', import.meta.url)
const readme = readFileSync(new URL('README.md', root), 'utf8')
const section = (heading) => {
  const start = readme.indexOf('\n' + heading + '\n')
  assert.ok(start >= 0, 'the README has ' + heading)
  const end = readme.indexOf('\n## ', start + heading.length + 1)
  return readme.slice(start, end < 0 ? undefined : end)
}
const rows = (text) => text.split('\n').filter((line) => /^\| \S/.test(line) && !/^\| (---|Client|Tool) /.test(line))

test('the README leads with the agent promise before anything else', () => {
  const firstLines = readme.split('\n').slice(0, 6).join('\n')
  assert.match(firstLines, /\*\*Give your agent a canvas people can edit\.\*\*/)
  assert.ok(readme.indexOf('Give your agent a canvas people can edit') < readme.indexOf('hero.gif'), 'the promise comes before the demo')
})

test('the top badges show stars, npm and the license, each from a file in the repository', () => {
  const top = readme.slice(0, readme.indexOf('hero.gif'))
  for (const [alt, href, file] of [
    ['GitHub stars', 'https://github.com/Slatebox/slatebox', '.github/badges/stars.svg'],
    ['npm: slatebox-mcp', 'https://www.npmjs.com/package/slatebox-mcp', '.github/badges/npm-slatebox-mcp.svg'],
    ['License: MIT', 'LICENSE', '.github/badges/license.svg'],
  ]) {
    assert.ok(top.includes(`<a href="${href}"><img alt="${alt}" src="${file}"></a>`), alt + ' badge above the demo')
    assert.ok(existsSync(new URL(file, root)), file + ' is in the repository')
  }
})

test('the stars badge is refreshed with the other snapshots on every app release', async () => {
  const { BADGES } = await import('./readme-badges.mjs')
  const stars = BADGES.find((b) => b.file === 'stars.svg')
  assert.ok(stars, 'readme-badges.mjs fetches stars.svg')
  assert.match(stars.url, /^https:\/\/img\.shields\.io\/github\/stars\/Slatebox\/slatebox\b/)
})

test('a plain line asks for a star, near the top, never as a popup or a gate', () => {
  const ask = readme.split('\n').find((line) => /please \[star this repo\]\(https:\/\/github\.com\/Slatebox\/slatebox\)/.test(line))
  assert.ok(ask, 'the README asks for a star with a link to the repository')
  assert.ok(readme.indexOf(ask) < readme.indexOf('\n## '), 'the ask sits before the first section')
})

test('Connect your agent has a one-line install for Claude, Claude Code, Cursor, Codex, ChatGPT, self-host and npm', () => {
  const connect = section('## Connect your agent')
  const table = rows(connect)
  const row = (name) => table.find((line) => line.startsWith('| **' + name + '**'))
  assert.match(row('Claude Code'), /`claude mcp add --transport http slatebox https:\/\/app\.slatebox\.com\/mcp`/)
  // Claude's connector directory lists Slatebox (2026-12-16): the row links it, then the custom connector with /mcp/apps
  assert.match(row('Claude'), /find \*\*Slatebox\*\* in \[Claude's connector directory\]\(https:\/\/claude\.ai\/directory\?q=slatebox\) and choose Connect\. Or choose Add custom connector and enter `https:\/\/app\.slatebox\.com\/mcp\/apps`/)
  assert.match(row('Cursor'), /"url": "https:\/\/app\.slatebox\.com\/mcp"/)
  assert.match(row('Codex'), /`codex mcp add slatebox --url https:\/\/app\.slatebox\.com\/mcp`/)
  // the ChatGPT app is still in OpenAI's review: the row says so and gives the developer-mode way in until then
  assert.match(row('ChatGPT'), /in review for ChatGPT's app directory\. Until it is listed: /)
  assert.match(row('Your own Slatebox'), /`npx slatebox install`/)
  assert.match(row('Any MCP client, on your machine'), /`npx -y slatebox-mcp`/)
  assert.match(row('The canvas engine, in your app'), /`npm install slateboxjs`/)
  assert.ok(connect.includes('\n### Run the MCP server on your machine\n'), 'the #run-the-mcp-server-on-your-machine anchor the table links exists')
  assert.ok(readme.includes('\n### Self-host in one command\n'), 'the #self-host-in-one-command anchor the table links exists')
  assert.ok(readme.indexOf('## Connect your agent') < readme.indexOf('## Why it\'s different'), 'installs come before the pitch')
})

test('What agents can do names only tools the MCP server serves, and the directory note matches /mcp/apps', () => {
  const contract = JSON.parse(readFileSync(new URL('web/app/server/actions/generated/contract.json', root), 'utf8'))
  const typed = new Set(contract.actions.map((a) => a.tool?.name).filter(Boolean))
  const directory = new Set(DIRECTORY_TOOLS.map((t) => t.name))
  const table = rows(section('## What agents can do'))
  assert.ok(table.length >= 8, 'a short table of real tools')
  const named = table.map((line) => line.match(/^\| `([a-z_]+)` \| \S/)?.[1])
  assert.ok(named.every(Boolean), 'every row starts with one tool name and says what it does')
  for (const name of named) {
    if (name === 'exec') continue
    assert.ok(typed.has(name), name + ' is a typed tool in the action contract')
    assert.ok(directory.has(name), name + ' is served on /mcp/apps, as the section says')
  }
  // add_comment posts under the signed-in person's name (comments.mjs createdByUserName), never as the agent
  const comment = contract.actions.find((a) => a.tool?.name === 'add_comment')
  assert.match(comment.tool.description, /under the person's name/)
  const commentRow = table.find((line) => line.startsWith('| `add_comment` |'))
  assert.match(commentRow, /under your name/, 'the add_comment row says the comment carries your name')
  assert.doesNotMatch(commentRow, /agent's name|as the agent/, 'the add_comment row never says the comment is the agent\'s')
  assert.ok(named.includes('exec'), 'exec is the way to everything else')
  assert.ok(!directory.has('exec'), 'the directory connector lists all but exec, as the section says')
  assert.match(section('## What agents can do'), /Claude's directory connector lists all of these but `exec`/)
})

test('the link check reads a diagram link as a diagram, and any other # as a section that must be there', () => {
  const drawn = [...readme.matchAll(/href="(https:\/\/app\.slatebox\.com\/draw[^"]+)"/g)].map((m) => m[1])
  assert.ok(drawn.length >= 3, 'the README shows diagrams to open')
  for (const link of drawn) assert.equal(sectionOf(link), '')
  assert.equal(sectionOf('https://docs.slatebox.com/page/#options'), 'options')
  assert.equal(sectionOf('https://app.slatebox.com/draw#help'), 'help')
  assert.equal(sectionOf('https://app.slatebox.com/library#d=1.abc'), 'd=1.abc')
})

// A held change is saved when it is confirmed, with the token that asked for it (server/exec/gate.mjs). So a page says that
// it is held, and that the agent is told to ask, not that it waits for a person.
// The Slatebox agent's own tasks (ask_agent, the n8n and Make "Ask To Draw") are different: only a person approves those.
const PROMISES_A_YES = /\b(remov\w+|delet\w+)[^.|]{0,60}\bwaits? for (a person|you\b|your|the person)|waits? for a person's yes|(waits?|held) for (the|its|your)\s+person('s confirmation| to\s+agree)/i
test('a page says a removal is held until it is confirmed, not that it waits for a person', () => {
  for (const words of ["removing anything waits for a person's yes", 'removing anything waits for your yes', 'deletes wait for your confirmation', "an agent's delete waits for its person to agree", "grades wait for the person's confirmation"]) assert.match(words, PROMISES_A_YES)
  // Nor that a change outside Slatebox is always the person's click: a token with recipes:grant approves one (recipes.decideWrite)
  assert.doesNotMatch(readFileSync(new URL('packages/slatebox-mcp/README.md', root), 'utf8'), /outward writes are always the person's click/)
  assert.doesNotMatch(readFileSync(new URL('docs/agent-tools-cloud.md', root), 'utf8').replace(/\s+/g, ' '), /outward writes are always the person's click/)
  assert.doesNotMatch(readFileSync(new URL('docs/conversation.md', root), 'utf8'), /Nothing leaves until you click/)
  const pages = ['README.md', 'packages/slatebox-mcp/README.md', 'docs/conversation.md', 'docs/courses.md', 'docs/feedback.md', 'docs/private-ideas.md', 'docs/projects.md', 'docs/sharing-safety.md', 'docs/voting.md', 'docs/walkthroughs.md', 'docs/education/google-classroom.md', 'docs/agent-tools-cloud.md', 'web/app/imports/ui/components/profile/DeveloperAccess.jsx']
  for (const page of pages) assert.doesNotMatch(readFileSync(new URL(page, root), 'utf8').replace(/\s+/g, ' '), PROMISES_A_YES, page)
  assert.equal(readme.split('the agent is told to ask you before it removes anything').length - 1, 3)
})

test('the undo_my_edit row says when it works: an import or a new shape always, any other edit once a person lets the agent edit directly, which Slatebox Cloud has off', () => {
  const row = rows(section('## What agents can do')).find((line) => line.startsWith('| `undo_my_edit` |'))
  const cloud = JSON.parse(readFileSync(new URL('web/app/imports/api/pro/pro-figures.json', root), 'utf8'))
  assert.match(row, /newest diagram import or shape change/)
  assert.match(row, /Its other edits too, .*once a person lets that agent edit directly/)
  if (!cloud.agentsEditDirectly) assert.match(row, /self-hosted Slatebox whose admin turns on direct edits/)
})
