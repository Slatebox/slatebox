// What to take before a library course, by its slug: library items by their slug (a presentation or a course), so a
// self-hosted copy links its own copies. Data only, so the course page (CourseAbout, "Before you start") can read it
// without loading any course. The ransomware tabletop's pre-reads: the breach story deck, the CSF 2.0 deck and the
// solo incident response course (catalog plan 2026-12-05, C2). The deck slugs and titles are the catalog decks' own
// (library-decks/p1-lapsus.mjs and p3-csf.mjs, branch catalog/decks): a pre-read that names no real item is a dead link.
// `said`: how the course's own words name it, where the title's run of capitals would read as a placeholder.
export const RANSOMWARE_PRE_READS = Object.freeze([
  Object.freeze({ kind: 'presentation', slug: 'lapsus-how-a-breach-happens', title: 'How a breach happens: the Lapsus$ story' }),
  Object.freeze({ kind: 'presentation', slug: 'nist-csf-2-in-10-minutes', title: 'NIST CSF 2.0 in 10 minutes', said: 'the Cybersecurity Framework 2.0 in 10 minutes' }),
  Object.freeze({ kind: 'course', slug: 'incident-response', title: 'Incident response for teams' }),
])

export const LIBRARY_COURSE_PRE_READS = Object.freeze({ 'ransomware-tabletop': RANSOMWARE_PRE_READS })
