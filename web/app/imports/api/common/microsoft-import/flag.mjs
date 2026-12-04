// Whether SharePoint and OneDrive (the Microsoft Graph import, the microsoft.* actions and the
// "SharePoint diagram, kept in sync" recipe, enterprise/server/microsoft and enterprise/recipes/sharepoint-diagram)
// is turned on on this server. It ships dark until Slatebox's Microsoft app has its Graph permissions, its
// admin-approval address and publisher verification, and one real organization has been checked on TEST:
// settings.connectors.microsoftImport.enabled: true turns it on. Off by default (missing, false or anything
// but true). The server publishes its answer as Meteor.settings.public.microsoftImport.on at start, so the
// page and the server read the same flag; where there is no Meteor (a plain Node script or test) it is off.
//
// Off: no "Import from SharePoint or OneDrive" in the page (microsoft.status refuses, so the entry draws
// nothing), the microsoft.* actions refuse with MICROSOFT_IMPORT_OFF (not_available) and are left out of every
// tool list, the recipe is left out of the catalog and the install wizard (and cannot be added), the Microsoft
// recipe vendor does not start (no Graph subscriptions, no poll) and its notification addresses answer 404,
// and the admin-approval page answers 404. Pure.

export const MICROSOFT_IMPORT_OFF = 'SharePoint and OneDrive are not turned on on this server.'

/** settings: Meteor.settings (server side). → whether the operator turned SharePoint and OneDrive on. */
export function microsoftImportOn(settings) {
  return settings?.connectors?.microsoftImport?.enabled === true
}

/** The flag as this process sees it: the published public flag where there is one, else the server's settings. */
export function microsoftImportHere() {
  const published = globalThis.Meteor?.settings?.public?.microsoftImport
  if (published && typeof published.on === 'boolean') return published.on
  return microsoftImportOn(globalThis.Meteor?.settings)
}

/** Whether a recipe's manifest is one of SharePoint and OneDrive's (left out while the switch is off). */
export const isMicrosoftRecipe = (manifest) => manifest?.integration === 'microsoft'
