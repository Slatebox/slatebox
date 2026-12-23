// What an open page follows of its slate (its sharing, whose it is, its boards), for every page this server has open, with
// one change stream. An observer of Meteor's own for each page costs far more: every one of them converts the whole
// record of every slate that changes before it looks whose it is, and one team or project change marks each slate in it
// (1,000 slates with 200 pages open held the server for two seconds, 2026-12-23).
//
// The stream carries only a change's id and the names of the followed fields in it, never the record. A page asks its own
// question again (link-protection/live-recheck.mjs and the publications), so a call too many costs a read and tells nothing.
// onChange is told what is known of it: { gone: the slate went, names: which of the page's fields changed, or null: any may have }.
// When the stream is lost it is opened again and everyone is asked, as whatever changed in between was not heard.
//
// deps: { collection (raw), clusterTime() → the database's operationTime (absent where it has no change streams),
//   observe(slateId, fields, onChange) → a handle: the way without a stream, wait(ms), onError(error) }.

/** The fields a page may follow. A change to one, to anything inside it, or to what holds it, counts. */
export const FOLLOWED = Object.freeze(['sharingRevision', 'userId', 'orgId', 'projectId', 'options.isPrivate', 'options.isUnlisted', 'options.isPublic', 'options.workshopOrigin',
  'livePresentation', 'nativeConversationRevision', 'creative', 'boards', 'boardsRevision', 'boardSeq'])

const AT_ONCE = 8 // a database that has just come back is not asked by every page in one moment
const NO_STREAMS = new Set([40573, 40324]) // a database on its own (no replica set), or one that does not know $changeStream
const parentsOf = (field) => field.split('.').slice(0, -1).map((_, at, parts) => parts.slice(0, at + 1).join('.'))
const touches = (name, field) => name === field || name.startsWith(`${field}.`) || field.startsWith(`${name}.`)

/** The stream's stages: updates of a followed field, and everything that is no update or insert, by name and id alone. */
export function markStages(fields = FOLLOWED) {
  const words = (list) => list.map((name) => name.replaceAll('.', '\\.')).join('|')
  const parents = [...new Set(fields.flatMap(parentsOf))]
  const regex = `^(${words(fields)})(\\.|$)${parents.length ? `|^(${words(parents)})$` : ''}`
  const set = { $map: { input: { $objectToArray: { $ifNull: ['$updateDescription.updatedFields', {}] } }, in: '$$this.k' } }
  // an array cut short by a pipeline's update is named nowhere else
  const cut = { $map: { input: { $ifNull: ['$updateDescription.truncatedArrays', []] }, in: '$$this.field' } }
  const names = { $concatArrays: [set, { $ifNull: ['$updateDescription.removedFields', []] }, cut] }
  return [
    { $match: { operationType: { $ne: 'insert' } } },
    { $project: { operationType: 1, documentKey: 1, names: { $filter: { input: names, cond: { $regexMatch: { input: '$$this', regex } } } } } },
    { $match: { $or: [{ operationType: { $ne: 'update' } }, { 'names.0': { $exists: true } }] } },
  ]
}

export function createSlateMarks({ collection, clusterTime, observe, wait = (ms) => new Promise((done) => { setTimeout(done, ms) }), within = 20_000, onError = () => {} }) {
  const open = new Map() // slate id → the pages that follow it
  let mode = null // 'stream' or 'observe', once known
  let starting = null
  let stream = null
  let stopped = false

  // a page's question that never comes back holds up neither the rest of everyone() nor its worker, so a lost stream (which
  // asks everyone) cannot be wedged for good by a few questions that hang; the page's own check ends the feed on any doubt
  async function soon(promise) {
    let timer
    const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('no answer in time')), within); timer.unref?.() })
    try { return await Promise.race([promise, late]) } finally { clearTimeout(timer) }
  }
  const ask = async (one, said = { gone: false, names: null }) => { try { await soon(one.onChange(said)) } catch (error) { onError(error) } }
  async function everyone() {
    const queue = [...open.values()].flatMap((pages) => [...pages])
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
      while (queue.length) { const one = queue.shift(); if (!one.gone) await ask(one) }
    }))
  }

  function heard(change) {
    const id = change.documentKey?._id
    if (id === undefined) { everyone(); return } // the collection itself was dropped or renamed
    for (const one of [...(open.get(id) ?? [])]) {
      if (change.operationType !== 'update') { ask(one, { gone: change.operationType === 'delete', names: null }); continue }
      const names = change.names.filter((name) => one.fields.some((field) => touches(name, field)))
      if (names.length) ask(one, { gone: false, names })
    }
  }

  async function byObserver(one) {
    const handle = await observe(one.slateId, one.fields, one.onChange)
    if (one.gone) handle?.stop?.()
    else one.handle = handle
  }

  async function withoutStream() {
    mode = 'observe'
    await Promise.all([...open.values()].flatMap((pages) => [...pages]).map((one) => (one.handle ? null : byObserver(one))))
    everyone()
  }

  // resolves once whatever changes from now on is heard; the stream itself goes on
  function start() {
    starting ??= new Promise((ready, failed) => {
      (async () => {
        let again = false
        for (let pause = 250; !stopped; pause = Math.min(pause * 2, 15_000)) {
          try {
            const from = typeof collection.watch === 'function' ? await clusterTime() : null
            if (!from) { await withoutStream(); ready(); return }
            // from this moment of the database's own, so nothing falls between asking everyone and the first change heard
            const mine = collection.watch(markStages(), { startAtOperationTime: from })
            stream = mine
            mode = 'stream'
            ready()
            if (again) everyone()
            for await (const change of mine) { pause = 250; heard(change) }
            throw new Error('the change stream ended')
          } catch (error) {
            const lost = stream
            stream = null
            lost?.close?.()?.catch?.(() => {})
            if (stopped) return
            if (NO_STREAMS.has(error?.code)) { await withoutStream(); ready(); return }
            onError(error)
            again = true
            await wait(pause)
          }
        }
      })().catch(failed)
    })
    return starting
  }

  return {
    /** Calls onChange when one of these fields of the slate changes, or the slate goes. → a handle with stop(). */
    async follow(slateId, fields, onChange) {
      const strange = fields.find((field) => !FOLLOWED.some((name) => field === name || field.startsWith(`${name}.`)))
      if (strange) throw new Error(`${strange} is not among the followed fields of a slate`)
      const one = { slateId, fields, onChange, handle: null, gone: false }
      const pages = open.get(slateId) ?? new Set()
      open.set(slateId, pages.add(one))
      const stop = () => {
        one.gone = true
        pages.delete(one)
        if (!pages.size && open.get(slateId) === pages) open.delete(slateId)
        one.handle?.stop?.()
      }
      try {
        const known = mode
        await start()
        if (known === 'observe') await byObserver(one)
      } catch (error) { stop(); throw error }
      return { stop }
    },
    size: () => ({ slates: open.size, pages: [...open.values()].reduce((sum, pages) => sum + pages.size, 0) }),
    async stop() {
      stopped = true
      for (const pages of [...open.values()]) for (const one of [...pages]) { one.gone = true; one.handle?.stop?.() }
      open.clear()
      const last = stream
      stream = null
      await last?.close?.()
    },
  }
}
