// The browser side of slates.openedChanges (server/slates-opened/changes.mjs): a counter that goes up when a slate My
// slates left out was first worked on, here or on another device. The page then lists again.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { OPENED_CHANGES_COLLECTION, OPENED_CHANGES_PUBLICATION } from '../common/openedChanges.mjs'

const OpenedChanges = new Mongo.Collection(OPENED_CHANGES_COLLECTION)

/** The counter (null until the first answer, or when not watching). */
export function useOpenedChanges(watching) {
  return useTracker(() => {
    if (!watching || !Meteor.userId()) return null
    Meteor.subscribe(OPENED_CHANGES_PUBLICATION)
    return OpenedChanges.findOne(Meteor.userId())?.n ?? null
  }, [watching])
}
