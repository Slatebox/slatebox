// The request that names a walkthrough's chapters and writes its summary (surface walkthrough): the
// registry's text (ai-control/prompts/walkthrough.mjs), what was said as one data variable, and the one
// tool the text model answers with. Pure: meteor.js sends it through req; the golden recorder and the
// AI control samples build it the same way.
import { promptText } from '../ai-control/prompts/index.mjs'

export const SUMMARY_FEATURE = 'walkthrough'
export const SUMMARY_TOOL_NAME = 'name_walkthrough'

/** The tool: a summary and a title per chapter index. */
export const summaryTool = (description = promptText('tool.name_walkthrough')) => ({
  name: SUMMARY_TOOL_NAME,
  description,
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['summary', 'chapters'],
    properties: {
      summary: { type: 'string', minLength: 1, maxLength: 900 },
      chapters: {
        type: 'array',
        maxItems: 400,
        items: {
          type: 'object', additionalProperties: false, required: ['index', 'title'],
          properties: { index: { type: 'integer', minimum: 0 }, title: { type: 'string', minLength: 1, maxLength: 80 } },
        },
      },
    },
  },
})

/** input: walkthroughs.mjs summaryInput's. → what req sends (with sdkChat, feature and userId added by the caller). */
export function summaryRequest(input) {
  return {
    system: promptText('walkthrough.summary.system'),
    prompts: [{ role: 'user', content: [{ type: 'text', text: promptText('walkthrough.summary.user', { walkthrough: JSON.stringify(input) }) }] }],
    functions: [summaryTool()],
    function_call: { name: SUMMARY_TOOL_NAME },
  }
}
