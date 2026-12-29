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
const NAME = new RegExp(`(['"\`])(${[...METHODS].map((method) => method.replace('.', '\\.')).join('|')})\\1`, 'g')
const CLOSES = { '(': ')', '[': ']', '{': '}' }

/** Where the bracket around `at` opens, of the kinds in `opens`; -1 for none. */
function around(source, at, opens) {
  let depth = 0
  for (let i = at - 1; i >= 0; i -= 1) {
    if (')]}'.includes(source[i])) depth += 1
    else if ('([{'.includes(source[i])) {
      if (depth) depth -= 1
      else if (opens.includes(source[i])) return i
    }
  }
  return -1
}

/** The end of the bracket that opens at `at`, over strings and brackets inside it. */
function closing(source, at) {
  const open = []
  for (let i = at; i < source.length; i += 1) {
    const char = source[i]
    if (char === "'" || char === '"') { for (i += 1; i < source.length && source[i] !== char && source[i] !== '\n'; i += 1) if (source[i] === '\\') i += 1; continue }
    if (CLOSES[char]) open.push(CLOSES[char])
    else if (char === open.at(-1)) { open.pop(); if (!open.length) return i }
  }
  return source.length
}

/**
 * The places in a source that say a named team's method and name no team: [{ line, method }]. Every quoted name counts,
 * whatever calls it: Meteor.callAsync, applyAsync, a helper, a DDP message, a list handed to page.evaluate or kept for later.
 * What it reads is the call around the name. (A name put together, or CONSTANTS.methods, it does not see.)
 */
export function unnamed(source) {
  const lines = source.split('\n'), found = []
  for (const { 2: method, index } of source.matchAll(NAME)) {
    const line = source.slice(0, index).split('\n').length
    if (/^\s*(\/\/|\/?\*)/.test(lines[line - 1])) continue
    const call = around(source, index, '('), from = call < 0 ? around(source, index, '[{') : call
    if (from >= 0) {
      if (/callForTeam$/.test(source.slice(0, from))) continue
      const asked = source.slice(from, closing(source, from) + 1)
      // users.invite and users.changeRoles read the team from the input's orgId, every other one from teamId
      if (/\bteamId\b/.test(asked) || (method.startsWith('users.') && /\borgId\b/.test(asked))) continue
    }
    // names no team: <why>, on the line or the one above it
    if (/names no team: \S+ \S+/.test(lines.slice(Math.max(0, line - 2), line).join('\n'))) continue
    found.push({ line, method })
  }
  return found
}

test('every script and image test that asks a server for an action of the team names the team', () => {
  const root = new URL('../', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'scripts', 'self-host'], { cwd: root, encoding: 'utf8', maxBuffer: 1e8 })
    .split('\n').filter((file) => /\.m?js$/.test(file) && !/^scripts\/[^/]+\.test\.mjs$/.test(file) && !/\/generated\/|\.(table|cases)\.mjs$/.test(file))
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
    "Meteor.applyAsync('apiTokens.create', [{ name: 'x' }], {})",
    "Meteor.callAsync?.('apiTokens.create', {})",
    'Meteor.callAsync(`apiTokens.create`, {})',
    "await client.slow('canvasConversation.preview', id, 'draw', [], null, null)",
    "call(pages[0], 'apiTokens.create', {})",
    "ws.send(JSON.stringify({ msg: 'method', method: 'apiTokens.create', params: [{}], id }))",
    "page.evaluate(([name, input]) => Meteor.callAsync(name, input), ['apiTokens.create', {}])",
    "const LIST = ['apiTokens.create']",
    "const M = 'apiTokens.create'",
    "Meteor.callAsync('apiTokens.create', { orgId })",
  ]
  const NOT = [
    "Meteor.callAsync('apiTokens.create', { name: 'x' }, { teamId })",
    "await call(person.page, 'apiTokens.create', {\n  name: ')',\n}, { teamId: null })",
    "Meteor.callAsync('apiTokens.list', {})",
    "// names no team: the server must refuse it\nMeteor.callAsync('apiTokens.create', {})",
    "callForTeam('team.export', {})",
    "// Meteor.callAsync('apiTokens.create') is what a page asks",
    "call(page, 'users.invite', { orgId, invites: [] })",
    "page.evaluate(([name, input, team]) => Meteor.callAsync(name, input, team), ['apiTokens.create', {}, { teamId }])",
    "ws.send(JSON.stringify({ msg: 'method', method: 'apiTokens.create', params: [{}, { teamId }], id }))",
  ]
  assert.deepEqual(FOUND.filter((source) => unnamed(source).length !== 1), [])
  assert.deepEqual(NOT.filter((source) => unnamed(source).length), [])
})
