// infographics.themes (docs/infographics-contract.md §8): what an infographic can look like and hold: the themes
// (AppB's themes.mjs, names and blurbs), the layouts, the page frames, the section kinds with what their data holds,
// and the limits in use (the most sections and facts, the hero pictures an infographic may have). Public: no slate.
import { defineAction } from '../registry.mjs'
import { DATA_KINDS, FRAME_PRESETS, LAYOUTS, THEME_IDS, CHROME_KINDS } from '../../../imports/api/common/infographics/contract.mjs'
import { KINDS_HELP } from '../../ai-control/prompts/infographic.mjs'
import { TOOLSET, configOf } from './shared.mjs'

const words = (id) => id.split('-').map((w, i) => (i ? w : w[0].toUpperCase() + w.slice(1))).join(' ')

export default defineAction({
  id: 'infographics.themes',
  title: 'Infographic looks and kinds',
  description: 'List what an infographic can look like and hold: its themes (id, name, what it suits), layouts, page frames (sizes), the section kinds and what each one\'s data holds (every number is a { fact } reference), and the limits in use.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/infographics/themes', operationId: 'listInfographicThemes' } },
  input: { type: 'object', properties: {}, additionalProperties: false },
  output: {
    type: 'object',
    properties: {
      ok: { type: 'boolean' },
      themes: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, blurb: { type: 'string' } } } },
      layouts: { type: 'array', items: { type: 'string' } },
      frames: { type: 'array', items: { type: 'object' } },
      kinds: { type: 'object', properties: { data: { type: 'array', items: { type: 'string' } }, chrome: { type: 'array', items: { type: 'string' } }, help: { type: 'string' } } },
      limits: { type: 'object' },
    },
    required: ['ok', 'themes', 'layouts', 'frames', 'kinds'],
  },
  tool: { name: 'list_infographic_themes', title: 'List infographic looks and section kinds', description: 'List the looks an infographic can take (themes, layouts, page sizes) and the section kinds with what each one holds.' },
  async handler(_principal, _input, { deps }) {
    const service = deps.infographics || null
    const theme = (id) => service?.themeById?.(id) || null
    const config = service ? configOf(service) : null
    return {
      status: 200,
      body: {
        ok: true,
        themes: THEME_IDS.map((id) => ({ id, name: theme(id)?.name || words(id), ...(theme(id)?.blurb && { blurb: theme(id).blurb }) })),
        layouts: [...LAYOUTS],
        frames: Object.values(FRAME_PRESETS).map(({ id, label, w, h }) => ({ id, label, width: w, height: h })),
        kinds: { data: [...DATA_KINDS], chrome: [...CHROME_KINDS], help: KINDS_HELP },
        ...(config && { limits: { maxSections: config.maxSections, maxFacts: config.maxFacts, heroPictures: config.heroOn ? config.heroRegenerations + 1 : 0 } }),
      },
    }
  },
})
