// "School account blocked? See what to send your IT team" (SocialSignIn.jsx) is for someone signing in with a school's
// Google or Microsoft account. The HN walk on PROD (2026-12-06) found it under the sign-up buttons for everyone, a
// developer from Hacker News included (arrival-friction-2). It shows once the address typed looks like a school's: a
// quick look at the domain in the browser (the server's full list, server/education/domains.mjs, is far too big to send).
// Pure: scripts/arrival-small-fixes.test.mjs.
const SCHOOL_DOMAIN = [
  /(^|\.)edu$/, // harvard.edu
  /\.edu\.[a-z]{2}$/, // hku.edu.hk
  /\.ac\.[a-z]{2}$/, // ox.ac.uk
  /(^|\.)k12\.[a-z]{2}\.us$/, // district.k12.ca.us
  /\.sch\.[a-z]{2}$/, // school.sch.uk
  /(^|[.-])(schools?|k12|isd|usd|students?|academy|college|university|univ)([.-]|$)/, // dadeschools.net is in the server's list
  /schools?\.(net|org|us|gov)$/, // dadeschools.net, schools.nyc.gov
]

/** Whether an address looks like a school's (a teacher, staff member or student). Empty or not an address: false. */
export function looksLikeSchoolEmail(email) {
  const match = String(email ?? '').trim().toLowerCase().match(/^[^\s@]+@([a-z0-9.-]+\.[a-z]{2,})$/)
  if (!match) return false
  return SCHOOL_DOMAIN.some((re) => re.test(match[1]))
}
