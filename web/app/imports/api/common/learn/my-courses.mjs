// My courses (owner, 2026-12-05: "a separate 'My Courses' page and the ability to find courses, create a course, or
// continue one"): one person's courses in five sections, as the /courses/mine page, the courses.myCourses action (exec,
// MCP get_my_courses, GET /api/v1/learning/my-courses, the CLI) and Ask Slatebox's "show my courses" all show them.
//   continue   the courses they started and have not finished, newest activity first (the place they left)
//   completed  the courses they finished: the certificate (its /verify address), when it lapses, and Retake
//   made       the courses they made: published ones (with their share state) and their builds still open
//   find       public courses they have not started (the catalog: library and community courses), all free to take
//   create     the course builder conversation (/courses/new)
// Pure (no Meteor): the server action composes it from the stores, the page and the tests read the same words.

export const MY_COURSES_PATH = '/courses/mine'
export const CREATE_PATH = '/courses/new'
export const CATALOG_PATH = '/courses'
export const MY_COURSES_TITLE = 'My courses'
export const MY_COURSES_LINE = 'Pick up where you left off, see what you finished and what you made, and find your next course.'
export const CREATE_LABEL = 'Create a course'
export const CREATE_HINT = 'Start from a topic, or share your own posts and docs.'
export const FREE_LINE = 'Every course here is free to take.'
// a guest's courses (owner 2026-12-10, as the course's own ask and bar say: course-start.mjs): kept in this browser only
export const GUEST_LINE = 'You are taking courses as a guest, so your progress is saved in this browser only. Create a free account to keep it, carry it to other devices and earn your badges.'
export const GUEST_ACTION = 'Create account'
export const FIND_LIMIT = 6
export const RETAKE_STOP = '~overview'

export const EMPTY = Object.freeze({
  continue: 'Nothing in progress. Start any course below and it waits here, at the exact stop you left, on any device.',
  completed: 'Courses you finish show here, with the badge and the link anyone can check it at.',
  made: 'Courses you make show here. Tell the agent a topic, or share your own posts and docs, and it drafts one with you.',
  find: 'No public courses to show yet. Make the first one.',
  search: (q) => `No course matches “${q}”. Try other words, or make it yourself.`,
})

const iso = (value) => {
  if (!value) return null
  const at = new Date(value)
  return Number.isNaN(at.getTime()) ? null : at.toISOString()
}
const time = (value) => (value ? new Date(value).getTime() || 0 : 0)
const slugOf = (c) => String(c?.slug || c?.itemId || '')
export const coursePath = (slug) => `/library/${encodeURIComponent(slug)}`
export const playPath = (slug) => `${coursePath(slug)}/play`
/** Retake: the course slate from its cover (the enrollment and its answers stay; the player starts at the first stop). */
export const retakePath = (slug) => `${playPath(slug)}?step=${encodeURIComponent(RETAKE_STOP)}`
/** A course build reopened in the builder conversation. */
export const editDraftPath = (draftId) => `${CREATE_PATH}?draft=${encodeURIComponent(draftId)}`
/** A certificate's library course: certificates keep a library course under 'lib:<itemId>'. */
const libItemOf = (projectId) => (/^lib:(.+)$/.exec(String(projectId || '')) || [])[1] || null

/** The in-progress courses, newest activity first. enrollments: learn.myEnrollments courses. */
export function continueSection(enrollments = []) {
  return (Array.isArray(enrollments) ? enrollments : [])
    .filter((c) => c && c.itemId && !c.complete)
    .sort((a, b) => time(b.updatedAt) - time(a.updatedAt))
    .map((c) => ({
      itemId: c.itemId, slug: slugOf(c), title: c.title || 'Course', percent: Math.max(0, Math.min(100, Math.round(Number(c.percent) || 0))),
      // "5 of 7 steps done. Next: Check: after" on its card
      ...(Number(c.required) > 0 && { done: Math.max(0, Math.round(Number(c.done) || 0)), required: Math.round(Number(c.required)) }), ...(c.next && { next: String(c.next) }),
      at: c.at ?? null, place: c.place || null, startedAt: iso(c.startedAt), updatedAt: iso(c.updatedAt),
      resume: playPath(slugOf(c)), url: coursePath(slugOf(c)),
    }))
}

const certificateOf = (cert) => (cert ? {
  certificateId: cert.certificateId, verifyUrl: cert.verifyUrl, issuedAt: iso(cert.issuedAt), expiresAt: iso(cert.expiresAt),
  expired: Boolean(cert.expired), badge: cert.badge?.name ? { name: cert.badge.name, color: cert.badge.color || null } : null,
  linkedInUrl: cert.linkedInUrl || null, issuer: cert.issuedBy?.name || cert.issuer || null,
  sharing: { showName: cert.sharing?.showName === true },
} : null)

/**
 * The finished courses: each finished library enrollment with its newest certificate (one not revoked), then any other
 * certificate the person holds (a course in a project of theirs), newest first. Retake opens a library course from its
 * cover; a project course is retaken from its project.
 */
export function completedSection(enrollments = [], certificates = []) {
  const certs = (Array.isArray(certificates) ? certificates : []).filter((c) => c && !c.revoked && !c.revokedAt)
    .sort((a, b) => time(b.issuedAt) - time(a.issuedAt))
  const used = new Set()
  const out = []
  for (const c of (Array.isArray(enrollments) ? enrollments : []).filter((e) => e && e.itemId && e.complete)) {
    const cert = certs.find((row) => libItemOf(row.course?.projectId) === c.itemId) || null
    if (cert) used.add(cert.certificateId)
    const slug = slugOf(c)
    out.push({
      itemId: c.itemId, slug, title: c.title || 'Course', completedAt: iso(cert?.issuedAt || c.updatedAt), certificate: certificateOf(cert),
      url: coursePath(slug), retake: retakePath(slug),
    })
  }
  for (const cert of certs) {
    if (used.has(cert.certificateId)) continue
    const itemId = libItemOf(cert.course?.projectId)
    // the newest certificate per course only (a renewal replaces the one before it)
    if (out.some((row) => (itemId ? row.itemId === itemId : row.projectId === cert.course?.projectId))) continue
    out.push({
      itemId, projectId: itemId ? null : cert.course?.projectId || null, slug: itemId || null, title: cert.course?.title || 'Course',
      completedAt: iso(cert.issuedAt), certificate: certificateOf(cert),
      url: itemId ? coursePath(itemId) : cert.course?.projectId ? `/projects/${encodeURIComponent(cert.course.projectId)}` : null,
      retake: itemId ? retakePath(itemId) : null,
    })
  }
  return out.sort((a, b) => time(b.completedAt) - time(a.completedAt))
}

// What a made course's status says, in plain words.
const PUBLISHED_WORDS = { public: 'Published · in the catalog', unlisted: 'Published · link only' }
const DRAFT_WORDS = { interview: 'Draft · waiting on your answers', working: 'Draft · the agent is building it', ready: 'Draft · ready to publish', failed: 'Draft · stopped, try again' }

/** One published course (courses.mine): its state in words, its page, and Edit (its build, while that is kept). */
export function publishedEntry(row, openDrafts = new Set()) {
  const visibility = row.course?.visibility || 'public'
  const state = row.status === 'unpublished' ? 'unpublished' : row.course?.checking || row.status === 'hidden' ? 'checking' : visibility
  const status = state === 'unpublished' ? 'Taken down' : state === 'checking' ? 'Being checked after reports' : PUBLISHED_WORDS[visibility] || PUBLISHED_WORDS.public
  return {
    kind: 'published', itemId: row.itemId, draftId: row.draftId || null, slug: row.slug || row.itemId, title: row.title || 'Course',
    state, status, visibility, indexable: Boolean(row.course?.indexable), rating: row.course?.rating || null,
    updatedAt: iso(row.publishedAt), url: state === 'unpublished' ? null : coursePath(row.slug || row.itemId),
    // a course is changed by revising its build and publishing it again; the build is kept 30 days
    edit: row.draftId && openDrafts.has(row.draftId) && state !== 'unpublished' ? editDraftPath(row.draftId) : null,
  }
}

/** One course build not published yet (courses.build.status): a declined topic is not a course, so it is left out. */
export function draftEntry(draft) {
  if (!draft?.draftId || !DRAFT_WORDS[draft.stage]) return null
  return {
    kind: 'draft', itemId: null, draftId: draft.draftId, slug: null, title: draft.title || draft.topic || 'Untitled course',
    state: 'draft', stage: draft.stage, status: DRAFT_WORDS[draft.stage], visibility: null,
    sections: Array.isArray(draft.sections) ? draft.sections.length : 0,
    updatedAt: iso(draft.createdAt), expiresAt: iso(draft.expiresAt), url: null, edit: editDraftPath(draft.draftId),
  }
}

/** The courses the person made: published ones first (newest first), then builds still open (newest first). */
export function madeSection(published = [], drafts = []) {
  const open = new Set((Array.isArray(drafts) ? drafts : []).map((d) => d?.draftId).filter(Boolean))
  const pub = (Array.isArray(published) ? published : []).filter((r) => r?.itemId).map((r) => publishedEntry(r, open))
  const publishedFrom = new Set(pub.map((r) => r.draftId).filter(Boolean))
  const builds = (Array.isArray(drafts) ? drafts : []).filter((d) => d && !publishedFrom.has(d.draftId)).map(draftEntry).filter(Boolean)
  const newest = (a, b) => time(b.updatedAt) - time(a.updatedAt)
  return [...pub.sort(newest), ...builds.sort(newest)]
}

/** Public courses to find: the catalog's cards, without the ones the person started or made. */
export function findSection(cards = [], { started = [], made = [], limit = FIND_LIMIT, total = null, q = '' } = {}) {
  const skip = new Set([...started, ...made].filter(Boolean))
  const courses = (Array.isArray(cards) ? cards : []).filter((c) => c && !skip.has(c.id) && !skip.has(c.slug)).slice(0, Math.max(0, limit))
    .map((c) => ({ ...c, free: true }))
  return { q: q || '', courses, total: Number.isInteger(total) ? total : courses.length, url: q ? `${CATALOG_PATH}?q=${encodeURIComponent(q)}` : CATALOG_PATH, free: true }
}

/**
 * The five sections, from what the stores answered. Any part a store could not answer comes back empty (the rest still
 * show). → { continue, completed, made, find, create, guest, counts }
 */
export function myCoursesView({ enrollments = [], certificates = [], published = [], drafts = [], catalog = null, guest = false, q = '', findLimit = FIND_LIMIT } = {}) {
  const cont = continueSection(enrollments)
  const completed = completedSection(enrollments, certificates)
  const made = madeSection(published, drafts)
  const started = (Array.isArray(enrollments) ? enrollments : []).flatMap((e) => [e?.itemId, e?.slug])
  const find = findSection(catalog?.courses || [], { started, made: made.map((m) => m.itemId), limit: findLimit, total: catalog?.total ?? null, q })
  return {
    continue: cont,
    completed,
    made,
    find,
    create: { url: CREATE_PATH, label: CREATE_LABEL, hint: CREATE_HINT },
    guest: guest ? { saveAccount: true, message: GUEST_LINE } : null,
    counts: { continue: cont.length, completed: completed.length, made: made.length },
  }
}

/** When a certificate lapses, in words for its row ("Renew by Mar 4, 2027"; "Expired Mar 4, 2026"; '' when it never does). */
export function renewalLine(certificate, now = Date.now()) {
  if (!certificate?.expiresAt) return ''
  const at = new Date(certificate.expiresAt)
  if (Number.isNaN(at.getTime())) return ''
  const day = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
  return certificate.expired || at.getTime() <= now ? `Expired ${day}. Retake it to renew.` : `Renew by ${day}`
}

/** What Ask Slatebox says above the My courses card (and what a voice session hears). */
export function myCoursesReply(view, { mode = 'list' } = {}) {
  if (!view) return 'Here are your courses.'
  const next = view.continue?.[0]
  if (mode === 'continue') {
    const at = next && Number.isInteger(next.place?.index) && next.place?.of ? `at step ${next.place.index + 1} of ${next.place.of} in` : next?.percent ? `${next.percent}% through` : 'partway through'
    if (next) return `You were ${at} ${next.title}. Continue where you left off.`
    return 'You have no course in progress. Here are some to start.'
  }
  const parts = []
  if (view.counts?.continue) parts.push(`${view.counts.continue} in progress`)
  if (view.counts?.completed) parts.push(`${view.counts.completed} finished`)
  if (view.counts?.made) parts.push(`${view.counts.made} you made`)
  return parts.length ? `Your courses: ${parts.join(', ')}.` : 'You have no courses yet. Here are some to start, or make your own.'
}
