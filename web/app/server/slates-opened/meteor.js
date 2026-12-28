// The slates a person's own lists leave out, bound to the app's collections (hidden.mjs has the rule, changes.mjs the
// counter that makes an open My slates list again at the first edit).
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { OrganizationSettings, Slates } from '../../imports/api/common/models'
import { DEFAULT_PRESET_QUERY, defaultPreset } from '../../imports/api/common/brandSettings.mjs'
import { presetContainerStyle } from '../../imports/api/common/slateBackground.mjs'
import { OPENED_CHANGES_PUBLICATION } from '../../imports/api/common/openedChanges.mjs'
import { createOpenedChangesPublisher } from './changes.mjs'
import { hiddenSlateIds } from './hidden.mjs'
import { Opened } from './store'

// as a new slate takes it (api/client/createSlate.js)
const teamStyle = async (orgId) => {
  const preset = defaultPreset(await OrganizationSettings.find({ orgId, ...DEFAULT_PRESET_QUERY }).fetchAsync())
  return preset?.value ? presetContainerStyle(preset.value) : null
}

export const hiddenIds = (userId, more) => hiddenSlateIds({ teamStyle, opened: Opened.rawCollection(), slates: Slates.rawCollection(), collection: (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name) }, userId, more)

const publishOpenedChanges = createOpenedChangesPublisher({
  hiddenIds,
  watchMarks: (userId, callbacks) => Opened.find({ userId }, { fields: { _id: 1 } }).observeChangesAsync(callbacks),
  // (a save raises the slate's revision)
  watchSlates: (shareIds, callbacks) => Slates.find({ shareId: { $in: shareIds } }, { fields: { revision: 1 } }).observeChangesAsync(callbacks),
})
Meteor.publish(OPENED_CHANGES_PUBLICATION, function publishOpened() { return publishOpenedChanges(this) })
