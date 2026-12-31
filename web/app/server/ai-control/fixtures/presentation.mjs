// Test-run samples for presentation planning (surface presentation), as presentations.js sends a
// plan: the system text for the kind of slate, the request with the slate, a brief or a refinement,
// and the createPresentation tool. parses() checks the plan has segments of notes on the slate.
import { PLAN_OUTPUT_TOKENS, PLAN_PART_VALUES, planFunctions, slateValues } from '../../methods/presentationRequest.mjs'
import { toolCallOf, verdict } from './answer.mjs'
import { stepOnScreen } from '../../methods/presentationReply.mjs'
import { POINTS_OUTPUT_TOKENS, pointsFunctions, pointsOutline } from '../../methods/presentationPoints.mjs'

export const LAYOUT = { nodes: [
  { nodeId: 'n1', description: 'Spring launch', metrics: { rotation: 0, bbox: { x: 0, y: 0, width: 200, height: 80 } }, childrenNodes: [
    { nodeId: 'n2', description: 'Book the hall', metrics: { rotation: 0, bbox: { x: 260, y: 0, width: 160, height: 60 } }, childrenNodes: [] },
    { nodeId: 'n3', description: 'Invite 50 people', metrics: { rotation: 0, bbox: { x: 260, y: 120, width: 160, height: 60 } }, childrenNodes: [] },
  ] },
  { nodeId: 'n4', description: 'Budget: 2,000 dollars', metrics: { rotation: 0, bbox: { x: 0, y: 200, width: 160, height: 60 } }, childrenNodes: [] },
] }
const IDS = ['n1', 'n2', 'n3', 'n4']
// An earlier plan and its steps as they play, for a change said while step 3 is on the screen (presentationHold.mjs stepList)
const EARLIER = { segments: [{ nodeIds: ['n1', 'n2'], narrative: 'The launch starts with a hall', duration: 4000, layout: 'group' }, { nodeIds: ['n3', 'n4'], narrative: 'Then fifty people get their invitation, and all of it stays within two thousand dollars', duration: 4000, layout: 'group' }] }
const PLAYED = [{ layout: 'title', nodeIds: IDS }, { layout: 'overview', nodeIds: IDS }, ...EARLIER.segments, { layout: 'finale', nodeIds: IDS }], POINTED = 3
const POINTED_AT = stepOnScreen(PLAYED, POINTED, PLAYED.map(({ layout, nodeIds }, at) => (layout === 'title' ? [at, 'title'] : layout === 'finale' ? [at, 'ending'] : [at, 'segment', nodeIds])))

const parts = async (render) => ({ segments: await render('presentation.segments'), art: await render('presentation.art') })
const values = (extra = {}) => ({
  'presentation.segments': PLAN_PART_VALUES.segments,
  'presentation.art': PLAN_PART_VALUES.art,
  'presentation.system': parts,
  'presentation.system.dynamic': parts,
  'presentation.system.slides': parts,
  'presentation.system.template': parts,
  'presentation.slate': slateValues(LAYOUT),
  'presentation.user': async (render) => ({ slate: await render('presentation.slate'), isTemplate: Boolean(extra.template), hasScenes: false, scenes: '' }),
  'presentation.brief': async (render) => ({ request: await render('presentation.user'), brief: JSON.stringify(extra.brief || '') }),
  'presentation.refine': async (render) => (extra.pointed ? { message: extra.refine, slateChanged: false, onStep: true, here: POINTED_AT } : { message: extra.refine || '', slateChanged: true, slate: await render('presentation.slate'), onStep: true, here: stepOnScreen([{ layout: 'overview' }, { layout: 'group', nodeIds: ['n1', 'n2'] }], 1) }),
  // create_presentation from a one-line topic (presentations.js planDeckPointsFor): the topic and brief as JSON strings
  'presentation.points.user': { topic: JSON.stringify(extra.topic || ''), hasBrief: Boolean(extra.brief), brief: extra.brief ? JSON.stringify(extra.brief) : '' },
})
const sample = (id, title, extra) => ({ id, title, ...extra, values: values(extra) })

export default {
  surface: 'presentation',
  tool: 'createPresentation',
  samples: [
    sample('launch', 'A small launch plan', {}),
    sample('dynamic', 'A dynamic, visual slate', { system: 'presentation.system.dynamic' }),
    sample('slides', 'A slate laid out like slides', { system: 'presentation.system.slides' }),
    sample('template', 'A slate made from a template', { system: 'presentation.system.template', template: true }),
    sample('brief', 'With the presenter\'s brief', { brief: 'Focus on the budget' }),
    sample('refine', 'A refinement of an earlier plan', { refine: 'Make it three segments' }),
    sample('step', 'A change to the step on the screen', { refine: 'The words are too long here, make them shorter', pointed: true }),
    sample('depth', 'A slate whose steps may rise into 3D', { depth: true }),
    sample('points', 'A topic alone: plan its points', { points: true, topic: 'Why our team should adopt OKRs' }),
    sample('pointsBrief', 'A topic alone, with a brief', { points: true, topic: 'Moving our servers to Linux', brief: 'For the leads, keep it short' }),
    sample('pointsLooks', 'A topic alone, drawn as places with shapes of their own', { points: true, depth: true, topic: 'Why our team should adopt OKRs' }),
  ],
  // a topic alone is planned with planPoints; every other sample plans the slate with createPresentation
  toolFor: (s) => (s.points ? 'planPoints' : 'createPresentation'),
  request: async (s, render) => {
    if (s.points) {
      const tool = await render('tool.plan-presentation-points')
      return {
        system: s.depth ? `${await render('presentation.points')} ${await render('presentation.points.looks')}` : await render('presentation.points'),
        prompts: [{ role: 'user', content: [{ type: 'text', text: await render('presentation.points.user') }] }],
        functions: pointsFunctions(() => tool, { looks: Boolean(s.depth) }),
        function_call: { name: 'planPoints' },
        maxTokens: POINTS_OUTPUT_TOKENS,
      }
    }
    const user = s.brief ? await render('presentation.brief') : await render('presentation.user')
    const init = { role: 'user', content: [{ type: 'text', text: user }] }
    const prompts = s.refine
      ? [init, { role: 'assistant', content: s.pointed ? JSON.stringify(EARLIER) : 'An earlier plan.' }, { role: 'user', content: [{ type: 'text', text: await render('presentation.refine') }] }]
      : [init]
    const texts = {}
    for (const id of ['tool.create-presentation', 'tool.create-presentation.image-query', 'tool.create-presentation.image-prompt', 'tool.create-presentation.image-why', 'tool.create-presentation.changes', 'tool.create-presentation.reply', ...(s.pointed ? ['about', 'removed', 'added'].map((id) => `tool.create-presentation.${id}`) : [])]) texts[id] = await render(id)
    return {
      system: s.depth ? `${await render('presentation.system')} ${await render('presentation.depth')}` : await render(s.system || 'presentation.system'),
      prompts,
      functions: planFunctions((id) => texts[id], { solids: Boolean(s.depth), refining: Boolean(s.refine), pointed: Boolean(s.pointed) }),
      function_call: { name: 'createPresentation' },
      maxTokens: PLAN_OUTPUT_TOKENS,
    }
  },
  parses: (response, s) => verdict(() => {
    const call = toolCallOf(response)
    const plan = call?.arguments || response?.json
    // planPoints: at least two sections with a heading, made into the outline that is drawn
    if (call?.name === 'planPoints' || Array.isArray(plan?.sections)) return pointsOutline(plan) ? null : 'Fewer than two sections with a heading came back.'
    // said of the step on the screen: that one alone is meant, and none goes
    if (s?.pointed && (JSON.stringify(plan?.about) !== `[${POINTED}]` || plan.takenOut?.length)) return `It should mean step ${POINTED} alone, and take none out.`
    if (!Array.isArray(plan?.segments) || !plan.segments.length) return 'No segments came back.'
    const onSlate = plan.segments.some((segment) => (segment?.nodeIds || []).some((id) => IDS.includes(String(id))))
    return onSlate ? null : 'No segment names a note on the slate.'
  }),
}
