// The browser's copy of teamPeople (imports/api/common/team-people.mjs): never a server collection.
import { Mongo } from 'meteor/mongo'
import { TEAM_PEOPLE } from '../../../api/common/team-people.mjs'

export const TeamPeople = new Mongo.Collection(TEAM_PEOPLE)
