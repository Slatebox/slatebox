// Sound in a presentation, the Meteor side of its switch (imports/api/common/talk-sound-flag.mjs). server/actions/mount.js
// imports this before it builds the action registry.
import { Meteor } from 'meteor/meteor'
import { soundOn } from '../../imports/api/common/talk-sound-flag.mjs'

Meteor.settings.public = Meteor.settings.public || {}
Meteor.settings.public.presentationSound = { ...(Meteor.settings.public.presentationSound || {}), on: soundOn(process.env, Meteor.settings) }
