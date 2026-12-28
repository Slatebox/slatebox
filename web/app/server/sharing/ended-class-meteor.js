// The one question of sharing/ended-class.mjs for the app's doors. Loaded when it is asked: the roster loads many of them itself.
const rosters = async () => (await import('../roster/meteor')).rosters
/** Whether this slate goes with a class its teacher ended (or is ending now). */
export const goesWithEndedClass = async (slateId) => (await rosters()).goesWithEndedClass(slateId)
/** Whether this project, or the one a folder is in, is an ended class's. */
export const ofEndedClass = async (projectId) => (await rosters()).ofEndedClass(projectId)
