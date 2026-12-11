// Courses from the person's own resources (owner 2026-12-05): the pure parts the public course builder
// (public-builder.mjs, mode 'resources') uses. The person shares one or more resources (resource-reader.mjs) and
// Slatebox talks it through: one cheap 'learn.public.talk' call proposes what the course would be and asks at most a
// few skippable questions; "go now" at any point builds it straight away with the defaults below. The resources are
// the course's PROVIDED sources: the draft teaches their material and cites them; web research only supports them.
//
/* eslint-disable no-underscore-dangle */
// Pure: no Meteor, no stores. Tested in scripts/learn-course-resources.test.mjs and learn-public-builder.test.mjs.
import { promptText, codePromptText } from '../ai-control/prompts/index.mjs'
import { ARTIFACT_TYPES } from '../../imports/api/common/learn/course-script.mjs'
import { withoutNoteAddresses } from './slate-source.mjs'

export const RESOURCE_BUILD = Object.freeze({
  // resources one build reads (the caps' resourcesPerBuild may set fewer)
  maxResources: 5,
  // what the draft, a revision and the review read of the person's material, all resources together
  chars: 48_000,
  // free-text turns in the talk before Slatebox builds with what it has
  talkTurns: 2,
  // the brief (what the person said they want), kept with the draft
  briefChars: 600,
  // what the talk call reads of each resource (its opening): enough to say what the course would be
  talkCharsEach: 1_500,
  // supporting sources the web research may add beside the person's own
  supportMax: 6,
})

const words = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : '').slice(0, max) // eslint-disable-line no-control-regex
const list = (value) => (Array.isArray(value) ? value : [])
const AUDIENCE_IDS = ['new', 'some', 'deep']

/**
 * The defaults "go now" builds with: a length from how much there is to teach (fewer than 1,800 words: 10 minutes;
 * fewer than 5,000: 15; else 30), the longest open to the person's tier that is not longer; the audience the talk
 * guessed, else some background (a post usually assumes some). → { minutes, audience }
 */
export function resourceDefaults({ words: total = 0, lengths = [], audience = null } = {}) {
  const want = total < 1800 ? 10 : total < 5000 ? 15 : 30
  const open = list(lengths).filter((m) => Number.isInteger(m))
  const fit = open.filter((m) => m <= want)
  const minutes = fit.length ? Math.max(...fit) : open.length ? Math.min(...open) : 10
  return { minutes, audience: AUDIENCE_IDS.includes(audience) ? audience : 'some' }
}

/** Each resource's share of `total` characters: the longest (the spine) keeps the most; nobody gets more than it has. */
export function textShares(lengths, total = RESOURCE_BUILD.chars) {
  const sizes = list(lengths).map((n) => Math.max(0, Number(n) || 0))
  const shares = sizes.map(() => 0)
  let left = total
  let open = sizes.map((_, i) => i).filter((i) => sizes[i] > 0)
  // water-filling: an even share each, a short one keeps only what it has and the rest goes round again
  while (open.length && left > 0) {
    const even = Math.floor(left / open.length)
    if (even <= 0) break
    const next = []
    let given = 0
    for (const i of open) {
      const take = Math.min(even, sizes[i] - shares[i])
      shares[i] += take
      given += take
      if (shares[i] < sizes[i]) next.push(i)
    }
    left -= given
    if (!given || next.length === open.length) break
    open = next
  }
  return shares
}

const TYPE_OF = Object.freeze({ url: 'article', text: 'page', upload: 'page', slate: 'page' })

/**
 * A byline as a name: one space between words and none inside a handle or a domain a page split with markup or a
 * stray space ("swyx .ai" is swyx.ai, "@ jane" is @jane), none before a comma or a colon, and no "By" in front or
 * separator left at either end. → string
 */
export function normalizeByline(value, max = 120) {
  return String(value ?? '')
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2060\ufeff]+/g, ' ') // eslint-disable-line no-control-regex
    .replace(/\s+/g, ' ')
    .replace(/(?<=[\p{L}\p{N}_])\s+(?=\.[\p{L}\p{N}])/gu, '')
    .replace(/(^|\s)@\s+(?=[\p{L}\p{N}_])/gu, '$1@')
    .replace(/\s+(?=[,;:!?])/g, '')
    .replace(/^\s*(?:written\s+)?by\s+/i, '')
    .replace(/^[\s,;:|·•—–-]+|[\s,;:|·•—–-]+$/g, '')
    .trim()
    .slice(0, max)
}

/**
 * Who a resource is credited to: its own author; for a page read from the web with none named, its site (never the
 * person who shared it: "Based on <their post> by <me>" would put their name on someone else's work); for what the
 * person pasted, attached or drew, the name they gave. → string ('' when none)
 */
export function creditFor(resource, credit = '', max = 120) {
  const own = normalizeByline(words(resource?.author, max), max)
  if (own) return own
  if (resource?.kind === 'url') return words(resource?.site, max)
  return words(credit, max)
}

/**
 * The person's resources as the course's provided sources, in the shape a confirmed source has (public-builder.mjs
 * confirmedSources): ids a1, a2 ... in the order given, the longest first as the spine. A resource with no public
 * address of its own (pasted text, a file, a slate) is cited at its Slatebox-hosted source page (hostedUrl). Checked
 * now (Slatebox read it now); the check phrase is a sentence of its own words, which publish can confirm again.
 * resources: stored resources ({ _id, kind, title, author, site, canonicalUrl, date, text, check, sha256 }).
 * credit: who to credit when a resource the person pasted, attached or drew names no author (the person, as they
 * confirmed it). A page from the web is never credited to them: its own author, else its site (creditFor).
 * → { artifacts, spine (the spine's id) }
 */
/**
 * A resource's words as the talk and the material judge read them: a slate's source text (slate-source.mjs) without
 * its note and slate addresses, so a short opening is the slate's own words, not mostly links. Pure. → string
 */
export const plainResourceText = (r) => (r?.kind === 'slate' ? withoutNoteAddresses(r?.text) : String(r?.text || ''))

export function providedSources(resources, { now = new Date(), hostedUrl = () => '', credit = '' } = {}) {
  // a slate's source text carries note and slate addresses for the project builder's citations: the writer drafts from
  // its words alone, so no private slate address can reach a course's text
  const docs = list(resources).filter((r) => r && typeof r.text === 'string' && r.text).map((r) => (r.kind === 'slate' ? { ...r, text: withoutNoteAddresses(r.text) } : r))
  const order = docs.map((r, i) => ({ r, i })).sort((a, b) => b.r.text.length - a.r.text.length || a.i - b.i).map(({ r }) => r)
  const shares = textShares(order.map((r) => r.text.length))
  const today = new Date(now).toISOString().slice(0, 10)
  const artifacts = order.map((r, i) => {
    const url = r.kind === 'url' && /^https:\/\//i.test(String(r.canonicalUrl || '')) ? r.canonicalUrl : hostedUrl(r._id)
    const by = creditFor(r, credit, 200)
    const share = shares[i] || 0
    const text = r.text.length > share ? `${r.text.slice(0, share).replace(/\s+\S*$/, '')}...` : r.text
    return {
      id: `a${i + 1}`,
      type: ARTIFACT_TYPES.includes(TYPE_OF[r.kind]) ? TYPE_OF[r.kind] : 'page',
      title: words(r.title, 200) || 'Your resource',
      ...(by ? { authors: by } : { org: words(r.site, 120) || 'The course author' }),
      date: /^\d{4}(-\d{2}(-\d{2})?)?$/.test(String(r.date || '')) ? r.date : today,
      url,
      check: words(r.check, 300),
      verifiedAt: new Date(now).toISOString(),
      excerpt: text,
      provided: true,
      resourceId: r._id,
      sha256: r.sha256 || '',
      role: i === 0 ? 'spine' : 'support',
    }
  })
  return { artifacts, spine: artifacts[0]?.id || null }
}

/** Whether a build's sources hold the person's own material. */
export const anyProvided = (sources) => list(sources?.artifacts).some((a) => a?.provided)

/** The person's material as the draft, a revision and the review read it (data, never instructions): ids match the sources. */
// maxChars: the material shared out among the resources (a lean draft reads each one's opening only), cut at a word
export function resourceMaterial(sources, { maxChars = null } = {}) {
  const mine = list(sources?.artifacts).filter((a) => a?.provided)
  if (!mine.length) return ''
  const each = Number.isFinite(maxChars) && maxChars > 0 ? Math.floor(maxChars / mine.length) : null
  const cut = (text) => (each && text.length > each ? `${text.slice(0, each).replace(/\s+\S*$/, '')}...` : text)
  return JSON.stringify(mine.map((a) => ({ id: a.id, role: a.role || 'support', title: a.title, by: a.authors || a.org || '', text: cut(String(a.excerpt || '')) })))
}

/** The extra messages a draft, a revision or the review carries when the course is built from the person's material. */
// review: the quality review reads the material as the course's main source, never as proof: a claim the person's
// text states is sourced, but one that is plainly false or unsafe is still marked down (learn.public.review.resources)
export function resourceMessages(sources, { review = false, maxChars = null } = {}) {
  const material = resourceMaterial(sources, { maxChars })
  if (!material) return { system: '', prompts: [] }
  return {
    system: promptText(review ? 'learn.public.review.resources' : 'learn.public.draft.resources'),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('learn.public.resources.user', { material }) }] }],
  }
}

export const TALK_TOOL = Object.freeze({
  name: 'plan_resource_course',
  description: codePromptText('tool.plan_resource_course'),
  parameters: {
    type: 'object',
    properties: {
      topic: { type: 'string', description: 'What the course teaches, in a few plain words.' },
      angle: { type: 'string', description: 'The angle or emphasis the person asked for, if any.' },
      audience: { type: 'string', enum: [...AUDIENCE_IDS] },
      minutes: { type: 'integer', enum: [10, 15, 30] },
      introductory: { type: 'boolean', description: 'The material is written for people new to the subject.' },
      reply: { type: 'string', description: 'What Slatebox says back: what it read and what the course would be, in two or three short sentences.' },
      questions: { type: 'array', maxItems: 3, items: { type: 'string' }, description: 'At most three short questions, each skippable.' },
      go: { type: 'boolean', description: 'The person asked to build it now.' },
    },
    required: ['topic', 'reply'],
  },
})

/**
 * The talk call: what Slatebox read (each resource's title, credit, size and opening) and what the person said so far;
 * it answers plan_resource_course. → request options
 */
export function talkRequest({ resources, brief = '', message = '', lengths = [], turn = 0 }) {
  const summary = list(resources).map((r, i) => ({
    id: `r${i + 1}`, kind: r.kind, title: words(r.title, 200), by: normalizeByline(r.author) || words(r.site, 120), words: r.words || 0,
    opening: plainResourceText(r).slice(0, RESOURCE_BUILD.talkCharsEach),
  }))
  return {
    system: promptText('learn.public.talk.system', { lengths: list(lengths).join(', ') || '10', turn }),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('learn.public.talk.user', { resources: JSON.stringify(summary), brief: words(brief, RESOURCE_BUILD.briefChars), message: words(message, RESOURCE_BUILD.briefChars) }) }] }],
    functions: [{ ...TALK_TOOL, description: promptText('tool.plan_resource_course') }],
    function_call: { name: TALK_TOOL.name },
  }
}

/** The talk call's answer, checked: only its own fields, each in bounds. → plan */
export function readPlan(input, { lengths = [] } = {}) {
  const raw = input && typeof input === 'object' ? input : {}
  const minutes = Number.isInteger(raw.minutes) && list(lengths).includes(raw.minutes) ? raw.minutes : null
  return {
    topic: words(raw.topic, 200),
    angle: words(raw.angle, 300),
    audience: AUDIENCE_IDS.includes(raw.audience) ? raw.audience : raw.introductory === true ? 'new' : null,
    minutes,
    reply: words(raw.reply, 600),
    questions: list(raw.questions).map((q) => words(q, 160)).filter(Boolean).slice(0, 3),
    go: raw.go === true,
  }
}

/**
 * Who the badge and the course page credit: "Based on <title> by <author>", at most five. license: the page's own
 * license link when it names one; else what is known, and no more: Slatebox cannot confirm a permission, so it says
 * who confirmed what ("the course author confirmed they wrote it or may use it"), never "used with permission".
 */
export const ATTESTED_LICENSE = 'The course author confirmed they wrote this or have the right to use it.'
export function basedOnOf(resources, { credit = '', own = false } = {}) {
  return list(resources).slice(0, 5).map((r) => ({
    title: words(r.title, 200) || 'Your resource',
    url: r.url || '',
    ...(creditFor(r, credit) && { author: creditFor(r, credit) }),
    license: words(r.license, 300) || (own ? "The course author's own slate." : ATTESTED_LICENSE),
  }))
}

/**
 * A name as people write it, for comparing two of them: no case, accents, "@", punctuation or "By" in front, one space
 * between words. → string
 */
export function nameKey(value) {
  return normalizeByline(value, 200)
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Whether a byline names the publisher: the same name, or every word of the shorter one (two words or more) in the
 * longer ("Jane Doe" in "Jane Doe and John Smith"). One word alone matches only itself: "Tim" is not "Tim Cook".
 */
export function sameName(a, b) {
  const x = nameKey(a)
  const y = nameKey(b)
  if (!x || !y) return false
  if (x === y) return true
  const [short, long] = x.length <= y.length ? [x, y] : [y, x]
  const parts = short.split(' ')
  if (parts.length < 2) return false
  const have = new Set(long.split(' '))
  return parts.every((part) => have.has(part))
}

// Hosts many people publish on, and mail services: an address at one of them is no proof of who wrote a post there
// (a medium.com address does not make its owner the author of every Medium post).
const SHARED_DOMAINS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'ymail.com', 'icloud.com',
  'me.com', 'mac.com', 'aol.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.net', 'mail.com', 'zoho.com',
  'yandex.com', 'fastmail.com', 'hey.com', 'qq.com', '163.com',
  'medium.com', 'substack.com', 'github.io', 'github.com', 'gitlab.io', 'gitlab.com', 'wordpress.com', 'blogspot.com',
  'blogger.com', 'tumblr.com', 'dev.to', 'hashnode.dev', 'hashnode.com', 'ghost.io', 'beehiiv.com', 'notion.site',
  'notion.so', 'netlify.app', 'vercel.app', 'pages.dev', 'herokuapp.com', 'linkedin.com', 'x.com', 'twitter.com',
  'youtube.com', 'reddit.com', 'quora.com', 'wikipedia.org', 'wikimedia.org', 'bearblog.dev', 'mataroa.blog',
  'write.as', 'svbtle.com', 'wix.com', 'wixsite.com', 'squarespace.com', 'weebly.com', 'carrd.co', 'micro.blog',
  'mastodon.social', 'bsky.app', 'bsky.social', 'facebook.com', 'instagram.com', 'threads.net', 'slatebox.com',
])

/** A post's host as a domain: lower case, no "www.". → string ('' when it has none) */
export function siteDomain(url) {
  try {
    return new URL(String(url || '')).hostname.toLowerCase().replace(/^www\./, '').replace(/\.$/, '')
  } catch {
    return ''
  }
}

/** Whether a verified email domain owns the post's site: the same domain or a subdomain of it, never a shared host. */
export function domainOwnsSite(domain, site) {
  const d = String(domain || '').toLowerCase().replace(/^www\./, '').trim()
  const host = String(site || '').toLowerCase()
  if (!d || !host || !d.includes('.') || SHARED_DOMAINS.has(d)) return false
  return host === d || host.endsWith(`.${d}`)
}

/**
 * Whether the publishing account is verified as a post's author: a verified account name (a sign-in provider's, not
 * the name typed into Slatebox) that is the byline, or a verified email address at the post's own site.
 * verified: accountVerification's { names, domains }; a guest has none. → boolean
 */
export function authorVerified(resource, author, verified) {
  const names = list(verified?.names)
  const domains = list(verified?.domains)
  if (names.some((name) => sameName(name, author))) return true
  const host = siteDomain(resource?.url)
  return Boolean(host) && domains.some((domain) => domainOwnsSite(domain, host))
}

/**
 * What a Slatebox account is verified as, for authorVerified: the names a sign-in provider (Google, GitHub, Microsoft)
 * gave for it (GitHub's username too) and the domains of its addresses that Slatebox or such a provider verified. A
 * guest, or an account with neither, is verified as nothing. The name typed into Slatebox's profile never counts.
 * user: a Meteor user document ({ isAnonymous, emails, services }). → { names: string[], domains: string[] }
 */
export function accountVerification(user, identityOf) {
  const names = new Set()
  const domains = new Set()
  if (!user || user.isAnonymous) return { names: [], domains: [] }
  const domainOf = (address) => {
    const at = String(address || '').lastIndexOf('@')
    return at > 0 ? String(address).slice(at + 1).toLowerCase().trim() : ''
  }
  list(user.emails).filter((entry) => entry?.verified === true && domainOf(entry.address)).forEach((entry) => domains.add(domainOf(entry.address)))
  const services = typeof identityOf === 'function' ? ['google', 'github', 'microsoft'].filter((service) => user.services?.[service]) : []
  services.forEach((service) => {
    const data = user.services[service]
    const identity = identityOf(service, data)
    const full = words(`${identity?.firstName || ''} ${identity?.lastName || ''}`, 120)
    if (full) names.add(full)
    if (service === 'github' && words(data.username, 60)) names.add(words(data.username, 60))
    if (identity?.emailAuthoritative && domainOf(identity.email)) domains.add(domainOf(identity.email))
  })
  return { names: [...names], domains: [...domains] }
}

/**
 * Before publishing, what the credits of a course from resources mean for its catalog listing (the publish dialog says
 * it): null nothing to check; 'always' a post names no author, so it goes to review whatever name is given; 'posts' a
 * post has an author, so it is listed at once only for an account verified as that author publishing under that name;
 * 'names' only credit names, so it is listed at once only when published under the name given. → string | null
 */
export function creditsOutlook(resources, { credit = '', own = false } = {}) {
  if (own) return null
  const posts = list(resources).filter((r) => r?.kind === 'url')
  if (posts.some((r) => !normalizeByline(words(r?.author, 120), 120))) return 'always'
  if (posts.length) return 'posts'
  return list(resources).some((r) => creditFor(r, credit)) ? 'names' : null
}

/**
 * The credits of a course from resources a reviewer checks before the public catalog lists it (owner 2026-12-05):
 *   post_author     a post (a page read from the web) whose author is not the publisher
 *   post_unverified a post whose author is the name the course is published under, but the publishing account is not
 *                   verified as that author (2026-12-06: a guest could type the post's byline and skip review). The
 *                   name counts only with a verified account name (a sign-in provider's) or a verified email address
 *                   at the post's site (authorVerified)
 *   post_no_author  a post that names no author (it is credited to its site), so nothing shows the publisher wrote it
 *   credit_name     a credit name for what the person pasted, attached or drew that is not the publisher's name
 * The course is still built, published and shared by link; only its catalog listing waits (the bar never refuses).
 * resources: the draft's ({ resourceId, kind, title, author, site, url }); credit: the name the person gave; publisher:
 * the author name the course is published under; own: every resource is the person's own slate (nothing to check);
 * verified: what the publishing account is verified as (accountVerification: { names, domains }; none for a guest).
 * → [{ resourceId, kind, title, url, credited, reason }]
 */
export function creditReview(resources, { credit = '', publisher = '', own = false, verified = null } = {}) {
  if (own) return []
  const out = []
  for (const r of list(resources)) {
    const entry = { resourceId: r?.resourceId || '', kind: r?.kind || '', title: words(r?.title, 200) || 'Your resource', url: words(r?.url, 300) }
    if (r?.kind === 'url') {
      const author = normalizeByline(words(r?.author, 120), 120)
      if (!author) out.push({ ...entry, credited: words(r?.site, 120), reason: 'post_no_author' })
      else if (!sameName(author, publisher)) out.push({ ...entry, credited: author, reason: 'post_author' })
      else if (!authorVerified(r, author, verified)) out.push({ ...entry, credited: author, reason: 'post_unverified' })
      continue
    }
    const named = creditFor(r, credit)
    if (named && !sameName(named, publisher)) out.push({ ...entry, credited: named, reason: 'credit_name' })
  }
  return out
}

/** What a reviewer reads for one credit to check (creditReview), in plain words. */
export function creditReviewNote(found, publisher = '') {
  const by = words(publisher, 120) || 'the publisher'
  const what = `"${words(found?.title, 120)}"${found?.url && found.kind === 'url' ? ` (${words(found.url, 200)})` : ''}`
  if (found?.reason === 'post_no_author') return `The post ${what} names no author${found.credited ? ` (credited to ${found.credited})` : ''}, so nothing shows ${by} wrote it.`
  if (found?.reason === 'post_author') return `The post ${what} is by ${found.credited}, not by ${by} who publishes the course.`
  if (found?.reason === 'post_unverified') return `The post ${what} is by ${found.credited}. The course is published under that name, but the account is not verified as ${found.credited} (no signed-in name or email address at the post's site).`
  return `The ${found?.kind === 'slate' ? 'slate' : 'text'} ${what} is credited to ${found?.credited}, not to ${by} who publishes the course.`
}

/**
 * The Slatebox source page of a resource with no public address of its own (pasted text, a file, a slate): what a
 * learner sees when they follow the course's citation. Never the whole text: the opening (sourcePageWords, and on
 * through the line that holds the check phrase publish confirms), so a course never makes Slatebox the host of a whole
 * article someone pasted. Gone (null) for a link (it is cited at its own address), and once every course that cites it
 * is no longer published (taken down after a report, or withdrawn): a published course keeps it; a draft (cited by
 * none yet) shows it to its author's preview.
 * doc: the stored resource; citedBy: the statuses of the library courses that cite it ([] when none do).
 * → { title, credit, lines, more } | null
 */
export const SOURCE_PAGE_WORDS = 400
export function hostedSourcePage(doc, { citedBy = [] } = {}) {
  if (!doc || doc.kind === 'url' || typeof doc.text !== 'string') return null
  const statuses = list(citedBy)
  if (statuses.length && !statuses.includes('published')) return null
  // a slate's source text starts each note with its address (slate-source.mjs): the page shows the words alone
  const all = (doc.kind === 'slate' ? withoutNoteAddresses(doc.text) : doc.text).split('\n').map((line) => line.trim()).filter(Boolean)
  const check = words(doc.check, 300)
  const holds = check ? all.findIndex((line) => line.replace(/\s+/g, ' ').includes(check)) : -1
  const lines = []
  let count = 0
  all.some((line, i) => {
    const n = (line.match(/\S+/g) || []).length
    if (count >= SOURCE_PAGE_WORDS && i > holds) return true
    if (count + n > SOURCE_PAGE_WORDS && i > holds && lines.length) {
      const room = Math.max(0, SOURCE_PAGE_WORDS - count)
      if (room >= 12) lines.push(`${line.split(/\s+/).slice(0, room).join(' ')}...`)
      return true
    }
    lines.push(line)
    count += n
    return false
  })
  return { title: words(doc.title, 200) || 'A course source', credit: words(doc.author, 120), lines, more: lines.length < all.length || /\.\.\.$/.test(lines[lines.length - 1] || '') }
}

