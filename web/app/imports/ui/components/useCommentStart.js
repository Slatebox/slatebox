import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useAtomValue } from 'jotai'
import { useNavigate } from '../router'
import { accountKind } from '../../api/common/account-kind.mjs'
import { registrationDetails } from '../jotai/atoms'
import { COMMENT_ACCOUNT_WORDS, commentReturn, commentStep, dropCommentWish, keepCommentWish, takeCommentWish } from './comment-account.mjs'
import { useSaveYourWork } from './saveYourWork'

// The form closes a moment before the page leaves for the sign-in page: only one that stays away was put away.
const PUT_AWAY_MS = 1500
const tab = () => { try { return window.sessionStorage } catch { return null } }

/**
 * Comment pressed on a slate. Someone with an account starts at once. Someone without one is asked for it first, before
 * anything is placed on the slate, and once they have it (made here, or signed in and back) the comment they asked for
 * starts by itself. Putting the form away without an account forgets it.
 *   shareId     the slate; ready: it is drawn; may: this person may comment on it
 *   own         the slate is their own; projectKey: the project link's key it was opened with
 *   add         places the comment and opens its box
 * → the press
 */
export default function useCommentStart({ shareId, ready = false, may = false, own = false, projectKey = null, add }) {
  const saveYourWork = useSaveYourWork()
  const navigate = useNavigate()
  const account = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const asking = useAtomValue(registrationDetails)?.registrationOpen === true
  const putAway = React.useRef(null)
  React.useEffect(() => {
    if (asking || account === 'loading') return undefined
    if (account === 'member') {
      if (ready && takeCommentWish(tab(), shareId) && may) add()
      return undefined
    }
    putAway.current = setTimeout(() => dropCommentWish(tab()), PUT_AWAY_MS)
    return () => clearTimeout(putAway.current)
  }, [asking, account, ready, may, shareId])
  return () => {
    if (commentStep(account) === 'add') {
      add()
      return
    }
    clearTimeout(putAway.current)
    keepCommentWish(tab(), shareId)
    const back = commentReturn({ pathname: window.location.pathname, projectKey })
    if (account === 'none') navigate(back.signUp)
    else saveYourWork({ message: COMMENT_ACCOUNT_WORDS.message, savedNote: COMMENT_ACCOUNT_WORDS.saved, returnAfterSave: true, signInReturn: own ? null : back.place })
  }
}
