// For tests: the museums' pictures turned on here, for agents too unless said otherwise (settings.pictureSearch, server/pictures/choice.mjs).
// → what puts everything back
export function picturesOn({ agents = true } = {}) {
  const { SLATEBOX_PICTURE_SEARCH: word } = process.env, before = globalThis.Meteor
  process.env.SLATEBOX_PICTURE_SEARCH = 'on'
  globalThis.Meteor = { ...before, settings: { ...before?.settings, pictureSearch: { ...before?.settings?.pictureSearch, studentsAndAgents: agents } } }
  return () => {
    if (word === undefined) delete process.env.SLATEBOX_PICTURE_SEARCH; else process.env.SLATEBOX_PICTURE_SEARCH = word
    if (before === undefined) delete globalThis.Meteor; else globalThis.Meteor = before
  }
}
