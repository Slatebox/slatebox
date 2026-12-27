// Who may reach an app outside Slatebox: connect one, invite its agent, ask it, send it something, approve what waits for it,
// or have a recipe or a webhook do so. The one rule, asked by every action the enterprise code adds
// (server/enterprise-loader.mjs), its sign-in flow, its token store and its background runs, and by Save to Canva:
//   1. a student account (Slatebox Classes) never does, on any slate, with anybody's connection
//   2. a person who joined a class with an account of their own does not from a class's slate or project; elsewhere they do
//   3. everyone else may, as before (what a guest may not do, the services refuse themselves)
// Signing in to Slatebox with Google, Microsoft, ClassLink or Clever, and a class's roster, are not outside apps.
import { isStudentAccount, isStudentAnywhere, STUDENT_LOCKS } from '../../imports/api/common/classroom.mjs'

export const CLASS_SLATE_APPS_WORDS = 'Outside apps are off on class slates.'
export const NOT_THERE_WORDS = 'That is not on this slate or in this project.'

/** users: a collection; classSlates: createClassSlates (class-slates.mjs). */
export function createOutsideApps({ users, classSlates }) {
  const personOf = (userId) => (typeof userId === 'string' && userId
    ? users.findOne({ _id: userId }, { projection: { 'classroom.student': 1, 'teams.role': 1, 'teams.disabled': 1 } }) : null)

  return {
    /** Whether the account is a student's: nothing it has connected runs, in the background either. */
    student: async (userId) => isStudentAccount(await personOf(userId)),
    /**
     * → the words that say why this person may not, or null.
     *   where   { shareId, slateId, projectId } what it is about, or a function that finds that (asked only when it matters);
     *           a slate that is not found is no class's: whatever comes next says that it is not there. Or { places: [...], apart },
     *           when a call names several: each is asked about, so none hides behind another, and a row (row: true: a
     *           connection, a recipe) named beside a slate or project that is not its own is refused, unless they may be apart
     */
    async refusal({ userId, where = null } = {}) {
      const user = await personOf(userId)
      if (isStudentAccount(user)) return STUDENT_LOCKS.mcp
      if (!isStudentAnywhere(user)) return null
      const at = (typeof where === 'function' ? await where() : where) || {}
      const places = at.places || [at]
      const slates = []
      for (const { shareId, slateId } of places) {
        if (typeof shareId === 'string' && shareId) slates.push(await classSlates.slateAt(shareId))
        if (typeof slateId === 'string' && slateId) slates.push(await classSlates.slateById(slateId))
      }
      const projects = places.map((place) => place.projectId).filter((id) => typeof id === 'string' && id)
      for (const slate of slates) if (slate && await classSlates.onClassSlate(slate)) return CLASS_SLATE_APPS_WORDS
      for (const id of new Set(projects)) if (await classSlates.inClassProject(id)) return CLASS_SLATE_APPS_WORDS
      if (at.apart || !places.some((place) => place.row)) return null
      const one = (ids) => new Set(ids).size < 2
      return one(slates.map((slate) => slate?._id)) && (!projects.length || one([...projects, ...slates.map((slate) => slate?.projectId)])) ? null : NOT_THERE_WORDS
    },
  }
}
