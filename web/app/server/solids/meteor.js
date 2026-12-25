// 3D, the Meteor side: the published switch. 3D is on unless the operator turned it off
// (imports/api/common/solids/flag.mjs); the page reads the same answer. server/actions/mount.js imports this before it
// builds the action registry, whose schemas are made for the answer.
import { Meteor } from 'meteor/meteor'
import { solidsOn } from '../../imports/api/common/solids/flag.mjs'

Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.solids = { ...(Meteor.settings.public.solids || {}), on: solidsOn(process.env, Meteor.settings) }
