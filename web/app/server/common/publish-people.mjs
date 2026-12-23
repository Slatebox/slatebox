import { shownProfile } from '../../imports/api/common/person-name.mjs'

/**
 * Publishes a list of accounts to other people, each name as others see it (person-name.mjs): a returned cursor would
 * send the stored name, however long it is. sub: the publication's `this`; cursor: the accounts, with the fields to send.
 */
export async function publishPeople(sub, cursor) {
  const shown = (fields) => (fields.profile ? { ...fields, profile: shownProfile(fields.profile) } : fields)
  const handle = await cursor.observeChangesAsync({
    added: (id, fields) => sub.added('users', id, shown(fields)),
    changed: (id, fields) => sub.changed('users', id, shown(fields)),
    removed: (id) => sub.removed('users', id),
  }, { nonMutatingCallbacks: true })
  sub.onStop(() => handle.stop())
  sub.ready()
}
