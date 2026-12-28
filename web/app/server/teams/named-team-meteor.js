// named-team.mjs for Meteor methods: its refusals as Meteor.Error, which the page shows as they are.
import { Meteor } from 'meteor/meteor'
import { namedTeam } from './named-team.mjs'

const refuse = (code, message) => new Meteor.Error(code, message)

export const requireNamedTeam = (current, named, options) => namedTeam(current, named, { ...options, refuse })
