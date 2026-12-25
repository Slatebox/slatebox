import { Meteor } from 'meteor/meteor'
import createAnonymousUser from './createAnonymousUser'

// Copy a slate the visitor can open into a new private slate of theirs. The server builds and
// stores the copy (the slates.copy action); a visitor without an account gets a guest account
// first. Answers the copy's share id.
// The copy is always an ordinary private slate (templates are gone: the library replaces them).
// tell(message): what the server says of the copy (it was made without the notes the slate keeps hidden), as the app's
// message (jotai globalMessage), which stays when the page goes to the copy.
const copySlate = async (shareId, { name, tell } = {}) => {
  if (!Meteor.user()) await createAnonymousUser()
  const copied = await Meteor.callAsync('slates.copy', {
    shareId,
    ...(name && { name }),
  })
  if (copied.warnings?.length) tell?.({ visible: true, isSnackBar: true, text: copied.warnings.join(' '), severity: 'info', autoHide: 10000 })
  return copied.shareId
}

export default copySlate
