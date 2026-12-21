// The one account a class sign-in card or a class code opens: a student account a roster made
// (service.mjs accountOf). Read from the account itself, never from the roster row that names it.
// Asked twice: by the roster service when it finds the account (signInWithCard, claimSeat), and by the
// sign-in handler just before the session (meteor.js slateboxClass). Pure: no Meteor.
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'

export const OWN_ACCOUNT_CARD = 'This person has their own Slatebox account and signs in to it themselves, so there is no card for them.'
export const OWN_ACCOUNT_SIGN_IN = 'This name belongs to someone with their own Slatebox account. Sign in to that account instead.'
/** Said when a school portal sign-in is not linked to an account yet. */
export const CONFIRM_ADDRESS = 'Sign in with your school address once, with the link we email you. Then open Classes and link your school.'

/** The account fields classAccount reads. */
export const CLASS_ACCOUNT_FIELDS = Object.freeze({ classroom: 1, createdByRoster: 1 })

/** Whether a card or a class code may sign in to this account. */
export const classAccount = (user) => user?.createdByRoster === true && isStudentAccount(user)
