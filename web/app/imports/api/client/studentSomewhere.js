// Whether the person at this browser is a student somewhere. The server says it in one word (server/classroom/
// student-publication.js), as a browser is never sent the person's memberships. A student account says so by itself.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { isStudentAnywhere } from '../common/classroom.mjs'

// The browser's own copy: never a server collection.
const StudentSomewhere = new Mongo.Collection('studentSomewhere')

export const amStudentSomewhere = () => isStudentAnywhere(Meteor.user()) || StudentSomewhere.findOne(Meteor.userId())?.student === true
