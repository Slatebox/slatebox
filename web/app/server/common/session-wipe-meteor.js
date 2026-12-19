import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { waitForSessionWipes } from './session-wipe.mjs'

waitForSessionWipes(Accounts, Meteor.server.method_handlers)
