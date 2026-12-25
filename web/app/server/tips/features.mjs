import { SPATIAL, STUDIO, productOn, visualPaths, visualActions } from './visuals.mjs'
import { firstFor, examples } from './interests.mjs'
import { RECIPES } from './recipes.mjs'
import { WORKFLOWS } from './workflows.mjs'
// Each block stands alone, including when images are disabled. Illustrations use invented examples.
// Weights are editorial starting points within a relevant audience, never conversion estimates.
const block = (weight, label, title, line, alt, connect) => ({ weight, label, title, line, alt, connect })
export const FEATURES = {
  start: block(87, 'First deck', 'Give your agent the opening line.',
    'Try “Pitch a Friday night market in three slides.” Let the agent draft the deck, then change the hours and headline right on the slate.',
    'You set the time on a night market slide while the agent lays out the headline.'),
  map: block(89, 'Mind maps', 'See what your idea needs.',
    'Ask your agent to map a night market. Food stalls, music and lighting become separate branches. Drag one closer and add the person who owns it.',
    'The agent connects food, music and lights to a market stall. You rearrange the plan.'),
  plan: block(84, 'Gantt planning', 'Catch the scheduling clash.',
    'Ask for a Gantt plan. When setup runs long, move soundcheck with your cursor and ask the agent what else needs to shift before doors open.',
    'Your cursor moves soundcheck on a timeline that the agent drafted.'),
  edit: block(99, 'Agent handoff', 'Change the part your agent guessed.',
    'Open the slate your agent made. Double-click one note and replace a vague next step with the real one. In this flight plan, “Pick a site” becomes “Crater 07.”',
    'An agent draws a test flight. You replace a placeholder with the chosen landing site.'),
  github: block(65, 'GitHub issues', 'Check the plan against real issues.',
    'Connect GitHub and invite its agent onto a slate. Ask for the open issues blocking launch, then keep the ones your team needs to see.',
    'A GitHub agent brings three flight checks onto the slate for you to review.', 'github'),
  account: block(76, 'Your Slatebox account', 'Keep the work in your own account.',
    'Connect ChatGPT or Claude to your Slatebox account. Ask it to save a slate there, then find it in My slates and keep editing after the chat ends.',
    'You reopen an agent-made flight plan alongside your other projects in My slates.'),
  together: block(95, 'Shared editing', 'Bring a second pair of eyes.',
    'Share the slate with a teammate as an editor. Ask your agent to sketch two options and watch your teammate move the one they prefer into place.',
    'Choose a teammate’s role on the slate you and your agent are building.'),
  zoom: block(87, 'Zoom follow-up', 'Pull one decision out of Zoom.',
    'Connect Zoom and invite its agent. Ask “What did we agree to do after rehearsal?” Review the action items from an available meeting recording and keep the useful ones.',
    'The Zoom agent proposes booking the studio. You keep that task on the slate.', 'zoom'),
  huddle: block(88, 'Audio huddles', 'Talk while you move the pieces.',
    'Ask your agent for a huddle link on the slate. Your team chooses when to join the audio call. Edit the plan together as you talk. Call allowances apply.',
    'Two collaborators move rehearsal to 5 pm during an audio huddle on the agent’s plan.'),
  linear: block(69, 'Linear tasks', 'Turn a note into an assigned task.',
    'Invite your connected Linear agent to draft an issue from a note. Check the title and assignee on the action card before you approve the change.',
    'The agent drafts a Linear task to reserve a van. You review it and approve.', 'linear'),
  present: block(88, 'Presentation mode', 'Take the room along for the ride.',
    'Ask your agent for a route map, then press Present. Start with the whole network and zoom in on the one stop where a later bus could change someone’s commute.',
    'A bus moves along the route your agent drew as you advance the presentation.'),
  poll: block(81, 'Live polls', 'Give the audience a vote.',
    'Ask your agent to suggest three choices. Run a phone poll on the slate and reveal the tally together. Which departure time wins the last bus home?',
    'Votes from the audience lift midnight above the other departure times.'),
  slides: block(74, 'Google Slides', 'Hand over an editable deck.',
    'Once you and your agent have arranged the frames, connect Google Drive and export to Google Slides. Your teammate can take the deck to the next meeting.',
    'The presentation you planned with the agent moves into Google Slides.', 'googledrive'),
  course: block(94, 'Course builder', 'Build a lesson around one question.',
    'Give your agent a question like “How does pollen travel?” Start a course from your slate, then try the draft as a learner before you publish.',
    'An agent maps a bee’s trip between flowers while you shape the lesson.'),
  quiz: block(86, 'Knowledge checks', 'Let learners guess first.',
    'Ask your agent for a question with a tempting wrong answer. Try it yourself, then revise the explanation that appears after a learner chooses.',
    'You test an agent-written question about nectar and pollen, then reveal the answer.'),
  notion: block(70, 'Notion pages', 'Put your source notes to work.',
    'Invite the Notion agent to bring in a page you can access. Ask it to group the ideas by section and keep only the notes that belong in the lesson.',
    'The Notion agent breaks a page into three teaching points for you to arrange.', 'notion'),
  infographic: block(91, 'Infographics', 'Make the difference visible.',
    'Give your agent three numbers and a question. “Bike 18 minutes, bus 24, car 30. Which commute is quickest?” Ask for a one-page infographic, then check the labels.',
    'The agent draws three commute times and you check the numbers on the chart.'),
  compare: block(72, 'Comparison cards', 'Pick the number that matters.',
    'Ask the agent for one card per option, with the same units on each. Move the winner to the front so someone skimming on a phone gets the point.',
    'You highlight the 18-minute bike ride on an agent-made comparison board.'),
  export: block(89, 'PNG export', 'Get a picture right in chat.',
    'Ask your connected agent to export the slate as a PNG and return the download link. Save the image within 15 minutes, then share the file wherever your team works.',
    'Your agent prepares a PNG download of the finished bike comparison.'),
  depth: block(98,'3D view','Raise the stage. Keep the aisle clear.',
    'Try asking your agent, “Turn this floor plan into a 3D stage. Raise the platform and leave a center aisle.” Drag the background to see what the front row will see.',
    'The agent raises a stage and three rows of seats. You orbit the plan to check the aisle.'),
  branch: block(95,'3D presentations','Give one step the spotlight.',
    'Ask your agent for a launch plan with three linked steps. In Present, choose 3D on the step where the team needs to make a decision.',
    'The agent connects Build, Test and Launch. You lift the launch step into view.'),
  space: block(92,'Real-size parts','Make a tag you could hold.',
    'Ask your agent for a 60 mm luggage tag. Select the circle and make it a hole all the way through. Check the real size, then download the STL for a 3D printer.',
    'You set a trail tag to 60 mm. Your agent helps cut a hole for the ring before the STL download.'),
  studio: block(99,'Design Studio','Give the headline room.',
    'Choose a poster. Ask your agent for a two-word headline for a garden party. Try “Night Bloom,” center it above the flowers and add the date.',
    'The agent suggests Night Bloom. You center the title on a flower poster for May 12.'),
  palette: block(94,'Design checks','Can you read the time?',
    'Ask your agent to check the text contrast. Here, the coffee meetup is easy to spot but the time fades into the background. One darker color fixes it.',
    'The agent flags low contrast on a coffee invitation. You switch the time and place to dark violet.'),
  sizes: block(96,'Post and Story sizes','Give the same event a second layout.',
    'Start with a Post and add a Story page. Ask your agent to fit the headline to the taller shape. Keep the date clear of the edges, then download both designs.',
    'An agent fits a festival announcement to a tall Story while you compare it with the original Post.'),
}
for (const [id, feature] of Object.entries(FEATURES)) feature.asset = 'duet-' + id + '.gif'
for (const id of [...SPATIAL,...STUDIO]) {
  const priority = FEATURES[id].weight
  FEATURES[id] = { ...FEATURES[id], asset:'duet-'+id+'-v2.gif', path:id === 'studio' ? undefined : visualPaths[id],
    action:visualActions[id],
    get weight() { return productOn(id) ? priority : 0 } }
}

// Only reviewed topic groups and destinations can enter the sender. A workflow is
// always a companion. It inherits the lead's seven-day goal and owned-slate URL
// unless a separate, non-mutating destination is listed here.
const offers = {
  diagram:[90,'start edit present'], style:[86,'edit present infographic'], boards:[82,'edit together'],
  history:[73,'edit'], client:[78,'start edit','/profile'], delegation:[86,'edit together'],
  approvals:[75,'edit together','/integrations'], controls:[71,'edit','/profile'], context:[72,'edit','/profile'],
  projects:[79,'together present','/projects'], permissions:[86,'together'], workshop:[85,'together present'],
  comments:[82,'together edit'], listen:[84,'together present'], followup:[83,'together present'],
  formats:[85,'present edit'], library:[81,'start course infographic','/library'],
  classroom:[84,'course','/classes'], progress:[71,'course','/courses/mine'],
  imports:[79,'start edit'], workspace:[80,'course edit','/integrations'],
  design:[87,'infographic present'], architecture:[82,'edit present'], recipes:[74,'edit together','/projects'],
  research:[79,'course infographic','/integrations'], pipeline:[82,'infographic present'],
  tracker:[81,'together edit','/integrations'], evidence:[72,'together present'],
  access:[74,'together','/profile'], hosting:[68,'edit','https://github.com/Slatebox/slatebox#self-host-in-one-command'],
  usage:[71,'edit','/credits'], admin:[79,'infographic'], updates:[65,'edit','/profile'],
}
for (const [id,[weight,topics,path]] of Object.entries(offers)) {
  FEATURES[id] = {...WORKFLOWS[id],weight,path,topics:topics.split(' ')}
}

Object.assign(FEATURES, RECIPES)

// First ID is the primary outcome. The next two are the editorial defaults for previews.
export const SETS = {
  map: ['map','diagram','style','plan','compare','account','library'],
  plan: ['plan','boards','pipeline','projects','diagram','map','account'],
  diagram: ['diagram','map','architecture','style','imports','export','account'],
  workshop: ['workshop','poll','huddle','comments','plan','account','map'],
  quiz: ['quiz','library','map','research','poll','slides','account'],
  account: ['account','client','delegation','recipes','controls','context','library'],
  library: ['library','permissions','controls','workshop','quiz','map','account','history'],
  start: ['start','map','plan','account','compare','export'],
  edit: ['edit','account','github','plan','linear','zoom','huddle','export','map'],
  together: ['together','zoom','huddle','linear','poll','github','plan','account'],
  present: ['present','poll','slides','zoom','huddle','export','map','account'],
  course: ['course','notion','quiz','map','poll','slides','compare','account'],
  infographic: ['infographic','compare','export','map','slides','plan','account'],
  studio: [...STUDIO], depth: [...SPATIAL],
}
for (const [id,f] of Object.entries(FEATURES)) for (const topic of f.topics || []) SETS[topic].push(id)

// These starter emails may include a scoped public example. recipeFits still
// checks publication, matching activity or intent, and any workspace requirements.
for (const [goal,slugs] of Object.entries(examples)) {
  const topic = SETS[firstFor[goal]]
  for (const slug of slugs) {
    const id = 'kit-' + slug
    if (!topic.includes(id)) topic.push(id)
  }
}

// A first diagram can lead into a spatial presentation, and a graphic into a social post.
// Keep these IDs valid for delivered links even if the feature goes back on hold.
const related = {
  map:['branch'], diagram:['branch'], plan:['branch'], start:['branch','sizes'], edit:['branch','sizes'],
  present:['branch','sizes'], infographic:['palette','sizes'], together:['branch'],
}
export const optionsFor = key => [...(SETS[key] || []), ...(related[key] || [])]

export function trio(key, ids = SETS[key]?.slice(0,3)) {
  if (!Array.isArray(ids) || ids.length !== 3 || ids[0] !== key || new Set(ids).size !== 3 ||
    !ids.every(id => optionsFor(key).includes(id))) throw Error('Invalid email combination')
  return ids.map(id => FEATURES[id])
}
