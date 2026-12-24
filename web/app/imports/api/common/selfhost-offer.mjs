// Whether a self-hosted server offers its paid upgrade: apart from the offer's words (selfhost-upgrade.mjs, which says the
// same), as the routes in every page's first load ask. MIT.
import { editionOf } from './edition.mjs'

/**
 * Whether the paid upgrade is offered on this install: never on Slatebox Cloud; off with
 * settings.public.selfhostUpgrade false (or Do more switched off, which hides the sheet).
 */
export const upgradeOn = (settings) => editionOf(settings) !== 'cloud' && settings?.public?.selfhostDoMore !== false && settings?.public?.selfhostUpgrade !== false
