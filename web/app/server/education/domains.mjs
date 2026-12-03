// Which school an email address belongs to, for free Slatebox Pro for teachers and staff (owner,
// 2026-12-03). Pure: the data files are read once, on first use, and an administrator's allow and
// deny lists are passed in.
//
//   academicDomainOf(email, lists?) → { recognized, track: 'k12' | 'higher-ed' | null, domain, reason? }
//   studentSignal(email, lists?)    → 'block' | 'review' | null
//   normalizeEmail(email)           → { address, local, domain } | null (lowercase, no +tag)
//
// What counts, in order (the first rule that answers wins):
//   1. A public mail provider (gmail.com, outlook.com and the like) is never a school. Not even an
//      administrator's allow list makes it one.
//   2. An administrator's deny list, then their allow list (Admin › Education), by the address's
//      domain or any parent of it. allow: [{ domain, track }].
//   3. A US public school district's own host (data/k12-districts.json, NCES), or an address under
//      <name>.k12.<state>.us: K-12.
//   4. swot's stoplist and abused list (data/academic-domains.json): not academic by swot's lists.
//   5. A domain swot lists, or one under an academic suffix swot lists (ac.za, edu.hk, sch.my...):
//      higher ed, or K-12 where the suffix is a school one (sch., school., k12., g12., hs., ms.).
//   6. A .edu address: higher ed (.edu is for accredited colleges and universities).
// The domain answered is the school's own (harvard.edu for fas.harvard.edu), so one school is one
// domain in the review queue and in the per-domain day cap.
//
// Students share their school's domain. studentSignal says 'block' for an address under a student
// subdomain (students.district.org, alumni.harvard.edu), and 'review' for a local part that is all
// digits or starts with a year (2027jdoe@district.org): a person looks before anything is granted.

// Hosts that are never one school: anyone can get an address or a site there.
export const PUBLIC_MAIL_PROVIDERS = Object.freeze([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.co.uk', 'live.com', 'msn.com', 'passport.com',
  'yahoo.com', 'yahoo.co.uk', 'yahoo.co.jp', 'yahoo.fr', 'yahoo.de', 'ymail.com', 'rocketmail.com', 'aol.com', 'aim.com',
  'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com', 'pm.me', 'gmx.com', 'gmx.de', 'gmx.net', 'web.de',
  'mail.com', 'email.com', 'yandex.com', 'yandex.ru', 'mail.ru', 'zoho.com', 'zohomail.com', 'fastmail.com', 'hey.com',
  'tutanota.com', 'tuta.io', 'qq.com', '163.com', '126.com', 'sina.com', 'naver.com', 'daum.net', 'hanmail.net',
  'comcast.net', 'att.net', 'sbcglobal.net', 'verizon.net', 'cox.net', 'charter.net', 'earthlink.net', 'btinternet.com',
  'onmicrosoft.com', 'mailinator.com', 'guerrillamail.com', 'sharklasers.com', 'yopmail.com', '10minutemail.com', 'tempmail.com',
])

// Hosted site builders and school web hosts: a district's website there names no mail domain.
export const HOSTED_SITE_BUILDERS = Object.freeze([
  'sites.google.com', 'google.com', 'googleusercontent.com', 'edlio.com', 'edliocloud.com', 'finalsite.net', 'finalsite.com',
  'schoolwires.net', 'schoolwires.com', 'wix.com', 'wixsite.com', 'weebly.com', 'weeblysite.com', 'sharpschool.com',
  'sharpschool.net', 'apptegy.net', 'apptegy.com', 'thrillshare.com', 'myschoolapp.com', 'schoolmessenger.com',
  'schoolloop.com', 'blackboard.com', 'schoolinsites.com', 'educationalnetworks.net', 'campussuite.com', 'schoolpointe.com',
  'eschoolview.com', 'schooldesk.net', 'schoolblocks.com', 'socs.net', 'wordpress.com', 'squarespace.com', 'godaddysites.com',
  'homestead.com', 'webs.com', 'jimdo.com', 'jimdosite.com', 'facebook.com', 'blogspot.com', 'github.io', 'netlify.app',
  'k12.com', 'scribd.com', 'rschooltoday.com', 'digitalsignage.com', 'cms4schools.com', 'schoolfusion.us', 'teacherpage.com',
])

// Subdomain labels that say the address is a student's (or a former student's).
export const STUDENT_LABELS = Object.freeze(['student', 'students', 'stu', 'stud', 'pupil', 'pupils', 'learner', 'learners', 'alumni', 'alum', 'alumnae', 'alumnus'])
// A suffix label that says the school is K-12, outside the US lists.
const K12_SUFFIX = /(^|\.)(sch|school|k12|g12|hs|ms)\./
const US_K12 = /(^|\.)([a-z0-9-]+)\.k12\.([a-z]{2})\.us$/
// A listed school named as a school system (schools.nyc.gov): K-12.
const K12_NAME = /(^|\.)(schools|k12)\.|\.gov$/

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/
const LOCAL = /^[a-z0-9!#$%&'*/=?^_`{|}~.-]{1,64}$/

/** Whether a host is one of these, or under one of them. */
export const endsWithAny = (host, list) => list.some((entry) => host === entry || host.endsWith(`.${entry}`))

/** An address in one form: lowercase, trimmed, without a +tag. Null for anything that is not an address. */
export function normalizeEmail(email) {
  if (typeof email !== 'string' || email.length > 254) return null
  const text = email.trim().toLowerCase()
  const at = text.lastIndexOf('@')
  if (at < 1 || at !== text.indexOf('@')) return null
  const local = text.slice(0, at).split('+')[0]
  const domain = text.slice(at + 1).replace(/\.$/, '')
  if (!local || !LOCAL.test(local) || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null
  const labels = domain.split('.')
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label)) || /^[0-9]+$/.test(labels.at(-1))) return null
  return { address: `${local}@${domain}`, local, domain }
}

let data = null
/**
 * The data the matcher reads. The server gives it the two data files at start (./meteor.js imports
 * ./data/*.json and calls useDomainData); a test gives its own. No module-URL lookup here: Meteor compiles
 * server modules to CommonJS, where import-dot-meta is a syntax error (the Learn train's candidate gate,
 * 2026-12-03). Until data is given, nothing is recognized.
 */
export function domainData() {
  return data || useDomainData({})
}
/** Sets the data the matcher reads: { academic: { suffixes, stoplist, domains }, k12: { hosts } }. */
export function useDomainData({ academic = {}, k12 = {} } = {}) {
  data = {
    suffixes: new Set(academic.suffixes || []),
    stoplist: new Set(academic.stoplist || []),
    domains: new Set(academic.domains || []),
    districts: new Set(k12.hosts || []),
    source: academic.source || null,
  }
  return data
}

// The domain and its parents, longest first: fas.harvard.edu, harvard.edu, edu.
const parents = (domain) => domain.split('.').map((_, i, labels) => labels.slice(i).join('.'))

const listDomain = (entry) => (typeof entry === 'string' ? entry : entry?.domain)
const inList = (list, chain) => {
  const domains = (Array.isArray(list) ? list : []).map((entry) => String(listDomain(entry) || '').toLowerCase())
  return chain.find((candidate) => domains.includes(candidate)) ?? null
}
const trackOf = (list, domain) => {
  const entry = (Array.isArray(list) ? list : []).find((item) => String(listDomain(item) || '').toLowerCase() === domain)
  return entry?.track === 'k12' || entry?.track === 'higher-ed' ? entry.track : null
}

const no = (domain, reason) => ({ recognized: false, track: null, domain, reason })
const yes = (domain, track) => ({ recognized: true, track, domain })

/**
 * Whether the address is at a school Slatebox recognizes, and which.
 * lists: { allow: [{ domain, track }], deny: [domain] } (Admin › Education).
 * reason, when not recognized: 'invalid' | 'public-mail' | 'denied' | 'stoplist' | 'unknown'.
 */
export function academicDomainOf(email, { allow = [], deny = [] } = {}) {
  const parsed = normalizeEmail(email)
  if (!parsed) return no(null, 'invalid')
  const { domain } = parsed
  if (endsWithAny(domain, PUBLIC_MAIL_PROVIDERS)) return no(domain, 'public-mail')
  const chain = parents(domain)
  const denied = inList(deny, chain)
  if (denied) return no(denied, 'denied')
  const allowed = inList(allow, chain)
  if (allowed) return yes(allowed, trackOf(allow, allowed) || (US_K12.test(allowed) || K12_SUFFIX.test(`${allowed}.`) ? 'k12' : 'higher-ed'))
  const set = domainData()
  const district = chain.find((candidate) => candidate.includes('.') && set.districts.has(candidate))
  if (district) return yes(district, 'k12')
  const usK12 = US_K12.exec(domain)
  if (usK12) return yes(`${usK12[2]}.k12.${usK12[3]}.us`, 'k12')
  // swot's stoplist takes a domain out of swot's own lists only (it holds school districts too,
  // which swot leaves out and the district list above has already answered)
  const stopped = chain.find((candidate) => set.stoplist.has(candidate))
  if (stopped) return no(stopped, 'stoplist')
  const listed = chain.find((candidate) => candidate.includes('.') && set.domains.has(candidate))
  if (listed) return yes(listed, K12_SUFFIX.test(`${listed}.`) || K12_NAME.test(listed) ? 'k12' : 'higher-ed')
  // an academic suffix: the school is the label just before it (ox.ac.uk under ac.uk)
  for (let i = 1; i < chain.length; i += 1) {
    if (set.suffixes.has(chain[i])) return yes(chain[i - 1], K12_SUFFIX.test(`${chain[i]}.`) || /^k12\./.test(chain[i]) ? 'k12' : 'higher-ed')
  }
  if (chain.length >= 2 && chain.at(-1) === 'edu') return yes(chain.at(-2), 'higher-ed')
  return no(domain, 'unknown')
}

// The labels of the address's domain left of the school's own domain (students in
// students.district.org). With no school found, every label but the last two.
function subLabels(domain, school) {
  if (school && domain !== school && domain.endsWith(`.${school}`)) return domain.slice(0, -school.length - 1).split('.')
  if (school === domain) return []
  return domain.split('.').slice(0, -2)
}

/**
 * Whether the address looks like a student's: 'block' (a student subdomain), 'review' (a local part
 * that is all digits, or starts with a year), or null.
 */
export function studentSignal(email, lists = {}) {
  const parsed = normalizeEmail(email)
  if (!parsed) return null
  const found = academicDomainOf(parsed.address, lists)
  const school = found.recognized ? found.domain : null
  if (subLabels(parsed.domain, school).some((label) => STUDENT_LABELS.includes(label))) return 'block'
  const local = parsed.local.replace(/[._-]/g, '')
  if (/^[0-9]+$/.test(local)) return 'review'
  if (/^(19|20)[0-9]{2}[a-z]/.test(local)) return 'review'
  return null
}
