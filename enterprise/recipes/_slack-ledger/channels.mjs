// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What a Slack recipe run does before it renders: for each channel it watches, check the owner is
// still in it, fold what arrived since the last fold (one fold per channel across every recipe that
// reads it: a lease says who folds), and read the channel's ledger rows.
//
// Slack's limits for an app that is not in the Marketplace: conversations.history and .replies once a
// minute per workspace, 15 messages each. So new messages come one of two ways:
//   events  the Events API's message.channels / message.groups (not limited that way), when the
//           Slack app subscribes to them: they wait in the inbox and the fold reads them there
//   poll    otherwise (no message event for the channel in 36 hours): search.messages (Tier 2, the
//           user token's search:read) since the last folded message, at most every 10 minutes per
//           channel across every recipe, reading back 15 minutes so a message search had not
//           indexed yet is not lost, and skipping what the last folds already read
// Backfill on setup is the same search over 14 days, and the replies of a busy thread it found are
// read one gated call at a time across runs ("threads still loading").
import { foldChannel } from './fold.mjs'
import { DECISION } from './signals.mjs'

export const CHANNEL_LIMITS = Object.freeze({ channels: 10, backfillDays: 14, staleMs: 36 * 3600000, repliesPerRun: 3, pendingThreads: 40, pollMs: 10 * 60000, overlapMs: 15 * 60000, recentTs: 500 })

const maxTs = (messages, start) => messages.reduce((top, m) => (Number(m.ts) > Number(top || 0) ? m.ts : top), start || null)

/**
 * → { channels: [{ id, name, rows }], stats: { folded, modelCalls, messages, newConcepts, searched }, partial }
 * fold: true folds what arrived and reads history where needed (search on setup and when polling,
 * gated replies); 'search' the same without the gated replies (no conversations.history or
 * .replies call, so the once-a-minute gate is never spent); 'inbox' folds only what the Events API
 * delivered (no Slack history or search call); false reads the ledger as it is.
 */
export async function channelLedgers(ctx, { channels, fold = true, config = {}, purpose = 'ledger' }) {
  const slack = ctx.vendor.slack
  if (!slack) throw Object.assign(new Error('Slack is not connected'), { code: 'needs_sign_in' })
  const tz = config.tz || 'UTC'
  const out = []
  const stats = { folded: 0, modelCalls: 0, messages: 0, newConcepts: 0, searched: 0 }
  let partial = null
  for (const channelId of (channels || []).slice(0, CHANNEL_LIMITS.channels)) {
    if (!(await slack.isMember(channelId))) {
      ctx.log('warn', 'not_in_channel', `Skipped ${channelId}: the owner is not in it.`)
      continue
    }
    const channel = await slack.channelInfo(channelId)
    const ledger = slack.ledger(channelId)
    if (fold && (await slack.claimFold(channelId))) {
      let foldedTs = null
      try {
        const state = (await slack.foldState(channelId)) || null
        const fresh = await slack.inbox(channelId)
        let messages = [...fresh]
        const pending = [...(state?.pendingThreads || [])]
        const history = fold === true || fold === 'search'
        const at = ctx.now()
        const liveAt = fresh.length ? new Date(at).toISOString() : state?.liveAt || null
        const live = Boolean(liveAt) && Date.parse(liveAt) > at - CHANNEL_LIMITS.staleMs
        const lastFold = Date.parse(state?.lastFoldAt || 0) || 0
        let backfilled = Boolean(state?.backfilled)
        // Search back: the first fold (14 days); after a long quiet spell (the inbox, kept two days, may
        // have lost messages); or as the poll, when Slack sends no message events for the channel.
        const first = !backfilled
        const stale = lastFold < at - CHANNEL_LIMITS.staleMs
        let searchedAt = state?.searchedAt || null
        const poll = !live && (Date.parse(searchedAt || 0) || 0) < at - CHANNEL_LIMITS.pollMs
        if (history && (first || stale || poll)) {
          const already = backfilled && state?.foldedTs ? Number(state.foldedTs) : 0
          const since = already ? already * 1000 - CHANNEL_LIMITS.overlapMs : at - CHANNEL_LIMITS.backfillDays * 86400000
          backfilled = true
          // A look (anything after setup) reads newest first and stops at since: one page when quiet.
          const back = await slack.backfill(channelId, { since, newest: Boolean(already) })
          searchedAt = new Date(at).toISOString()
          stats.searched++
          // What an earlier fold already read is not read twice: before the overlap by its ts, inside
          // it by the list of the newest folded messages.
          const seen = new Set([...messages.map((m) => m.ts), ...(state?.recentTs || [])])
          const floor = already ? already - CHANNEL_LIMITS.overlapMs / 1000 : 0
          messages = [...back.messages.filter((m) => !seen.has(m.ts) && Number(m.ts) > floor), ...messages]
          // A thread is read in full when the search saw 3 or more replies, or a decision in it.
          const marked = new Set(back.messages.filter((m) => DECISION.test(String(m.text || ''))).map((m) => m.threadTs || m.ts))
          // Queued whichever recipe searched (the digest only queues them: the next fold that may spend
          // the gated read reads them), so a setup the digest made first loses no busy thread.
          for (const t of back.threads || []) if ((t.replies >= 3 || marked.has(t.ts)) && !pending.includes(t.ts)) pending.push(t.ts)
          if (back.partial) partial = partial || 'threads_loading'
        }
        // Busy threads the search found: their replies, one gated read at a time.
        for (let i = 0; fold === true && i < CHANNEL_LIMITS.repliesPerRun && pending.length; i++) {
          const replies = await slack.replies(channelId, pending[0])
          if (!replies) break
          pending.shift()
          const seen = new Set(messages.map((m) => m.ts))
          messages.push(...replies.filter((m) => !seen.has(m.ts)))
        }
        if (fold === true && pending.length) partial = partial || 'threads_loading'
        foldedTs = maxTs(messages, state?.foldedTs)
        if (messages.length) {
          const rows = await ledger.all()
          const names = await slack.names([...new Set(messages.map((m) => m.user).filter(Boolean))])
          const folded = await foldChannel({ channel, messages, rows, ai: ctx.ai, names, account: slack.account, tz, config, now: ctx.now(), purpose })
          if (folded.upserts.length) await ledger.upsert(folded.upserts)
          if (folded.removed.length) await ledger.remove(folded.removed)
          stats.folded++
          stats.modelCalls += folded.stats.modelCalls
          stats.messages += folded.stats.messages
          stats.newConcepts += folded.stats.newConcepts
          if (folded.stats.partial === 'ai_refused') partial = partial || 'ai_refused'
        }
        if (fresh.length) await slack.markFolded(channelId, fresh.map((m) => m.ts))
        // The newest folded messages (inside the next poll's overlap), so that overlap reads none twice.
        const top = Number(foldedTs || 0) - CHANNEL_LIMITS.overlapMs / 1000
        const recentTs = [...new Set([...(state?.recentTs || []), ...messages.map((m) => m.ts)])].filter((ts) => Number(ts) > top).slice(-CHANNEL_LIMITS.recentTs)
        await slack.releaseFold(channelId, { foldedTs, lastFoldAt: new Date(ctx.now()).toISOString(), backfilled, pendingThreads: pending.slice(0, CHANNEL_LIMITS.pendingThreads), liveAt, searchedAt, recentTs })
      } catch (error) {
        await slack.releaseFold(channelId, null).catch(() => {})
        throw error
      }
    }
    out.push({ id: channelId, name: channel.name, rows: await ledger.all() })
  }
  return { channels: out, stats, partial }
}
