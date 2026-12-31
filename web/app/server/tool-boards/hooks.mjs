// Where a board meets the tool it is about. Reading a person's own tool is enterprise/ code (Slatebox as an MCP client),
// loaded only where it runs; this app (MIT) never imports it. Enterprise fills this at start (enterprise/server/meteor.js).
//   read(principal, { ref, subject, scope }) → { items: [{ id, url, title, where, by, on, lane, asked? }], total, partial,
//     scopes: [{ key, label, count }], scopeKind }   the person's own items, with their own connection, looked up only.
//     It throws where it could not read: 'not_connected', 'needs_sign_in', 'not_allowed', 'tools_changed', else a failure.
const hooks = { read: null }

export function setToolWork({ read = null } = {}) { hooks.read = typeof read === 'function' ? read : null }

export async function readToolItems(principal, input) {
  if (!hooks.read) throw Object.assign(new Error('That tool is not connected.'), { status: 404, code: 'not_connected' })
  return hooks.read(principal, input)
}
