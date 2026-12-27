// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of Kubernetes connections: its three collections and the running service.
/* eslint-disable no-console */
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { addRemovalHooks } from '/server/removal-hooks.mjs'
import { appsHeld } from '/server/classroom/outside-apps-meteor'
import { COLLECTIONS, forgetConnectionsOf } from './connections.mjs'
import { createKubernetesService } from './service.mjs'

const collections = Object.fromEntries(Object.entries(COLLECTIONS).map(([key, name]) => [key, new Mongo.Collection(name)]))
const appOrigin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/+$/, '')

export function startKubernetes({ via }) {
  const store = Object.fromEntries(Object.entries(collections).map(([key, collection]) => [key, collection.rawCollection()]))
  store.codes.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 24 * 3600 }).catch((error) => console.warn('[infra-k8s] index', error?.message))
  store.connections.createIndex({ ownerId: 1, state: 1 }).catch((error) => console.warn('[infra-k8s] index', error?.message))
  addRemovalHooks({ accountRemoved: (userId) => forgetConnectionsOf(store, userId) })
  return createKubernetesService({ held: appsHeld, store, origin: appOrigin, via, settings: Meteor.settings, log: (entry) => console.log('[infra-k8s]', JSON.stringify(entry)) })
}
