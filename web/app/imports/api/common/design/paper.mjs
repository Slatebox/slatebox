// The paper of the place somebody writes from: Letter in the United States and its neighbors, A4 nearly everywhere else. Read from the
// languages their browser names with every request ("en-GB, en;q=0.9"), and used only for the size of the page being made. Pure.
const LETTER = new Set(['US', 'CA', 'MX', 'BZ', 'CL', 'CO', 'CR', 'GT', 'NI', 'PA', 'PH', 'PR', 'SV', 'VE'])

/**
 * → 'a4', 'letter', or null when it says nothing certain. American English is what many browsers name wherever they are, so it is
 * nothing certain: there the language of the request decides as before (design/ready/make.mjs).
 */
export function paperOfPlace(languages) {
  const tag = String(languages ?? '').slice(0, 200).split(',')[0].split(';')[0].trim()
  if (!/^[a-z]{2,3}(?:-[a-z\d]{2,8})*$/i.test(tag)) return null
  let region
  try { const locale = new Intl.Locale(tag); region = locale.region ?? locale.maximize().region } catch { return null }
  if (!/^[A-Z]{2}$/.test(region ?? '') || region === 'US') return null
  return LETTER.has(region) ? 'letter' : 'a4'
}
/** The same from a request's connection (Meteor keeps the header with it). */
export const paperHere = (connection) => paperOfPlace(connection?.httpHeaders?.['accept-language'])
