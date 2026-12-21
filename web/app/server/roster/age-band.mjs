// A student's age band, from their grade level only: Slatebox never asks for or stores a birth
// date. Pure.
//
//   PK to 08 (and infant, preschool, transitional K, K)  under13
//   09 to 12                                              13-17
//   13, PS (postsecondary), and every staff role          adult
//   missing, UG (ungraded), Other                         unknown, treated as under 13
//
// Seventh and eighth graders are mostly 12 to 14: under 13 is the safe side. A district admin may
// set a school's band ("every student here is 13 or over"), with a reason that goes in the audit
// log (overrideBand). Clever sends words ("Kindergarten", "7"); OneRoster sends CEDS codes
// ("KG", "07"). Both are read here.

const UNDER_13 = new Set(['IT', 'PR', 'PK', 'TK', 'KG', '01', '02', '03', '04', '05', '06', '07', '08'])
const TEEN = new Set(['09', '10', '11', '12'])
const ADULT = new Set(['13', 'PS'])

const WORDS = Object.freeze({
  INFANTTODDLER: 'IT',
  PRESCHOOL: 'PR',
  PREKINDERGARTEN: 'PK',
  TRANSITIONALKINDERGARTEN: 'TK',
  KINDERGARTEN: 'KG',
  K: 'KG',
  POSTGRADUATE: 'PS',
  POSTSECONDARY: 'PS',
  UNGRADED: 'UG',
  OTHER: 'Other',
})

/** A grade as its CEDS code ('KG', '07', 'PS', 'UG'), or '' when none. */
export function gradeCode(value) {
  const raw = String(value ?? '').trim()
  if (!raw) return ''
  const upper = raw.toUpperCase().replace(/[\s_-]+/g, '')
  if (WORDS[upper]) return WORDS[upper]
  if (/^\d{1,2}$/.test(upper)) {
    const n = Number(upper)
    if (n >= 1 && n <= 13) return String(n).padStart(2, '0')
    return ''
  }
  if (UNDER_13.has(upper) || TEEN.has(upper) || ADULT.has(upper) || upper === 'UG') return upper
  return 'Other'
}

/** The band one grade gives. */
export function bandOfGrade(value) {
  const code = gradeCode(value)
  if (UNDER_13.has(code)) return 'under13'
  if (TEEN.has(code)) return '13-17'
  if (ADULT.has(code)) return 'adult'
  return 'unknown'
}

// From the youngest down: a person listed in several grades takes the youngest band.
const ORDER = ['under13', 'unknown', '13-17', 'adult']

/**
 * A person's band: staff are adults; a student's comes from their grades (the youngest one wins).
 *   role     'student' | 'teacher' | 'admin'
 *   grades   the grade levels the source gives (one or several)
 */
export function ageBandOf({ role, grades = [] } = {}) {
  if (role && role !== 'student') return 'adult'
  const list = (Array.isArray(grades) ? grades : [grades]).map(bandOfGrade)
  if (!list.length) return 'unknown'
  return list.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]
}

/** Whether a band is treated as under 13 (unknown is). */
export const treatedAsUnder13 = (band) => band === 'under13' || band === 'unknown' || !band

/**
 * A school's override, set by a district admin with a reason. Only for students; it never makes a
 * staff member a child.
 *   override  { band: '13-17' | 'under13', reason } or null
 */
export function overrideBand(band, override, role = 'student') {
  if (role !== 'student' || !override) return band
  if (!['13-17', 'under13'].includes(override.band)) return band
  if (typeof override.reason !== 'string' || override.reason.trim().length < 3) return band
  return override.band
}

/** A school's key in a connection's schoolBands: its id, with the characters a database key cannot have replaced. */
export const schoolKey = (schoolId) => String(schoolId).replace(/[.$]/g, '_')

/** A person's band after the overrides of all their schools: under 13 at one of them is under 13. */
export function schoolsBand(band, schoolIds = [], schoolBands = {}, role = 'student') {
  const set = schoolIds.map((id) => schoolBands[schoolKey(id)]).filter(Boolean).map((override) => overrideBand(null, override, role)).filter(Boolean)
  if (!set.length) return band
  return set.includes('under13') ? 'under13' : set[0]
}

/** The strictest band in a class (what its defaults follow). */
export function classBand(bands = []) {
  if (!bands.length) return 'unknown'
  return [...bands].sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b))[0]
}
