import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { IN_FLIGHT_COLLECTION, IN_FLIGHT_ID, IN_FLIGHT_PUBLICATION } from '../common/learn/in-flight.mjs'

// The menu's My courses count: how many courses this person has in flight (server/learn/in-flight.js), live as they
// start and finish courses. Client only: the server publishes the one row and keeps no collection of its own.
const CoursesInFlight = new Mongo.Collection(IN_FLIGHT_COLLECTION)

/** The count, 0 until it arrives and with no account. `on`: subscribe at all (someone is here). */
export default function useCoursesInFlight(on) {
  return useTracker(() => {
    if (!on) return 0
    Meteor.subscribe(IN_FLIGHT_PUBLICATION)
    return CoursesInFlight.findOne(IN_FLIGHT_ID)?.count || 0
  }, [on])
}
