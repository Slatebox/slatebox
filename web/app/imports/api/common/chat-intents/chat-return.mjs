// Where a sign-in begun from Ask Slatebox comes back to (conversational parity: the Connect card on an import
// picker signs in in this same tab, with no window to block). The server sends the tab to the slate's own
// address, /canvas/<shareId>?chat=import-<kind>, adding how it went (&<kind>=connected, cancelled or refused:
// enterprise/server/recipes/install-return.mjs CHAT_RETURN). The slate page (CanvasToolbar.jsx) reads it here,
// drops it from the address so a reload asks nothing, opens Ask Slatebox and asks the import again in plain words
// ("import from microsoft"): the picker card lists the files once connected, or offers Connect again. Pure.

const KIND = /^import-([a-z]{2,20})$/

/** search: the page's query string or URLSearchParams. → { text, drop, outcome } or null when it is no chat return. */
export function chatReturnAsk(search) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(String(search || ''))
  const kind = KIND.exec(params.get('chat') || '')?.[1]
  if (!kind) return null
  const said = params.get(kind)
  const outcome = said === 'connected' || said === 'cancelled' || said === 'refused' ? said : null
  return { text: `import from ${kind}`, drop: ['chat', kind], outcome }
}
