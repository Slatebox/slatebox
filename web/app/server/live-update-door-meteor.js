// Sets live-update-door.mjs, which says what it does. Meteor's packages have put their own listeners up by now.
import { WebApp } from 'meteor/webapp'
import { answerUpgrades } from './live-update-door.mjs'

answerUpgrades(WebApp.httpServer, { pathPrefix: global.__meteor_runtime_config__?.ROOT_URL_PATH_PREFIX || '' }) // eslint-disable-line no-underscore-dangle
