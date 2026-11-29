'use strict'

const { version } = require('./package.json')
const { version: platformVersion } = require('zapier-platform-core')

const authentication = require('./authentication')
const { addBearer, handleErrors } = require('./lib/api')

const newSlate = require('./triggers/new_slate')
const newComment = require('./triggers/new_comment')
const newBoardCard = require('./triggers/new_board_card')
const agentTaskFinished = require('./triggers/agent_task_finished')
const recipeRunFinished = require('./triggers/recipe_run_finished')
const hidden = require('./triggers/hidden')

const createSlate = require('./creates/create_slate')
const addNotes = require('./creates/add_notes')
const addBoardCard = require('./creates/add_board_card')
const addComment = require('./creates/add_comment')
const askAgent = require('./creates/ask_agent')
const createPresentation = require('./creates/create_presentation')

const findSlate = require('./searches/find_slate')
const findProject = require('./searches/find_project')

const byKey = (...steps) => Object.fromEntries(steps.map((step) => [step.key, step]))

module.exports = {
  version,
  platformVersion,
  authentication,
  beforeRequest: [addBearer],
  afterResponse: [handleErrors],
  triggers: byKey(
    newSlate, newComment, newBoardCard, agentTaskFinished, recipeRunFinished,
    hidden.slate_list, hidden.project_list, hidden.board_list, hidden.lane_list, hidden.note_list, hidden.recipe_list,
  ),
  creates: byKey(createSlate, addNotes, addBoardCard, addComment, askAgent, createPresentation),
  searches: byKey(findSlate, findProject),
  searchOrCreates: {
    find_slate: {
      key: 'find_slate',
      display: {
        label: 'Find or Create Slate',
        description: 'Finds a slate by name, or creates one when none is found.',
      },
      search: 'find_slate',
      create: 'create_slate',
    },
  },
}
