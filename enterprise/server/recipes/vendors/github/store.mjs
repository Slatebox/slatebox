// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Slatebox keeps about GitHub App installations, over Mongo driver collections (deny-all in
// the browser, as every enterprise collection):
//   githubInstallations { _id: installationId (string), account, accountType, repos: ['owner/name'],
//                         allRepos, suspended, permissions: { contents: 'write', ... }, users: [userId], updated,
//                         people: { [userId]: { id, login, repos } } }  (who they are on GitHub, and what they see of it;
//                         idleSince: from when none of their recipes uses it)
//   githubDeliveries    { _id: X-GitHub-Delivery, expiresAt }  (TTL: an hour; each delivery is handled once)
// users: the Slatebox people whose own GitHub sign-in was shown to see the installation (the install
// callback checks GET /user/installations), so a recipe runs only on installations its owner can see.

const asId = (id) => String(id)
const UNUSED_MS = 29 * 24 * 3600 * 1000 // looked at every hour: gone within 30 days

/** An installation's granted permissions as GitHub names them ({ contents: 'write', ... }), kept small, or null. */
export function keptPermissions(permissions) {
  if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) return null
  const out = {}
  for (const [k, v] of Object.entries(permissions).slice(0, 60)) if (/^[a-z_]{1,60}$/.test(k) && (v === 'read' || v === 'write' || v === 'admin')) out[k] = v
  return out
}

export function createGithubStores({ installations, deliveries, now = () => Date.now() }) {
  return {
    installations: {
      get: (id) => installations.findOne({ _id: asId(id) }),
      async upsert(id, patch) {
        await installations.updateOne({ _id: asId(id) }, { $set: { ...patch, updated: new Date(now()) }, $setOnInsert: { users: [] } }, { upsert: true })
      },
      async setRepos(id, { added = [], removed = [] }) {
        if (added.length) await installations.updateOne({ _id: asId(id) }, { $addToSet: { repos: { $each: added } }, $set: { updated: new Date(now()) } }, { upsert: true })
        if (removed.length) await installations.updateOne({ _id: asId(id) }, { $pull: { repos: { $in: removed } }, $set: { updated: new Date(now()) } })
      },
      remove: (id) => installations.deleteOne({ _id: asId(id) }),
      async linkUser(id, userId, person = null) {
        await installations.updateOne({ _id: asId(id) }, { $addToSet: { users: String(userId) }, $set: { updated: new Date(now()), ...(person && { [`people.${userId}`]: { id: person.id, login: person.login, repos: person.repos } }) } }, { upsert: true })
      },
      /** From when a person's recipes wait for them to connect again. */
      async sinceFor(id, userId, since) {
        await installations.updateOne({ _id: asId(id), users: String(userId) }, { $set: { [`people.${userId}.since`]: since } })
      },
      /** GitHub did not show them this installation: connecting starts at GitHub's install page for a while. */
      async notShown(id, userId) {
        await installations.updateOne({ _id: asId(id), users: String(userId) }, { $set: { [`people.${userId}.notShown`]: new Date(now()) } })
      },
      /** Repositories GitHub says they may open, beside the ones they saw when connecting. */
      async alsoSees(id, userId, repos) {
        await installations.updateOne({ _id: asId(id), users: String(userId) }, { $addToSet: { [`people.${userId}.repos`]: { $each: repos } } })
      },
      linked: (userId) => installations.find({ users: String(userId), suspended: { $ne: true } }).toArray(),
      /** An account is gone: nothing here names it any more. */
      async forgetPerson(userId) {
        await installations.updateMany({ users: String(userId) }, { $pull: { users: String(userId) }, $unset: { [`people.${userId}`]: '' } })
      },
      /** Forgets who no longer has a recipe on an installation. ownersOn(id) → the people whose recipes use it. */
      async forgetUnused(ownersOn) {
        for (const doc of await installations.find({}).toArray()) {
          const owners = new Set(await ownersOn(doc._id))
          for (const userId of doc.users || []) {
            const [entry, idle] = [`people.${userId}`, doc.people?.[userId]?.idleSince]
            if (owners.has(userId)) {
              if (idle) await installations.updateOne({ _id: doc._id }, { $unset: { [`${entry}.idleSince`]: '' } })
            } else if (!idle) await installations.updateOne({ _id: doc._id, users: userId }, { $set: { [`${entry}.idleSince`]: new Date(now()) } })
            else if (now() - new Date(idle).getTime() >= UNUSED_MS) await installations.updateOne({ _id: doc._id, [`${entry}.idleSince`]: idle }, { $pull: { users: userId }, $unset: { [entry]: '' } })
          }
        }
      },
      async userCanSee(userId, id) {
        const doc = await installations.findOne({ _id: asId(id) })
        return Boolean(doc && !doc.suspended && (doc.users || []).includes(String(userId)))
      },
      /** The installations a person may pick from, with the repositories they see there. */
      async forUser(userId) {
        const docs = (await this.linked(userId)).filter((d) => d.people?.[userId]?.id)
        return docs.map((d) => ({ installationId: d._id, account: d.account ?? null, repos: (d.repos || []).filter((r) => d.people[userId].repos?.includes(r)).sort(), allRepos: Boolean(d.allRepos) }))
      },
    },
    deliveries: {
      /** true the first time a delivery id is seen in the hour. */
      async claim(id, expiresAt) {
        try {
          await deliveries.insertOne({ _id: String(id).slice(0, 80), expiresAt })
          return true
        } catch (error) {
          if (error?.code === 11000) return false
          throw error
        }
      },
    },
  }
}

/** The same stores in memory (tests, and a server with no database yet). */
export function memoryCollection() {
  const docs = new Map()
  const matches = (doc, q) =>
    Object.entries(q).every(([k, v]) => {
      if (v && typeof v === 'object' && '$ne' in v) return doc[k] !== v.$ne
      if (Array.isArray(doc[k])) return doc[k].includes(v)
      return doc[k] === v
    })
  const apply = (doc, update) => {
    const at = (path) => {
      const keys = path.split('.')
      const last = keys.pop()
      return [keys.reduce((o, key) => (o[key] ??= {}), doc), last]
    }
    for (const [k, v] of Object.entries(update.$set || {})) {
      const [o, last] = at(k)
      o[last] = v
    }
    for (const k of Object.keys(update.$unset || {})) {
      const [o, last] = at(k)
      delete o[last]
    }
    for (const [k, v] of Object.entries(update.$addToSet || {})) {
      const [o, last] = at(k)
      const list = o[last] || (o[last] = [])
      for (const item of v?.$each || [v]) if (!list.includes(item)) list.push(item)
    }
    for (const [k, v] of Object.entries(update.$pull || {})) doc[k] = (doc[k] || []).filter((x) => !(v?.$in || [v]).includes(x))
  }
  return {
    docs,
    findOne: async (q) => [...docs.values()].find((d) => matches(d, q)) ?? null,
    find: (q) => ({ toArray: async () => [...docs.values()].filter((d) => matches(d, q)) }),
    async insertOne(doc) {
      if (docs.has(doc._id)) throw Object.assign(new Error('duplicate'), { code: 11000 })
      docs.set(doc._id, structuredClone(doc))
    },
    async updateOne(q, update, { upsert = false } = {}) {
      let doc = docs.get(q._id)
      if (!doc) {
        if (!upsert) return { matchedCount: 0 }
        doc = { _id: q._id, ...(update.$setOnInsert || {}) }
        docs.set(q._id, doc)
      }
      apply(doc, update)
      return { matchedCount: 1 }
    },
    async updateMany(q, update) {
      const found = [...docs.values()].filter((d) => matches(d, q))
      for (const doc of found) apply(doc, update)
      return { matchedCount: found.length }
    },
    deleteOne: async (q) => ({ deletedCount: docs.delete(q._id) ? 1 : 0 }),
  }
}
