// The comment badge on each commented note (Canvas.jsx's comments tracker): a red badge with the count while any
// comment on it is open, a green one when all are resolved, none without comments. Comment notes (the markers) never
// carry one. The page's notes are the engine's v1 wrappers (slateboxjs compat-facade), which have no badge of their own:
// the badge is drawn by the engine node (note.v2); asked of the wrapper, no note ever showed its count (2026-12-15).
//
// MIT, no Meteor, no React (scripts/canvas-lazy-panels.test.mjs).

/** Comments → { [noteId]: { resolved, unresolved } } */
export function commentCounts(comments) {
  const counts = {}
  for (const c of comments || []) {
    if (!c?.nodeId) continue
    if (!counts[c.nodeId]) counts[c.nodeId] = { resolved: 0, unresolved: 0 }
    if (c.resolved) counts[c.nodeId].resolved += 1
    else counts[c.nodeId].unresolved += 1
  }
  return counts
}

/** Sets or clears each note's badge from the comments. notes: the page's notes (v1 wrappers or engine nodes). */
export function badgeNotes(notes, comments) {
  const counts = commentCounts(comments)
  for (const note of notes || []) {
    const node = note?.v2 ?? note
    if (!note?.options || note.options.isComment || typeof node?.setCommentBadge !== 'function') continue
    const c = counts[note.options.id]
    if (c && c.unresolved > 0) node.setCommentBadge(c.unresolved + c.resolved, 'unresolved')
    else if (c && c.resolved > 0) node.setCommentBadge(c.resolved, 'resolved')
    else node.clearCommentBadge?.()
  }
  return counts
}
