// One description of Slatebox everywhere (agents A9, 2026-12-11), from web/app/imports/api/common/slatebox-description.mjs.
//
//   node scripts/sync-descriptions.mjs           writes it into the files that cannot import it
//   node scripts/sync-descriptions.mjs --check   exits 1 when any of them says something else (no writes)
//   node scripts/sync-descriptions.mjs --live    report only: what the MCP Registry, npm, GitHub and both
//                                                /.well-known/mcp addresses say now, against the constants;
//                                                always exits 0 (a publish or a deploy brings them in line)
//
// Files: packages/slatebox-mcp/server.json (short), packages/slatebox-mcp/package.json (long), the opening bold sentence
// of packages/slatebox-mcp/README.md and packages/slatebox/README.md (long). The app's own cards import the constant.
import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { REGISTRY_DESCRIPTION_MAX, SLATEBOX_DESCRIPTION, SLATEBOX_DESCRIPTION_SHORT } from '../web/app/imports/api/common/slatebox-description.mjs'

const root = new URL('../', import.meta.url)
const at = (path) => new URL(path, root)

// The README's bold opening: the first paragraph after the title is **<SLATEBOX_DESCRIPTION>**, then the rest.
export const BOLD = `**${SLATEBOX_DESCRIPTION}**`

/** Each file's text with the description in its place. `text` is the file now. */
export const TARGETS = [
  {
    path: 'packages/slatebox-mcp/server.json',
    want: SLATEBOX_DESCRIPTION_SHORT,
    read: (text) => JSON.parse(text).description,
    write: (text) => JSON.stringify({ ...JSON.parse(text), description: SLATEBOX_DESCRIPTION_SHORT }, null, 2) + '\n',
  },
  {
    path: 'packages/slatebox-mcp/package.json',
    want: SLATEBOX_DESCRIPTION,
    read: (text) => JSON.parse(text).description,
    write: (text) => JSON.stringify({ ...JSON.parse(text), description: SLATEBOX_DESCRIPTION }, null, 2) + '\n',
  },
  ...['packages/slatebox-mcp/README.md', 'packages/slatebox/README.md'].map((path) => ({
    path,
    want: BOLD,
    read: (text) => readmeOpening(text),
    write: (text) => withOpening(text),
  })),
]

/** The first paragraph's leading bold sentence (**...**), or null. */
export function readmeOpening(text) {
  const body = text.replace(/^# [^\n]*\n+/, '')
  return body.match(/^\*\*[^*]+\*\*/)?.[0] ?? null
}

/** The README with BOLD as its first paragraph's lead: an older bold lead is replaced, else BOLD goes in front. */
export function withOpening(text) {
  const title = text.match(/^# [^\n]*\n+/)?.[0] ?? ''
  const body = text.slice(title.length)
  if (/^\*\*[^*]+\*\*/.test(body)) return title + body.replace(/^\*\*[^*]+\*\*/, BOLD)
  return `${title}${BOLD}\n\n${body}`
}

export async function drift() {
  const off = []
  if (SLATEBOX_DESCRIPTION_SHORT.length > REGISTRY_DESCRIPTION_MAX) off.push({ path: 'slatebox-description.mjs', said: `${SLATEBOX_DESCRIPTION_SHORT.length} characters`, want: `at most ${REGISTRY_DESCRIPTION_MAX}` })
  for (const target of TARGETS) {
    const text = await readFile(at(target.path), 'utf8')
    const said = target.read(text)
    if (said !== target.want) off.push({ path: target.path, said, want: target.want })
  }
  return off
}

// ---------- live, report only ----------

const getJson = async (url, headers = {}) => {
  const response = await fetch(url, { headers: { accept: 'application/json', 'user-agent': 'slatebox-description-check', ...headers }, signal: AbortSignal.timeout(10_000) })
  if (!response.ok) throw new Error(`${response.status}`)
  return response.json()
}

/** Where each public copy is read, and which constant it should say. */
export const LIVE = [
  { name: 'app /.well-known/mcp', want: SLATEBOX_DESCRIPTION_SHORT, read: async () => (await getJson('https://app.slatebox.com/.well-known/mcp')).description },
  { name: 'site /.well-known/mcp.json', want: SLATEBOX_DESCRIPTION_SHORT, read: async () => (await getJson('https://slatebox.com/.well-known/mcp.json')).description },
  {
    name: 'MCP Registry (latest)',
    want: SLATEBOX_DESCRIPTION_SHORT,
    read: async () => {
      const found = await getJson('https://registry.modelcontextprotocol.io/v0/servers?search=com.slatebox/slatebox&version=latest')
      const row = (found.servers || []).find((entry) => (entry.server || entry).name === 'com.slatebox/slatebox')
      return (row?.server || row)?.description ?? null
    },
  },
  { name: 'npm slatebox-mcp', want: SLATEBOX_DESCRIPTION, read: async () => (await getJson('https://registry.npmjs.org/slatebox-mcp/latest')).description },
  { name: 'GitHub Slatebox/slatebox', want: SLATEBOX_DESCRIPTION, read: async () => (await getJson('https://api.github.com/repos/Slatebox/slatebox', { accept: 'application/vnd.github+json' })).description },
]

export async function liveReport({ sources = LIVE } = {}) {
  const rows = []
  for (const source of sources) {
    try {
      const said = await source.read()
      rows.push({ name: source.name, ok: said === source.want, said })
    } catch (error) {
      rows.push({ name: source.name, ok: null, said: null, error: String(error?.message || error) })
    }
  }
  return rows
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  if (args.includes('--live')) {
    for (const row of await liveReport()) console.log(`${row.ok === true ? 'same ' : row.ok === false ? 'DIFF ' : 'unread'} ${row.name}${row.ok === false ? `: ${JSON.stringify(row.said)}` : row.error ? ` (${row.error})` : ''}`)
  } else if (args.includes('--check')) {
    const off = await drift()
    for (const row of off) console.error(`${row.path}: says ${JSON.stringify(row.said)}, should say ${JSON.stringify(row.want)}`)
    if (off.length) {
      console.error('Run node scripts/sync-descriptions.mjs to write the description from slatebox-description.mjs.')
      process.exit(1)
    }
    console.log('Every description matches slatebox-description.mjs.')
  } else {
    for (const target of TARGETS) {
      const text = await readFile(at(target.path), 'utf8')
      const next = target.write(text)
      if (next !== text) {
        await writeFile(at(target.path), next)
        console.log(`wrote ${target.path}`)
      }
    }
  }
}
