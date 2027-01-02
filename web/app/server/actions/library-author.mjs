// The library's writes for everyone: use an item (fork it, or add a component to a slate), branch
// a component into a builder slate, save and submit your own, withdraw, discard, and write in an
// item's thread. None of it is charged.
import { TABLETOPS } from '../../imports/api/common/learn/team-tabletops.mjs'
import { defineAction } from './registry.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { inTeamOf } from '../teams/named-team.mjs'
import { audienceInput, integrationInputs, itemRef, kindInput, kindOrInfographicInput, messageInput, metaInputs, object, recipeInputs, statusOutput, versionInput } from './library-schemas.mjs'

const write = { kind: 'write', toolset: 'library', idempotency: 'optional', replay: 'stored' }

export const libraryFork = defineAction({
  ...write,
  id: 'library.fork',
  title: 'Use a library item',
  description:
    'Use a library item: a slate or presentation becomes a new private slate of yours (a presentation with its deck), a smart component goes onto a new slate, or beside the boards of a slate you can edit (targetShareId; a slate holds up to 8 boards, past that 409 component_opens_new_slate; an agent gets 423 agents_paused while people there paused agents), a recipe is added to one of your projects (projectId) as a draft that waits for your own picks (slots) and connections (missing): nothing of its author\'s comes along, and a course starts as a new project of yours with every step\'s slate and the course on it (projectId; sign-in needed; preview gives its path). The copy remembers where it came from. Preview first to see the board and where it goes (canvas); save makes it. topic names the board ("Retro: Q3 launch").',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  modes: ['save', 'preview'],
  mounts: { ddp: true, http: { method: 'POST', path: '/library/{itemId}/fork', operationId: 'forkLibraryItem' } },
  input: object({
    itemId: itemRef,
    version: versionInput,
    tabletop: { type: 'string', enum: TABLETOPS.map(s => s.id), description: 'Built-in ransomware tabletop only. Choose a team simulation project instead of copying the full course.' },
    name: { type: 'string', minLength: 1, maxLength: 200, description: 'The new slate\'s name (the item\'s title by default).' },
    targetShareId: { ...shareIdInput, description: 'A smart component only: the slate to add it to (one you can edit).' },
    expectedRevision: { type: 'integer', minimum: 0, description: 'With targetShareId: the slate revision you read; a slate changed since is refused with 409 slate_changed.' },
    topic: { type: 'string', minLength: 1, maxLength: 100, description: 'A smart component only: what it is about, which names its board.' },
    projectId: { type: 'string', minLength: 1, maxLength: 80, pattern: '^[A-Za-z0-9_:.-]+$', description: 'A recipe only: the project it keeps up to date (one you edit).' },
  }, ['itemId']),
  output: {
    type: 'object',
    properties: {
      shareId: { type: ['string', 'null'], description: 'The slate it went to (null in a preview that would make a new slate).' },
      url: { type: 'string', description: 'A slate, presentation or infographic slate copied: the copy\'s own canvas (/canvas/<shareId>), under My slates.' },
      title: { type: 'string', description: 'The copy\'s name (the item\'s title unless you named it).' },
      revision: { type: 'integer' }, boardId: { type: 'string' }, itemId: { type: 'string' }, version: { type: 'integer' },
      canvas: { type: 'object', description: 'A component preview: { workshop, origin } as the canvas draws it.' },
      name: { type: 'string' }, notes: { type: 'integer' },
      instanceId: { type: 'string', description: 'A recipe: the draft added to your project.' },
      slots: { type: 'array', items: { type: 'object' }, description: 'A recipe: what to pick before it turns on.' },
      missing: { type: 'array', items: { type: 'object' }, description: 'A recipe: integrations to connect first, with where Connect goes.' },
      card: { type: 'array', items: { type: 'object' }, description: 'A recipe preview: its When, Reads, Keeps and Posts lines.' },
      projectId: { type: 'string', description: 'A course: the project it started in (learn.progress takes it).' },
      course: { type: 'object', description: 'A course preview: its title, minutes, badge and path ({ stepId, kind, title, parentStepId? }).' },
    },
    required: ['shareId', 'itemId', 'version'],
  },
  tool: { name: 'use_library_item', title: 'Use a library item', description: 'Copy a slate or presentation from the shared library into a new private slate, add a smart component (a board with rules, such as a retro) to a slate, add a recipe to one of your projects to pick and turn on, or start a course in a new project.' },
  handler: (principal, input, { deps, mode }) => deps.library.fork(principal, input, { mode }),
})

export const libraryBranch = defineAction({
  ...write,
  id: 'library.branch',
  title: 'Branch off a component',
  description:
    'Start building a smart component on a new private slate (a builder slate): a copy of a library component to change (itemId), or an empty one (itemId "new"). Grow it by chat and with the controls on the board, then library.saveDraft and library.submit. A branch keeps its parent\'s category.',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/library/{itemId}/branch', operationId: 'branchLibraryComponent' } },
  input: object({ itemId: { ...itemRef, description: 'The component to branch off, or "new" for an empty builder slate.' }, version: versionInput }, ['itemId']),
  output: { type: 'object', properties: { shareId: { type: 'string' }, revision: { type: 'integer' } }, required: ['shareId'] },
  tool: { name: 'branch_library_component', title: 'Branch off a smart component', description: 'Start your own smart component on a new slate: a copy of one from the library to change, or an empty one (itemId "new").' },
  handler: (principal, input, { deps }) => deps.library.branch(principal, input),
})

export const librarySaveDraft = defineAction({
  ...write,
  id: 'library.saveDraft',
  title: 'Save a component',
  description:
    'Save to the library: the board of your builder slate (library.branch) as your own smart component, or (kind recipe) one of your recipes (instanceId) or a spec from recipes.draft, its spec only: never its picks, permissions, webhooks or secrets. It stays private to you: share it with library.setAudience (your team at once, or everyone after review). The first save makes the item; later saves update it (itemId, or the builder slate or recipe remembers it). A component needs a category before it is submitted; a branch keeps its parent\'s (another is refused with 409 category_locked).',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/library/drafts', operationId: 'saveLibraryDraft' } },
  input: object({
    kind: { type: 'string', enum: ['component', 'recipe'], description: 'component (by default): a builder slate\'s board; recipe: a recipe or its spec.' },
    shareId: { ...shareIdInput, description: 'kind component: the builder slate.' },
    boardId: { type: 'string', pattern: '^[a-z0-9]{1,12}$', description: 'The board on the builder slate (main by default).' },
    itemId: itemRef,
    ...recipeInputs,
    ...metaInputs,
  }),
  output: statusOutput,
  tool: { name: 'save_library_draft', title: 'Save to the library', description: 'Save your smart component, or one of your recipes, to the library: private to you, shared with your team, or sent for review to share with everyone.' },
  handler: (principal, input, { deps }) => deps.library.saveDraft(principal, input),
})

export const librarySubmit = defineAction({
  ...write,
  id: 'library.submit',
  title: 'Submit to the library',
  description:
    'Send something of yours for review, to be published in the shared library: a smart component or a recipe you saved (itemId; recipes: 3 a day), a slate you own or administer (shareId; kind presentation sends its deck too; a slate or infographic sends its presentation along only when it is already published, or when withPresentation is true; an unpublished deck is never sent by default; kind infographic takes a slate that holds an infographic, else 409 not_infographic), or a custom MCP server you connected (kind integration, integrationId: approved, it is offered to everyone in Connect an integration; its address and words become public, never your sign-in). A presentation or infographic is published at once, as a public course is: once it passes the content rules (422 content_policy refuses harmful material) and the quality, credit and author checks, it is in the library under New, on its own page and in library.list, but search engines and agents do not index it until an administrator does (indexed false); one that misses a check (personal data, facts that do not check out, a deck with no steps, an author with no name or an unverified email, a copy of someone else\'s item) is published link only and waits in review for the library (listing.state in_review: tell the person it is in review, never that it was refused). Smart components, slates, recipes and integrations are reviewed first: once approved anyone can find, use and change them. Everything is shared under CC BY 4.0. Sending a published item again proposes an update; the published version stays until the update is approved (a presentation or infographic publishes the new version at once and is indexed again only by an administrator). Up to 10 a day. A guest must sign up first (403 sign_in_to_publish). The person agrees first.',
  scope: 'slates:share',
  principals: ['person', 'guest', 'agent'],
  confirm: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/library/submissions', operationId: 'submitToLibrary' } },
  input: object({
    kind: kindOrInfographicInput,
    itemId: itemRef,
    shareId: shareIdInput,
    ...metaInputs,
    ...integrationInputs,
    withPresentation: { type: 'boolean', description: 'kind slate or infographic: true sends the slate\'s presentation along (your latest deck, or its published one), so people can play it and a copy brings it; false leaves it out. Left out, only a presentation that is already published goes; an unpublished deck is never sent unless you pass true. library.mine with shareId says whether there is one and whether it is published.' },
    note: { ...messageInput, description: 'A note for the reviewer: the first message of the item\'s thread.' },
  }, ['kind']),
  output: statusOutput,
  tool: { name: 'submit_to_library', title: 'Submit to the library', description: 'Publish your presentation or infographic to the shared library (public at once, indexed only once an administrator indexes it), or send your smart component, recipe or slate for review. The person agrees first.' },
  handler: (principal, input, { deps }) => deps.library.submit(principal, input),
})

export const librarySetAudience = defineAction({
  ...write,
  id: 'library.setAudience',
  title: 'Choose who sees a library item',
  description: 'Who sees one of your library items: private (only you), team (everyone in your team, at once and without review: the same trust as sharing a project; it needs a team, and the team\'s admins can take it back), or public (sent for review as library.submit; once approved anyone can find, use and change it, under CC BY 4.0). Any kind but integration. A team admin may set private on an item shared with their team.',
  scope: 'slates:share',
  principals: ['person', 'agent'],
  confirm: true,
  mounts: { ddp: true, http: { method: 'POST', path: '/library/{itemId}/audience', operationId: 'setLibraryAudience' } },
  input: object({ itemId: itemRef, audience: audienceInput, note: { ...messageInput, description: 'public only: a note for the reviewer.' } }, ['itemId', 'audience']),
  output: statusOutput,
  tool: { name: 'library_set_audience', title: 'Choose who sees a library item', description: 'Keep a library item to yourself, share it with your team, or send it for review to share it with everyone. The person agrees first.' },
  // shared with the team: the one the page shows, or the one the token was made in
  handler: (principal, input, ctx) => ctx.deps.library.setAudience(principal, input, { inTeam: inTeamOf(principal, ctx, { here: true }) }),
})

export const libraryWithdraw = defineAction({
  ...write,
  id: 'library.withdraw',
  title: 'Withdraw',
  description: 'Take back your submission before it is reviewed (it is a draft again), or take your published item out of the library (copies people made stay theirs).',
  // It never widens who sees anything (slates:share would hold it for a yes as if it did).
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/library/{itemId}/withdraw', operationId: 'withdrawLibraryItem' } },
  input: object({ itemId: itemRef }, ['itemId']),
  output: statusOutput,
  tool: { name: 'withdraw_library_item', title: 'Withdraw a library item', description: 'Take back your library submission before review, or take your published item out of the library.' },
  // An agent's call that takes the whole item out waits for the person; one that takes back an update or a submission does not.
  peek: (principal, input, { deps }) => deps.library.wouldTakeOut(principal, input),
  handler: (principal, input, { deps }) => deps.library.withdraw(principal, input),
})

export const libraryDiscard = defineAction({
  ...write,
  id: 'library.discard',
  title: 'Discard a draft',
  description: 'Delete your own draft library item (never submitted, or withdrawn). Its builder slate stays.',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  mounts: { ddp: true, http: { method: 'DELETE', path: '/library/{itemId}', operationId: 'discardLibraryDraft' } },
  input: object({ itemId: itemRef }, ['itemId']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, discarded: { type: 'boolean' } }, required: ['itemId', 'discarded'] },
  tool: { name: 'discard_library_draft', title: 'Discard a library draft', description: 'Delete one of your own draft library items.' },
  handler: (principal, input, { deps }) => deps.library.discard(principal, input),
})

export const libraryComment = defineAction({
  ...write,
  id: 'library.comment',
  title: 'Write in the thread',
  description: 'Write in a library item\'s review thread: its author and the reviewers read it.',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  mounts: { ddp: true, http: { method: 'POST', path: '/library/{itemId}/comments', operationId: 'commentOnLibraryItem' } },
  input: object({ itemId: itemRef, message: messageInput }, ['itemId', 'message']),
  output: { type: 'object', properties: { itemId: { type: 'string' }, eventId: { type: 'string' } }, required: ['itemId', 'eventId'] },
  tool: { name: 'comment_on_library_item', title: 'Write in a library thread', description: 'Write to the reviewer (or, as a reviewer, to the author) in a library item\'s thread.' },
  handler: (principal, input, { deps }) => deps.library.comment(principal, input),
})

export default [libraryFork, libraryBranch, librarySaveDraft, librarySubmit, librarySetAudience, libraryWithdraw, libraryDiscard, libraryComment]
