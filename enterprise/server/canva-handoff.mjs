// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Send to Canva (docs/infographics-contract.md §7) and Save to > Canva for any slate: the person's own
// Canva connection (the gallery's canva card, Canva's remote MCP server) brings a file Slatebox made
// into their Canva (web/app/server/canva/send.mjs makes the file and its address).
//   design:  import-design-from-url on the PowerPoint file's 15-minute download address (an
//            infographic's editable PPTX, a slate's notes, or its presentation's slides): Canva makes
//            a design from it, and answers with its link.
//   graphic: upload-asset-from-url on an SVG: one picture in their Canva uploads.
// Only through service.readOwnTools: the person's connected card, its tools as they allowed them
// (a tool they turned off, or one Canva marks destructive, is never called), the person's own
// sign-in, a few calls at most. The file's address is the only thing sent; Canva fetches it.
// Integrations are free everywhere: no plan check here.

const TOOL_NAMES = (tool) => [tool, tool.replace(/-/g, '_')]
const DESIGN_URL = /https:\/\/(?:www\.)?canva\.com\/design\/[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)?(?:\/(?:edit|view))?[^\s"'<>)]*/g
const aOf = (word) => `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}`
const CANVA_URL = /https:\/\/(?:www\.)?canva\.com\/[^\s"'<>)]+/g

/** Fills the tool's arguments from its input schema: the address, the name, and a plain sentence for any intent field it asks for. */
export function canvaArgs(schema, { url, title, target, what = 'infographic' }) {
  // What the file is, in a word Canva's intent field reads ('infographic', 'slate', 'presentation').
  const thing = ['infographic', 'slate', 'presentation'].includes(what) ? what : 'slate'
  const props = schema && typeof schema === 'object' && schema.properties && typeof schema.properties === 'object' ? schema.properties : {}
  const keys = Object.keys(props)
  const args = {}
  const urlKey = keys.find((k) => /^(url|file_?url|source_?url|import_?url|asset_?url)$/i.test(k)) || keys.find((k) => /url/i.test(k))
  if (!urlKey) return null
  args[urlKey] = url
  const nameKey = keys.find((k) => /^(name|title|design_?name|design_?title|asset_?name)$/i.test(k))
  if (nameKey) args[nameKey] = String(title || (thing === 'infographic' ? 'Infographic' : 'Slate')).slice(0, 255)
  for (const k of Array.isArray(schema.required) ? schema.required : []) {
    if (k in args) continue
    if (/intent|reason|purpose|description/i.test(k) && (props[k]?.type === 'string' || !props[k]?.type))
      args[k] = target === 'design' ? `Import ${aOf(thing)} made in Slatebox as an editable Canva design.` : `Upload ${aOf(thing)} made in Slatebox as a graphic.`
  }
  return args
}

/** The design's link in Canva's answer (its edit link first), and its name. */
export function canvaLinkOf({ text = '', data = null } = {}) {
  const all = `${text}\n${data ? JSON.stringify(data) : ''}`
  // A link at the end of a sentence keeps its own characters, not the sentence's full stop.
  const clean = (list) => (list || []).map((u) => u.replace(/[.,;:!?]+$/, ''))
  const designs = clean(all.match(DESIGN_URL))
  const any = clean(all.match(CANVA_URL))
  const edit = designs.find((u) => /\/edit\b/.test(u)) || null
  const url = designs.find((u) => /\/view\b/.test(u)) || edit || designs[0] || any[0] || null
  const pick = (o, names) => (o && typeof o === 'object' ? names.map((n) => o[n]).find((v) => typeof v === 'string' && v) : null)
  const name = pick(data?.design || data, ['title', 'name']) || null
  return { url, editUrl: edit, name }
}

/**
 * The hand-off every Canva path calls (web/app/server/canva/send.mjs setCanvaHandoff): an infographic's
 * Send to Canva and Save to > Canva for any slate.
 * service: () → the running connector service (null while invited agents are off).
 * → async ({ principal, target, tool, url, title, what }) → { url, editUrl?, name? } | { needsConnect: true, reason }
 */
export function createCanvaHandoff(service, { audit = () => {} } = {}) {
  return async function handoff({ principal, target, tool, url, title, what }) {
    const running = service()
    if (!running?.readOwnTools) return { needsConnect: true, reason: 'off' }
    const names = TOOL_NAMES(tool)
    let read
    try {
      read = await running.readOwnTools(principal, {
        ref: 'canva',
        writes: names,
        run: async ({ tools, call }) => {
          const found = tools.find((t) => names.includes(t.name))
          if (!found) return { missing: true }
          const args = canvaArgs(found.inputSchema, { url, title, target, what })
          if (!args) return { unusable: true }
          const answer = await call(found.name, args)
          if (answer.isError) return { failed: answer.text.slice(0, 300) }
          return { link: canvaLinkOf(answer) }
        },
      })
    } catch (error) {
      if (['not_connected', 'needs_sign_in', 'not_found'].includes(error?.code)) return { needsConnect: true, reason: error.code }
      throw error
    }
    const result = read?.result || {}
    audit({ kind: 'canva_send', userId: principal?.userId ?? null, target, ...(what && { what }), ok: Boolean(result.link) })
    if (result.missing) return { needsConnect: true, reason: 'tool_off' }
    if (result.unusable) throw Object.assign(new Error('Canva\'s import tool asks for something Slatebox cannot give it. Download the file and drop it into Canva instead.'), { status: 502, code: 'canva_unusable' })
    if (result.failed) throw Object.assign(new Error(`Canva did not take the file: ${result.failed}`), { status: 502, code: 'canva_refused' })
    return { url: result.link?.url || null, editUrl: result.link?.editUrl || null, name: result.link?.name || null }
  }
}
