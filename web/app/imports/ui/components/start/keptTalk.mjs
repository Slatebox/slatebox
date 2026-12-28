// The conversation a slate began with (useStartTalk.js), as this browser keeps it: read by whatever goes on with that conversation.
export const storeKey = (shareId) => `slatebox.startTalk.${shareId}`

/** The kept talk: [{ id, role: 'user' | 'assistant' | 'status', content, suggestions?, plan?, auto? }] (auto: an answer
 * the page sent for the person when a question's wait ran out, growth tick 61). */
export function readTalk(shareId) {
  try {
    const rows = JSON.parse(localStorage.getItem(storeKey(shareId)) || '[]')
    return Array.isArray(rows) ? rows.filter((row) => row && ['user', 'assistant', 'status'].includes(row.role) && typeof row.content === 'string').slice(-40) : []
  } catch { return [] }
}
