import { STUDIO, visualFamily } from './visuals.mjs'
import { RECIPES } from './recipes.mjs'
import { sceneFor } from './scenes.mjs'
import { WORKFLOWS, relatedDemo } from './workflows.mjs'
import { FEATURES, SETS, optionsFor } from './features.mjs'

// A searchable map of tasks in the UI. Server actions and connectors are read from their
// live registries separately. Neither credentials nor connected accounts enter the catalog.
const families=[
 ['Canvas','README.md','Get an idea into editable form','Infinite canvas|Blank slate|Guided first slate|Mind maps|Concept maps|Flowcharts|Architecture diagrams|Connected notes|Arrow shorthand|Shapes and icons|Images and media|Drawing|Labels and connectors|Slate style|Frames|Smart boards|Gantt plans|Budgets|Pipelines|Retrospectives|Smart component creation|Component refinement|Undo and redo|Version history|Trash and recovery|Offline device copies'],
 ['Agent teamwork','docs/agent-tools-cloud.md','Co-create and review work with an agent','ChatGPT via MCP|Claude connector|Claude Code|Cursor|VS Code|Remote MCP|Local MCP|Command line|REST API|Typed tools|Named cursors|Assign agent tasks|Invite outside agents|Custom MCP server|Review requested tools|Automatic invitations|Task suggestions|Keep or discard suggestions|Approve external changes|Team agent policy|Bring your own AI key|Agent drafting limits|Model selection|Personalization from connected tools|About you'],
 ['People and teams','docs/sharing-safety.md','Invite a person while preserving ownership','Guest collaboration|My slates in a personal account|Team spaces|Projects and folders|Link roles|Invite by email|Access requests|Revoke links|Protected sharing|Presence|Threaded comments|Private ideas|Reveal and cluster ideas|Timed activities|Hidden votes|Reveal results|Decision workshops|QR and phone participation|Moderated audience questions|Live rooms|Follow a presenter|Share a template|Embed a slate'],
 ['Calls','docs/live.md','Keep decisions beside the conversation','Audio huddle|Video huddle|Agent-created Join link|Listen to this huddle|Listen to a browser tab|Microphone input|Google Meet tab audio|Microsoft Teams tab audio|Zoom tab audio|Zoom agent for meetings and recordings|Native Zoom panel|Past Zoom meeting import|Listen with participant notice|Live recap|Meeting map|Decision capture|Open questions|Action review|Push call actions to a tracker|Meeting history|Listening opt-out'],
 ['Present and publish','docs/export.md','Show the result or send a file','Presentation from a slate|Title cards|Spotlights|Reveals|Speaker notes|Presenter view|Presentation coach|Live presentation|Walkthroughs|Infographic creation|Infographic edits|Infographic export|PDF|PNG|SVG|PowerPoint|draw.io export|Excalidraw export|Mermaid export|Agent download link (15 minutes)|Google Drive save|Google Docs export|Google Slides export|Send to Canva|Brand kit|Public Library|Fork a Library example|Publish a component'],
 ['Learning','docs/courses.md','Build and deliver a lesson','Course from a slate|Course from a topic|Course resources|Interactive steps|Agent revisions|Course preview|Knowledge checks|Learner exercises|Lesson progress|Recall and practice|Live class activities|Class codes|Assignments|Publish a course|Course catalog|Course reports|Certificates|Training evidence|Team learning rules|Google Classroom|School Google sign-in|School Microsoft sign-in|Roster sync|LTI platforms|Educator verification'],
 ['Bring work in','docs/integrations.md','Connect existing work to the canvas','Mermaid import|draw.io import|Visio import|Lucidchart import via file|Excalidraw import|tldraw import|PlantUML import|Google file picker|Google Docs import|Canva import|Miro import|SharePoint|OneDrive|GitHub repo maps|Living architecture drill-down|GitHub sync|Linear synced cards|Slack decisions|Recipes from templates|Custom recipes|Scheduled recipes|Webhook triggers|Zapier connector|n8n nodes|Infrastructure import from AWS|Infrastructure import from Azure'],
 ['Trust and deployment','docs/security-architecture.md','Control data and access','Account verification|Magic links|Passkeys|OAuth tokens|API keys and scopes|Team SSO|SCIM|Signed-off versions|Attestations|Evidence packages|Audit trail|Audit export|Team export|Team import|Self-hosting|Install registration|Cloud Connect pilot|Self-host updates|Desktop app|Organization branding|Model provider configuration|Usage metering|Team billing|AI spending controls|Data removal|Feedback|Admin messages|Growth reporting|Email history|Email preferences']
]
const associated = {
  'Mind maps':'map', 'Gantt plans':'plan', 'Named cursors':'edit', 'Guest collaboration':'together',
  'My slates in a personal account':'account', 'Claude connector':'account', 'ChatGPT via MCP':'account',
  'Agent-created Join link':'huddle', 'Audio huddle':'huddle', 'Zoom agent for meetings and recordings':'zoom',
  'Presentation from a slate':'present', 'Google Slides export':'slides', 'Infographic creation':'infographic',
  'Course from a slate':'course', 'Knowledge checks':'quiz', 'QR and phone participation':'poll',
  'Agent download link (15 minutes)':'export', PNG:'export', 'Keep or discard suggestions':'edit',
}
export function catalog({ methods, cards, destinations, builtins = [] }) {
  const list = []
  function add(kind, id, group, name, detail, gate, demo) {
    list.push({ kind, id, group, name, detail, gate, demo: demo || null, related: demo ? null : relatedDemo(kind,id) || null })
  }
  for (const [id, c] of Object.entries(FEATURES)) {
    if (RECIPES[id]) {
      const keywords = c.slug === 'soc-2-path-in-8-steps' ? 'SOC2 audit readiness' :
        c.slug === 'web-app-security-risks-2025' ? 'websecurity web security' :
        c.slug === 'wrapped-3d' ? 'Spotify Wrapped recap' : ''
      add('Recipes',id,c.group,c.label,[c.line,c.audience,keywords].join(' '),c.weight ? 'Team member' : 'On hold',id)
      continue
    }
    add(WORKFLOWS[id] ? 'Workflow demos' : 'Email demos',id, SETS[id] ? 'Lead' : 'Companion',c.label,c.line,c.weight ? 'Campaign' : 'On hold',id)
  }
  // A new public template should be visible to the editor even between releases.
  // It needs a reviewed audience, link and illustration before it can enter a message.
  const known = new Set(Object.values(RECIPES).map(f=>f.itemId))
  for (const item of builtins) {
    if (item.origin !== 'builtin' || item.status !== 'published' || known.has(item._id) ||
        !['recipe','course'].includes(item.kind) || !/^builtin-(recipe|course)-[a-z0-9-]+$/.test(item._id)) continue
    list.push({kind:'Recipes',id:item._id,group:item.kind === 'course' ? 'Course' : 'Automation',
      name:item.title,detail:'Published in the Library. Add an audience and a unique demo before sending.',
      gate:'Review needed',demo:null,related:null})
  }
  for (const [group,src,value,names] of families) for (const name of names.split('|')) {
    const gate = /Native Zoom|Past Zoom/.test(name) ? 'Zoom rollout' : name.includes('Cloud Connect') ? 'Pilot' :
      group === 'Calls' ? 'Check access and allowance' : 'Check role and setup'
    add('Features',name,group,name,value+' · '+src,gate,associated[name])
  }
  for (const c of cards) {
    const demo = Object.keys(FEATURES).find(key => FEATURES[key].connect === c.id)
    add('Integrations', c.id, 'Connect', c.name, c.job || c.name, c.ready === false ? 'Setup needed' : c.ready ? 'Available to connect' : 'Check setup', demo)
  }
  for (const d of destinations) add('Compliance',d.id,'Evidence',d.name,'Send a signed-off version for review.','Requires setup')
  for (const m of methods) add('Agent actions',m.name,m.name.split('.')[0],m.title,String(m.summary||m.title).slice(0,320),m.kind)
  const index = new Map(methods.map(m=>[m.name,m]))
  for (const row of list) {
    const scene = sceneFor(row,index.get(row.id))
    if (scene) row.scene = scene
  }
  return list
}

export function decorate(items, config, available) {
  return items.map(row => {
    const f = row.demo && FEATURES[row.demo]
    if (!f) {
      const sample = row.related && (WORKFLOWS[row.related] || FEATURES[row.related])
      if (!sample?.asset) return row
      return { ...row, demoName:sample.label, copy:sample.line, headline:sample.title, alt:sample.alt,
        asset:sample.asset, active:false, editable:false }
    }
    const active = !!f.weight && available(row.demo)
    const visible = f.weight && (!STUDIO.includes(row.demo) || active)
    return { ...row, demoName:f.label, copy: f.line, headline: f.title, alt: f.alt, asset: visible ? f.asset : null,
      ...(visualFamily(row.demo) && {gate:active ? 'Campaign' : 'On hold'}),
      ...(RECIPES[row.demo] && { audience:f.audience, librarySlug:active && f.itemId ? f.slug : null }),
      active, priority: config.weights?.[row.demo] ?? f.weight, editable: active && row.demo !== 'edit',
      topics: Object.keys(SETS).filter(key => optionsFor(key).includes(row.demo)).map(key => FEATURES[key].label) }
  })
}
