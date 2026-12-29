// A script or an image test that asks a running server for an action of the team names the team, as every page does (web/app/
// server/teams/named-team.mjs): the server refuses one that names none, and these run rarely, some only once an image is out.
// (scripts/*.test.mjs are not read here: they run the app's own methods in every suite, so one that names no team is red there.)
// Run: node --test scripts/named-team-callers.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { NAMED, flat } from './named-team.table.mjs'

// what a page asks for (the rest a token does, which names its own team)
const METHODS = new Set([...flat(NAMED.money), ...flat(NAMED.rights)])
const PAIR = { '(': ')', '[': ']', '{': '}' }

/** The end of the bracket that opens at `at`, over strings and brackets inside it. */
function closing(source, at) {
  const open = []
  for (let i = at; i < source.length; i += 1) {
    const char = source[i]
    if (char === "'" || char === '"') { for (i += 1; i < source.length && source[i] !== char && source[i] !== '\n'; i += 1) if (source[i] === '\\') i += 1; continue }
    if (PAIR[char]) open.push(PAIR[char])
    else if (char === open.at(-1)) { open.pop(); if (!open.length) return i }
  }
  return source.length
}

/** The calls in a source that ask for a named team's method and name no team: [{ line, method }]. */
export function unnamed(source) {
  const lines = source.split('\n'), found = []
  for (const { 0: whole, 1: callee, 2: method, index } of source.matchAll(/([\w$.]*(?:call|asPerson)\w*)\((?:\s*[\w$.]+\s*,)?\s*['"]([\w.]+)['"]/gi)) {
    if (!METHODS.has(method) || /callForTeam$/.test(callee)) continue
    const line = source.slice(0, index).split('\n').length
    const asked = source.slice(index, closing(source, index + whole.indexOf('(')) + 1)
    if (/\b(teamId|orgId)\b/.test(asked)) continue
    // names no team: <why>, on the line or the one above it
    if (/names no team: \S+ \S+/.test(lines.slice(Math.max(0, line - 2), line).join('\n'))) continue
    found.push({ line, method })
  }
  return found
}

test('every script and image test that asks a server for an action of the team names the team', () => {
  const root = new URL('../', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'scripts', 'self-host'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((file) => /\.m?js$/.test(file) && !/^scripts\/[^/]+\.test\.mjs$/.test(file) && !/\/generated\//.test(file))
  assert.ok(files.length > 200, `only ${files.length} files read`)
  const missing = files.flatMap((file) => unnamed(readFileSync(new URL(file, root), 'utf8')).map(({ line, method }) => `${file}:${line} ${method}`))
  assert.deepEqual(missing, [], 'name the team the page shows, { teamId: Meteor.user()?.orgId ?? null }, beside the input; or say "names no team: <why>" on the line')
})

test('the reader finds a call that names none, over lines and through a helper, and passes one that does or says why not', () => {
  const FOUND = [
    "Meteor.callAsync('apiTokens.create', { name: 'x' })",
    "await call(person.page, 'apiTokens.create', { name: 'x' })",
    "page.evaluate(() => window.Meteor.callAsync('teamScim.createToken', {\n  name: 'x',\n}))\nconst teamId = 1",
    'Meteor.callAsync("wallet.refund")',
  ]
  const NOT = [
    "Meteor.callAsync('apiTokens.create', { name: 'x' }, { teamId })",
    "await call(person.page, 'apiTokens.create', {\n  name: ')',\n}, { teamId: null })",
    "Meteor.callAsync('apiTokens.list', {})",
    "// names no team: the server must refuse it\nMeteor.callAsync('apiTokens.create', {})",
    "callForTeam('team.export', {})",
    "const list = ['apiTokens.create']",
  ]
  assert.deepEqual(FOUND.filter((source) => unnamed(source).length !== 1), [])
  assert.deepEqual(NOT.filter((source) => unnamed(source).length), [])
})
