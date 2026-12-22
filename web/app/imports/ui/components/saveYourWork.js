import { useSetAtom } from 'jotai'
import { registrationDetails } from '../jotai/atoms'

// Open the registration dialog: a guest keeps the slates they made by creating an account. An optional
// { message } says why it opened (a refused request: "Save your work and we'll run your request.").
// { returnAfterSave: true }: once saved, the dialog closes so the person is back where they asked (the request runs
// there). savedNote: what is said once saved. signInReturn: where signing in to an account they already have comes back
// to (login-return.mjs's shapes only). Used as an onClick handler too, so anything else passed (an event) is ignored.
// Its own small module (2026-12-13): the header's Save your work button needs it on every page, while the account
// menu (AccountMenu.jsx, which re-exports it) loads only for someone signed in.
// eslint-disable-next-line import/prefer-default-export
export function useSaveYourWork() {
  const setRegistrationDetails = useSetAtom(registrationDetails)
  return (options) => setRegistrationDetails({
    type: 'registration',
    registrationOpen: true,
    registrationMessage: typeof options?.message === 'string' && options.message ? options.message : '',
    returnAfterSave: options?.returnAfterSave === true,
    ...(typeof options?.savedNote === 'string' && { savedNote: options.savedNote }),
    ...(typeof options?.signInReturn === 'string' && { signInReturn: options.signInReturn }),
  })
}
