// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Import from Miro says when Miro does not let Slatebox connect: a Miro team admin can turn off
// app installs for members, and an Enterprise plan can allow approved apps only. Then Miro's page
// answers the sign-in with an error, or its Install & authorize button is greyed out and the person
// closes the window. Both the callback (server) and the dialog (client) say it in the same words.
export const MIRO_NOT_ALLOWED = 'Miro didn\'t let Slatebox connect. Your Miro team admin may need to allow the Slatebox app (in Miro: Team settings › Apps & integrations).'
export const MIRO_NOT_FINISHED = 'Miro didn\'t finish connecting. If Install & authorize was grayed out on Miro\'s page, your Miro team admin may need to allow the Slatebox app (in Miro: Team settings › Apps & integrations).'

// Miro's OAuth error codes are short tokens; anything else is not repeated anywhere.
const ERROR_CODE = /^[a-z0-9_.-]{1,64}$/i

/** Miro's callback error, as Slatebox says it: { code, message, miroError } (miroError: Miro's code, for the log). */
export function miroCallbackRefusal(query = {}) {
  if (typeof query.error !== 'string') return null
  const miroError = ERROR_CODE.test(query.error) ? query.error : 'unknown'
  return { code: 'miro_not_allowed', message: MIRO_NOT_ALLOWED, miroError }
}
