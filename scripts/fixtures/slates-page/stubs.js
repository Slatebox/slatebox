// What My slates and Team slates ask of Meteor, for slates-list.spec.mjs: the server's answers over `window.world.slates`,
// filtered by the app's own rules (slate-kinds.mjs), and what the page asks for is kept in `window.asked`. What the person
// changes (deleted slates, For you open or closed) stands through a reload, as on a server.
import { Meteor as Base } from '../project-page/stubs.js'
import { matchesChoice, storedKinds, tagsOf, TAG_WORDS } from '@app/imports/api/common/slate-kinds.mjs'

export * from '../project-page/stubs.js'
export { default } from '../project-page/stubs.js'

const world = window.world
const asked = window.asked
const kept = JSON.parse(window.sessionStorage.getItem('server') || '{"gone":[],"open":null}')
const keep = () => window.sessionStorage.setItem('server', JSON.stringify(kept))
if (kept.open === null) kept.open = world.forYou?.open === true

const recipes = { 'github-architecture': 'Living architecture: code', 'slack-digest': 'Weekly digest' }
const tagsFor = (slate) => tagsOf(storedKinds(slate), { presentation: slate.presented, recipes: slate.recipe ? [slate.recipe] : [], options: slate.options })
const word = (id, count) => (id.startsWith('recipe:') ? recipes[id.slice(7)] : TAG_WORDS[id][count])
const mine = (type) => world.slates.filter((slate) => !kept.gone.includes(slate.options.id) && (type === 'team' ? slate.userId !== 'me' : slate.userId === 'me'))
const isCourse = (slate) => storedKinds(slate).includes('course')
const LAST = ['private', 'unlisted', 'public']

const ideas = () => ({ on: true, ideas: world.forYou?.ideas ?? [], empty: world.forYou?.empty ?? null, stale: world.forYou?.stale === true, canRefresh: !world.forYou?.empty })
const answers = {
  'slates.open': (input) => {
    const chosen = Boolean(input.only || input.not)
    const all = mine(input.type).filter((slate) => {
      const tags = tagsFor(slate)
      if (input.courseSlates === 'hide' && isCourse(slate) && !(input.only || []).includes('course')) return false
      return (!input.filterString || slate.options.name.toLowerCase().includes(input.filterString.toLowerCase())) && (!chosen || matchesChoice(tags, { only: input.only, not: input.not }))
    })
    const slates = all.slice(input.skip, input.skip + input.limit).map((slate) => ({ ...slate, nodes: [], kinds: tagsFor(slate).filter((id) => !LAST.includes(id) && !['plain', 'recipe'].includes(id)).map((id) => ({ id, label: word(id, 'one') })) }))
    return { slates, counts: { total: all.length, courseSlates: input.type === 'mine' ? mine('mine').filter((slate) => isCourse(slate) && (!input.filterString || slate.options.name.toLowerCase().includes(input.filterString.toLowerCase()))).length : undefined } }
  },
  'slates.kinds': ({ type }) => {
    const counts = new Map()
    let total = 0
    for (const slate of mine(type)) {
      const apart = type === 'mine' && isCourse(slate)
      if (!apart) total += 1
      for (const id of apart ? ['course'] : tagsFor(slate)) counts.set(id, (counts.get(id) || 0) + 1)
    }
    const tags = [...counts].map(([id, count]) => ({ id, label: word(id, 'many'), count, ...(id === 'course' && type === 'mine' && { apart: true }) }))
    return { tags: tags.sort((a, b) => (LAST.indexOf(a.id) - LAST.indexOf(b.id)) || b.count - a.count), total, left: 0 }
  },
  'slates.remove': ({ slateIds }) => { kept.gone.push(...slateIds); keep(); return { deleted: slateIds.length } },
  'personal.ideas.line': () => { const { ideas: list, ...rest } = ideas(); return { ...rest, count: list.length, open: kept.open, ...(kept.open && { ideas: list }) } },
  'personal.ideas.fold': ({ open }) => { kept.open = open; keep(); return { open } },
  'personal.ideas.list': ideas,
}
const late = (method) => new Promise((resolve) => { setTimeout(resolve, world.late?.[method] ?? 5) })
const answer = async (method, input) => {
  asked.push([method, structuredClone(input)])
  // (what is pressed reaches the server at once, as over the socket; only the answer takes its time)
  const now = method === 'personal.ideas.fold' ? answers[method](input) : null
  await late(method)
  return structuredClone(now ?? (answers[method] ? answers[method](input) : world.answers?.[method] ?? null))
}
export const Meteor = { ...Base, callAsync: answer, call: (method, input, done) => { answer(method, input).then((got) => done?.(null, got)) } }
