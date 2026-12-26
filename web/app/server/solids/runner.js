// The server's 3D threads: their files in the bundle (private/solid, scripts/solid-files.mjs).
import { Meteor } from 'meteor/meteor'
import { selfHostedServer } from '../../imports/api/common/server-admin.mjs'
import { createSolidRunner } from '../common/solid-worker.mjs'

export const solidRunner = createSolidRunner({ file: Assets.absoluteFilePath('solid/worker.cjs'), wasm: Assets.absoluteFilePath('solid/manifold.wasm'), own: selfHostedServer(Meteor.settings) })
