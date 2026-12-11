// The page custom-places-card.spec.mjs opens (test support): the real PlaceSuggestionsCard rendered to HTML from
// places.suggested-shaped servers (the real custom-places.mjs model), in Ask Slatebox's column and on an
// Integrations sheet. Needs the JSX loader (./jsx-render.mjs) and the enterprise resolver
// (NODE_OPTIONS="--import ./scripts/enterprise-resolve.mjs").
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { confirmWords, placeSuggestions } from '../enterprise/common/custom-places.mjs'

const { default: PlaceSuggestionsCard } = await import('../enterprise/client/places/PlaceSuggestionsCard.jsx')
const h = React.createElement

// A custom server added by its address, with a long name and long tool titles (the worst case for a phone).
const integration = {
  _id: 'iAcme', kind: 'mcp', galleryId: null, status: 'active', name: 'Acme Research Workspace',
  tools: [
    { name: 'create_presentation', title: 'Create a presentation from a long brief with sections', group: 'change', policy: 'allow', hash: 'a' },
    { name: 'upload_file', group: 'change', policy: 'allow', hash: 'b' },
    { name: 'search_docs', group: 'lookup', policy: 'allow', hash: 'c' },
    { name: 'delete_presentation', group: 'change', destructive: true, policy: 'off', hash: 'd' },
  ],
}
export const serverWith = (states = null) => {
  const suggestions = placeSuggestions(integration).map((s, i) => ({ ...s, state: states ? states[i] : s.state }))
  const words = confirmWords(integration.name, suggestions.filter((s) => s.state === 'pending'))
  return { integrationId: integration._id, name: integration.name, status: 'active', suggestions, title: words.title, about: words.about, how: words.how }
}

export function page() {
  const chat = h('div', { 'data-harness': 'chat', style: { background: '#fff', padding: 12, maxWidth: 420, boxSizing: 'border-box' } },
    h('div', { style: { fontSize: 13, marginBottom: 8 } }, 'Ask Slatebox'),
    h(PlaceSuggestionsCard, { server: serverWith() }))
  const sheet = h('div', { 'data-harness': 'sheet', style: { background: '#fff', padding: 16, maxWidth: 560, marginTop: 24, boxSizing: 'border-box' } },
    h('div', { style: { fontSize: 13, marginBottom: 8 } }, 'Integrations: Acme Research Workspace'),
    h(PlaceSuggestionsCard, { server: serverWith(['kept', 'pending', 'notNow', 'pending']), settings: true, note: 'Kept. Acme Research Workspace shows in Present menu on slates where you invite it.' }))
  const body = renderToStaticMarkup(h('main', { style: { padding: 12, fontFamily: 'Manrope, system-ui, sans-serif', background: '#f4f1ea', minHeight: '100vh', boxSizing: 'border-box' } }, chat, sheet))
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Custom agent places: confirm card</title></head><body style="margin:0">${body}</body></html>`
}
