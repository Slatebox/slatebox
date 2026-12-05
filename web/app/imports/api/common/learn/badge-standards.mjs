// Badge standards (Slatebox Learn): the fields a course sets so its certificate is a standards-true Open Badges 3.0
// credential (1EdTech OB 3.0 on the W3C VC Data Model 2.0), shared by the course record (course-model.mjs cleanCourse),
// the agent's course outline (course-build.mjs cleanOutline), the certificate (server/learn/certificates.mjs) and the
// docs (docs/courses.md "Badge standards"). No Meteor, no database.
//
//   badge.alignment  [{ targetName, targetUrl, targetFramework?, targetCode?, targetDescription?, targetType? }]
//                    OB 3.0 Alignment: the framework entries the course teaches to, as its sources name them (a NIST
//                    NICE work role or task, an ESCO skill, an OWASP Top 10 category, EU AI Act Article 4, a NIST
//                    SP 800-53 control). Only what the course really covers; never an endorsement.
//   badge.basedOn    [{ title, url, license, licenseUrl?, author? }]
//                    The openly licensed material the course was adapted from (not every page it cites): the
//                    achievement's description then carries "Adapted from <title> (<license>), <url>." and a line that
//                    the source's authors neither issue nor endorse the badge.
//   course.language  BCP 47 (en, en-US, de): the achievement's inLanguage.
//   recertMonths     0, 6, 12 or 24 (course-model.mjs): the credential's validUntil; renewing reissues it.
export const BADGE_STANDARD_LIMITS = Object.freeze({ alignment: 10, basedOn: 5, name: 200, description: 400, code: 100, framework: 200, license: 80, title: 200 })

// OB 3.0 AlignmentTargetType: the enumeration, or an ext: extension.
const ALIGNMENT_TYPES = new Set(['ceasn:Competency', 'ceterms:Credential', 'CFItem', 'CFRubric', 'CFRubricCriterion', 'CFRubricCriterionLevel', 'CTDL'])
const EXT = /^ext:[A-Za-z0-9._-]{1,60}$/
const LANGUAGE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}$/

/**
 * Well-known frameworks a course's sources name, for authors and the agent builder: the framework's name as an
 * alignment's targetFramework, and where its entries live. A hint only: any https framework may be aligned to.
 */
export const KNOWN_FRAMEWORKS = Object.freeze([
  Object.freeze({ key: 'nice', targetFramework: 'NICE Workforce Framework for Cybersecurity (NIST SP 800-181 Rev. 1)', host: 'niccs.cisa.gov' }),
  Object.freeze({ key: 'esco', targetFramework: 'ESCO (European Skills, Competences, Qualifications and Occupations)', host: 'data.europa.eu' }),
  Object.freeze({ key: 'owasp-top10', targetFramework: 'OWASP Top 10:2021', host: 'owasp.org', example: { targetCode: 'A03:2021', targetName: 'Injection', targetUrl: 'https://owasp.org/Top10/A03_2021-Injection/' } }),
  Object.freeze({ key: 'eu-ai-act', targetFramework: 'EU AI Act (Regulation (EU) 2024/1689)', host: 'eur-lex.europa.eu', example: { targetCode: 'Article 4', targetName: 'AI literacy', targetUrl: 'https://eur-lex.europa.eu/eli/reg/2024/1689/oj' } }),
  Object.freeze({ key: 'nist-800-53', targetFramework: 'NIST SP 800-53 Rev. 5', host: 'csrc.nist.gov', example: { targetCode: 'AT-2', targetName: 'Literacy Training and Awareness' } }),
  Object.freeze({ key: 'nist-csf', targetFramework: 'NIST Cybersecurity Framework 2.0', host: 'nist.gov', example: { targetCode: 'PR.AT-01', targetName: 'Awareness and training' } }),
])

export class BadgeStandardError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BadgeStandardError'
    this.status = 400
    this.code = 'invalid_request'
  }
}

const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const words = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const webAddress = (value) => {
  if (typeof value !== 'string') return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

/** A course's alignments as kept: each has a name and a web address; at most BADGE_STANDARD_LIMITS.alignment. Throws. */
export function cleanAlignment(input) {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw new BadgeStandardError('badge.alignment is a list of { targetName, targetUrl, targetFramework?, targetCode? }.')
  if (input.length > BADGE_STANDARD_LIMITS.alignment) throw new BadgeStandardError(`A badge aligns to at most ${BADGE_STANDARD_LIMITS.alignment} framework entries.`)
  return input.map((entry, i) => {
    const where = `Alignment ${i + 1}`
    if (!plain(entry)) throw new BadgeStandardError(`${where} is not an alignment.`)
    const targetName = words(entry.targetName, BADGE_STANDARD_LIMITS.name)
    const targetUrl = webAddress(entry.targetUrl)
    if (!targetName || !targetUrl) throw new BadgeStandardError(`${where} needs a targetName and a targetUrl (the framework entry's web address).`)
    const out = { targetName, targetUrl }
    const framework = words(entry.targetFramework, BADGE_STANDARD_LIMITS.framework)
    if (framework) out.targetFramework = framework
    const code = words(entry.targetCode, BADGE_STANDARD_LIMITS.code)
    if (code) out.targetCode = code
    const description = words(entry.targetDescription, BADGE_STANDARD_LIMITS.description)
    if (description) out.targetDescription = description
    if (entry.targetType !== undefined && entry.targetType !== null && entry.targetType !== '') {
      if (!ALIGNMENT_TYPES.has(entry.targetType) && !EXT.test(entry.targetType)) throw new BadgeStandardError(`${where}: targetType is an Open Badges alignment type (CFItem, ceasn:Competency, CTDL…) or ext:<name>.`)
      out.targetType = entry.targetType
    }
    return out
  })
}

/** The sources a course was adapted from, as kept: a title, a web address and the license each is under. Throws. */
export function cleanBasedOn(input) {
  if (input === undefined || input === null) return []
  if (!Array.isArray(input)) throw new BadgeStandardError('badge.basedOn is a list of { title, url, license }.')
  if (input.length > BADGE_STANDARD_LIMITS.basedOn) throw new BadgeStandardError(`A badge names at most ${BADGE_STANDARD_LIMITS.basedOn} sources it was adapted from.`)
  return input.map((entry, i) => {
    const where = `Source ${i + 1} the course is based on`
    if (!plain(entry)) throw new BadgeStandardError(`${where} is not a source.`)
    const title = words(entry.title, BADGE_STANDARD_LIMITS.title)
    const url = webAddress(entry.url)
    const license = words(entry.license, BADGE_STANDARD_LIMITS.license)
    if (!title || !url || !license) throw new BadgeStandardError(`${where} needs a title, a url and its license (for example "public domain" or "CC BY 4.0").`)
    const out = { title, url, license }
    const licenseUrl = webAddress(entry.licenseUrl)
    if (licenseUrl) out.licenseUrl = licenseUrl
    const author = words(entry.author, BADGE_STANDARD_LIMITS.title)
    if (author) out.author = author
    return out
  })
}

/** A BCP 47 language tag as kept (en, en-US), or null. Throws on anything else. */
export function cleanLanguage(input) {
  if (input === undefined || input === null || input === '') return null
  const tag = typeof input === 'string' ? input.trim() : ''
  if (!LANGUAGE.test(tag)) throw new BadgeStandardError('language is a BCP 47 language tag, such as en or en-US.')
  return tag
}

/**
 * The attribution an achievement's description carries for the sources it was adapted from, or ''. It always says the
 * source's authors neither issue nor endorse the badge, so no badge reads as a third party's certification.
 */
export function attributionText(basedOn) {
  const list = Array.isArray(basedOn) ? basedOn.filter((s) => s?.title && s?.url && s?.license) : []
  if (!list.length) return ''
  const sources = list.map((s) => `${s.title}${s.author ? ` (${s.author})` : ''}, ${s.license}, ${s.url}`).join('; ')
  return `Adapted from ${sources}. The authors of ${list.length === 1 ? 'that source do' : 'those sources do'} not issue or endorse this badge.`
}
