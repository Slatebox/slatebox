import { Projects, Slates } from '../../imports/api/common/models'
import { WENT_WITH_CLASS } from './ended-class.mjs'

// The one question of sharing/ended-class.mjs for the app's doors. Most slates lie in no class, or in one that
// runs, which their project and the class's own row say; only past that is the roster asked (and loaded then: it loads many of
// the doors itself).
const rosters = async () => (await import('../roster/meteor')).rosters
async function ofEndedOne(projectId) {
  const project = projectId && await Projects.findOneAsync({ _id: projectId }, { fields: { rootId: 1, 'roster.classId': 1 } })
  const root = project?.rootId ? await Projects.findOneAsync({ _id: project.rootId }, { fields: { 'roster.classId': 1 } }) : project
  const classId = root?.roster?.classId
  const row = classId && await Slates.rawDatabase().collection('rosterClasses').findOne({ _id: classId }, { projection: { ending: 1, archivedAt: 1 } })
  return Boolean(row && (row.ending || row.archivedAt))
}
/** Whether this slate goes with a class its teacher ended (or is ending now). */
export async function goesWithEndedClass(slateId) {
  const slate = slateId && await Slates.findOneAsync({ _id: slateId }, { fields: { projectId: 1, [WENT_WITH_CLASS]: 1 } })
  if (!slate) return false
  if (slate[WENT_WITH_CLASS]) return true
  return (await ofEndedOne(slate.projectId)) && (await rosters()).goesWithEndedClass(slateId)
}
/** Whether this project, or the one a folder is in, is an ended class's. */
export const ofEndedClass = async (projectId) => (await ofEndedOne(projectId)) && (await rosters()).ofEndedClass(projectId)
