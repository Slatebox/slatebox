// The open picture search: public domain and CC0 pictures, found with no key at the sources in
// sources.mjs. It replaces Google's Custom Search, which Google ends on 2027-01-01 (choice.mjs). Runs without Meteor:
// `deps` carries every way out (scripts/picture-search.test.mjs).
//
//   What leaves this server   the search words, three at most (words.mjs mayGoOut), and nothing about who searched. The browser never asks a source for
//                             anything: the small pictures are fetched here and sent as data, and a picked picture is
//                             copied into this server's own file store.
//   Kind to the sources       a source's answer is kept for an hour, so "More pictures" and a second search for the same words
//                             ask nothing, and two people searching at once ask once. Every request counts against its
//                             source's share of a minute, on this process and, where `deps.share` is given, on all of them.
//                             Where a source has few to spare its answers are kept for all processes (deps.memory).
//                             Openverse says with each answer what is left of its limits: at a tenth it is left out, and
//                             the museums answer as on a server without it.
//                             A source that is down, too slow or says slow down is left alone for a minute, one that turns
//                             this server away for ten; the rest still answer. One broken file says nothing about its
//                             museum: it is left out and nothing rests.
//                             One that did not answer three times in a row is left out for five minutes, then tried by a
//                             search that does not wait for it, until it answers. (Each server finds that out for itself.)
//                             A search nobody needs any more (signal) ends its requests; that is no failure of a source.
//   Never a long wait         one time limit for the whole search, small pictures included: what has come by then is the
//                             answer, and what comes later is kept for the next one.
//   What comes first          photographs (Openverse), where this server has them; then the museums, taking turns.
//   What is shown             only records whose own words say what was searched for, and only what safety.mjs lets through.
import { ARTICLES, findArticles } from './articles.mjs'
import { MET_READ, MUSEUM_NOTICE, OPENVERSE_NOTICE, SOURCES } from './sources.mjs'
import { ANY_KIND, askedKinds, heldById, mayGoOutUnasked, mayShow, unsafeSearch } from './safety.mjs'
import { foldWords, inOrder, inPlural, mayGoOut, plainText, relevance, searchWords, shows, thingAsked } from './words.mjs'
import { turns as shortTurns } from '../common/turns.mjs'

export const PICTURE_SEARCH_LIMITS = Object.freeze({
  keepMs: 60 * 60 * 1000,
  searches: 100,
  thumbs: 400,
  restMs: 60 * 1000,
  refusedRestMs: 10 * 60 * 1000,
  // This many times in a row without an answer, and a source is left out this long; then a search tries it that does not wait.
  downAfter: 3,
  downMs: 5 * 60 * 1000,
  records: 2000,
  // Requests in a minute, whatever they are for. Per source for this process (the Art Institute allows 60 for one address,
  // The Met turned a test away at about 80), and for its host of pictures; `share` is the same for all processes together.
  perMinute: 30,
  picturesPerMinute: 120,
  share: Object.freeze({ aic: 50, cma: 60, met: 50, openverse: 50, wiki: 100 }),
  // The time limits: one request, one source, a whole search, and one picture picked.
  requestMs: 3500,
  sourceMs: 4500,
  searchMs: 8000,
  takeMs: 20000,
  // Where nobody chooses, one collection's good answer is enough: the others get this much longer.
  graceMs: 250,
  // Openverse is left out once no more than this part of one of its limits is left: for a minute, or an hour of a day's.
  reserve: 0.1,
  spentMs: 60 * 1000,
  spentDayMs: 60 * 60 * 1000,
  // A word a source has nothing for in the singular is remembered this long, so the next search asks once, in the plural or not at all.
  emptyMs: 24 * 60 * 60 * 1000,
  thumbsAtOnce: 3,
  thumbSide: 240,
  thumbBytes: 3 * 1024 * 1024,
  imageBytes: 8 * 1024 * 1024,
})

export class PicturesUnavailable extends Error {}
export class PictureRefused extends Error {
  constructor(code, message) {
    super(message)
    this.code = code
  }
}

export const UNAVAILABLE = 'The picture collections did not answer just now. Try again in a moment, or upload a picture.'
// Our own share of a minute was used, so a collection was not asked: it did not fail.
export const TOO_MANY = 'There were too many picture searches in the last minute. Try again in a minute, or upload a picture.'
export const NOT_ALL_ASKED = 'No pictures found, but not every collection could be asked: there were too many searches in the last minute. Try again in a minute, or upload a picture.'
// Some answered, with nothing; another did not answer.
export const NOT_ALL_ANSWERED = 'Nothing found in the collections that answered. Try a simpler English word or upload your own picture.'
export const FEW_WORDS = 'Search with one to three plain words, such as "lighthouse" or "red barn".'
export const NOT_OFFERED = 'Pictures for those words are not offered here. Try other words.'
export const NO_COPY = 'That picture is too large to copy, or could not be read. Pick another one.'
export const GONE = 'That picture is no longer offered by its collection. Pick another one.'

// How much of a search a picture's own words must say: both of two words, two of three. Less shows things nobody asked for
// ("team meeting" is not The Meeting of Abraham and Melchizedek); an empty answer that suggests a plainer word is better.
const MOST = 0.6
// The letters of all a collection writes about one picture. safety.mjs reads every one of them, so a picture with more is not
// offered: reading only the first part could miss what must never be shown, and reading all of it would hold the server.
export const MOST_WRITTEN = 20_000
const written = ({ title, by, alt, about, labels, words, titles, tags }) =>
  [title, by, alt, about, labels, words, titles, tags].flat().reduce((sum, text) => sum + (text?.length ?? 0), 0)
const offered = (record, opts) => written(record) <= MOST_WRITTEN && mayShow(record, opts)

// Openverse answers 406 to a request for its small pictures that takes images alone; what comes is checked either way.
const PICTURE = 'image/*,*/*;q=0.8'

// A small store that forgets: the oldest entry past `max`, any entry past `keepMs`.
function shortMemory(max, keepMs, now) {
  const kept = new Map()
  return {
    get(key) {
      const entry = kept.get(key)
      if (!entry) return undefined
      if (now() - entry.at > keepMs) { kept.delete(key); return undefined }
      kept.delete(key)
      kept.set(key, entry)
      return entry.value
    },
    set(key, value) {
      kept.set(key, { at: now(), value })
      while (kept.size > max) kept.delete(kept.keys().next().value)
    },
  }
}

// This server asked enough (ours), or is leaving a source alone that did not answer: it starts no rest.
class Busy extends Error {}
const askedEnough = (message) => Object.assign(new Busy(message), { ours: true })

// How long to leave Openverse out by what it says is left: X-RateLimit-Limit-<name>: 100/min, X-RateLimit-Available-<name>: 99.
function spentFor(said, limits) {
  let ms = 0
  for (const [header, rate] of Object.entries(said ?? {})) {
    const name = /^x-ratelimit-limit-(.+)$/.exec(header)?.[1]
    const [, most, unit] = /^(\d+)\/([a-z])/.exec(String(rate)) ?? []
    const left = name ? Number.parseInt(said[`x-ratelimit-available-${name}`], 10) : NaN
    if (most && Number.isFinite(left) && left <= Number(most) * limits.reserve) ms = Math.max(ms, unit === 'd' || unit === 'h' ? limits.spentDayMs : limits.spentMs)
  }
  return ms
}

const TURNED_AWAY = [403, 429]
// Whether an error says that a host is not answering: no connection, no answer in time, or a fault of its own. An empty, unreadable,
// too large or missing file is that file's trouble and no more.
const hostIsDown = (error) => (error?.status ? error.status >= 500 : Boolean(error?.code) || /took too long/i.test(error?.message ?? ''))

// The answer, or an error once `ms` have passed. The work goes on; its own end is for whoever keeps it.
function within(work, ms, message) {
  let timer
  const late = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(message)), ms) })
  return Promise.race([work, late]).finally(() => clearTimeout(timer))
}

/** The credit kept with a picture: who made it, whose collection it is from, its license, and the page it came from. */
export function creditOf(record) {
  return {
    id: record.id, title: record.title, ...(record.by && { by: record.by }), ...(record.date && { date: record.date }),
    source: record.source, page: record.page, license: record.license.name, licenseUrl: record.license.url,
  }
}

/**
 * deps:
 *   fetch(url, { key, hosts, bearer, maxBytes, timeoutMs, accept, signal }) → { bytes, contentType, rateLimits? }  (common/safe-fetch.mjs)
 *   shrink(bytes, side, { who, withinMs }) → a data: URL of the small picture
 *   clean(bytes, credit) → { bytes, width, height, type, ext }                            (common/photo-clean.mjs)
 *   share(key, count) → whether this source may be asked once more this minute, all processes counted (optional)
 *   used(key) → how often this source was asked in this minute, all processes counted (optional: without it no word is asked in the plural)
 *   memory: { get(key), set(key, records, ms) }   answers kept for some minutes, or for `ms`, for all processes (optional)
 *   articles() → whether Wikipedia's articles may be asked (articles.mjs; optional)
 *   openverse() → { clientId, clientSecret } | null      openverseToken({ clientId, clientSecret }, { signal }) → { token, expiresIn }
 *   now(), log(message)
 */
export function createPictureSearch(deps, given = PICTURE_SEARCH_LIMITS) {
  const limits = { ...PICTURE_SEARCH_LIMITS, ...given }
  const now = deps.now ?? Date.now
  const log = deps.log ?? (() => {})
  // what each source answered, and what it is being asked now
  const answers = shortMemory(limits.searches * Object.keys(SOURCES).length, limits.keepMs, now)
  const asking = new Map()
  const thumbs = shortMemory(limits.thumbs, limits.keepMs, now)
  // the order a search was shown in, so "More pictures" goes on from there though a museum answered since
  const orders = shortMemory(limits.searches, limits.keepMs, now)
  // the records shown in the last hour, so picking one asks its source for the picture only
  const seen = shortMemory(limits.records, limits.keepMs, now)
  const resting = new Map()
  // source → how many times in a row it did not answer, and those left out for it: { until, trying }
  const misses = new Map()
  const down = new Map()
  // host of pictures → the different small pictures it did not give in a row, over as many searches as that took
  const unanswered = new Map()
  const asked = new Map()
  // 'openverse', 'openverse pictures' → until when it is left out, as little of its limits is left
  const spent = new Map()
  let token = null

  const leftOut = (key) => (spent.get(key) ?? 0) > now()
  // One request, and what the source says with it is left of its limits. Too many requests is that too, whatever it says.
  async function heed(key, work) {
    const read = (answer, least = 0) => {
      const ms = key.startsWith('openverse') ? Math.max(least, spentFor(answer?.rateLimits, limits)) : 0
      if (ms) spent.set(key, Math.max(spent.get(key) ?? 0, now() + ms))
    }
    try {
      const answer = await work
      read(answer)
      return answer
    } catch (error) {
      read(error, error?.status === 429 ? limits.spentMs : 0)
      throw error
    }
  }

  async function openverseToken(signal) {
    const keys = deps.openverse?.()
    if (!keys) throw new Error('Openverse is not set up.')
    if (token && token.clientId === keys.clientId && token.until > now()) return token.value
    await count('openverse', limits.perMinute, limits.share.openverse)
    needed(signal)
    const answer = await deps.openverseToken(keys, { signal })
    token = { value: answer.token, clientId: keys.clientId, until: now() + Math.max(60, (Number(answer.expiresIn) || 600) - 60) * 1000 }
    return token.value
  }

  // Before a request is counted, and before it is made: does anybody still need it?
  function needed(signal) { if (signal?.aborted) throw new Busy('no longer needed') }

  // One request more to a source, or its pictures' host: counted before it is made, refused when the minute's share is used.
  async function count(key, most, shared) {
    const recent = (asked.get(key) ?? []).filter((at) => now() - at < 60_000)
    asked.set(key, recent)
    if (recent.length >= most) throw askedEnough('asked enough this minute')
    recent.push(now())
    if (shared && deps.share && !(await deps.share(key, shared))) throw askedEnough('asked enough this minute, all servers together')
  }

  // refused: only a source that turned this server away; one that was slow may still be asked for the one picture a person picked
  const rests = (key, { refused = false } = {}) => { const rest = resting.get(key); return Boolean(rest) && rest.until > now() && (!refused || rest.refused) }
  // Every way of not answering is a reason to leave a source alone, except our own limit and a thing that is not there.
  function restFor(key, error) {
    if (error instanceof Busy || [400, 404].includes(error?.status)) return
    // as long as it asks for, where it says so (an hour at most)
    const said = Math.min((Number(error?.retryAfter) || 0) * 1000, 60 * 60 * 1000)
    resting.set(key, { until: now() + Math.max(said, error?.status === 403 ? limits.refusedRestMs : limits.restMs), refused: TURNED_AWAY.includes(error?.status) })
  }

  // It did not answer. Several searches that failed together are one time, not several.
  function missed(key) {
    const times = (misses.get(key) ?? 0) + 1
    misses.set(key, times)
    if (times >= limits.downAfter) down.set(key, { until: now() + limits.downMs, trying: false })
  }
  function answered(key) {
    misses.delete(key)
    down.delete(key)
  }

  // went(): a request goes out
  const ctxOf = (source, signal, went) => ({
    openverseToken: () => openverseToken(signal),
    async json(url, hosts, { bearer } = {}) {
      needed(signal)
      await count(source.key, limits.perMinute, limits.share[source.key])
      needed(signal)
      went?.()
      const { bytes } = await heed(source.key, deps.fetch(url, { key: source.key, hosts, bearer, signal, maxBytes: 4 * 1024 * 1024, timeoutMs: limits.requestMs, accept: 'application/json' }))
      return JSON.parse(Buffer.from(bytes).toString('utf8'))
    },
  })

  const sources = ({ careful = false } = {}) => Object.values(SOURCES).filter((source) => (source.key !== 'openverse' || deps.openverse?.()) && (!careful || source.labeled))
  // those a search asks: not Openverse while little of its limits is left (a picture already found may still be picked)
  const searched = (opts) => sources(opts).filter(({ key }) => !leftOut(key) && !leftOut(`${key} pictures`))

  // work(ctx). signal: ended when nobody needs the answer, which says nothing about the source.
  async function ask(source, work, { signal, went } = {}) {
    if (rests(source.key)) throw new Busy('resting')
    try {
      const answer = await within(Promise.resolve().then(() => work(ctxOf(source, signal, went))), limits.sourceMs, 'took too long')
      if (signal?.aborted && answer?.partial) return answer
      answered(source.key)
      if (answer?.partial) restFor(source.key, answer.partial)
      return answer
    } catch (error) {
      if (signal?.aborted) throw error
      if ([400, 404].includes(error?.status)) answered(source.key)
      else if (!(error instanceof Busy) && !rests(source.key)) missed(source.key)
      restFor(source.key, error)
      if (error?.status === 401 && source.key === 'openverse') token = null
      log(`Picture search: ${source.key} ${error?.ours ? 'was not asked' : 'did not answer'} (${error?.status || plainText(error?.message, 120)})`)
      throw error
    }
  }

  // A source left out: once its time is up one search tries it, and nobody waits for that.
  function tryAgain(source, load) {
    const out = down.get(source.key)
    if (out.trying || out.until > now() || rests(source.key)) return
    out.trying = true
    load().catch(() => {}).finally(() => { out.trying = false })
  }

  // What a source that knows its things in the plural is asked with, once "dog" found nothing there: 'plural', 'none' (nothing in either),
  // or undefined, not known yet.
  const emptyWords = shortMemory(limits.records, limits.emptyMs, now)
  const emptyKey = (source, words) => `${source.key} empty|${words.join(' ')}`
  async function toldOf(source, words) {
    const key = emptyKey(source, words)
    const [told] = [emptyWords.get(key) ?? await Promise.resolve(deps.memory?.get(key)).catch(() => null) ?? []].flat()
    return told
  }
  function tell(source, words, told) {
    emptyWords.set(emptyKey(source, words), told)
    Promise.resolve(deps.memory?.set(emptyKey(source, words), [told], limits.emptyMs)).catch(() => {})
  }
  // No more than half of the source's minute is used, on this process and on all of them. Not known is no.
  async function halfLeft({ key }) {
    if ((asked.get(key) ?? []).filter((at) => now() - at < 60_000).length > limits.perMinute / 2) return false
    const used = await Promise.resolve(deps.used?.(key)).catch(() => undefined)
    return Number.isFinite(used) && used <= limits.share[key] / 2
  }
  // After an empty answer, once: the same words in the plural, one object fewer read, so both together are no more requests than a search
  // that finds something at once. Nobody waits for it but a search that has nothing else (gather).
  async function inThePlural(source, query, words, signal) {
    const plural = inPlural(query)
    if (!plural || unsafeSearch(plural) || !(await halfLeft(source))) return []
    const found = await ask(source, (ctx) => source.search(plural, ctx, { read: MET_READ - 1 }), { signal })
    if (!found.partial && !found.unclear) tell(source, words, found.length ? 'plural' : 'none')
    return found
  }

  // One source's records for the words: kept for an hour, asked once however many people wait for it. later: what the same words in the plural
  // bring, where they found nothing as they are.
  // signal: this one waits no longer. The request ends when nobody else does either. went(): a request went out for it, its own or one it
  // waits for with others; never called when the answer was here.
  // here: never asks, not even to try one that is left out.
  function recordsFrom(source, query, words, signal, went, here) {
    const key = `${source.key}|${words.join(' ')}`
    const had = answers.get(key)
    if (had) return Promise.resolve(had)
    if (here) return Promise.reject(new Busy('not here'))
    if (!asking.has(key)) {
      const stop = new AbortController()
      const memory = source.kept ? deps.memory : null
      const keep = (found) => {
        const records = found.filter(Boolean)
        // half an answer is asked for again next time
        if (found.partial) return Object.assign(records, { partial: found.partial })
        answers.set(key, records)
        if (memory) Promise.resolve(memory.set(key, records)).catch(() => {})
        return records
      }
      const one = { stop, waiting: 0, asked: false, told: new Set() }
      // (tryAgain has no signal: nobody waits for that request, and it is nobody's)
      const load = async (until) => {
        const went = until && (() => { one.asked = true; for (const tellThem of one.told) tellThem() })
        const told = source.plurals ? await toldOf(source, words) : undefined
        if (told === 'none') return keep([])
        const plural = told === 'plural' ? inPlural(query) : null
        const found = await ask(source, (ctx) => source.search(plural ?? query, ctx), { signal: until, went })
        const records = keep(found)
        if (source.plurals && !told && !found.length && !found.partial && !found.unclear) {
          records.later = inThePlural(source, query, words, until).then((more) => (more.length ? keep(more) : records))
          records.later.catch(() => {})
        }
        return records
      }
      const work = Promise.resolve(memory?.get(key)).catch(() => null).then(async (kept) => {
        if (Array.isArray(kept)) { answers.set(key, kept); return kept }
        if (down.has(source.key)) {
          tryAgain(source, load)
          throw new Busy('left out')
        }
        return load(stop.signal)
      }).finally(() => { if (asking.get(key)?.work === work) asking.delete(key) })
      // nobody may be waiting for it any more
      work.catch(() => {})
      asking.set(key, Object.assign(one, { work }))
    }
    const one = asking.get(key)
    one.waiting += 1
    if (went) one.told.add(went)
    if (one.asked) went?.()
    signal?.addEventListener('abort', () => {
      one.waiting -= 1
      if (one.waiting) return
      // whoever asks for the same words now starts anew
      if (asking.get(key) === one) asking.delete(key)
      one.stop.abort()
    }, { once: true })
    return one.work
  }

  // Whether every collection this search would ask has answered these words already: nothing goes out for it then. One that is left out
  // is not asked either way; when all of them are, that is no answer.
  async function allHere(query, careful) {
    const words = searchWords(query)
    const each = await Promise.all(searched({ careful }).map(async (source) => {
      const key = `${source.key}|${words.join(' ')}`
      if (!answers.get(key) && source.kept) {
        const kept = await Promise.resolve(deps.memory?.get(key)).catch(() => null)
        if (Array.isArray(kept)) answers.set(key, kept)
      }
      return answers.get(key) ? 'here' : down.has(source.key) || rests(source.key) ? 'out' : 'ask'
    }))
    return each.includes('here') && !each.includes('ask')
  }

  // Every record for the words, best first: photographs, then what surely shows it at the museums (words.mjs inOrder), and how many of
  // them make the first page; asked: whether a request went out for it.
  async function gather(query, { strict, careful, enough, limit, here, until, signal }) {
    const words = searchWords(query)
    const lanes = new Map()
    // the sources that gave a whole answer: one that failed, or was out of its minute's requests, has not said "nothing"
    let whole = 0
    // those our own share of the minute left out: they have not failed
    let notAsked = 0
    const list = searched({ careful })
    let wentOut = false
    const asked = careful ? undefined : askedKinds(query)
    // (other requests are answered between two pictures: an answer may hold fifty)
    const good = async (records) => {
      const pause = shortTurns()
      const kept = []
      for (const record of records) {
        if (offered(record, { careful, asked })) kept.push({ record, ...relevance(words, record), seen: !strict && shows(words, record).step < 4 })
        await pause()
      }
      return kept.filter(({ all, seen: isSeen }) => (strict ? all === 1 : all >= MOST || isSeen))
        .sort((a, b) => b.all - a.all || b.title - a.title)
    }
    const later = []
    let first
    const oneIsEnough = new Promise((resolve) => { first = resolve })
    const all = Promise.all(list.map((source) => recordsFrom(source, query, words, signal, () => { wentOut = true }, here).then(async (records) => {
      const lane = await good(records)
      lanes.set(source.key, lane)
      // it stands on this page only if it comes before the others are done, or if they have nothing
      if (records.later) later.push(records.later.then(async (more) => { lanes.set(source.key, await good(more)) }).catch(() => {}))
      if (!records.partial) whole += 1
      else if (records.partial.ours) notAsked += 1
      if (strict && lane.length >= enough) setTimeout(first, limits.graceMs)
    }, (error) => { if (error?.ours) notAsked += 1 })))
    await within(Promise.race([all, oneIsEnough]), Math.max(0, until - Date.now()), 'took too long').catch(() => {})
    if (later.length && ![...lanes.values()].some((lane) => lane.length)) await within(Promise.all(later), Math.max(0, until - Date.now()), 'took too long').catch(() => {})
    // what to say when nothing is found and not everybody answered: whose fault it is
    const failed = whole + notAsked < list.length
    const some = failed ? NOT_ALL_ANSWERED : NOT_ALL_ASKED
    const none = failed ? UNAVAILABLE : TOO_MANY
    const missing = whole === list.length ? null : lanes.size ? some : none
    if (!lanes.size) throw new PicturesUnavailable(missing ?? UNAVAILABLE)
    const lane = (key) => (lanes.get(key) ?? []).map(({ record }) => record)
    const photographs = inOrder(words, [lane('openverse')], limit)
    const museums = inOrder(words, list.filter(({ key }) => key !== 'openverse').map(({ key }) => lane(key)), limit)
    const records = [...photographs.records, ...museums.records]
    for (const record of records) seen.set(record.id, record)
    // where nobody looks first, and beside photographs, a page is a page
    return { records, first: strict || careful || photographs.records.length ? limit : museums.first, missing, asked: wentOut }
  }

  // picked: a person pressed this one, so a host that was slow a moment ago is tried again
  async function picture(record, { url, hosts, bearer, picked = false, signal, ...options }) {
    const key = `${record.id.split(':')[0]} pictures`
    if (rests(key, { refused: picked })) throw new Busy('resting')
    needed(signal)
    await count(key, limits.picturesPerMinute)
    return heed(key, deps.fetch(url, { key: record.id.split(':')[0], hosts, signal, ...(bearer && { bearer: await openverseToken(signal) }), accept: PICTURE, ...options }))
  }

  async function thumbOf(record, { who, until, signal }) {
    const had = thumbs.get(record.id)
    if (had) return had
    const { bytes } = await picture(record, { url: record.thumb, hosts: record.fallbackHosts ?? record.hosts, bearer: record.bearer, maxBytes: limits.thumbBytes, timeoutMs: limits.requestMs, signal })
    needed(signal)
    const small = await deps.shrink(bytes, limits.thumbSide, { who, withinMs: Math.max(1, until - Date.now()) })
    thumbs.set(record.id, small)
    return small
  }

  // The page's small pictures: a few at a time from each host, the hosts side by side. One that fails, or has not come in
  // time, is left out. A host that turns us away, or that answers none of several, is left alone for a minute. One picture alone
  // never says that much, on a page of one either: it is counted with those of the searches before, until one comes.
  async function withThumbs(records, { until, who, signal }) {
    const hosts = new Map()
    for (const record of records) {
      const host = record.id.split(':')[0]
      hosts.set(host, [...(hosts.get(host) ?? []), record])
    }
    const small = new Map()
    await within(Promise.all([...hosts].map(async ([host, own]) => {
      const queue = [...own]
      const workers = Math.min(limits.thumbsAtOnce, own.length)
      let came = 0
      const failed = new Map([...(unanswered.get(host) ?? [])].filter(([, at]) => now() - at < limits.restMs))
      unanswered.set(host, failed)
      const work = async () => {
        for (let record = queue.shift(); record && Date.now() < until; record = queue.shift()) {
          try {
            small.set(record.id, await thumbOf(record, { who, until, signal }))
            came += 1
            failed.clear()
            // it answers after all
            if (!rests(`${host} pictures`, { refused: true })) resting.delete(`${host} pictures`)
          } catch (error) {
            // nobody looks at them any more: that says nothing about the host
            if (signal?.aborted) return
            log(`Picture search: no small picture for ${record.id} (${error?.status || plainText(error?.message, 60) || 'failed'})`)
            if (error instanceof Busy) return
            if (TURNED_AWAY.includes(error?.status)) { restFor(`${host} pictures`, error); return }
            if (hostIsDown(error)) {
              if (!came) failed.set(record.id, now())
              if (!came && failed.size >= Math.max(2, workers)) restFor(`${host} pictures`, error)
              // the others go on: they may well come
              return
            }
          }
        }
      }
      await Promise.all(Array.from({ length: workers }, work))
    })), Math.max(0, until - Date.now()), 'took too long').catch(() => {})
    return records.filter((record) => small.has(record.id)).map((record) => ({ ...record, small: small.get(record.id) }))
  }

  return {
    /**
     * → { records, more, notice?, asked? }: records as sources.mjs gives them, with `small` (a data: URL) when thumbnails are asked for.
     * notice: words to show with them, what Openverse asks for or that they are a museum's.
     * asked: false where no collection was asked: the answers were here (small pictures are no search).
     * here: only if no collection has to be asked for it, else null.
     * strict: only pictures whose words say all of the search (for a picture nobody looks at first).
     * careful: only pictures their collection's labels vouch for (safety.mjs): nobody looks first.
     * signal: ends the search's requests when its answer is needed no more (another's request for the same words goes on).
     * withinMs: the most this search may take. who: the person it is for (people take turns: common/picture-turns.mjs).
     */
    async search({ query: said, page = 0, limit = 9, strict = false, careful = false, thumbnails = true, withinMs = limits.searchMs, here = false, who, signal }) {
      if (unsafeSearch(said)) throw new PictureRefused('invalid', NOT_OFFERED)
      const query = thingAsked(said)
      // the one place a search leaves from, with articles() below: few words, and no names
      if (careful && !mayGoOutUnasked(query)) return { records: [], more: false }
      if (!mayGoOut(query, { typed: true })) throw new PictureRefused('invalid', FEW_WORDS)
      if (signal?.aborted) throw new PicturesUnavailable(UNAVAILABLE)
      if (here && !(await allHere(query, careful))) return null
      const until = Date.now() + Math.min(withinMs, limits.searchMs)
      const { records: found, first: own, missing, asked } = await gather(query, { strict, careful, enough: page * limit + 1, limit, here, until: thumbnails ? Math.min(until, Date.now() + limits.sourceMs) : until, signal })
      if (signal?.aborted) throw new PicturesUnavailable(UNAVAILABLE)
      const orderKey = `${searchWords(query).join(' ')}|${strict}|${careful}|${limit}`
      const before = page ? orders.get(orderKey) : null
      const ids = new Set(before?.records.map(({ id }) => id))
      const { records: all, first } = before ? { records: [...before.records, ...found.filter(({ id }) => !ids.has(id))], first: before.first } : { records: found, first: own }
      orders.set(orderKey, { records: all, first })
      // the first page may be shorter: a few that surely show it, and the others behind "More pictures"
      const from = page ? first + (page - 1) * limit : 0
      const to = page ? from + limit : first
      const shown = all.slice(from, to)
      let shownFrom = all
      let records = thumbnails ? await withThumbs(shown, { until, who, signal }) : shown
      const hostOf = (record) => record.id.split(':')[0]
      if (shown.length && !records.length) {
        // a page of one host's pictures, and it gave none: the others' in their place
        const silent = new Set(shown.map(hostOf))
        shownFrom = all.filter((record) => !silent.has(hostOf(record)))
        records = shownFrom.length ? await withThumbs(shownFrom.slice(0, limit), { until, who, signal }) : []
        if (!records.length) throw new PicturesUnavailable(UNAVAILABLE)
      }
      // nothing found while a collection had not answered, or was not asked, is not "nothing"
      if (!all.length && missing) throw new PicturesUnavailable(missing)
      const photographs = shownFrom.some((record) => hostOf(record) === 'openverse')
      return { records, more: all.length > to, ...(all.length && { notice: photographs ? OPENVERSE_NOTICE : MUSEUM_NOTICE }), ...(!asked && { asked: false }) }
    },

    /**
     * The picture of each thing as its own article on Wikipedia shows it (articles.mjs), all words asked for at once: a Map of the
     * words to a record, or to null for none that is sure. Never throws: a source that is off, resting or down has none.
     */
    async articles(queries, { withinMs = limits.sourceMs, signal } = {}) {
      const found = new Map(queries.map((query) => [query, null]))
      if (!deps.articles?.()) return found
      const keyOf = (query) => `wiki|${foldWords(query)}`
      const left = []
      await Promise.all([...found.keys()].filter((query) => mayGoOutUnasked(query) && !unsafeSearch(query)).map(async (query) => {
        const had = answers.get(keyOf(query)) ?? await Promise.resolve(deps.memory?.get(keyOf(query))).catch(() => null)
        if (Array.isArray(had)) { answers.set(keyOf(query), had); found.set(query, had[0] ?? null) } else left.push(query)
      }))
      if (left.length) {
        try {
          const got = await within(ask(ARTICLES, (ctx) => findArticles(left, ctx), { signal }), withinMs, 'took too long')
          for (const query of left) {
            const records = [got.get(query)].filter((record) => record && !heldById(record.id))
            answers.set(keyOf(query), records)
            Promise.resolve(deps.memory?.set(keyOf(query), records)).catch(() => {})
            found.set(query, records[0] ?? null)
          }
        } catch { /* said in the log by ask */ }
      }
      for (const record of found.values()) if (record) seen.set(record.id, record)
      return found
    },

    /**
     * The picture an id names, its license as its source gave it in the last hour (else read there again), cleaned:
     * { bytes, width, height, type, ext, credit }. The credit is also written into the file itself. careful: as in search.
     */
    async take(id, { careful = false, withinMs = limits.takeMs, who } = {}) {
      const until = Date.now() + Math.min(withinMs, limits.takeMs)
      const [, key, own] = /^([a-z]{2,12}):(.{1,64})$/.exec(String(id ?? '')) ?? []
      const source = [...sources({ careful }), ARTICLES].find((s) => s.key === key)
      if (!source?.valid(own) || heldById(String(id))) throw new PictureRefused('invalid', GONE)
      let record = seen.get(String(id))
      if (!record) try {
        if (down.get(source.key)?.until > now()) throw new Busy('left out')
        record = await ask(source, (ctx) => source.get(own, ctx))
      } catch (error) {
        if (error?.status === 404) throw new PictureRefused('invalid', GONE)
        throw new PicturesUnavailable(error?.ours ? TOO_MANY : UNAVAILABLE)
      }
      // a person picks from what their search showed: sculpture was asked for there, or it was not on the page
      // (an article's picture was judged with its article, and only what this server found itself is known here)
      if (!record || (source !== ARTICLES && !offered(record, { careful, asked: ANY_KIND }))) throw new PictureRefused('invalid', GONE)
      const credit = creditOf(record)
      let unusable = false
      for (const { url, hosts, bearer } of [{ url: record.image, hosts: record.hosts }, { url: record.fallback, hosts: record.fallbackHosts ?? record.hosts, bearer: record.bearer }].filter(({ url: at }) => at)) {
        const timeoutMs = until - Date.now()
        if (timeoutMs <= 0) break
        try {
          const { bytes } = await picture(record, { url, hosts, bearer, picked: true, maxBytes: limits.imageBytes, timeoutMs: Math.min(timeoutMs, 15000) })
          return { ...(await deps.clean(bytes, credit, { who })), credit }
        } catch (error) {
          // asking again will not make it smaller
          unusable = unusable || [404, 410, 413, 415].includes(error?.status) || /too large|allowed file type/i.test(error?.message ?? '')
          log(`Picture search: ${id} could not be copied (${error?.status || plainText(error?.message, 120)})`)
        }
      }
      if (unusable) throw new PictureRefused('invalid', NO_COPY)
      throw new PicturesUnavailable(UNAVAILABLE)
    },
  }
}
