// The page places-import-rows.spec.mjs opens (MIT, test support): the real PlaceDockRows, PlaceList and IntegrationLogo
// rendered to HTML from server-shaped places.list rows, read through the real place-model.mjs. Needs the JSX loader
// (./jsx-render.mjs) and the enterprise resolver (NODE_OPTIONS="--import ./scripts/enterprise-resolve.mjs").
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { placeEntries, rowHint, rowLabel } from '../enterprise/client/places/place-model.mjs'

const { default: PlaceDockRows } = await import('../web/app/imports/ui/components/library/PlaceDockRows.jsx')
const { default: PlaceList } = await import('../enterprise/client/places/PlaceList.jsx')
const { default: IntegrationLogo } = await import('../enterprise/client/IntegrationLogo.jsx')
const h = React.createElement

// What places.list answers for import.from on a slate (discover: true): Canva connected (its picker), Miro not yet,
// a past Zoom meeting connected (left out of the + menu: it has its own entry there), and a tool not set up here.
export const IMPORT_ROWS = [
  { entryId: 'canva.canva-import', place: 'import.from', cardId: 'canva', system: 'Canva', label: 'From Canva', icon: 'canva', verb: 'import', kind: 'native', state: 'ready', runs: 'person', action: 'canva.importDesign', pick: 'canva.designs', sends: 'none', lands: 'notes' },
  { entryId: 'zoom.zoom-meeting', place: 'import.from', cardId: 'zoom', system: 'Zoom', label: 'From a Zoom meeting', icon: 'zoom', verb: 'import', kind: 'native', state: 'ready', runs: 'person', action: 'live.zoom.import', pick: 'live.zoom.meetings', sends: 'none', lands: 'notes' },
  { entryId: 'miroboard.miro-import', place: 'import.from', cardId: 'miroboard', system: 'Miro', label: 'From Miro', icon: 'miroboard', verb: 'import', kind: 'native', state: 'connect', runs: 'person', action: 'miro.importBoard', pick: 'miro.boards', sends: 'none', lands: 'notes' },
]
export const RECIPE_ROWS = [
  { entryId: 'linear.linear-roadmap', place: 'library.recipe', cardId: 'linear', system: 'Linear', label: 'Live roadmap from Linear', icon: 'linear', kind: 'recipe', state: 'ready', runs: 'person', recipe: 'linear-roadmap', href: '/recipes/install/linear-roadmap', sends: 'none', lands: 'recipe' },
  { entryId: 'linear.linear-cycle-board', place: 'library.recipe', cardId: 'linear', system: 'Linear', label: 'Cycle board from Linear', icon: 'linear', kind: 'recipe', state: 'ready', runs: 'person', recipe: 'linear-cycle-board', href: '/recipes/install/linear-cycle-board', sends: 'none', lands: 'recipe' },
  { entryId: 'slack.slack-decision-log', place: 'library.recipe', cardId: 'slack', system: 'Slack', label: 'Decision log', icon: 'slack', kind: 'recipe', state: 'connect', runs: 'person', recipe: 'slack-decision-log', href: '/recipes/install/slack-decision-log', sends: 'none', lands: 'recipe' },
]
const MENU_OWN = ['zoom.zoom-meeting']

// The rows usePlaceItems hands the dock, as PlaceEntries reports them (onItems): its label, hint and logo.
const dockItems = (rows) => placeEntries(rows, 'import.from').filter((e) => !MENU_OWN.includes(e.id)).map((entry) => ({
  key: `place-${entry.id}`, label: rowLabel(entry), hint: rowHint(entry) || undefined, group: 'agent',
  icon: h('span', { style: { display: 'inline-flex' } }, h(IntegrationLogo, { card: entry.icon, decorative: true, size: 22, mark: 14, radius: '6px' })),
  ...(entry.state === 'connect' && { dismiss: () => {}, dismissLabel: `Hide ${rowLabel(entry)}` }),
}))

export function page({ phone }) {
  const dock = h('div', { 'data-harness': 'dock', style: { background: '#17251f', color: '#f6f1e7', padding: 12, borderRadius: 12, maxWidth: 392, marginBottom: 24 } },
    h('div', { style: { fontWeight: 700, fontSize: 12, marginBottom: 6 } }, 'Boards and starters'),
    h('span', { 'data-boards-dock-links': '', style: { display: 'flex', alignItems: 'center', columnGap: 4, rowGap: 2, flexWrap: 'wrap', marginLeft: -8 } },
      h('a', { style: { color: '#f2ce8b', padding: '4px 8px', fontSize: 13 } }, 'See all ›'),
      h('a', { style: { color: '#f2ce8b', padding: '4px 8px', fontSize: 13 } }, 'Import a diagram'),
      // a phone leaves the place rows out: usePlaceItems is disabled there, so the dock gets none
      h(PlaceDockRows, { items: phone ? [] : dockItems(IMPORT_ROWS), dark: true })))
  const noop = () => {}
  const dialogList = h('div', { 'data-harness': 'dialog', style: { background: '#fff', padding: 16, borderRadius: 8, maxWidth: 560, marginBottom: 24 } },
    h(PlaceList, { place: 'import.from', entries: phone ? [] : placeEntries([{ entryId: 'notion.notion-page', place: 'import.from', cardId: 'notion', system: 'Notion', label: 'From a Notion page', icon: 'notion', kind: 'read', state: 'connect', sends: 'none', lands: 'notes' }], 'import.from'), hidden: phone ? 0 : 1, onPick: noop, onHide: noop, onShowHidden: noop }))
  const library = h('div', { 'data-harness': 'library', style: { background: '#fff', padding: 16, borderRadius: 8, maxWidth: 720 } },
    h(PlaceList, { place: 'library.recipe', entries: phone ? [] : placeEntries(RECIPE_ROWS, 'library.recipe'), onPick: noop, onHide: noop, onShowHidden: noop }))
  const body = renderToStaticMarkup(h('main', { style: { padding: 24, fontFamily: 'Manrope, system-ui, sans-serif', background: '#f4f1ea', minHeight: '100vh', boxSizing: 'border-box' } }, dock, dialogList, library))
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Agent places: Import rows</title></head><body style="margin:0">${body}</body></html>`
}

