#!/usr/bin/env node
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License.
//
// Checks a Mermaid diagram and writes the link that opens it as an editable slate. Node 18 or later, nothing to install,
// and no network: the diagram is packed into the part of the link after the #, which a browser keeps to itself.
//
//   node link.mjs diagram.mmd --title "Checkout architecture"
//   node link.mjs - --title "Checkout architecture" < diagram.mmd
//
//   --open            also open the link in this computer's browser
//   --origin <url>    a self-hosted Slatebox (or SLATEBOX_ORIGIN); https://app.slatebox.com when not given
//   --roles           list the roles a box can have, and stop
//
// The link is the only thing on standard output. What was read, and advice on how it will look, goes to standard error.
// Exit 1: the diagram or an option is wrong (the sentence says what to change).
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { deflateRawSync } from 'node:zlib'
import { DRAW_LIMITS, readDrawLink } from './reader/draw-link/read.mjs'
import { DRAWN_KINDS, readDiagram, sizeOf } from './reader/draw-link/diagram.mjs'
import { ROLE_LOOKS } from './reader/architecture/roles.mjs'

const CLOUD = 'https://app.slatebox.com'
// Past this, a chat app or a terminal may cut the link short.
const LONG_LINK = 8000

const fail = (message) => { console.error(message); process.exit(1) }

function options(argv) {
  const found = { file: null, title: '', origin: process.env.SLATEBOX_ORIGIN || CLOUD, open: false, roles: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--open' || arg === '--roles') found[arg.slice(2)] = true
    else if (arg === '--title' || arg === '--origin') {
      i += 1
      if (argv[i] === undefined) fail(`${arg} needs a value.`)
      found[arg.slice(2)] = argv[i]
    } else if (arg.startsWith('--')) fail(`Unknown option ${arg}.`)
    else if (found.file === null) found.file = arg
    else fail('Give one diagram at a time.')
  }
  return found
}

function drawPage(origin) {
  let url
  try { url = new URL(origin) } catch { fail(`"${origin}" is not a web address.`) }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) fail('--origin must be a plain http or https address, for example https://slatebox.example.com')
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}/draw`
}

/** What would look weak once drawn, said so it can be fixed. */
function advice(model, link) {
  const said = []
  const { notes } = sizeOf(model)
  const nodes = model.nodes ?? []
  if (notes > 40) said.push(`${notes} notes is a lot to read at once. Split it, or leave out what the question does not need.`)
  if (model.type === 'gantt') said.push('A Gantt chart is drawn as groups of tasks, with no time axis or dates. A flowchart LR with a subgraph per phase and the dates on each step reads better.')
  const unknown = [...new Set(nodes.flatMap((node) => node.classes ?? []))].filter((name) => !Object.hasOwn(ROLE_LOOKS, name))
  if (unknown.length) said.push(`Not roles, so they change nothing: ${unknown.join(', ')}. Run with --roles for the list.`)
  if (model.type === 'flowchart') {
    const roleOf = (node) => (node.classes ?? []).some((name) => Object.hasOwn(ROLE_LOOKS, name)) || node.shape === 'cylinder'
    const bare = nodes.filter((node) => !roleOf(node) && ['square', 'round'].includes(node.shape))
    if (bare.length && bare.length < nodes.length && nodes.some(roleOf)) said.push(`No role, so drawn as plain steps (unless the label names a product): ${bare.map((node) => node.id).slice(0, 12).join(', ')}.`)
    if (nodes.length > 5 && nodes.every((node) => node.shape === 'square' && !node.classes && !node.style)) said.push('Every box is the same. Give parts of a system a role (db[Orders]:::database), and write a decision as {Question?} and a start or an end as ([Words]).')
  }
  const longest = nodes.map((node) => ({ id: node.id, length: Math.max(0, ...`${node.text ?? ''}`.split('\n').map((line) => line.length)) })).filter((node) => node.length > 48)
  if (longest.length && model.type !== 'class' && model.type !== 'er') said.push(`Long labels: ${longest.map((node) => node.id).slice(0, 8).join(', ')}. A few words read better; break a line with <br/>.`)
  const wordy = (model.edges ?? []).filter((edge) => `${edge.text ?? ''}`.length > 28)
  if (wordy.length) said.push(`Long words on lines: ${wordy.map((edge) => `${edge.from} to ${edge.to}`).slice(0, 8).join(', ')}. Use one to three words.`)
  if (link.length > LONG_LINK) said.push(`The link is ${link.length} characters. Some chat apps cut a link this long, so prefer --open, or split the diagram.`)
  return said
}

function openInBrowser(link) {
  const [command, args] = { darwin: ['open', [link]], win32: ['rundll32', ['url.dll,FileProtocolHandler', link]] }[process.platform] ?? ['xdg-open', [link]]
  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => console.error('Could not open a browser here. Give the person the link.'))
  child.unref()
}

const chosen = options(process.argv.slice(2))
if (chosen.roles) {
  for (const [role, look] of Object.entries(ROLE_LOOKS)) console.log(`${role.padEnd(14)} ${look.label}`)
  process.exit(0)
}
if (chosen.file === null) fail('Give a file with the diagram, or - to read it from standard input.')
const page = drawPage(chosen.origin)
let text
try { text = readFileSync(chosen.file === '-' ? 0 : chosen.file, 'utf8') } catch { fail(`Could not read ${chosen.file}.`) }

const draw = { mermaid: text.replace(/\r\n?/g, '\n').trim(), title: chosen.title.trim() }
if (draw.title.length > DRAW_LIMITS.title) fail(`The title is ${draw.title.length} characters. Use up to ${DRAW_LIMITS.title}.`)
let read
try { read = readDiagram(draw) } catch (error) { fail(error.message) }
const fragment = `d=1.${deflateRawSync(Buffer.from(JSON.stringify(draw)), { level: 9 }).toString('base64url')}`
// Read back the way the page will, so a link that would not open is never given out.
try { await readDrawLink(fragment) } catch (error) { fail(error.message) }

const link = `${page}#${fragment}`
const { notes, lines } = sizeOf(read.model)
console.error(`${DRAWN_KINDS[read.model.type]} "${read.name}": ${notes} notes, ${lines} lines, a link of ${link.length} characters.`)
for (const line of advice(read.model, link)) console.error(`- ${line}`)
console.log(link)
if (chosen.open) openInBrowser(link)
