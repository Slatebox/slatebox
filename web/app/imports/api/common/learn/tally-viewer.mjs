// Who sees a poll's shares (tally.ts): a board whose tally rule says "host only" shows them to the host alone. On a team
// slate the host is the slate's owner; on a course slate, the course's owner. Everyone else sees the board without them.
// The engine never saves what it is handed here (native.ts strips `tally` from every change), so it stays one screen's.

/** Whether the board's tally rule shows its shares to the host only. */
export const hostOnlyTally = workshop => Boolean(workshop?.behaviour?.rules?.some(rule => rule.kind === 'tally' && rule.on !== false && rule.show === 'host'))

/**
 * The board as this person's screen draws it: with `tally.viewer: 'host'` for the host of a host-only poll, and never
 * for anyone else (a viewer handed by mistake is taken away). Counts handed in (a course's class totals) are kept.
 */
export function withTallyViewer(workshop, { host = false } = {}) {
  if (!workshop || typeof workshop !== 'object') return workshop
  const { tally, ...rest } = workshop
  const { viewer: _viewer, ...counts } = tally && typeof tally === 'object' ? tally : {}
  const kept = Object.keys(counts).length ? counts : null
  if (host && hostOnlyTally(workshop)) return { ...rest, tally: { ...kept, viewer: 'host' } }
  if (!tally) return workshop
  return kept ? { ...rest, tally: kept } : rest
}
