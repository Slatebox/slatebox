// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// SharePoint and OneDrive's one switch, applied where enterprise code wires them in
// (imports/api/common/microsoft-import/flag.mjs: settings.connectors.microsoftImport.enabled, off by
// default). Each helper takes isOn() and is asked on every call, so a test can turn it on and off.
import { isMicrosoftRecipe } from '/imports/api/common/microsoft-import/flag.mjs'

const notFound = (res) => {
  res.statusCode = 404
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Content-Type', 'application/json')
  res.end(JSON.stringify({ error: { code: 'not_found', message: 'Not found.' } }))
}

/** A route that answers 404 and does nothing else while the switch is off. */
export function darkRoute(route, isOn) {
  return { ...route, handler: (req, res, ...rest) => (isOn() ? route.handler(req, res, ...rest) : notFound(res)) }
}

/**
 * The recipes runtime's view of the built-ins with the switch applied: off, "SharePoint diagram, kept in
 * sync" (any recipe whose integration is microsoft) is not in the catalog, recipeFor does not know it (so it
 * cannot be added, installed or run), and the Microsoft vendor is not started (no Graph subscriptions, no
 * poll; its notification routes find no vendor and answer 404).
 */
export function recipesWithSwitch({ recipeFor, catalog, vendorFactories }, isOn) {
  return {
    catalog: () => (isOn() ? catalog() : catalog().filter((m) => !isMicrosoftRecipe(m))),
    recipeFor: (instance) => {
      const found = recipeFor(instance)
      return found && !isOn() && isMicrosoftRecipe(found.manifest) ? null : found
    },
    vendorFactories: isOn() ? vendorFactories : vendorFactories.filter((factory) => factory.vendorName !== 'microsoft'),
  }
}
