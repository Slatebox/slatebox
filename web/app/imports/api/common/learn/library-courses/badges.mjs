// The badge standards (../badge-standards.mjs) of the courses Slatebox puts in the library, by slug: what each badge
// aligns to, the openly licensed material it was adapted from, and its language. Kept beside the entries, not in them
// (like LIBRARY_COURSE_CATALOG), so these never make a new course version or a held walk: a certificate for a library
// course (server/learn/certificates.mjs certify) reads them by the course's library item.
// Only what the course really covers, from the sources it cites; an alignment is never an endorsement.
import { CATALOG_COURSE_BADGES } from './catalog-badges.mjs'

const US_GOV_PUBLIC_DOMAIN = 'public domain (a work of the US government)'

export const LIBRARY_COURSE_BADGES = Object.freeze({
  'security-awareness': Object.freeze({
    language: 'en-US',
    alignment: Object.freeze([
      Object.freeze({
        targetFramework: 'NIST SP 800-53 Rev. 5',
        targetCode: 'AT-2',
        targetName: 'Literacy Training and Awareness',
        targetUrl: 'https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final',
        targetDescription: 'Security and privacy literacy training for system users, including recognizing and reporting social engineering and phishing.',
      }),
      Object.freeze({
        targetFramework: 'NIST Cybersecurity Framework 2.0',
        targetCode: 'PR.AT-01',
        targetName: 'Awareness and training for personnel',
        targetUrl: 'https://www.nist.gov/cyberframework',
        targetDescription: 'Personnel are provided with awareness and training so that they possess the knowledge and skills to perform general tasks with cybersecurity risks in mind.',
      }),
    ]),
    basedOn: Object.freeze([
      Object.freeze({ title: 'NIST SP 800-63B, SP 800-61 Rev. 3 and SP 800-88 Rev. 2', author: 'NIST', url: 'https://csrc.nist.gov/publications/sp', license: US_GOV_PUBLIC_DOMAIN }),
      Object.freeze({ title: 'CISA security guidance', author: 'CISA', url: 'https://www.cisa.gov/', license: US_GOV_PUBLIC_DOMAIN }),
      Object.freeze({ title: 'NCSC phishing and password guidance', author: 'UK National Cyber Security Centre', url: 'https://www.ncsc.gov.uk/guidance/phishing', license: 'Open Government Licence v3.0', licenseUrl: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/' }),
    ]),
  }),
  'ai-2010-2026': Object.freeze({ language: 'en-US' }),
  // the catalog's first courses: the alignment and attribution their reviews wrote (catalog-badges.mjs), spread in whole
  // (each was once wired as its language alone, so a certificate dropped the reviewed alignment: EU AI Act Article 4 on
  // AI literacy at work, NIST CSF 2.0 RS/RC on the incident response pair). A certificate already issued stays as it was
  // signed; the next one issued carries these.
  'incident-response': CATALOG_COURSE_BADGES['incident-response'],
  'ransomware-tabletop': CATALOG_COURSE_BADGES['ransomware-tabletop'],
  'ai-literacy-at-work': CATALOG_COURSE_BADGES['ai-literacy-at-work'],
  'git-for-teams': CATALOG_COURSE_BADGES['git-for-teams'],
  // catalog wave 2 and the deep AI track: the standards each course's own review wrote (catalog-badges.mjs: alignment
  // only where a source names a framework, "Relevant to", never an endorsement; basedOn its openly licensed sources)
  'secure-your-startup': CATALOG_COURSE_BADGES['secure-your-startup'],
  'threat-modeling-as-a-team': CATALOG_COURSE_BADGES['threat-modeling-as-a-team'],
  'personal-data-at-work': CATALOG_COURSE_BADGES['personal-data-at-work'],
  'accessibility-for-product-teams': CATALOG_COURSE_BADGES['accessibility-for-product-teams'],
  'backprop-from-scratch': CATALOG_COURSE_BADGES['backprop-from-scratch'],
  'gpt-from-scratch': CATALOG_COURSE_BADGES['gpt-from-scratch'],
  'transformer-visually': CATALOG_COURSE_BADGES['transformer-visually'],
  'tokenizer-from-scratch': CATALOG_COURSE_BADGES['tokenizer-from-scratch'],
  'bigrams-to-mlp': CATALOG_COURSE_BADGES['bigrams-to-mlp'],
  'evals-for-llm-apps': CATALOG_COURSE_BADGES['evals-for-llm-apps'],
  // the corpus additions of 2026-12-08 (lateral reading for students, agents on a team canvas, a first week)
  'check-before-you-share': CATALOG_COURSE_BADGES['check-before-you-share'],
  'agents-on-your-canvas': CATALOG_COURSE_BADGES['agents-on-your-canvas'],
  'your-first-week-here': CATALOG_COURSE_BADGES['your-first-week-here'],
})

/** A library item id (builtin-course-<slug>) -> its badge standards, or null. */
export function libraryBadgeStandards(itemId, prefix = 'builtin-course-') {
  if (typeof itemId !== 'string' || !itemId.startsWith(prefix)) return null
  return LIBRARY_COURSE_BADGES[itemId.slice(prefix.length)] ?? null
}
