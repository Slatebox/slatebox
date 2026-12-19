// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Maps of public GitHub repositories (/map): the operator's switch and the repositories whose owners asked to be left
// out. Pure.
//   SLATEBOX_REPO_MAP=1 or 0 (or true/false, on/off) in the environment, else settings.repoMap.on.
//   Off everywhere until one of them turns it on: a map reads github.com from this server for anyone who asks, so
//   whoever runs the server decides. Only the value true of the setting does.
//   settings.repoMap.blocked (or SLATEBOX_REPO_MAP_BLOCKED, separated by commas): "owner/name", or "owner" for all of
//   an owner's. A blocked repository has no map, badge, picture or embed, and a kept map of it is deleted.
import { parseRepo, repoKey, repoOf } from './address.mjs'

//   settings.repoMap.limits: how many new maps, for one address and for everyone together. GitHub counts by address and
//   turned about half of new connections away after some hundred maps in half an hour (2026-12-18), so the rate for
//   everyone is well below that, whatever the number of servers.
export const MAP_QUOTAS = Object.freeze({ perAddressHour: 10, perAddressDay: 30, perHour: 60, perDay: 1000 })

export function repoMapOn(env, settings) {
  const word = String(env?.SLATEBOX_REPO_MAP ?? '').trim().toLowerCase()
  if (['1', 'true', 'on'].includes(word)) return true
  if (['0', 'false', 'off'].includes(word)) return false
  return settings?.repoMap?.on === true
}

/** The blocked list, as keys: 'owner/name' and 'owner'. A line that names neither is ignored. */
export function blockedRepos(env, settings) {
  const listed = [...(Array.isArray(settings?.repoMap?.blocked) ? settings.repoMap.blocked : []), ...String(env?.SLATEBOX_REPO_MAP_BLOCKED ?? '').split(',')]
  const out = new Set()
  for (const entry of listed) {
    const word = String(entry ?? '').trim()
    if (!word) continue
    const repo = parseRepo(word)
    if (repo) out.add(repoKey(repo.repo))
    else if (repoOf(word, 'x')) out.add(word.toLowerCase())
  }
  return out
}
/** One entry as the row that keeps it in the database, for what is taken out while the server runs; null for none. */
export function blockKeyOf(entry) {
  const [word] = blockedRepos({}, { repoMap: { blocked: [entry] } })
  return word ? `block:${word}` : null
}
export const blockKeysOf = (at) => [`block:${repoKey(at.repo)}`, `block:${at.owner.toLowerCase()}`]
export const isBlocked = (blocked, at) => blocked.has(repoKey(at.repo)) || blocked.has(at.owner.toLowerCase())

/** The limits an operator may set (settings.repoMap.limits), each a whole number from 1; the rest stay as they are. */
export function quotasOf(settings) {
  const own = settings?.repoMap?.limits || {}
  return Object.fromEntries(Object.entries(MAP_QUOTAS).map(([k, v]) => [k, Number.isSafeInteger(own[k]) && own[k] > 0 ? own[k] : v]))
}
