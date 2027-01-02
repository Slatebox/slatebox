// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Changes outside Slatebox (a pull request in someone's GitHub, a post in their Slack): never made
// without the say of the person the recipe runs for, given by them or by their agent for them.
//   standing permission   the person a recipe runs for grants one per recipe, per kind, with an exact
//                         scope ("pull requests in acme/api, branches slatebox/…, only docs/architecture/*.mmd"),
//                         optionally until a date: in the app, or through their agent whose token holds
//                         recipes:grant (service.mjs mayReachOutside). Granted and revoked in the log, with
//                         the agent named when it was one.
//   no permission         the change waits as an action card on the recipe's status slate; the person
//                         (or their agent with recipes:grant) approving it makes it once.
//   hard limits           no permission lifts these: never merge, never delete, never push to a
//                         default or protected branch, a pull request only from slatebox/ branches,
//                         a Slack post only in a channel the permission names.
// Every change made is recorded as recipe.outside_write.
import { scopeGlob } from '/imports/api/common/architecture/glob.mjs'
import { validate } from '/server/actions/schema.mjs'
import { WRITE_KINDS } from '../../common/recipes/manifest.mjs'
import { REPO_SYNC_ERRORS, WRITE_STOPS } from '../../common/recipes/repo-sync.mjs'
import { isDuplicate } from './store.mjs'
import { slatesNamed } from './sight.mjs'
import { withoutFiles } from './public-gate.mjs'

export { WRITE_KINDS }

// A write made once per key is settled by any of these (made under a grant or an approved card,
// being made, or declined by the person).
const ONCE_SETTLED = Object.freeze(['done', 'running', 'declined'])

export const HARD_LIMITS = Object.freeze({
  // The branch a pull request comes from, as the target names it (ref or branch, as the GitHub vendor
  // pushes to target.branch): every name given is a slatebox/ branch, and at least one is given.
  'github.pull_request': (w) => (!slateboxBranches(w.target) || w.target?.targetsDefaultBranch || w.target?.protected ? 'refused' : null),
  'github.*': (w) => (w.body?.merge || w.body?.delete || w.target?.merge || w.target?.delete ? 'refused' : null),
  // Sync to GitHub's commits to one named branch (vendors/github/perform.mjs commitTo): never a protected
  // branch, the default branch only when the grant says so (the person confirmed it), never a force
  'github.commit': (w, grant) => (!w.target?.branch || w.target?.protected || w.body?.force || (w.target?.targetsDefaultBranch && grant?.scope?.defaultBranch !== true) ? 'refused' : null),
  'slack.post': (w, grant) => (grant && !(grant.scope?.channels || []).includes(w.target?.channel) ? 'refused' : null),
})

function slateboxBranches(target = {}) {
  const names = [target?.ref, target?.branch].filter((v) => v !== undefined && v !== null)
  return names.length > 0 && names.every((v) => /^(refs\/heads\/)?slatebox\/[^\s]+$/.test(String(v)))
}

export class PermissionRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

// Scope fields and the target fields they bound: a list in the scope admits only targets inside it.
const BOUNDS = [
  ['repos', (t) => (t.repo ? [t.repo] : [])],
  ['channels', (t) => (t.channel ? [t.channel] : [])],
  ['fileIds', (t) => (t.fileId ? [t.fileId] : [])],
  ['teams', (t) => (t.teamId ? [t.teamId] : [])],
]

/** Whether a grant's scope covers a write's target. Paths are globs (docs/architecture/*.mmd). */
export function scopeCovers(scope, target = {}) {
  for (const [field, of] of BOUNDS) {
    if (!Array.isArray(scope?.[field])) continue
    const values = of(target)
    if (!values.length || values.some((v) => !scope[field].includes(v))) return false
  }
  // a commit's branch (github.commit): exactly the branch the scope names
  if (typeof scope?.branch === 'string' && `${target.branch ?? ''}`.replace(/^refs\/heads\//, '') !== scope.branch) return false
  // a pull request's branch: a prefix ending in / covers the branches under it, else that one branch
  if (typeof scope?.branchPrefix === 'string' && target.branch !== undefined) {
    const branch = `${target.branch ?? ''}`.replace(/^refs\/heads\//, '')
    if (!(scope.branchPrefix.endsWith('/') ? branch.startsWith(scope.branchPrefix) : branch === scope.branchPrefix)) return false
  }
  if (Array.isArray(scope?.paths)) {
    const paths = target.paths || []
    if (!paths.length) return false
    if (paths.some((p) => !scope.paths.some((glob) => scopeGlob(glob, p)))) return false
  }
  return true
}

/** What a grant's scope is checked against: the target, and for a pull request the paths of the
 * files it writes (the files are the change, whatever the target says). */
export function coveredTarget(write) {
  if (write?.kind !== 'github.pull_request' && write?.kind !== 'github.commit') return write?.target || {}
  const paths = (Array.isArray(write.body?.files) ? write.body.files : []).map((f) => f?.path).filter((p) => typeof p === 'string')
  return { ...(write.target || {}), paths: [...new Set([...(write.target?.paths || []), ...paths])] }
}

/** The hard limit a write breaks, or null. vendorLimit: the vendor's own (vendor.checkHardLimits). */
export function hardLimit(write, grant = null, vendorLimit = null) {
  const vendor = String(write.kind).split('.')[0]
  for (const rule of [HARD_LIMITS[`${vendor}.*`], HARD_LIMITS[write.kind]]) {
    if (rule && rule(write, grant) === 'refused') return 'refused'
  }
  if (vendorLimit && vendorLimit(write) === 'refused') return 'refused'
  return null
}

const KEEPER_KINDS = Object.freeze(['github.pull_request', 'github.commit'])
const filePaths = (write) => (Array.isArray(write?.body?.files) ? write.body.files : []).map((f) => f?.path).filter((p) => typeof p === 'string')

/**
 * Sync to GitHub (spec §5): a keeper holds one grant per source recipe (grantedFor), each for its own
 * folder. A write is split by file: each file must be covered by some live grant of the same kind, for
 * the same repository and branch. → { allowed: the write narrowed to the covered files (null when
 * none is), waiting: [paths no grant covers yet], grants: the covering grants }. Pure over the grants.
 */
export function coverFilesWith(live, write) {
  const target = write?.target || {}
  const same = (live || []).filter((g) => g.kind === write?.kind && scopeCovers({ ...g.scope, paths: undefined }, { ...target, paths: undefined }))
  const covered = []
  const waiting = []
  const used = new Set()
  for (const path of filePaths(write)) {
    const g = same.find((one) => scopeCovers({ paths: one.scope?.paths }, { paths: [path] }))
    if (g) {
      covered.push(path)
      used.add(g)
    } else waiting.push(path)
  }
  const files = (write?.body?.files || []).filter((f) => covered.includes(f?.path))
  return { allowed: files.length ? { ...write, body: { ...write.body, files } } : null, waiting, grants: [...used] }
}

const alive = (grant, now) => !grant.revokedAt && (!grant.expiresAt || new Date(grant.expiresAt).getTime() > now)

/**
 * deps: { store, clock, audit(entry), randomId, manifestFor(instance), vendorOf(kind) → vendor plug-in,
 *         onRevoked(instance, grant) (pauses the instance), emit(event),
 *         publicGate (public-gate.mjs: asked before anything goes to GitHub) }
 */
export function createPermissions({ store, clock = Date.now, audit = async () => {}, randomId, manifestFor, vendorOf = () => null, onRevoked = async () => {}, emit = async () => {}, publicGate = null }) {
  const { grants, cards, instances } = store
  const newId = randomId || (() => Math.random().toString(36).slice(2, 14))

  function writeSpec(instance, kind) {
    const manifest = manifestFor(instance)
    return manifest?.writes?.find((w) => w.kind === kind) || null
  }

  /** A standing permission. The service calls this for the recipe's person or their agent (recipes.grant). */
  // grantedFor: the source recipe a keeper's grant is for (Sync to GitHub): one live grant per kind and source
  async function grant(userId, instance, kind, scope, expiresAt = null, { grantedFor = null } = {}) {
    if (instance.ownerId !== userId) throw new PermissionRefused(403, 'not_owner', 'Only the person a recipe runs for can let it change things outside Slatebox.')
    if (!WRITE_KINDS.includes(kind)) throw new PermissionRefused(400, 'unknown_kind', 'That is not a change a recipe can make.')
    const spec = writeSpec(instance, kind)
    if (!spec) throw new PermissionRefused(400, 'not_offered', 'This recipe does not make that change.')
    const invalid = validate(spec.scopeSchema, scope)
    if (invalid) throw new PermissionRefused(400, 'bad_scope', invalid.message)
    const until = expiresAt ? new Date(expiresAt) : null
    if (until && (Number.isNaN(until.getTime()) || until.getTime() <= clock())) throw new PermissionRefused(400, 'bad_expiry', 'The end date is in the past.')
    const now = new Date(clock())
    // one live grant per kind (per kind and source recipe, on a keeper): a new one replaces the old
    await grants.updateMany({ instanceId: instance._id, kind, revokedAt: null, ...(grantedFor ? { grantedFor } : {}) }, { $set: { revokedAt: now, revokedBy: userId, replaced: true } })
    const doc = { _id: newId(), instanceId: instance._id, kind, scope, describe: spec.describe(scope), grantedBy: userId, grantedAt: now, expiresAt: until, revokedAt: null, ...(grantedFor && { grantedFor: String(grantedFor) }) }
    await grants.insertOne(doc)
    await audit({ action: 'recipe.permission_granted', instance, details: { kind, instanceId: instance._id } })
    return doc
  }

  async function revoke(userId, grantId) {
    const doc = await grants.findOne({ _id: grantId })
    if (!doc || doc.revokedAt) throw new PermissionRefused(404, 'not_found', 'That permission is not there any more.')
    const instance = await instances.findOne({ _id: doc.instanceId })
    if (!instance || instance.ownerId !== userId) throw new PermissionRefused(404, 'not_found', 'That permission is not there any more.')
    await grants.updateOne({ _id: grantId }, { $set: { revokedAt: new Date(clock()), revokedBy: userId } })
    await audit({ action: 'recipe.permission_revoked', instance, details: { kind: doc.kind, instanceId: instance._id } })
    await onRevoked(instance, doc)
    return { revoked: true }
  }

  async function liveGrants(instanceId) {
    const now = clock()
    return (await grants.find({ instanceId, revokedAt: null }).toArray()).filter((g) => alive(g, now))
  }

  /** What happens to a proposed write: allow (a grant covers it), card (a person approves it), refused. */
  async function check(instance, write) {
    if (!WRITE_KINDS.includes(write?.kind) || !writeSpec(instance, write.kind)) return { decision: 'refused', reason: 'not_offered' }
    const vendor = vendorOf(write.kind)
    const live = (await liveGrants(instance._id)).filter((g) => g.kind === write.kind)
    const covering = live.find((g) => scopeCovers(g.scope, coveredTarget(write)))
    if (hardLimit(write, covering || null, vendor?.checkHardLimits ? (w) => vendor.checkHardLimits(w) : null)) return { decision: 'refused', reason: 'hard_limit' }
    if (covering) return { decision: 'allow', grant: covering }
    // A keeper (Sync to GitHub) with a grant per source: the files some grant covers go now, the rest wait
    if (KEEPER_KINDS.includes(write.kind) && live.some((g) => g.grantedFor)) {
      const { allowed, waiting, grants: used } = coverFilesWith(live, write)
      if (allowed) {
        // the grant the write goes with: each field only as far as every grant it covers files with gives it
        // (one recipe's yes to commit to the default branch never carries another recipe's files there)
        const scope = { ...used[0].scope, paths: [...new Set(used.flatMap((g) => g.scope?.paths || []))] }
        if (!used.every((g) => g.scope?.defaultBranch === true)) delete scope.defaultBranch
        const merged = { ...used[0], scope }
        const note = waiting.length ? `\n\nWaiting for permission (a recipe that syncs here has not been allowed to change these yet):\n${waiting.map((p) => `- \`${p}\``).join('\n')}` : ''
        return { decision: 'allow', grant: merged, write: { ...allowed, body: { ...allowed.body, ...(typeof allowed.body.body === 'string' && { body: `${allowed.body.body}${note}` }) } }, waiting }
      }
    }
    return { decision: 'card' }
  }

  /** coverFilesWith over the instance's live grants. */
  async function coverFiles(instance, write) {
    return coverFilesWith(await liveGrants(instance._id), write)
  }

  /** A card on the status slate: one per write key, the newest body wins while it waits. why: { code, words } it waits for more than an approval. */
  async function propose(instance, write, run, why = null) {
    const now = new Date(clock())
    const existing = await cards.findOne({ instanceId: instance._id, key: write.key })
    if (existing && existing.state === 'waiting') {
      await cards.updateOne({ _id: existing._id }, { $set: { target: write.target, body: write.body, slates: slatesNamed(instance), runId: run?._id ?? null, updated: now, why } })
      return { ...existing, why, target: write.target, body: write.body }
    }
    if (existing?.state === 'done' && existing.bodyHash === hashOf(write.body)) return existing
    // A declined change is not asked again until what it would write is another (against what its card held when it was
    // declined: a newer body may have taken the first one's place), or somebody presses Save to repo now.
    if (existing?.state === 'declined' && run?.trigger?.reason !== 'Save to repo now' && existing.kind === write.kind && plain(existing.target) === plain(write.target) && writtenOf(existing.body) === writtenOf(write.body)) return existing
    const doc = { _id: existing?._id || newId(), instanceId: instance._id, ownerId: instance.ownerId, key: write.key, kind: write.kind, target: write.target, body: write.body, bodyHash: hashOf(write.body), slates: slatesNamed(instance), state: 'waiting', runId: run?._id ?? null, created: now, updated: now, ...((why || existing?.why) && { why }) }
    if (existing) await cards.updateOne({ _id: existing._id }, { $set: doc })
    else {
      try {
        await cards.insertOne(doc)
      } catch (error) {
        if (!isDuplicate(error)) throw error
      }
    }
    return doc
  }

  /** Makes the change through its vendor, records it, tells hooks. → { ref }, or { refused, hold? } (hold: it waits for a yes to a public repository) */
  async function make(instance, write, { grant = null, run = null, signal = null, via = 'grant' } = {}) {
    const vendor = vendorOf(write.kind)
    if (!vendor?.perform) throw new PermissionRefused(409, 'vendor_missing', 'This server cannot make that change.')
    let sent = write
    if (publicGate && KEEPER_KINDS.includes(write.kind)) {
      // files of a recipe that is gone are left out; with none left there is nothing to send
      const { gone } = await publicGate.look(instance, write)
      if (gone.length) sent = withoutFiles(write, gone)
      if (gone.length && !sent.body.files.length) return { ref: null, refused: 'recipe_gone' }
    }
    const answer = (await vendor.perform(sent, { instance, grant, signal, ...(publicGate && { gate: () => publicGate.look(instance, sent) }) })) || {}
    if (answer.hold || answer.refused === 'recipe_gone') return { ref: null, refused: answer.refused, ...(answer.hold && { hold: answer.hold }) }
    // The vendor's own last check (a hard limit GitHub's answers showed, a repository not picked):
    // nothing was changed, so nothing is logged as changed.
    if (answer.refused) {
      await emit({ type: 'writeback.declined', instance, run, data: { kind: write.kind, target: targetLine(write.target), reason: 'hard_limit' } }).catch(() => {})
      return { ref: null, refused: String(answer.refused).slice(0, 60) }
    }
    const { ref = null } = answer
    await audit({ action: 'recipe.outside_write', instance, details: { kind: write.kind, instanceId: instance._id, runId: run?._id, outcome: via } })
    await emit({ type: 'writeback.done', instance, run, data: { kind: write.kind, target: targetLine(write.target), ...(ref && { ref: String(ref).slice(0, 300) }) } }).catch(() => {})
    // The recipe's own events for this write (G3: mermaid.sync.pr_opened, .pr_updated), named in its
    // manifest: opened when the vendor opened one, updated when it added a commit to an open one.
    const own = answer.opened ? write.events?.opened : answer.commit ? write.events?.updated : null
    const manifest = own ? manifestFor(instance) : null
    if (own && manifest?.events?.includes(own)) {
      await emit({ type: own, instance, run, manifest, data: { repo: String(write.target?.repo || '').slice(0, 200), number: Number.parseInt(ref, 10) || 0, files: (answer.files || []).map((f) => String(f).slice(0, 300)).slice(0, 40), ...(answer.commit && { commit: String(answer.commit).slice(0, 40) }) } }).catch(() => {})
    }
    const named = (paths) => (Array.isArray(paths) && paths.length ? paths.map((p) => String(p).slice(0, 300)).slice(0, 40) : null)
    const held = named(answer.held)
    const stuck = named(answer.stuck)
    const replaced = named(answer.replaced)
    const onto = typeof answer.onto === 'string' ? answer.onto.slice(0, 200) : null
    return { ref, ...(answer.commit && { commit: String(answer.commit).slice(0, 40) }), ...(held && { held }), ...(stuck && { stuck }), ...(replaced && { replaced }), ...(onto && { onto }) }
  }

  /**
   * One proposed write, decided and done. → the run's writes[] entry, or null for a write made once
   * per key (write.once, such as a weekly post) that was already made, approved or declined.
   */
  async function perform(instance, write, run, { signal = null, intercept = null } = {}) {
    if (write?.once && write.key && (await cards.findOne({ instanceId: instance._id, key: write.key, state: { $in: ONCE_SETTLED } }))) return null
    const decided = await check(instance, write)
    if (decided.decision === 'refused') {
      await emit({ type: 'writeback.declined', instance, run, data: { kind: write.kind, target: targetLine(write.target), reason: decided.reason } }).catch(() => {})
      return { kind: write.kind, target: targetLine(write.target), state: 'refused' }
    }
    let body = decided.write ? decided.write.body : write.body
    let decision = decided.decision
    const waiting = decided.waiting?.length ? decided.waiting.slice(0, 40) : null
    if (intercept) {
      const answer = await intercept({ ...write, decision })
      if (answer?.decision === 'veto') {
        await emit({ type: 'writeback.declined', instance, run, data: { kind: write.kind, target: targetLine(write.target), reason: 'veto' } }).catch(() => {})
        return { kind: write.kind, target: targetLine(write.target), state: 'refused' }
      }
      if (answer?.decision === 'defer') decision = 'card'
      // approve never widens: a hook's body stays inside the grant's scope and hard limits
      if (answer?.body && decision === 'allow') {
        // (what its files came from is ours to say: a hook's text goes by its paths)
        const { from: _from, ...text } = answer.body
        const edited = { ...write, body: text }
        const again = await check(instance, edited)
        if (again.decision === 'allow') body = text
      }
    }
    if (decision === 'allow') {
      // A write made once per key claims its card first, in one atomic command: a person approving
      // the waiting card at the same moment, or another run, finds it taken and makes nothing.
      const once = Boolean(write.once && write.key)
      if (once) {
        const now = new Date(clock())
        try {
          await cards.updateOne(
            { instanceId: instance._id, key: write.key, state: { $nin: ONCE_SETTLED } },
            { $set: { kind: write.kind, target: write.target, body, bodyHash: hashOf(body), state: 'running', via: 'grant', runId: run?._id ?? null, updated: now }, $setOnInsert: { _id: newId(), ownerId: instance.ownerId, created: now } },
            { upsert: true },
          )
        } catch (error) {
          if (isDuplicate(error)) return null
          throw error
        }
      }
      let made
      try {
        made = await make(instance, { ...write, body }, { grant: decided.grant, run, signal })
      } catch (error) {
        if (once) await cards.updateOne({ instanceId: instance._id, key: write.key, state: 'running' }, { $set: { state: 'failed', reason: String(error?.code || 'failed').slice(0, 60), updated: new Date(clock()) } }).catch(() => {})
        throw error
      }
      const { ref, refused, commit, held, stuck, replaced, onto, hold } = made
      // It waits for a yes to a public repository: on a card that says so. (A sync of recipes' own slates fails instead:
      // its next run leaves out what waits, and that recipe's settings ask.)
      if (hold?.words && !once && (write.waits || !instance.config?.sources?.length)) return toCard(hold)
      if (refused) {
        if (once) await cards.updateOne({ instanceId: instance._id, key: write.key, state: 'running' }, { $set: { state: 'failed', reason: refused, updated: new Date(clock()) } })
        return { kind: write.kind, target: targetLine(write.target), state: 'refused', reason: refused }
      }
      // A card still waiting for the same change (proposed before the permission was given), or declined, is done
      // with: this write carries the newer body.
      if (write.key) await cards.updateMany({ instanceId: instance._id, key: write.key, state: { $in: ['waiting', 'declined'] } }, { $set: { state: 'superseded', updated: new Date(clock()), runId: run?._id ?? null } })
      // A write made once per key is remembered as made, so no later run makes it again.
      if (once) await cards.updateOne({ instanceId: instance._id, key: write.key, state: 'running' }, { $set: { state: 'done', ref: ref ?? null, updated: new Date(clock()) } })
      // held: files a person changed on the branch, left as they are (the vendor never writes over them)
      // stuck: files GitHub can't merge the pull request for, a person's to settle ('*': it did not say which)
      // replaced: a person's edits on the base (onto) that the pull request puts Slatebox's newest text in place of
      return { kind: write.kind, target: targetLine(write.target), state: 'done', ...(ref && { ref }), ...(commit && { commit }), ...(held && { held }), ...(stuck && { stuck }), ...(replaced && { replaced }), ...(onto && { onto }), ...(waiting && { waiting }) }
    }
    return toCard()

    async function toCard(hold = null) {
      const card = await propose(instance, { ...write, body }, run, hold && whyOf(hold))
      if (card.state === 'waiting') await emit({ type: 'approval.needed', instance, run, data: { cardId: card._id, kind: write.kind, target: targetLine(write.target) } }).catch(() => {})
      return { kind: write.kind, target: targetLine(write.target), state: card.state === 'declined' ? 'declined' : 'card', cardId: card._id }
    }
  }
  const whyOf = (hold) => ({ code: hold.code, words: hold.words, ...(hold.fact && { fact: hold.fact }), ...(hold.mapped && { mapped: true }), ...(hold.own && { own: true }), ...(Array.isArray(hold.clouds) && { clouds: hold.clouds }), ...(hold.slates && { slates: hold.slates }) })

  /**
   * Cards still waiting for changes that are no longer current (the recipe says which, by write key:
   * the source moved that item itself since, or the person moved the card back): superseded, so a
   * later approve can never make a stale change over a newer one. Only this recipe's waiting cards.
   */
  async function retire(instance, keys, run = null) {
    const list = [...new Set((keys || []).filter((k) => typeof k === 'string' && k.length <= 300))].slice(0, 200)
    if (!list.length) return 0
    const done = await cards.updateMany({ instanceId: instance._id, key: { $in: list }, state: 'waiting' }, { $set: { state: 'superseded', updated: new Date(clock()), runId: run?._id ?? null } })
    return done?.modifiedCount || 0
  }

  /** A person's answer to a card: approve makes the change once (checked again), decline closes it. */
  async function decide(userId, cardId, decision, { signal = null } = {}) {
    const card = await cards.findOne({ _id: cardId })
    if (!card) throw new PermissionRefused(404, 'not_found', 'That change is not waiting any more.')
    const instance = await instances.findOne({ _id: card.instanceId })
    if (!instance || instance.ownerId !== userId) throw new PermissionRefused(403, 'not_owner', 'Only the person this recipe runs for can approve its changes outside Slatebox.')
    const taken = await cards.updateOne({ _id: cardId, state: 'waiting' }, { $set: { state: decision === 'approve' ? 'running' : 'declined', decidedBy: userId, decidedAt: new Date(clock()) } })
    if (!taken.modifiedCount) throw new PermissionRefused(409, 'already_decided', 'Someone already answered this change.')
    if (decision !== 'approve') {
      if (publicGate && KEEPER_KINDS.includes(card.kind)) {
        try {
          await publicGate.takeBack(instance, card)
        } catch (error) {
          // (its yes still stands, so it is not declined yet)
          await cards.updateOne({ _id: cardId, state: 'declined' }, { $set: { state: 'waiting', decidedBy: null, decidedAt: null } })
          throw error
        }
      }
      await emit({ type: 'writeback.declined', instance, data: { kind: card.kind, target: targetLine(card.target), reason: 'declined' } }).catch(() => {})
      return { state: 'declined' }
    }
    const write = { kind: card.kind, target: card.target, body: card.body, key: card.key }
    if (hardLimit(write, null, vendorOf(card.kind)?.checkHardLimits ? (w) => vendorOf(card.kind).checkHardLimits(w) : null)) {
      await cards.updateOne({ _id: cardId }, { $set: { state: 'failed', reason: 'hard_limit' } })
      return { state: 'failed' }
    }
    let hold = null
    try {
      const { ref, refused, hold: waits } = await make(instance, write, { signal, via: 'card' })
      if (refused === 'saved_meanwhile') throw Object.assign(new PermissionRefused(409, refused, REPO_SYNC_ERRORS[refused].words), { unwritten: true })
      if (WRITE_STOPS.includes(refused)) throw Object.assign(new PermissionRefused(403, refused, REPO_SYNC_ERRORS[refused].words), { unwritten: true })
      hold = waits || (refused === 'recipe_gone' ? { code: refused } : null)
      if (refused && !hold) {
        await cards.updateOne({ _id: cardId }, { $set: { state: 'failed', reason: refused } })
        return { state: 'failed' }
      }
      if (!hold) {
        await cards.updateOne({ _id: cardId }, { $set: { state: 'done', ref: ref ?? null } })
        return { state: 'done', ref }
      }
    } catch (error) {
      // nothing was sent: it waits for a yes again
      if (error?.unwritten) {
        await cards.updateOne({ _id: cardId, state: 'running' }, { $set: { state: 'waiting', decidedBy: null, decidedAt: null } })
        if (error instanceof PermissionRefused) throw error
        throw new PermissionRefused(error.status || 503, error.code || 'failed', error.retryable ? 'GitHub did not answer, so nothing was written. Approve it again in a few minutes.' : error.message)
      }
      await cards.updateOne({ _id: cardId }, { $set: { state: 'failed', reason: String(error?.code || 'failed').slice(0, 60) } })
      throw error
    }
    // nothing was sent: a change of a recipe that is gone is closed, one that waits for a yes stays, and says why
    if (hold.code === 'recipe_gone') {
      await cards.updateOne({ _id: cardId }, { $set: { state: 'superseded', reason: hold.code, updated: new Date(clock()) } })
      throw new PermissionRefused(409, hold.code, 'The recipe this change came from is gone. Nothing was sent.')
    }
    await cards.updateOne({ _id: cardId, state: 'running' }, { $set: { state: 'waiting', why: whyOf(hold), decidedBy: null, decidedAt: null, updated: new Date(clock()) } })
    throw new PermissionRefused(409, hold.code, hold.words)
  }

  return { grant, revoke, check, perform, propose, decide, retire, liveGrants, coverFiles }
}

// (from, what each file came from, is not the change: a card declined before it was kept stays declined)
const hashOf = (given) => hashText(given && typeof given === 'object' && 'from' in given ? (({ from: _from, ...body }) => body)(given) : given)
// What a change would write, as text. Files: each path with its content, in whatever order, without the slate's revision in
// a Mermaid file's first line (the recipe's own note on the slate raises it, and the hash beside it says whether the
// diagram is another); what is said around them comes from them. Else all of it, without what every run says anew. A key
// that holds nothing is left out, as the database gives it back.
const FILE_REV = /^(%% slatebox:\S+ )rev:\d+ (?=hash:)/
const plain = (given) => JSON.stringify(given ?? null, (_key, value) => value ?? undefined)
const writtenOf = (given) => {
  if (!given || typeof given !== 'object' || Array.isArray(given)) return plain(given)
  if (Array.isArray(given.files)) return plain(given.files.map((f) => [`${f?.path}`, f?.remove ? true : `${f?.content ?? ''}`.replace(FILE_REV, '$1')]).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
  const { from: _from, trailer: _trailer, reads: _reads, ...written } = given
  return plain(written)
}
const hashText = (body) => JSON.stringify(body ?? null).length + ':' + [...JSON.stringify(body ?? null)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)

/** A write's target in one short line (for cards, events and the log): "acme/api #42", "#general". */
export function targetLine(target = {}) {
  if (target.repo && target.number) return `${target.repo} #${target.number}`
  if (target.repo) return String(target.repo)
  if (target.channel) return `channel ${target.channel}`
  if (target.fileId) return `file ${target.fileId}`
  if (target.identifier) return String(target.identifier)
  // a Linear project: its name and the change ("Checkout v2: target date Mar 31, 2027")
  if (target.projectId) return String(target.label || target.name || 'a Linear project').replace(/\s+/g, ' ').slice(0, 160)
  return 'outside Slatebox'
}
