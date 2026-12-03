// Public course topics and tags (Slatebox Learn, public courses). Pure: no Meteor, no database. The catalog on
// slatebox.com/courses/topics/<topic>/ has one page per topic below, so the list is fixed: adding a topic is a site
// change as well as an app change. A course names one topic and up to MAX_COURSE_TAGS tags.

/** The 12 fixed catalog topics: slug and the words the catalog shows. Order is the catalog's order. */
export const COURSE_TOPICS = Object.freeze([
  Object.freeze({ slug: 'ai', title: 'AI and agents' }),
  Object.freeze({ slug: 'technology', title: 'Technology' }),
  Object.freeze({ slug: 'science', title: 'Science' }),
  Object.freeze({ slug: 'history', title: 'History' }),
  Object.freeze({ slug: 'health', title: 'Health and the body' }),
  Object.freeze({ slug: 'money', title: 'Money and personal finance' }),
  Object.freeze({ slug: 'business', title: 'Business and work' }),
  Object.freeze({ slug: 'design', title: 'Design and making' }),
  Object.freeze({ slug: 'arts', title: 'Arts and culture' }),
  Object.freeze({ slug: 'language', title: 'Language and writing' }),
  Object.freeze({ slug: 'nature', title: 'Nature and the planet' }),
  Object.freeze({ slug: 'society', title: 'Society, law and civics' }),
])
export const COURSE_TOPIC_SLUGS = Object.freeze(COURSE_TOPICS.map((topic) => topic.slug))
export const MAX_COURSE_TAGS = 5
export const TAG_MAX_CHARS = 32
const TAG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export const isCourseTopic = (slug) => COURSE_TOPIC_SLUGS.includes(slug)
export const topicTitle = (slug) => COURSE_TOPICS.find((topic) => topic.slug === slug)?.title || null

/** A tag as it is kept: lowercase, words joined by -, letters and digits only. '' when nothing is left. */
export function slugTag(value) {
  return String(value ?? '')
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, TAG_MAX_CHARS).replace(/-+$/, '')
}

/**
 * The tags a course keeps, from what a person or an agent sent: slugged, each once, at most MAX_COURSE_TAGS (extra
 * ones dropped, first ones kept), the course's own topic left out (it is already the topic).
 */
export function cleanTags(tags, { topic = null } = {}) {
  const out = []
  for (const raw of Array.isArray(tags) ? tags : []) {
    const tag = slugTag(raw)
    if (!tag || tag === topic || out.includes(tag)) continue
    out.push(tag)
    if (out.length === MAX_COURSE_TAGS) break
  }
  return out
}

/** The tag rules as problems, for a gate that refuses instead of cleaning. → { ok, problems: [{ code, message }] } */
export function checkTags(tags, { topic = null } = {}) {
  const problems = []
  if (topic !== null && !isCourseTopic(topic)) problems.push({ code: 'topic', message: `The topic is one of: ${COURSE_TOPIC_SLUGS.join(', ')}.` })
  if (!Array.isArray(tags)) return { ok: false, problems: [...problems, { code: 'tags', message: 'Tags are a list of short slugs.' }] }
  if (tags.length > MAX_COURSE_TAGS) problems.push({ code: 'too_many_tags', message: `A course has at most ${MAX_COURSE_TAGS} tags.` })
  const seen = new Set()
  for (const tag of tags) {
    if (typeof tag !== 'string' || !TAG.test(tag) || tag.length > TAG_MAX_CHARS) problems.push({ code: 'tag', message: `"${String(tag)}" is not a tag: lowercase letters and digits joined by -, up to ${TAG_MAX_CHARS} characters.` })
    else if (seen.has(tag)) problems.push({ code: 'tag_twice', message: `The tag ${tag} is listed twice.` })
    seen.add(tag)
  }
  return { ok: problems.length === 0, problems }
}
