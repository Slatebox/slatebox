// Schemas shared by the slate actions. They are registry components: the OpenAPI document
// publishes them under #/components/schemas and the tool contract inlines them.
// (first: the design studio's fonts, where it is on, are in the list the plan's schema is written from)
import '../../imports/api/common/design/fonts/offer-here.mjs'
import { CONNECTOR_KEYS, NODE_KEYS, SLATE_KEYS, slateOperationPlanSchema } from 'slateboxjs/operations'
// The plans' edits and rule keys join the engine's table as the rules load: load them before reading it.
import 'slateboxjs/workshops/rules'
import { describeWorkshopEdits, WORKSHOP_BOARD_KINDS } from 'slateboxjs/workshops/model'
import { catalog } from 'slateboxjs/catalog'
import { withoutSolids } from '../common/solid-fields.mjs'
import { describedHere } from '../common/design-fields.mjs'

const text = { type: 'string' }
const object = { type: 'object' }
const number = { type: 'number' }
const nullableText = { type: ['string', 'null'] }
const revision = { type: 'integer', minimum: 0 }
const stringList = { type: 'array', items: text }
const record = (properties, required = Object.keys(properties)) => ({
  type: 'object',
  properties,
  required,
})
const sceneOrder = {
  type: 'array',
  minItems: 2,
  // A quiz board's tray and its 5 columns (a confidence scale): 6.
  maxItems: 6,
  uniqueItems: true,
  items: { type: 'string', minLength: 1 },
  description:
    'All lane or station IDs exactly once, in presentation order. Board positions and routes stay intact.',
}
const mapText = (maxLength) => ({
  type: 'string',
  minLength: 1,
  maxLength,
  pattern: '^[^<>\\x00-\\x1f]+$',
})
const mapEdit = (kind, fields) => ({
  ...onBoard(record({ kind: { const: kind }, ...fields, outcome: mapText(160), expectedRevision: revision })),
  additionalProperties: false,
})
// Which board of the slate a workshop operation is for: optional on a slate of one board, required on a
// slate of several (400 board_required, with the boards). slates.get lists them (boards[].id).
export const boardIdInput = { type: 'string', pattern: '^[a-z0-9]{1,12}$', description: 'The board (slates.get boards[].id; main is the first). Required when the slate holds several boards.' }
const onBoard = (schema) => ({ ...schema, properties: { ...schema.properties, boardId: boardIdInput } })
const onePlan = (items) => record({
  message: { type: 'string', minLength: 1 },
  operations: { type: 'array', minItems: 1, maxItems: 1, items },
})

// One edit of workshop_edits: the engine's own table (describeWorkshopEdits), each with the
// boards that take it. A board's read lists the ones it takes (workshop.edits).
const workshopEdit = {
  oneOf: describeWorkshopEdits().map(({ schema, boards }) => ({
    ...schema,
    description: schema.description + ' Boards: ' + boards.join(', ') + '.',
  })),
}

export const shareIdInput = {
  type: 'string',
  minLength: 1,
  maxLength: 80,
  pattern: '^[A-Za-z0-9_-]+$',
  description: 'The slate ID from its address: /canvas/<shareId>.',
}
export const inviteRole = { type: 'string', enum: ['read', 'comment', 'edit'] }
export const inviteId = { type: 'string', pattern: '^[a-f0-9]{32}$' }
export const ref = (name) => ({ $ref: '#/components/schemas/' + name })

// With 3D's keys in (note key solid, slate key space3d) and the design studio's (note keys page and design);
// slateComponentsFor leaves each pair out while it is off.
const everyComponent = {
  // The published plan: a shape is a name or a custom shape {name, d, fillRule, ref} (the model
  // tool SLATE_OPERATION_TOOL lists names only).
  CanvasPlan: slateOperationPlanSchema(),
  WorkshopMovePlan: onePlan({
    ...onBoard(record({ kind: { const: 'move_workshop_card' }, cardId: text, laneId: text, expectedRevision: revision,
      override: { type: 'boolean', description: 'True to move it anyway when the board\'s rules refuse it (a 409 move_refused with overridable true), once the person agreed to break that rule. Held for the person to confirm (confirmation_required, rule breaks_board_rule); the card shows who moved it anyway and when.' } },
    ['kind', 'cardId', 'laneId', 'expectedRevision'])),
    additionalProperties: false,
  }),
  WorkshopEditsPlan: {
    ...onePlan({
      ...onBoard(record({
        kind: { const: 'workshop_edits' },
        edits: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: workshopEdit,
          description:
            'Applied in order, all or none, by the rules a person meets on the canvas. Name a card or lane by its id ({id}) or by what people call it ("the Proposal stage"). workshop.edits lists the edits this board takes.',
        },
        expectedRevision: revision,
      })),
      additionalProperties: false,
    }),
    description:
      'Edit a workshop the way people do: add, move, rename and remove cards and lanes. Additions and changes save at once; an edit that removes a card, a lane, a dependency or an outcome waits for the person to agree. A refusal answers 409 edit_refused with the sentence a person sees (details.reason), details.editIndex and the board as it stands; nothing is saved.',
  },
  WorkshopUndoPlan: {
    ...onePlan({
      ...onBoard(record({
        kind: { const: 'undo_workshop_edit' },
        receiptId: { type: 'string', pattern: '^workshop-[0-9a-f]{64}$', description: 'The receiptId a saved workshop edit of yours answered with.' },
        expectedRevision: revision,
      })),
      additionalProperties: false,
    }),
    description:
      'Put the workshop back as it was before one of your saved edits, only while nothing has changed since (otherwise 409 slate_changed with the board as it stands).',
  },
  WorkshopReshapePlan: {
    ...onePlan({
      ...onBoard(record({
        kind: { const: 'reshape_workshop' },
        reshape: {
          ...record({
            as: { type: 'string', enum: ['same', 'lanes'], description: 'same keeps the board\'s kind (the default for a board of plain columns and a launch plan); lanes makes it plain columns (a launch plan, pipeline or budget as a kanban, roadmap or timeline).' },
            title: { type: 'string', minLength: 1, maxLength: 120 },
            lanes: {
              type: 'array', minItems: 2, maxItems: 5, description: 'The new columns in order. from: the id of the current column a new one continues (it keeps its cards, limit and rules).',
              items: record({ label: { type: 'string', minLength: 1, maxLength: 60 }, from: { type: 'string', minLength: 1, maxLength: 64 }, capacity: { type: 'integer', minimum: 1, maximum: 24 } }, ['label']),
            },
            placements: {
              type: 'array', maxItems: 48, description: 'Where each card goes: a card (id or name) and a new column\'s label. A card no placement or from places waits in Unsorted.',
              items: record({ card: { type: 'string', minLength: 1, maxLength: 200 }, lane: { type: 'string', minLength: 1, maxLength: 60 } }, ['card', 'lane']),
            },
          }, ['lanes']),
          additionalProperties: false,
        },
        commands: { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 1000 }, description: 'Limits and rules for the new columns, in the board\'s own sentences ("Set capacity of Q1 to 3").' },
        expectedRevision: revision,
      }, ['kind', 'reshape', 'expectedRevision'])),
      additionalProperties: false,
    }),
    description:
      'Reshape THIS board in place, the way its chat does: new columns (a quarter timeline, roadmap lanes, a kanban), every card moved into them. No card is ever dropped: a card no placement places, or one a column\'s limit has no room for, waits in Unsorted. Columns kept with from keep their rules. The columns it takes away are reported as removals. undo_workshop_edit with its receiptId puts the board back as it was.',
  },
  AddComponentPlan: {
    ...onePlan({
      ...record({
        kind: { const: 'add_component' },
        component: { type: 'string', enum: catalog.map((entry) => entry.id), description: 'The library entry to add (components.list ids). Or name a shared library item with library instead.' },
        library: {
          type: 'object',
          properties: {
            itemId: { type: 'string', minLength: 1, maxLength: 120, pattern: '^[A-Za-z0-9_-]+$', description: 'A smart component from library.list (kind component), or one of your own.' },
            version: { type: 'integer', minimum: 1 },
          },
          required: ['itemId'],
          additionalProperties: false,
          description: 'A smart component from the shared library (in place of component).',
        },
        topic: { type: 'string', minLength: 1, maxLength: 100, description: 'What it is about: names the board ("Retro: Q3 launch").' },
        spec: { type: 'object', description: 'Build a timeline, estimate, spectrum, rank, tree or pipeline from its fields (components.get lists them), e.g. { title, range: [2010, 2016], unit: "year", chips: ["AlexNet", "AlphaGo"] } for a timeline. In place of topic; graded answers are set after with learn.setKey.' },
        expectedRevision: { ...revision, description: 'The slate revision you read (slates.get).' },
      }, ['kind', 'expectedRevision']),
      additionalProperties: false,
    }),
    description:
      'Add a library component (components.list) to this slate, the way the chat\'s Add does: its board goes beside the slate\'s notes and boards, covering none, and open pages draw it at once. The answer names its boardId (main for a slate\'s first board). A slate holds up to 8 boards; past that, 409 component_opens_new_slate. Preview to see the board and where it goes; saving requires an Idempotency-Key.',
  },
  DeleteBoardPlan: {
    ...onePlan({
      ...record({ kind: { const: 'delete_board' }, boardId: { type: 'string', pattern: '^[a-z0-9]{1,12}$', description: 'The board to delete (slates.get boards[].id).' } }, ['kind', 'boardId']),
      additionalProperties: false,
    }),
    description:
      'Delete a whole board with its cards, their lines and its votes. It waits on the slate for a person to keep or discard, and Undo brings all of it back.',
  },
  PresentationOrderPlan: onePlan({
    ...onBoard(record({ kind: { const: 'set_presentation_order' }, laneIds: sceneOrder, expectedRevision: revision })),
    additionalProperties: false,
  }),
  WorkshopLinePlan: onePlan({
    ...onBoard(record({
      kind: { enum: ['connect_workshop_card', 'disconnect_workshop_card'] },
      cardId: text,
      toId: { ...text, description: 'Another card of the workshop, or an ordinary note of the slate by its note ID. To disconnect, it can also be the id of one of the card\'s lines (workshop.lines[].id): the only way to name a line whose end is free on the canvas (toPoint).' },
      expectedRevision: revision,
    })),
    additionalProperties: false,
    description: 'Lane workshops: draw a line from a card to another card or to a note (connect), or take away every line between them, or one of the card\'s lines by its id (disconnect). The lines stay with the card wherever it moves, on or off the lanes.',
  }),
  MapAuthoringPlan: onePlan({
    oneOf: [
      mapEdit('add_map_branch', { fromStationId: text, label: mapText(80) }),
      mapEdit('update_map_outcome', { stationId: text }),
    ],
  }),
  Workshop: record({
    title: text,
    kind: { type: 'string', enum: [...WORKSHOP_BOARD_KINDS] },
    launch: { ...record({ day: { type: 'integer' }, finish: { type: 'integer' }, name: text }, ['day', 'finish']), description: 'Launch plans: launch day, and the day the last task ends (name: what the plan calls its line, such as go-live).' },
    clock: { ...record({ origin: text }), description: 'Launch and hiring plans with dates: the plan\'s first day (YYYY-MM-DD); every day is an offset from it.' },
    hiring: {
      ...record({ cash: { type: 'integer' }, burn: { type: 'integer' }, currency: text, weeks: { type: 'integer' }, runway: { type: 'number', description: 'Months of runway with these hires.' },
        bands: { type: 'array', items: record({ id: text, label: text, monthly: { type: 'integer' }, lane: text }) },
        funding: record({ day: { type: 'integer' }, amount: { type: 'integer' } }) }, ['cash', 'burn', 'currency', 'weeks', 'runway', 'bands']),
      description: 'Hiring plans: cash, monthly burn without new hires, role bands (cost per band, never per person), the funding round, and runway.',
    },
    forecast: { ...record({ target: { type: 'integer' }, currency: text, value: { type: 'integer' } }), description: 'Pipelines: the target, and the forecast (Σ amount × chance, plus won).' },
    budget: { ...record({ total: { type: 'integer' }, currency: text, step: { type: 'integer' } }), description: 'Budgets: the total the teams split, and the step money moves in.' },
    weigh: {
      ...record({
        for: { ...text, description: 'The lane that counts for (Pros).' },
        against: { ...text, description: 'The lane that counts against (Cons).' },
        forWeight: { type: 'integer', description: 'What the cards in the for lane weigh together.' },
        againstWeight: { type: 'integer', description: 'What the cards in the against lane weigh together.' },
        leans: { type: 'string', enum: ['for', 'against', 'even'] },
        score: { type: 'integer', description: 'forWeight minus againstWeight.' },
        words: { ...text, description: 'What the board says: "Leans Pros, 4 to 2", "Even, 3 to 3", "Nothing weighed yet".' },
      }),
      description: 'Boards that weigh one lane against another (pros and cons): which way the board leans. Change it with workshop_edits set_weighing.',
    },
    quiz: {
      type: 'object',
      description: 'A knowledge check: practice or graded, the tray its answer chips start in, and its questions (each with the columns it answers in, what they say on that question, its chips, and how it is graded). Never its answers: take it with learn.startAttempt, learn.answer and learn.submit.',
      properties: {
        mode: { type: 'string', enum: ['practice', 'graded'] },
        tray: text,
        questions: { type: 'array', items: { type: 'object', properties: { qid: text, prompt: text, lanes: { type: 'array', items: text }, labels: { type: 'array', items: text }, cards: { type: 'array', items: text }, type: { type: ['string', 'null'] }, keyRef: { type: ['string', 'null'] } } } },
      },
    },
    experience: { type: ['string', 'null'], description: 'The starter experience this board is, or null.' },
    fixed: {
      ...record({ lanes: nullableText, cards: nullableText }),
      description: 'What this board keeps as it came, in the sentence it answers a change with; null where it may change.',
    },
    revision,
    presentationOrder: sceneOrder,
    lanes: {
      type: 'array',
      items: record(
        {
          id: text,
          label: text,
          capacity: { type: 'integer' },
          caption: { ...text, description: 'The line under the lane on the canvas: "2 of 3", "4 / 8 points", "$300 · ...".' },
          held: { type: 'integer', description: 'Cards in the lane.' },
          load: { type: 'integer', description: 'Release plans: points planned in this release.' },
          budget: record({ amount: { type: 'number' }, description: text }),
          probability: { type: 'number', description: 'Pipelines: the chance a deal in this open stage is won, 0 to 1.' },
          role: { type: 'string', enum: ['won', 'lost'], description: 'Pipelines: the stage that holds won or lost deals.' },
          allocation: { type: 'integer', description: 'Budgets: what this team is given.' },
          committed: { type: 'integer', description: 'Budgets: what this team’s line items add up to.' },
          floor: { type: 'integer', description: 'Budgets: the least this team may be given.' },
          cap: { type: 'integer', description: 'Budgets: the most this team may be given.' },
          outcome: text,
          next: stringList,
          position: record({ column: { type: 'integer' }, row: { type: 'integer' } }),
          image: record({ src: text, alt: text }),
        },
        ['id', 'label', 'caption', 'held']
      ),
    },
    cards: {
      type: 'array',
      items: record(
        {
          id: text,
          label: text,
          laneId: text,
          allowedLaneIds: stringList,
          legalLaneIds: stringList,
          points: { type: 'integer', description: 'Release plans: the feature’s effort.' },
          dependsOn: { ...stringList, description: 'Release plans and launch plans: the cards it waits on.' },
          duration: { type: 'integer', description: 'Launch plans: the days the task takes.' },
          lag: { type: 'integer', description: 'Launch plans: the days it waits after what it waits on.' },
          start: { type: 'integer', description: 'Launch plans: the day it starts (derived).' },
          end: { type: 'integer', description: 'Launch plans: the day it ends (derived).' },
          slack: { type: 'integer', description: 'Launch plans: the days it can slip without moving the finish.' },
          critical: { type: 'boolean', description: 'Launch plans: on the critical path.' },
          from: { type: 'number', description: 'Dated plans: the calendar day it starts (an offset from clock.origin).' },
          to: { type: 'number', description: 'Dated plans: the calendar day after its last day; a hire\'s first day.' },
          band: { ...text, description: 'Hiring plans: the hire\'s role band.' },
          amount: { type: 'integer', description: 'Pipelines and budgets: the deal’s or line item’s amount.' },
          weight: { type: 'integer', minimum: 1, maximum: 5, description: 'Boards that weigh (pros and cons): what the card weighs, 1 to 5 (1 when none was given). Set it with workshop_edits set_card_points.' },
        },
        ['id', 'label', 'laneId', 'legalLaneIds']
      ),
    },
    lines: {
      type: 'array',
      description: 'The lines joined to its cards: fromId and toId are card IDs, or note IDs of the slate. A line whose end is free on the canvas has toPoint (canvas coordinates) in place of toId.',
      items: record({ id: text, fromId: text, toId: text, toPoint: record({ x: number, y: number }), label: text }, ['id', 'fromId']),
    },
    outcomes: { type: 'array', items: record({ id: text, label: text, cardId: text, laneId: text, present: { type: 'boolean' }, text }) },
    scenes: {
      type: 'array',
      description: 'One per lane or step, in presentation order, as Present steps through them.',
      items: record({ laneId: text, label: text, caption: text, cardIds: stringList, outcomeIds: stringList, nodeIds: stringList }),
    },
    livePresentation: {
      type: ['object', 'null'],
      description: 'The presentation someone is leading now, or null: step is the viewpoint everyone is on (-1 is the whole slate).',
      properties: { sessionId: text, step: { type: 'integer' }, revision, expiresAt: { type: 'integer' } },
    },
    operations: { ...stringList, description: 'The operation kinds the operations route takes on this board.' },
    edits: { ...stringList, description: 'The edits workshop_edits takes on this board.' },
    can: {
      type: 'array',
      description: 'What this board takes, in plain words, each with a phrase that does it: what a person sees under "What else can this board do?" with the board in focus. Make the change itself with workshop_edits.',
      items: record({ words: text, say: text }, ['words', 'say']),
    },
  }, ['title', 'kind', 'experience', 'fixed', 'revision', 'presentationOrder', 'lanes', 'cards', 'outcomes', 'scenes', 'livePresentation']),
  SlateRead: record(
    {
      shareId: text,
      revision: {
        ...revision,
        description: "The slate's save count. Send it as expectedRevision with an edit; a workshop or map edit uses workshop.revision.",
      },
      name: text,
      description: text,
      url: { type: 'string', format: 'uri', description: 'The address you open the slate at.' },
      embed: {
        type: ['object', 'null'],
        description: 'The published picture of this board and the code that embeds that picture, or null when none is published. For the live slate in a frame, use embedUrl.',
        properties: { url: text, code: text },
      },
      embedUrl: {
        type: ['string', 'null'],
        format: 'uri',
        description: 'The live, read-only slate in a frame (an <iframe> src): its address, or an unlisted slate\'s view-only link, when either opens view-only for anyone. Null when the slate is private or its only links let people comment or edit.',
      },
      oembedUrl: {
        type: ['string', 'null'],
        format: 'uri',
        description: 'The oEmbed address for the slate (embeds.get), or null when it does not embed. Wikis and docs that read oEmbed find it on the slate\'s page themselves.',
      },
      access: record(
        {
          visibility: { type: 'string', enum: ['private', 'unlisted', 'public'] },
          yourRole: { type: 'string', enum: ['READ', 'COMMENT', 'EDIT'] },
          isOwner: { type: 'boolean' },
          canEdit: { type: 'boolean' },
          linkRole: { type: ['string', 'null'], description: 'The owner only: the role the share link gives, or null.' },
          othersCanEdit: { type: 'boolean', description: 'The owner only: whether anyone else can edit the slate (a person it is shared with, an edit link, its project\'s people or a team admin).' },
        },
        ['visibility', 'yourRole', 'isOwner', 'canEdit']
      ),
      brief: { type: ['string', 'null'], description: 'The brief the slate was created from.' },
      background: { type: ['object', 'null'], description: 'As update_slate takes it: {color, gradient?}.' },
      ...(SLATE_KEYS.space3d && { space3d: { type: ['object', 'null'], description: 'As update_slate takes it, the fields that are set. ' + SLATE_KEYS.space3d.description } }),
      bounds: { type: ['object', 'null'], properties: { x: number, y: number, width: number, height: number } },
      nodeCount: { type: 'integer', minimum: 0, description: 'Notes the selection matches, on every page.' },
      suggestions: {
        type: 'object',
        description: 'include=suggestions: what agents suggested here (each waiting item is a ghost people keep or discard; your own canvas saves land here too) and each agent\'s recent actions, with the ids decide_suggestions takes.',
        properties: { paused: { type: 'boolean' }, actions: { type: 'array', items: { type: 'object' } } },
      },
      nodes: {
        type: 'array',
        items: {
          type: 'object',
          description: 'Every key a write sets, read back as the engine loads it, unless fields chose some.',
          properties: {
            id: text,
            ...Object.fromEntries(Object.entries(NODE_KEYS).map(([key, spec]) => [key, { description: spec.description }])),
            image: { type: ['string', 'null'] },
            comments: record({ count: { type: 'integer' }, unresolved: { type: 'integer' } }),
          },
          required: ['id'],
        },
      },
      connections: {
        type: 'array',
        description: 'The connectors that start at a note on this page.',
        items: {
          type: 'object',
          properties: {
            id: text,
            from: text,
            to: { type: ['string', 'null'] },
            ...Object.fromEntries(Object.entries(CONNECTOR_KEYS).map(([key, spec]) => [key, { description: spec.description }])),
          },
          required: ['id', 'from', 'to'],
        },
      },
      nextCursor: { type: ['string', 'null'], description: 'Pass as cursor for the next page; null on the last.' },
      comments: record({ count: { type: 'integer' }, unresolved: { type: 'integer' } }),
      conversation: record({
        available: { type: 'boolean', description: 'Whether you may use this slate’s conversation.' },
        starters: {
          type: 'array',
          description: 'Up to three messages known to work here; select is the part to type over.',
          items: record({ label: text, text, select: { type: 'array', items: { type: 'integer' } } }, ['text']),
        },
      }),
      workshop: ref('Workshop'),
      boards: { type: 'array', items: object, description: 'Every board on the slate, first (main) first: {id, title, kind, origin, revision} and the same read as workshop. Name one by its id (boardId) in a workshop operation; a slate of several boards requires it.' },
      document: { type: 'object', description: 'include=full: the slate as the engine loads it {options, nodes, shareId}.' },
      drawing: { type: 'object', description: 'drawn=true: the slate as its canvas shows it {options, nodes, shareId}, its boards\' columns and cards among the notes. To look at, never to save: change a board through its own operations.' },
    },
    ['shareId', 'revision', 'name', 'description', 'url', 'embed', 'embedUrl', 'oembedUrl', 'access', 'brief', 'background', 'bounds', 'nodeCount', 'nodes', 'connections', 'nextCursor', 'comments', 'conversation']
  ),
  DiagramSummary: record({
    name: text,
    description: text,
    nodeCount: { type: 'integer', minimum: 0 },
    nodes: { type: 'array', items: object },
    connections: { type: 'array', items: object },
  }),
  Invitation: record({
    shareId: text,
    inviteId,
    role: inviteRole,
    url: { type: 'string', format: 'uri' },
  }),
}

/** The slate components as this server describes them: 3D's keys, and the studio's, only where each is on (solid-fields.mjs, design-fields.mjs). */
export const slateComponentsFor = ({ solids = false, design = false } = {}) => describedHere(solids ? everyComponent : withoutSolids(everyComponent), { design })
/** The published contract's: without them, as both are off by default. */
export const slateComponents = slateComponentsFor()
