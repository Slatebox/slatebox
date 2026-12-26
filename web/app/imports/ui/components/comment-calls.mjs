// The comment drawer posts, resolves and removes through the registry's comments.* actions
// (server/actions/comments.mjs), the same rules the API, MCP and exec follow. A refusal is shown
// to the person in the page's message bar, never swallowed.
// The project link's key the page was opened with goes beside the input, never in it (server/actions/ddp.mjs). How a
// presentation sounds takes it too (server/actions/sound.mjs).
// idempotencyKey: the name of one try, so a comment sent twice is posted once (comments.start).
const BY_LINK = /^(?:comments\.|presentations\.(?:getSound|setSound)$)/
export function commentOptions(actionId, projectKey, idempotencyKey = null) {
  const byLink = projectKey && BY_LINK.test(String(actionId))
  return byLink || idempotencyKey ? [{ ...(byLink && { projectKey }), ...(idempotencyKey && { idempotencyKey }) }] : []
}

/** Names the tries of one new comment: the same words sent again are the same try, changed words another. */
export function tryNames(newName) {
  let last = null
  return (words) => {
    if (last?.words !== words) last = { words, name: newName() }
    return last.name
  }
}

export async function commentCall({ call, setMessage }, actionId, input, fallback) {
  try {
    return { ok: true, value: await call(actionId, input) }
  } catch (e) {
    setMessage({ visible: true, text: e?.reason || e?.message || fallback, severity: 'error' })
    return { ok: false }
  }
}
