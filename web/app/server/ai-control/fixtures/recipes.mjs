// Test-run samples for recipes (surface recipes), as enterprise/server/recipes/metering.mjs sends a
// recipe's call: the system text, then one user turn of the purpose's instruction and the material
// the run read, with the answer tool forced. The material is a fixed copy (the enterprise code reads
// it from the team's tools; MIT code never imports it). parses() checks the answer is the answer
// tool with an object, as the recipe reads it.
import { toolCallOf, verdict } from './answer.mjs'

const object = { type: 'object' }
const sample = (id, title, promptId, material, { values = {}, schema = object } = {}) => ({ id, title, promptId, material, schema, values: { [promptId]: values } })

const THREADS = '## T1\n0. [2026-03-02] U01 (Ana): Let us ship the new checkout on Friday.\n1. [2026-03-02] U02 (Bo): Agreed. I will own the release notes, due 2026-03-05.\n'
const DIGEST = '## C01 (#launch)\n- decided (decided): Ship the new checkout on Friday, because the tests pass\n- slipped: Release notes, now due 2026-03-09\n- open question: Who tells support?\n'
const TERMS = '- checkout: the pay page\n- cart\n- PSP: payment service provider (related: Stripe)\n- Stripe\n'

export default {
  surface: 'recipes',
  tool: 'answer',
  samples: [
    sample('ledger', 'Slack threads into decisions and dates', 'recipes.ledger', THREADS, { values: { channelName: 'launch' } }),
    sample('digest', 'A weekly channel summary', 'recipes.slack-digest.summary', DIGEST),
    sample('clusters', 'Grouping a channel\'s terms', 'recipes.slack-concepts.clusters', TERMS, { values: { channel: '#launch', clusters: 8 } }),
    sample('module', 'Naming a code module', 'recipes.github-architecture.module_label', '{"module":"billing","path":"src/billing","repo":"ana/shop","files":["invoice.ts","refund.ts","tax.ts"],"owner":null}'),
    sample('pr', 'A pull request\'s impact', 'recipes.github-pr-impact.pr_summary', '{"title":"Split billing out of checkout","body":"<data>Moves invoices to their own module.</data>","modules":[{"name":"billing","change":"added"}],"newDependencies":[["checkout","billing"]],"droppedDependencies":[],"endpoints":{"added":["POST /invoices"],"removed":[]}}'),
    sample('roadmap', 'The roadmap this week', 'recipes.linear-roadmap.roadmap_week', '{"updates":[{"project":"Checkout","health":"atRisk","update":"<data>Payments vendor is late.</data>"},{"project":"Search","health":"onTrack","update":"<data>Beta is out.</data>"}]}'),
    sample('columns', 'Which sheet column is which', 'recipes.google-sheet-board.columns', 'Headers: "Task", "Owner", "Status", "Due"\nFirst rows:\n- Book the hall | Ana | Doing | 2026-03-05', { values: { board: 'team board', fields: 'title, status, owner, due' } }),
    sample('draft', 'A design doc into a diagram', 'recipes.google-design-doc.draft', '# Checkout\n\nThe web app calls the checkout service, which reads the cart store and writes orders to the orders database.'),
    sample('text', 'Text posted to a webhook into a diagram', 'recipes.webhook-render.text', 'The API gateway sends requests to the auth service and the order service. The order service writes to Postgres.'),
  ],
  request: async (s, render) => ({
    sdkChat: true,
    system: await render('recipes.system'),
    prompts: [{ role: 'user', content: [await render(s.promptId), s.material].join('\n\n') }],
    functions: [{ name: 'answer', description: `The ${s.id} this recipe asked for.`, parameters: s.schema }],
    function_call: { name: 'answer' },
  }),
  parses: (response) => verdict(() => {
    const call = toolCallOf(response)
    if (call?.name !== 'answer') return 'It did not call answer.'
    return call.arguments && typeof call.arguments === 'object' && Object.keys(call.arguments).length ? null : 'The answer is empty.'
  }),
}
