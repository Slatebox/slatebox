// The comment drawer posts, resolves and removes through the registry's comments.* actions
// (server/actions/comments.mjs), the same rules the API, MCP and exec follow. A refusal is shown
// to the person in the page's message bar, never swallowed.
export async function commentCall({ call, setMessage }, actionId, input, fallback) {
  try {
    return { ok: true, value: await call(actionId, input) }
  } catch (e) {
    setMessage({ visible: true, text: e?.reason || e?.message || fallback, severity: 'error' })
    return { ok: false }
  }
}
