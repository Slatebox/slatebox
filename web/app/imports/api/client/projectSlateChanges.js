// The browser side of projects.slateChanges (server/projects/slate-changes.mjs): a counter that goes
// up when someone adds, takes out, moves or renames a slate in the open project. No slates come
// this way; the page lists them again with slates.open.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { useTracker } from 'meteor/react-meteor-data'
import { PROJECT_ROLE_PUBLICATION, PROJECT_ROLES_COLLECTION, SLATE_CHANGES_COLLECTION, SLATE_CHANGES_PUBLICATION } from '../common/projectSlateChanges.mjs'

export const ProjectSlateChanges = new Mongo.Collection(SLATE_CHANGES_COLLECTION)

const ProjectLiveRoles = new Mongo.Collection(PROJECT_ROLES_COLLECTION)

/** This person's role in the project as the server says it now: undefined until it does, null when they have none any more. */
export function useProjectLiveRole(projectId, linkKey = null) {
  return useTracker(() => {
    if (!projectId || !Meteor.userId()) return undefined
    Meteor.subscribe(PROJECT_ROLE_PUBLICATION, projectId, linkKey ? { linkKey } : {})
    return ProjectLiveRoles.findOne(projectId)?.role
  }, [projectId, linkKey])
}

/** The project's change counter (null until the first answer, or when not watching). */
export function useProjectSlateChanges(projectId, linkKey = null) {
  return useTracker(() => {
    if (!projectId || !Meteor.userId()) return null
    Meteor.subscribe(SLATE_CHANGES_PUBLICATION, projectId, linkKey ? { linkKey } : {})
    return ProjectSlateChanges.findOne(projectId)?.n ?? null
  }, [projectId, linkKey])
}
