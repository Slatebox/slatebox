// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A slate edit made for whoever asked for it: a person's click in Linear cards saves as
// that person's own edit, an agent's call as that agent's. slates.applyOperations is an agent's action (the
// canvas saves a person's edits another way), so a person's click was refused there (403): this is the same
// action, with the same rules for the board and the slate, open to both. Only the server's own services have
// it (own registry, never mounted): no page, token or tool reaches it.
// Whose change it is on record: principal.ownWork ({ name }, set in meteor.js, never sent by a page) says the person
// asked for exactly this; without it a board's change is an agent's, for them.
import { defineAction } from '/server/actions/registry.mjs'

export const OWN_SAVE = 'cards.save'

/** apply: the app's slates.applyOperations. */
export const ownSaveAction = (apply) => defineAction({
  id: OWN_SAVE,
  title: apply.title,
  description: 'Saves an edit for the person or agent a Linear action runs for.',
  toolset: 'cards',
  kind: 'write',
  destructive: true,
  scope: apply.scope,
  principals: ['person', 'agent'],
  mounts: {},
  modes: ['save'],
  idempotency: 'optional',
  replay: apply.replay,
  input: apply.input,
  output: apply.output,
  load: apply.load,
  failure: apply.failure,
  audit: { inside: 'the save core records the edit' },
  handler: apply.handler,
})
