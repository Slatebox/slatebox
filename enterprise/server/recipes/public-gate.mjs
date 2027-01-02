// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The one gate before anything a recipe sends to GitHub. permissions.mjs (make) hands it to the vendor, which asks it
// at each call that changes something there (vendors/github/perform.mjs): a sync, an approved card, a slate mapped by
// hand, an agent and a try again all pass it, and it reads everything at that moment, never as it was when the change
// was made. What it answers:
//   hold   what would need a person's yes in a public repository, in words: slates only the team can see, or slates
//          that name what runs in a cloud. The vendor asks GitHub whether the repository is public only then.
//   gone   files of a recipe that is gone, or no longer syncs there: never written, in no repository.
// A Sync to GitHub source goes by its own recipe's yes (repoSync.confirmedPublic). A slate mapped by hand goes by what is
// on it: a slate a recipe with a cloud drew on, a copy of one, or one whose recipe was deleted since (its mark, markGone)
// needs the yes of the recipe that drew it, or of the Diagrams as code that keeps it (instance.publicYes). A copy nothing here
// knows of (another project, another person) goes by its words and ids alone (cloud-signs.mjs), in the very file that is sent.
// A recipe built from words that reads such a slate holds what it read, whatever it makes of it: it needs the yes too, for
// its own pull request (publicYes, which its person gives on the card that waits) as for its slates.
// A yes given on a card (publicYes) is for what that card said and nothing else: its repository, its clouds and, mapped by
// hand, its slates. The page sends the card's mark (why.said) back with the tick: a card that says something else by now is
// shown again. A card declined takes the yes for its repository back.
// What a cloud's account is comes from the run that read it, kept before the recipe is answered (cloudsDrawn); the
// account connected now is only asked about earlier.
import { createHash } from 'node:crypto'
import { cloudsOf, confirmedFor, publicYesOf, yesCoversClouds } from '../../common/recipes/repo-sync.mjs'
import { infraProvider } from '../../common/recipes/infra-providers.mjs'
import { cloudInFile, cloudOnSlate, cloudRow, copyOf } from '../../recipes/_github-code/cloud-signs.mjs'
import { sourcePaths } from '../../recipes/github-mermaid-sync/sources.mjs'
import { DIAGRAMS_AS_CODE } from './companions.mjs'

const MARK = 'cloud'
const unique = (list) => [...new Set(list)]
// The rows of a recipe that say something of a cloud. One built from words says nowhere which of its notes a cloud is behind:
// any of them but its legend, which is alike in all.
const tells = (recipe) => (note) => cloudRow(note.key) || Boolean(recipe.spec && note.key !== 'note:legend')
const goneKey = (projectId) => `gone:${projectId}`
const names = (list) => list.slice(0, 3).join(', ') + (list.length > 3 ? ` and ${list.length - 3} more` : '')

/** A mark of what somebody was shown before they said yes: it changes with every part of it. */
export const saidMark = (parts) => createHash('sha256').update(JSON.stringify(parts)).digest('base64url').slice(0, 24)
/** The mark of a card that waits for a yes to a public repository: that card, its repository, clouds, slates and files. */
export function cardSaid(card) {
  const { why, target, body } = card
  if (!why?.own && !why?.mapped) return null
  const { from: _from, ...change } = body || {}
  return saidMark([card._id, target?.repo ?? null, why.clouds || [], why.slates || [], change])
}

/** A write without some of its files, and without the lines that speak of them. */
export function withoutFiles(write, paths) {
  const out = new Set(paths)
  const body = { ...write.body, files: (write.body?.files || []).filter((f) => !out.has(f?.path)) }
  if (body.from) body.from = Object.fromEntries(Object.entries(body.from).filter(([path]) => !out.has(path)))
  if (Array.isArray(body.onlyOursPaths)) body.onlyOursPaths = body.onlyOursPaths.filter((path) => !out.has(path))
  if (typeof body.body === 'string') body.body = body.body.split('\n').filter((line) => ![...out].some((path) => line.startsWith(`- \`${path}\``))).join('\n')
  return { ...write, body }
}

/**
 * deps: { store, projects (listSlates), slates (read), accountsOf(userId, providers) → the accounts connected now,
 *         inFile? (cloud-signs.mjs cloudInFile) }
 */
export function createPublicGate({ store, projects, slates, accountsOf = async () => [], inFile = cloudInFile }) {
  const { instances, notes, cards } = store
  // a file is read once for what a cloud said, however many calls its write takes (each call asks: a large one takes a while)
  const seen = new WeakMap()
  const showsCloud = (file) => {
    if (seen.get(file)?.content !== file.content || !seen.has(file)) seen.set(file, { content: file.content, shows: inFile(file.content) })
    return seen.get(file).shows
  }

  /** The clouds a recipe's slates may name, with the account connected now: what a yes is asked for. (asked: whose slates are being looked at already) */
  async function cloudsNow(instance, asked = new Set()) {
    const clouds = [...cloudsOf(instance), ...(await cloudsIn(instance, asked))]
    const live = unique((Array.isArray(instance?.config?.live) ? instance.config.live : []).map((entry) => entry?.provider).filter((p) => typeof p === 'string'))
    const accounts = live.length && instance.ownerId ? await Promise.resolve(accountsOf(instance.ownerId, live)).catch(() => []) : []
    return unique([...clouds, ...accounts]).sort()
  }

  /** The slates of its project a recipe built from words reads, as its settings have them now. */
  const readsOf = (instance) => unique((instance?.spec?.read || []).filter((r) => r?.op === 'slate.notes').flatMap((r) => (Array.isArray(instance.config?.[r.slot]) ? instance.config[r.slot] : [])))
  /** What those slates hold of a cloud now. Two such recipes may read each other's slates: each is asked once. */
  async function cloudsIn(instance, asked) {
    const shareIds = instance?._id && !asked.has(instance._id) ? readsOf(instance) : []
    if (!shareIds.length) return []
    asked.add(instance._id)
    const recipes = await cloudRecipes(instance)
    const out = []
    for (const slate of (await listOf(instance)).filter((s) => shareIds.includes(s.shareId))) out.push(...(await cloudsOn(instance, slate, { recipes, asked })))
    return out
  }
  /** The clouds one slate holds something of: by who drew it, else by what is on it (a copy from elsewhere). */
  async function cloudsOn(reader, slate, { recipes = null, asked = new Set([reader._id]) } = {}) {
    const on = await onSlate(reader, slate._id, recipes || (await cloudRecipes(reader)), asked)
    if (on.length) return unique(on.flatMap((o) => o.clouds))
    return cloudOnSlate((await slates.read(slate._id))?.slate) ? [copyOf(slate.shareId)] : []
  }

  /** What a source's recipe says of a public repository now (common publicYesOf), or null once it is gone. */
  async function sourceNow(instanceId, repo) {
    const row = await instances.findOne({ _id: instanceId })
    return !row || row.state === 'deleted' ? null : publicYesOf(row, repo, await cloudsNow(row))
  }

  const listOf = (keeper) => projects.listSlates(keeper.projectId, { folders: true })

  // The recipes with a cloud a slate's notes may be from: this project's and this person's, read once per question.
  // (one built from words that reads slates counts too, where anybody had a cloud at all)
  async function cloudRecipes(keeper) {
    const rows = await instances.find({ $or: [{ projectId: keeper.projectId }, { ownerId: keeper.ownerId }] }).toArray()
    const drawn = rows.filter((row) => cloudsOf(row).length)
    const reading = rows.filter((row) => !drawn.includes(row) && readsOf(row).length)
    return reading.length && (drawn.length || (await notes.findOne({ instanceId: goneKey(keeper.projectId) }))) ? [...drawn, ...reading] : drawn
  }

  /**
   * What a slate holds of a cloud: [{ instance|null, clouds }], one for each recipe that drew it there. By its notes'
   * rows; by the notes themselves for a copy (they keep their ids); by its mark when that recipe was deleted.
   */
  async function onSlate(keeper, slateId, recipes, asked = new Set()) {
    const out = new Map()
    const add = async (row, clouds) => {
      const key = row?._id ?? 'gone'
      out.set(key, { instance: row, clouds: unique([...(out.get(key)?.clouds || []), ...clouds]) })
    }
    const own = await notes.find({ slateId }).toArray()
    for (const id of unique(own.filter((r) => r.kind !== MARK).map((r) => r.instanceId))) {
      const row = recipes.find((r) => r._id === id) || (await instances.findOne({ _id: id }))
      const clouds = row ? await cloudsNow(row, asked) : []
      if (clouds.length) await add(row, clouds)
    }
    for (const mark of own.filter((r) => r.kind === MARK)) await add(null, mark.clouds || [])
    if (out.size) return [...out.values()]
    // a copy: its notes have the ids the recipe gave them
    const ids = ((await slates.read(slateId))?.slate?.nodes || []).map((node) => node?.options?.id).filter((id) => typeof id === 'string')
    if (!ids.length) return []
    // (only by what a cloud said: the other ids repeat from recipe to recipe)
    for (const row of recipes) {
      const clouds = (await notes.find({ instanceId: row._id, noteId: { $in: ids } }).toArray()).some(tells(row)) ? await cloudsNow(row, asked) : []
      if (clouds.length) await add(row, clouds)
    }
    for (const mark of await notes.find({ instanceId: goneKey(keeper.projectId), noteIds: { $in: ids } }).toArray()) await add(null, mark.clouds || [])
    return [...out.values()]
  }

  /** Whether a public repository waits for a yes to what these say is on a slate (seen: what a change parked earlier says was). */
  async function waitsFor(keeper, repo, shareId, held, seen = []) {
    const mine = yesOn(keeper, repo, shareId)
    const covered = [...mine]
    for (const { instance, clouds } of held) {
      if (clouds.every((cloud) => mine.includes(cloud))) continue
      const yes = instance?.repoSync?.confirmedPublic
      if (!instance || !confirmedFor(yes, repo) || !yesCoversClouds(yes, clouds)) return true
      covered.push(...clouds)
    }
    return seen.some((cloud) => !covered.includes(cloud))
  }

  // (no recipe with a cloud here, and none that was deleted: no slate needs to be read for one)
  const anyHere = async (keeper, recipes) => recipes.length > 0 || Boolean(await notes.findOne({ instanceId: goneKey(keeper.projectId) }))

  /**
   * The slates a keeper has mapped by hand, or follows, that hold something of a cloud: shareId → { slateId, clouds, held }.
   * copies: those known by what is on them alone too (a run finds them itself, as it reads each slate: run.mjs).
   */
  async function mapsNow(keeper, { copies = false } = {}) {
    const maps = [...(keeper.config?.maps || []), ...(keeper.config?.followed || [])]
    const recipes = maps.length ? await cloudRecipes(keeper) : []
    const any = maps.length > 0 && (await anyHere(keeper, recipes))
    if (!any && !(copies && maps.length)) return new Map()
    const listed = await listOf(keeper)
    const out = new Map()
    for (const { shareId } of maps) {
      const slate = listed.find((s) => s.shareId === shareId)
      if (!slate) continue
      const on = any ? await onSlate(keeper, slate._id, recipes) : []
      if (copies && !on.length && cloudOnSlate((await slates.read(slate._id))?.slate)) on.push({ instance: null, clouds: [copyOf(shareId)] })
      if (on.length) out.set(shareId, { slateId: slate._id, clouds: unique(on.flatMap((o) => o.clouds)).sort(), held: await waitsFor(keeper, keeper.config.repo, shareId, on) })
    }
    return out
  }

  /** What a file came from: its write says so (body.from); one that does not (a hook's own text) goes by its path, else by every slate mapped by hand. */
  function cameFrom(keeper, write, path) {
    const { sources = [], maps = [], followed = [] } = keeper.config || {}
    const said = write.body?.from?.[path]
    if (said) return [said]
    const source = sources.find((s) => (s.files || []).some((f) => f.file === path || f.page === path) || path.startsWith(s.folder))
    if (source) return [{ source: source.instanceId }]
    const hand = [...maps, ...followed]
    const shareId = keeper.cursor?.files?.[path]?.shareId || hand.find((m) => m.file === path)?.shareId
    return shareId ? [{ shareId }] : hand.map((m) => ({ shareId: m.shareId }))
  }

  /**
   * One write, as things are now. → { gone: [paths], hold: null | { code, words, mapped? } }
   * hold is what a public repository would need a yes for; whether it is public, the vendor asks GitHub.
   */
  async function look(given, write) {
    const repo = write.target?.repo
    const instance = (await instances.findOne({ _id: given._id })) || given
    if (instance.recipeId !== DIAGRAMS_AS_CODE) {
      const clouds = await cloudsNow(instance)
      const own = Boolean(instance.spec)
      const yes = publicYesOf(instance, repo, clouds)
      const said = yes.confirmedPublic || (own && clouds.every((cloud) => yesOn(instance, repo).includes(cloud)))
      return { gone: [], hold: yes.clouds && !said ? held(repo, [instance.name || instance.recipeId], { clouds, own }) : null }
    }
    const config = instance.config || {}
    // (its slates' own recipe deleted: Living architecture's files go with it, a slate mapped by hand does not)
    const followedGone = Boolean(instance.companionOf) && !(await instances.findOne({ _id: instance.companionOf }))
    const byHand = new Set((config.maps || []).map((m) => m.shareId))
    const gone = []
    const asked = new Map()
    const mapped = new Map()
    let nowhere = false
    for (const file of write.body?.files || []) {
      const { path, remove } = file || {}
      if (typeof path !== 'string') continue
      const origins = cameFrom(instance, write, path)
      const shows = !remove && origins.every((from) => !from.source) && showsCloud(file)
      // (a file of no slate that is mapped any more: nobody can be asked about it here)
      if (shows && !origins.some((from) => from.shareId)) nowhere = true
      for (const from of origins) {
        if (from.source) {
          const source = (config.sources || []).find((s) => s.instanceId === from.source)
          if (!asked.has(from.source)) asked.set(from.source, source ? await sourceNow(from.source, repo) : null)
          const now = asked.get(from.source)
          if (!now) gone.push(path)
          else if (!remove && !now.confirmedPublic) {
            now.writes = source
            // a slate its recipe keeps no longer: who may see it, nothing here says
            if (!ownPaths(source).has(path)) now.unknown = true
          }
        } else if (followedGone && !byHand.has(from.shareId)) gone.push(path)
        else if (!remove && from.shareId) mapped.set(from.shareId, { slateId: from.slateId, clouds: unique([...(mapped.get(from.shareId)?.clouds || []), ...(from.clouds || [])]), shows: shows || mapped.get(from.shareId)?.shows === true })
      }
    }
    const sources = [...asked.values()].filter((now) => now?.writes)
    if (nowhere) return { gone, hold: { code: 'confirm_public', words: `${repo} is public, and a file here holds what runs in your cloud, from a slate this recipe keeps no longer. Nothing was sent. Decline it, or map that slate again.` } }
    const recipes = mapped.size ? await cloudRecipes(instance) : []
    const any = mapped.size > 0 && (await anyHere(instance, recipes))
    if (!sources.length && !any && ![...mapped.values()].some((from) => from.shows || from.clouds.length)) return { gone, hold: null }
    const listed = await listOf(instance)
    const teamOnly = (s) => (s.files || []).some((f) => {
      const slate = listed.find((one) => one.shareId === f.shareId)
      return slate ? (slate.slateVisibility ?? slate.visibility) !== 'public' : f.public !== true
    })
    const waits = sources.filter((now) => now.clouds || now.unknown || teamOnly(now.writes))
    const shown = []
    for (const [shareId, from] of mapped) {
      const slate = listed.find((s) => s.shareId === shareId)
      const slateId = slate?._id || from.slateId
      const on = slateId && any ? await onSlate(instance, slateId, recipes) : []
      if (!on.length && from.shows) on.push({ instance: null, clouds: [copyOf(shareId)] })
      if ((on.length || from.clouds.length) && (await waitsFor(instance, repo, shareId, on, from.clouds))) {
        shown.push({ shareId, name: slate?.name || 'a slate', clouds: unique([...from.clouds, ...on.flatMap((o) => o.clouds)]).sort() })
      }
    }
    if (waits.length) return { gone, hold: held(repo, waits.map((now) => now.writes.name || now.writes.recipeId), { clouds: waits.some((now) => now.clouds) }) }
    return { gone, hold: shown.length ? held(repo, shown.map((s) => s.name), { clouds: unique(shown.flatMap((s) => s.clouds)).sort(), slates: shown.map(({ shareId, clouds }) => ({ shareId, clouds })) }) : null }
  }

  /** The paths a source writes for its slates as they are now, with its folder's own README. */
  const ownPaths = (source) => new Set([...sourcePaths(source), `${source.folder}README.md`])

  function held(repo, list, { clouds, slates = null, own = false }) {
    const mapped = Boolean(slates)
    const called = Array.isArray(clouds) ? unique(clouds.map((cloud) => infraProvider(cloud.split(':')[0])?.name).filter(Boolean)) : []
    const one = list.length === 1
    const who = mapped ? (one ? 'This slate' : 'These slates') : one ? 'This recipe' : 'These recipes'
    // (fact: what is so, without what to do next: a card with a box to tick says that itself)
    const fact = `${repo} is public. ${who} ${clouds ? `${one ? 'shows' : 'show'} what runs in your cloud${called.length ? ` (${called.join(', ')})` : ''}` : `${one ? 'has' : 'have'} slates only your team can see`}: ${names(list)}. Nothing was sent.`
    return {
      code: 'confirm_public', ...(mapped && { mapped: true, slates }), ...(own && { own: true }), ...((mapped || own) && { clouds }),
      fact, words: `${fact} ${mapped || own ? 'Say yes to that repository first' : 'Confirm in that recipe\'s Sync to GitHub settings'}, then approve this.`,
    }
  }

  /** The clouds a person said yes to on a card, for this repository: for one slate mapped by hand, or (no shareId) for a recipe built from words. */
  const yesOn = (instance, repo, shareId = null) => yesesOf(instance).find((yes) => yes.repo === repo && yes.shareId === shareId)?.clouds || []
  const yesesOf = (instance) => (Array.isArray(instance?.publicYes) ? instance.publicYes : [])

  /** What one waiting card asks a yes for, as it says it: { cardId, repo, slates: [{ shareId, clouds }], mapped, fact, said }, or null. */
  async function askedOn(instance, cardId) {
    const card = typeof cardId === 'string' ? await cards.findOne({ _id: cardId, instanceId: instance._id, state: 'waiting' }) : null
    const said = card && cardSaid(card)
    return said ? { cardId, said, repo: card.target.repo, mapped: Boolean(card.why.mapped), fact: card.why.fact, slates: card.why.mapped ? card.why.slates || [] : [{ shareId: null, clouds: card.why.clouds || [] }] } : null
  }
  /** The cards of a recipe that wait for such a yes. */
  const asking = async (instance) => (await cards.find({ instanceId: instance._id, state: 'waiting' }).toArray()).filter(cardSaid).map((card) => card._id)

  /** publicYes changed by one person at a time: read, changed and kept only if nothing else changed the recipe meanwhile. */
  async function changeYeses(instanceId, change) {
    for (let i = 0; i < 20; i += 1) {
      const row = await instances.findOne({ _id: instanceId })
      const next = row && (await change(row))
      if (!next) return null
      const done = await instances.updateOne({ _id: instanceId, rev: row.rev ?? null }, { $set: { publicYes: next }, $inc: { rev: 1 } })
      if (done.matchedCount) return { ...row, publicYes: next }
    }
    throw Object.assign(new Error('This recipe is being changed. Try again.'), { status: 503, code: 'try_again' })
  }
  /** The yes to what a card said (asked: askedOn), by the person it runs for. → the recipe, or null when that card says something else by now. */
  const giveYes = (instance, asked, { by, at }) => changeYeses(instance._id, async (row) => {
    if (row.ownerId !== by || (await askedOn(row, asked.cardId))?.said !== asked.said) return null
    const here = (yes) => yes.repo === asked.repo && asked.slates.some((s) => s.shareId === yes.shareId)
    return [...yesesOf(row).filter((yes) => !here(yes)), ...asked.slates.map((s) => ({ repo: asked.repo, ...s, by, at }))]
  })
  /** A card was declined: no yes is left for what it would have sent there. It always writes, so that a yes given at the same moment is looked at again. */
  const takeBack = (instance, card) => changeYeses(instance._id, (row) => {
    const files = (card.body?.files || []).filter((file) => typeof file?.path === 'string')
    const shareIds = row.recipeId === DIAGRAMS_AS_CODE ? files.flatMap((file) => cameFrom(row, card, file.path)).map((from) => from.shareId).filter(Boolean) : [null]
    return yesesOf(row).filter((yes) => yes.repo !== card.target?.repo || !shareIds.includes(yes.shareId))
  })

  /** A recipe with a cloud is being deleted, its slates stay: what is on them is kept in mind. */
  async function markGone(instance) {
    const clouds = await cloudsNow(instance)
    if (!clouds.length) return
    const bySlate = new Map()
    for (const row of await notes.find({ instanceId: instance._id }).toArray()) bySlate.set(row.slateId, [...(bySlate.get(row.slateId) || []), ...(tells(instance)(row) && typeof row.noteId === 'string' ? [row.noteId] : [])])
    for (const [slateId, ids] of bySlate) {
      const _id = `${goneKey(instance._id)}:${slateId}`
      await notes.updateOne({ _id }, { $set: { instanceId: goneKey(instance.projectId), slateId, kind: MARK, clouds, noteIds: ids.slice(0, 3000) } }, { upsert: true })
    }
  }
  /** A project is deleted, its slates with it: their marks go too. */
  const forgetGone = (projectId) => notes.deleteMany({ instanceId: goneKey(projectId) })

  return { look, cloudsNow, cloudsOn, askedOn, asking, giveYes, takeBack, yesesOf, sourceNow, mapsNow, markGone, forgetGone }
}
