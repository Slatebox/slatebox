// Building the plan a start conversation ended with, on the slate it was talked through beside (slate mode of
// server/start/interview-core.mjs). No Meteor: server/start/meteor.js wires the real dependencies, the tests use
// stand-ins. The plan is the one the server kept on the slate (options.startTalk.plan), never one the page sends.
//   build(principal, { shareId, auto, ask }) → { boards, drawBrief, design? } (design: ["flyer"] when that is what the drawing is)
//     ask: the press's own name, given by its page: the same press sent again after a lost connection has the same one.
//     auto: the page built it on its own when its countdown ran out (growth tick 61), not on a press; it says which in
//     the first-change step, with how long after the slate opened (talk.openedAt) the build came.
//     its smart components and printable pages are drafted (draftBoards, the tile build's own drafting, gated the
//     same way), kept as the person's private library drafts and added to this slate beside what is there, as one
//     metered build (start.build for a guest, personal.build signed in), metered only when there is such a board.
//     A board that cannot be drafted while nothing is on the slate yet does not end the build: the plan's drawing goes
//     ahead, or the board's own brief is drawn (drawBrief), with the names of what was not made (missing). The build it did
//     not make is not counted. No first request ends on an empty slate.
//     Its drawing is not drawn here: drawBrief goes back to the page, which asks Ask Slatebox to draw it
//     (canvasConversation.preview, metered as any drawing), so the person sees it and Keeps it or not.
// A guest the meter refuses at Build (today's free builds used, or no guest builds on this server) still gets a board:
// the job board their words name (first-slate.mjs keywordPlan, the team board when none), added with no agent and
// nothing metered, and { fallback: 'job', plan, save: true } back, so the page says "Save your account to keep
// tailoring it" beside a working board, never a slate with only their words on it. Once per talk (talk.fallback).
// Once the boards are on the slate the talk is over (startTalk.state 'built'): Ask Slatebox is its usual self, with
// the talk kept above it.
import { StartError } from '../../imports/api/common/start-interview.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { infographicsHere } from '../../imports/api/common/infographics/flag.mjs'
import { TILE_WORDS } from '../../imports/api/common/personal-tiles.mjs'
import { repairComponent } from '../../imports/api/common/builder-freeform.mjs'
import { writtenIn } from '../../imports/api/common/plan-language.mjs'
import { buildProblems } from '../personal/core.mjs'
import { boardFor } from '../tool-boards/draft.mjs'
import { markNothingMade } from '../metering/context.mjs'
import { firstChangeKind } from '../../imports/api/common/growth.mjs'
import { keywordPlan, slateNameOf } from '../../imports/api/common/first-slate.mjs'

const fail = (status, code, message, details) => new StartError(code, message, status, details)

/**
 * Drafts each board of a plan (component or grid), gates it, and keeps it as the person's private library draft.
 * Shared by a tile's build (tiles-core.mjs) and a start conversation's (this file).
 * A board about a tool the person connected, or their own items in one, holds no made-up cards (tool-boards/draft.mjs).
 * → the library item ids, in the boards' order. `onSaved(ids)` runs after each one is kept.
 */
export async function draftBoards({ draft, library, partMade, connectedTools = null }, { principal, user, boards, summary, facts = '', language = '', madeFor, skip = 0, fallbackTitle = 'Board', onSaved = null }) {
  const ids = []
  let drafted = false
  const tools = connectedTools ? await connectedTools(user._id) : []
  for (const [index, board] of boards.entries()) {
    if (index < skip) continue
    const { board: made, source } = await boardFor({
      tools, words: [board.name, board.brief, board.why], asked: true, title: board.name,
      async draft() {
        drafted = true
        const workshop = await draft({ userId: user._id, brief: [board.brief, writtenIn(language)].filter(Boolean).join('\n\n'), format: board.kind, tile: { summary, name: board.name, why: board.why, facts } })
        const problems = buildProblems(workshop, board.kind, board.brief)
        // the gate's words are written for the agent: the person reads plain ones, the detail stays in details
        if (problems.length) throw fail(422, 'weak_draft', TILE_WORDS.weakDraft, { problems, board: index })
        return board.kind === 'grid' ? workshop : repairComponent(workshop, { message: board.brief }).workshop
      },
    })
    // the board is called what the plan called it (what the person saw)
    const title = String(board.name || '').trim() || String(made.title || '').trim() || `${fallbackTitle} ${index + 1}`
    const saved = await library.saveMade(principal, { workshop: { ...made, title }, title, summary: board.why, madeFor, source })
    ids.push(saved.itemId)
    if (onSaved) await onSaved(ids)
    // this one is theirs, whatever comes of the next (metering/context.mjs); one filled from their own tool asked no agent
    if (drafted) await partMade?.()
  }
  // every board came from a tool: no agent was asked, so today's use goes back
  if (!drafted) markNothingMade()
  return ids
}

/**
 * The drawing the page asks Ask Slatebox for: the slate board's brief, starting with Draw so it is drawn as notes; or the
 * infographic board's, starting with Make an infographic, so Ask Slatebox makes it with infographics.create (its fact
 * sheet and sources, then the preview the person keeps or not; prompts/exec.mjs).
 */
export function drawBriefOf(plan) {
  // an infographic board only where infographics are turned on (a plan made before they were turned off draws nothing)
  const board = (plan?.boards || []).find((item) => item.kind === 'slate' || (item.kind === 'infographic' && infographicsHere()))
  if (!board) return null
  // a design's is the person's own words, kept to the letter ("kids <5 free")
  const said = String(board.brief || '')
  const brief = (board.design ? said : said.replace(/[<>]/g, '')).trim()
  if (!brief) return null
  if (board.kind === 'infographic') return (/^make an infographic\b/i.test(brief) ? brief : `Make an infographic: ${brief}`)
  return (/^draw\b/i.test(brief) ? brief : `Draw ${brief.charAt(0).toLowerCase()}${brief.slice(1)}`)
}

// What says that the agent did not come up with the board (draftBoards' gate; workshops.js draftForTile).
const cannotDraft = (error) => ['weak_draft', 'draft_unavailable'].includes(String(error?.code ?? error?.error ?? '').replace(/-/g, '_'))
// How long after its last sign of life (its start, a board put on the slate) a build may still be at work: as long as one board takes.
const AT_WORK_MS = 300000

// How often one build is tried in a day (UTC) before it is left until the next: each try drafts what is missing again.
const TRIES = 5
/** The count of tries with this one in it, for `of` (a build's name), or the refusal. kept: what the last try left ({ of, day, n }). */
export function nextTry(kept, of, at) {
  const day = new Date(at).toISOString().slice(0, 10), n = kept?.of === of && kept.day === day ? kept.n : 0
  if (n >= TRIES) throw fail(409, 'tried', TILE_WORDS.tried)
  return { of, day, n: n + 1 }
}

/** A board's brief as the drawing of the same thing: its stages as columns of notes, its page as a list of notes. */
const drawnInstead = (board) => {
  const brief = String(board.brief || '').replace(/[<>]/g, '').trim()
  return brief ? `Draw ${board.kind === 'grid' ? 'a page of notes with a heading for each part' : 'columns of notes, one column for each stage, every note in the column it belongs to'}: ${brief}` : null
}

/**
 * deps: {
 *   loadUser(userId) → { _id, isAnonymous? } | null
 *   talkOf(user, shareId) → options.startTalk of a slate they may write to (openedAt: when the slate was made), or null
 *   allowed(user, shareId)           the build meter's refusal, or resolves. The rest of this slate's build is the same build
 *   unkept?(user, stays) → how many  uses of today go back for builds that stopped part way: stays(of) → whether one counts
 *   leftOf?(user, shareId) → { talk, boards } | null   a slate of theirs, in the trash too, with how many boards; or nobody can tell
 *   lock(userId) → release() | null  one build at a time per person
 *   run(user, fn, shareId)           one metered build, of this slate's plan
 *   draft(input)                     workshops.js draftForTile
 *   library: { saveMade }
 *   connectedTools?(userId) → [{ name, cardId }]     fill?(principal, { shareId })   tool-boards/core.mjs
 *   addBoard({ principal, shareId, itemId, key }) → { boardId }   add_component on this slate, beside what is there
 *   nameSlate?(shareId, { userId, was, name }) → whether the owner's slate, still called `was`, is called `name` now
 *   wait?(ms)
 *   setTalk(shareId, patch)          $set options.startTalk.<key> for each key of patch
 *   fallback?({ principal, user, shareId, plan, key })   the fallback board added on this slate (no agent, no meter)
 *   facts(user) → ''                 About you, signed in with personalization on; never a guest's
 *   event?(user, step)
 *   now?()
 * }
 */
export function createTalkBuild(deps) {
  const now = deps.now || Date.now
  const wait = deps.wait || ((ms) => new Promise((done) => setTimeout(done, ms)))

  // per-pod: the builds at work. The same call again (a page that lost its connection sends it anew) gets the one at work; on
  // another server, or once it is done, the slate says so by the press's own name (ask, answerTo).
  const atWork = new Map()
  let stopped = false
  const locks = new Set(), adding = new Set()
  function build(principal, input = {}) {
    const key = JSON.stringify([principal?.userId ?? null, input?.shareId ?? null, input?.ask ?? null])
    if (!atWork.has(key)) atWork.set(key, made(principal, input).finally(() => atWork.delete(key)))
    return atWork.get(key)
  }

  // What a press was told, for the same press sent again (its page has no other answer): the boards that are there and the drawing to ask for.
  const answerTo = (talk, ask) => (talk?.state === 'built' && ask && talk.builtFor === ask
    ? { boards: talk.added?.length ?? 0, drawBrief: talk.drawBrief ?? null, ...(talk.design && { design: talk.design }), ...(talk.missing?.length && { missing: talk.missing }), ...(talk.named && { name: talk.named, namedFrom: slateNameOf(talk.brief) }) }
    : null)
  // The lock, or the answer of the same press's build at work on another server. Where that build failed, or its server stopped under it, the
  // lock comes free and this call makes what is not there yet. null: another press is at work. (330 s: longer than a lock is held)
  async function lockOrAnswer(user, shareId, ask) {
    let others = 0
    for (let tries = 0; tries < 220 && !stopped; tries += 1) {
      const release = await deps.lock(user._id)
      if (release) return { release }
      if (!ask) return null
      const talk = await deps.talkOf(user, shareId), told = answerTo(talk, ask)
      if (told) return { told }
      // (looked at twice: a build that begins or fails says so on the slate a moment before or after its lock)
      if (talk?.building !== ask && (others += 1) > 1) return null
      await wait(1500)
    }
    return null
  }
  /**
   * This server stops: it still answers its pages for `ms`, and what is built by then is (one pressed meanwhile too). The other builds add
   * nothing more and let go of their lock, so the next server goes on at once.
   */
  async function stop(ms) {
    await wait(ms)
    stopped = true
    await Promise.allSettled([...adding])
    await Promise.allSettled([...locks].map((release) => release()))
  }

  async function made(principal, { shareId, auto = false, ask: named = null } = {}) {
    const ask = typeof named === 'string' && /^[A-Za-z0-9]{17}$/.test(named) ? named : null
    if (typeof shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw fail(404, 'not_found', 'This slate is unavailable.')
    const user = principal?.userId ? await deps.loadUser(principal.userId) : null
    if (!user) throw fail(403, 'sign_in', 'Open Slatebox again to build it.')
    const talk = await deps.talkOf(user, shareId)
    if (!talk) throw fail(404, 'not_found', 'This slate is unavailable.')
    const plan = talk.plan
    if (!plan?.boards?.length) throw fail(409, 'no_plan', 'There is no plan to build yet. Answer the question above, or ask for the plan.')
    let drawBrief = drawBriefOf(plan)
    let missing = []
    const design = designHere() ? plan.boards.find((board) => board.design)?.design : null
    if (talk.state === 'built') return answerTo(talk, ask) ?? { boards: 0, drawBrief: null, built: true }
    const boards = plan.boards.filter((board) => board.kind === 'component' || board.kind === 'grid')
    // boards already added in an earlier try that stopped part way stay; only the rest are drafted and added
    const there = (one) => (Array.isArray(one?.added) ? one.added.slice(0, boards.length) : [])
    let added = there(talk)
    // The talk is over: the slate says so before the lock is let go, so another press at this moment is told it is built.
    let name = '', namedFrom = '', renamed = false
    const close = async () => {
      // the slate was named with all their first words: it takes the plan's short title, unless they named it since
      name = typeof plan.title === 'string' ? plan.title.replace(/\s+/g, ' ').trim().slice(0, 100).replace(/[\uD800-\uDBFF]$/, '') : ''
      namedFrom = slateNameOf(talk.brief)
      renamed = name && await deps.nameSlate?.(shareId, { userId: principal.userId, was: namedFrom, name }).catch(() => false)
      await deps.setTalk(shareId, { state: 'built', builtAt: new Date(now()), ...(drawBrief && { drawBrief }), ...(design && { design }), ...(missing.length && { missing }), ...(ask && { building: null, builtFor: ask, ...(renamed === true && { named: name }) }) })
    }
    if (boards.length > added.length) {
      // the lock first: what a build at work has set aside is no reason to refuse the same call sent again (a page that lost its connection)
      const got = await lockOrAnswer(user, shareId, ask)
      if (got?.told) return got.told
      if (!got) throw fail(409, 'busy', TILE_WORDS.busy)
      const { release } = got
      locks.add(release)
      try {
        // (another build may have ended between the first look and the lock)
        const seen = await deps.talkOf(user, shareId)
        if (seen?.state === 'built') return answerTo(seen, ask) ?? { boards: 0, drawBrief: null, built: true }
        added = there(seen)
        const tries = boards.length > added.length ? nextTry(seen?.tries, `talk-${shareId}`, now()) : null
        if (ask) await deps.setTalk(shareId, { building: ask })
        // (all of it is there: nothing is made, and the meter isn't asked)
        if (boards.length > added.length) try {
          await allowedNow(user, shareId)
        } catch (refusal) {
          // (a board of their own plan is there already: no other one stands in for it)
          const kept = user.isAnonymous && !added.length ? await guestBoard(principal, user, shareId, talk) : null
          if (!kept) throw refusal
          return kept
        }
        if (boards.length > added.length) await deps.run(user, async () => {
          await deps.setTalk(shareId, { workedAt: now(), tries })
          const facts = await deps.facts(user)
          const pending = boards.slice(added.length)
          await draftBoards(deps, {
            principal, user, boards: pending, summary: talk.summary || plan.blurb, facts, language: plan.language, fallbackTitle: plan.title,
            madeFor: { kind: 'tile', tileId: `talk-${shareId}` },
            onSaved: async (ids) => {
              if (stopped) throw fail(503, 'stopping', TILE_WORDS.busy)
              const itemId = ids.at(-1), put = (async () => {
                await deps.setTalk(shareId, { placing: true, workedAt: now() })
                await deps.addBoard({ principal, shareId, itemId, key: `talk-${shareId}-${added.length}-${itemId}` })
                await deps.partMade?.()
                added.push(itemId)
                await deps.setTalk(shareId, { added: [...added], workedAt: now() })
              })()
              adding.add(put)
              try { await put } finally { adding.delete(put) }
            },
          })
        }, shareId)
        await close()
      } catch (error) {
        // the plan's drawing goes ahead without a board the agent cannot draft, or the first board is drawn; what is not made is named to them
        // (the agent's own failure only: a refusal, a slate that is full or gone, is said as it is)
        const drawn = !stopped && !added.length && cannotDraft(error) ? drawBrief || drawnInstead(boards[0]) : ''
        if (!drawn) {
          if (!stopped) await deps.setTalk(shareId, { workedAt: null, ...(ask && { building: null }) }).catch(() => {})
          throw error
        }
        missing = (drawBrief ? boards : boards.slice(1)).map((board) => String(board.name || '').trim()).filter(Boolean)
        drawBrief = drawn
        console.warn('[start] the board could not be drafted, so it is drawn instead:', error.code ?? error.error) // eslint-disable-line no-console
        await close()
      } finally {
        locks.delete(release)
        await release()
      }
    } else await close()
    // a board about a tool of theirs gets its items; what the page then says beside each (options.boardSource)
    const sources = boards.length ? (await deps.fill?.(principal, { shareId }))?.sources : null
    deps.event?.(user, 'start-built')
    // the first change on the slate (growth tick 61): once per account (the funnel keeps the first), with how long it took
    const opened = talk.openedAt instanceof Date ? talk.openedAt.getTime() : Number(talk.openedAt)
    const kind = opened > 0 ? firstChangeKind('talk', auto === true ? 'auto' : 'press', now() - opened) : null
    if (kind) deps.event?.(user, 'first-change', kind)
    return { boards: added.length, drawBrief, ...(design && { design }), ...(missing.length && { missing }), ...(renamed === true && { name, namedFrom }), ...(sources && { sources }) }
  }

  /**
   * Whether they may build now. Refused, their builds of today that stopped part way are looked at once: one that ended before
   * its first board (its server went away) made nothing, so it is not counted.
   */
  async function allowedNow(user, shareId) {
    try {
      await deps.allowed(user, shareId)
    } catch (refusal) {
      const back = await deps.unkept?.(user, (of) => counts(user, of)).catch((error) => { console.error('[start] a build that made nothing could not be given back', error?.message); return 0 }) // eslint-disable-line no-console
      if (!back) throw refusal
      await deps.allowed(user, shareId)
    }
  }
  /**
   * Whether a build of today counts: a board of it was put on the slate, wherever that board is now; or it may be at work yet (its lock
   * lasts five minutes from its start, a long build longer); or nobody can tell. of: what the meter knows it by.
   */
  async function counts(user, of) {
    const left = of.startsWith('talk-') ? await deps.leftOf?.(user, of.slice(5)) : null
    if (!left) return true
    const { state, added = [], placing = false, fallback = null, workedAt = null } = left.talk ?? {}
    if (added.length || (state !== 'built' && workedAt && now() - workedAt < AT_WORK_MS)) return true
    // (a board put there a moment before its server went away is not on the talk's list yet; the job board of a refusal is none of the build's)
    return placing && left.boards > (fallback ? 1 : 0)
  }

  /** A guest refused at Build: the job board their words name, on this slate (once), and the way on. */
  async function guestBoard(principal, user, shareId, talk) {
    if (!deps.fallback) return null
    const words = [talk.brief, talk.summary].filter((part) => typeof part === 'string' && part.trim()).join('\n')
    const plan = keywordPlan(words, { orTeam: true, title: talk.brief || '' })
    const picked = { key: plan.key, job: plan.job, with: plan.with, title: plan.title }
    if (!talk.fallback) {
      // no board went on the slate (it could not be added, or the slate holds all the boards it may): the refusal as it
      // was, never "Here's a board" over a slate without one
      let added
      try {
        added = await deps.fallback({ principal, user, shareId, plan: picked, key: `talk-${shareId}-fallback` })
      } catch (error) {
        console.error('[start] guest fallback board', error?.code || error?.message)
        return null
      }
      if (added === false) return null
      await deps.setTalk(shareId, { fallback: plan.key })
      deps.event?.(user, 'start-fallback')
    }
    return { boards: 0, drawBrief: null, fallback: 'job', plan: picked, save: true }
  }

  return { build, stop }
}
