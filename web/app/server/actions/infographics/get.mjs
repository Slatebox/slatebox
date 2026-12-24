// infographics.get (docs/infographics-contract.md §8): a slate's infographic as data: its content (words, sections and
// the fact sheet with every source), its look, where each section is and whether its notes are still there, the hero
// picture's provenance, and the numbers still waiting for the person's yes. Read access.
import { defineAction } from '../registry.mjs'
import { problem } from '../errors.mjs'
import { loadSlate } from '../slate-access.mjs'
import { shareIdInput } from '../slate-schemas.mjs'
import { needsApproval } from '../../infographics/facts.mjs'
import { sourcesUsed } from '../../infographics/content.mjs'
import { TOOLSET, askFor, recordOf } from './shared.mjs'
import { readerNotices } from '../../common/slate-for-reader.mjs'

/** Each section's place, and how many of its notes are on the slate now (0: taken off, or never kept). */
export function sectionsNow(record, slate) {
  const count = new Map()
  for (const node of slate?.nodes || []) {
    const section = node?.options?.sbPart?.section
    if (section) count.set(section, (count.get(section) || 0) + 1)
  }
  return record.content.sections.map((s) => ({
    id: s.id, kind: s.kind, ...(s.heading && { heading: s.heading }),
    ...(record.sections?.[s.id] && { box: record.sections[s.id].box, manual: Boolean(record.sections[s.id].manual) }),
    notes: count.get(s.id) || 0,
  }))
}

export default defineAction({
  id: 'infographics.get',
  title: 'Read an infographic',
  description: 'Read a slate\'s infographic as data: its title, key message, sections (kind, heading, data, where it is, how many of its notes are on the slate), the fact sheet (every number with its source), the sources the footer prints, its theme, layout and frame, the hero picture\'s model and date, and the numbers still waiting for the person\'s yes. Change it with infographics.update. 404 no_infographic when the slate has none.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['agent'],
  mounts: { http: { method: 'GET', path: '/slates/{shareId}/infographic', operationId: 'getInfographic' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      shareId: { type: 'string' },
      title: { type: 'string' },
      keyMessage: { type: 'string' },
      styleId: { type: 'string' },
      layout: { type: 'string' },
      frame: { type: 'object' },
      content: { type: 'object' },
      sections: { type: 'array', items: { type: 'object' } },
      sources: { type: 'array', items: { type: 'object' } },
      unsourced: { type: 'array', items: { type: 'object' } },
      hero: { type: ['object', 'null'] },
    },
    required: ['ok', 'shareId', 'title', 'content', 'sections'],
  },
  load: loadSlate(false),
  tool: { name: 'get_infographic', title: 'Read a slate\'s infographic', description: 'Read a slate\'s infographic as data: its sections, the fact sheet with every source, its look, and the numbers waiting for the person\'s yes.' },
  async handler(_principal, input, { resource: slate }) {
    const record = recordOf(slate), notices = readerNotices(slate)
    if (!record) throw problem(404, 'no_infographic', 'This slate has no infographic. Make one with infographics.create.')
    return {
      status: 200,
      body: {
        ok: true, shareId: slate.shareId, title: record.content.title, keyMessage: record.content.keyMessage,
        styleId: record.styleId, layout: record.layout, frame: record.frame, content: record.content,
        sections: sectionsNow(record, slate), sources: sourcesUsed(record.content),
        unsourced: askFor(record.content.facts, needsApproval(record.content.facts)),
        hero: record.hero ? { mode: record.hero.mode, model: record.hero.model ?? null, madeAt: record.hero.madeAt ?? null, regenerations: record.hero.regenerations ?? 0 } : null,
        ...(notices.length && { warnings: notices }),
      },
    }
  },
})
