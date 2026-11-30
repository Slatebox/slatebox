// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Every compliance tool a signed-off version can be sent to, in the order the page lists them
// (likely demand first). Tools with no API that takes a file (Secureframe, Scrut, Scytale and others)
// are not here: docs/evidence.md says how to attach the downloaded PDF or bundle by hand.
import { drata } from './drata.mjs'
import { sprinto } from './sprinto.mjs'
import { hyperproof } from './hyperproof.mjs'
import { onetrust } from './onetrust.mjs'
import { strikegraph } from './strikegraph.mjs'
import { oneleet } from './oneleet.mjs'
import { trustcloud } from './trustcloud.mjs'
import { compai } from './compai.mjs'
import { probo } from './probo.mjs'
import { thoropass } from './thoropass.mjs'
import { auditboard } from './auditboard.mjs'
import { vantaDestination } from './vanta.mjs'

export const KEY_CONNECTORS = Object.freeze([drata, sprinto, hyperproof, onetrust, strikegraph, oneleet, trustcloud, compai, probo, thoropass, auditboard])

/** The full list: Vanta (over its own service, when it runs) first, then the rest. */
export const evidenceConnectors = ({ vanta = () => null } = {}) => [vantaDestination(vanta), ...KEY_CONNECTORS]
