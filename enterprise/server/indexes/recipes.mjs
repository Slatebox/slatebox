// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The recipes runtime's indexes (enterprise/server/recipes/store.mjs), declared as data and made by one server per
// build under the start-up lease (web/app/server/indexes/ensure.mjs ensureIndexesOnce, lease 'recipe-indexes'). They
// were made by every server at every start.
import { COLLECTIONS, RETENTION } from '../recipes/store.mjs'

const { instances, runs, notes, grants, hooks, deliveries, ledger, inbox, cards, installs } = COLLECTIONS

export default [
  [instances, { state: 1, nextDueAt: 1 }],
  [instances, { state: 1, debounceUntil: 1 }],
  [instances, { state: 1, savesDueAt: 1 }],
  [instances, { watchSlates: 1 }, { sparse: true }],
  [instances, { projectId: 1 }],
  [instances, { ownerId: 1 }],
  [instances, { 'match.github.installationId': 1 }],
  [instances, { 'match.slack.teamId': 1 }],
  [runs, { state: 1, dueAt: 1 }],
  [runs, { instanceId: 1, startedAt: -1 }],
  [runs, { instanceId: 1, created: -1 }],
  [runs, { ownerId: 1, state: 1 }],
  [runs, { finishedAt: 1 }, { expireAfterSeconds: RETENTION.runsDays * 86400 }],
  [notes, { slateId: 1 }],
  [notes, { instanceId: 1 }],
  [grants, { instanceId: 1, kind: 1 }],
  [hooks, { 'scope.instanceId': 1 }],
  [hooks, { 'scope.projectId': 1 }],
  [deliveries, { state: 1, nextAt: 1 }],
  [deliveries, { hookId: 1, created: -1 }],
  [deliveries, { created: 1 }, { expireAfterSeconds: RETENTION.deliveriesDays * 86400 }],
  [ledger, { instanceId: 1, kind: 1, at: -1 }],
  [ledger, { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  [inbox, { at: 1 }, { expireAfterSeconds: RETENTION.inboxDays * 86400 }],
  [cards, { instanceId: 1, state: 1 }],
  [cards, { instanceId: 1, key: 1 }, { unique: true }],
  [installs, { updatedAt: 1 }, { expireAfterSeconds: RETENTION.installDays * 86400 }],
  [installs, { userId: 1, instanceId: 1 }],
]
