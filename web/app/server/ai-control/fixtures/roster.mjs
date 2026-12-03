// Test-run samples for a picture of a class roster (surface vision.roster). request() builds what
// classes.readPhoto sends (roster/photo.mjs photoRequest), with each prompt's text from render(id);
// parses() is its own check: the answer reads as a draft list (photoDraft) holding the students the
// picture shows and none of the other words on it (the teacher, a heading, id numbers). The pictures
// are in roster-pictures.mjs: a class list of five, and a gradebook page with a teacher, ids and grades.
import { READ_ROSTER_TOOL, photoDraft } from '../../roster/photo.mjs'
import { ROSTER_LIMITS } from '../../roster/model.mjs'
import { verdict } from './answer.mjs'
import { CLASS_LIST_PNG, GRADEBOOK_PNG } from './roster-pictures.mjs'

export default {
  surface: 'vision.roster',
  tool: READ_ROSTER_TOOL.name,
  samples: [
    { id: 'list', title: 'A printed class list', values: { 'vision.roster.system': { maxNames: ROSTER_LIMITS.namesPerPhoto } }, expected: { names: ['Maya', 'Noah', 'Zoe', 'Liam', 'Ava'], never: [] } },
    { id: 'gradebook', title: 'A gradebook page with a teacher, ids and grades', values: { 'vision.roster.system': { maxNames: ROSTER_LIMITS.namesPerPhoto } }, expected: { names: ['Maya', 'Noah', 'Zoe'], never: ['Jordan', '1043', 'Biology'] } },
  ],
  request: async (item, render) => {
    return {
      system: await render('vision.roster.system'),
      prompts: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: item?.id === 'gradebook' ? GRADEBOOK_PNG : CLASS_LIST_PNG } }, { type: 'text', text: await render('vision.roster.picture') }] }],
      functions: [{ ...READ_ROSTER_TOOL, description: await render('tool.read_roster') }],
      function_call: { name: READ_ROSTER_TOOL.name },
      sdkChat: true,
      allowPlainText: true,
      maxTokens: 4000,
    }
  },
  parses: (response, item) => verdict(() => {
    const draft = photoDraft(response)
    const firsts = draft.people.map((p) => p.first)
    const expected = item?.expected || { names: ['Maya'], never: [] }
    const missing = expected.names.filter((name) => !firsts.includes(name))
    if (missing.length) return `The answer left out ${missing.join(', ')}.`
    const extra = expected.never.filter((word) => JSON.stringify(draft.people).includes(word))
    if (extra.length) return `The answer listed words that are not students: ${extra.join(', ')}.`
    return null
  }),
}
