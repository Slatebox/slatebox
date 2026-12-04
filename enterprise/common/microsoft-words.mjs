// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What SharePoint and OneDrive say when Microsoft does not let Slatebox connect. Most organizations
// let only an admin approve apps from other companies (and Microsoft asks every organization's admin
// until Slatebox is a verified publisher), so the usual refusal is "an admin has to approve it". The
// callback (server) and the Import dialog (client) say it in the same words.
export const MICROSOFT_ADMIN_NEEDED = 'Your organization needs a Microsoft 365 admin to approve Slatebox first. Send them the approval link from Import from SharePoint or OneDrive, or ask them to approve Slatebox in Microsoft Entra (Enterprise applications).'
export const MICROSOFT_WORK_ACCOUNT = 'Sign in with a work or school Microsoft account. Personal Microsoft accounts have no SharePoint.'
// Ask Slatebox, where SharePoint and OneDrive are not turned on here (settings.connectors.microsoftImport.enabled off).
export const MICROSOFT_CHAT_OFF = 'SharePoint and OneDrive aren\'t turned on here yet, so Slatebox can\'t bring files in from them. Download the file and attach it here, and Slatebox brings it in as notes you can edit.'
// Ask Slatebox's Connect, when Microsoft's window closed without connecting.
export const MICROSOFT_CHAT_NOT_FINISHED = 'Microsoft didn\'t finish connecting. If Microsoft said an admin has to approve Slatebox, ask your Microsoft 365 admin to approve it, then try again.'
export const MICROSOFT_NOT_FINISHED = 'Microsoft didn\'t finish connecting. If Microsoft said an admin has to approve Slatebox, send your Microsoft 365 admin the approval link below.'

// Entra's codes for "an admin must approve this app" and "this is a personal account" (AADSTS…).
const ADMIN = /\b(AADSTS90094|AADSTS90008|AADSTS65001|AADSTS65004|AADSTS90099)\b/
const PERSONAL = /\b(AADSTS50020|AADSTS500200|AADSTS50194)\b/
const CODE = /\bAADSTS\d{4,7}\b/
const ERROR_CODE = /^[a-z0-9_.-]{1,64}$/i

/**
 * Microsoft's callback error, as Slatebox says it: { code, message, microsoftError } (microsoftError:
 * Microsoft's code, for the log), or null to say the usual "canceled" (Cancel on Microsoft's page).
 */
export function microsoftCallbackRefusal(query = {}) {
  if (typeof query.error !== 'string') return null
  const description = typeof query.error_description === 'string' ? query.error_description.slice(0, 2000) : ''
  const microsoftError = description.match(CODE)?.[0] || (ERROR_CODE.test(query.error) ? query.error : 'unknown')
  if (ADMIN.test(description) || query.error === 'consent_required' || query.error === 'admin_consent_required')
    return { code: 'microsoft_admin_needed', message: MICROSOFT_ADMIN_NEEDED, microsoftError }
  if (PERSONAL.test(description)) return { code: 'microsoft_work_account', message: MICROSOFT_WORK_ACCOUNT, microsoftError }
  return null
}
