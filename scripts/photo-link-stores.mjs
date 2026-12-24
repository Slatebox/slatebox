// The photo links' stores in memory (test support): what server/photos/meteor.js gives createPhotoLinks from MongoDB.
// Used by scripts/photo-links.test.mjs and scripts/own-photos-browser.mjs.
const byDate = (a, b) => a.createdAt - b.createdAt

export function memoryStores() {
  const rows = { links: new Map(), photos: new Map(), counts: new Map() }
  const stores = {
    links: {
      get: async (id) => rows.links.get(id) ?? null,
      insert: async (link) => { rows.links.set(link._id, link) },
      ofSlate: async (slateId) => [...rows.links.values()].filter((l) => l.slateId === slateId).sort((a, b) => byDate(b, a)),
      of: async ({ slateIds, userId }) => [...rows.links.values()].filter((l) => slateIds.includes(l.slateId) || (userId && l.userId === userId)),
      stop: async (id, { at: when, by }) => { const link = rows.links.get(id); if (!link.stoppedAt) Object.assign(link, { stoppedAt: when, stoppedBy: by }) },
      reserve: async (id, most) => { const link = rows.links.get(id); if (link.added >= most || link.stoppedAt) return false; link.added += 1; return true },
      release: async (id) => { rows.links.get(id).added -= 1 },
      report: async (id, report) => { const { reports } = rows.links.get(id); const counted = !reports.some((r) => r.person === report.person || r.place === report.place); if (counted) reports.push(report); return { counted, reports: reports.length } },
      endedBefore: async (when) => [...rows.links.values()].filter((l) => l.endsAt < when || l.stoppedAt < when),
      remove: async (id) => { rows.links.delete(id) },
    },
    photos: {
      get: async (id) => rows.photos.get(id) ?? null,
      insert: async (photo) => { rows.photos.set(photo._id, photo) },
      ofSlate: async (slateId) => [...rows.photos.values()].filter((p) => p.slateId === slateId),
      ofLink: async (linkId) => [...rows.photos.values()].filter((p) => p.linkId === linkId),
      remove: async (ids) => ids.filter((id) => rows.photos.delete(id)).length,
    },
    counts: { add: async (key, by) => { const next = (rows.counts.get(key) ?? 0) + by; rows.counts.set(key, next); return next } },
  }
  return { rows, stores }
}
