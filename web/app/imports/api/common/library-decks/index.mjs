// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The library's catalog decks (the presentations plan, 2026-12-05: "Next 3 presentations"): striking, art-directed
// presentations adapted from public-domain and OGL sources, each one slate with a camera path and no feedback
// components, ending on its citation card. server/library/catalog-decks.mjs seeds each as builtin-deck-<slug>, kind
// presentation, with its attribution record on the item and its citation card on the slate, so a copy (Cloud or a
// self-hosted install) carries both.
//
// HELD_CATALOG_DECKS: production and self-hosted servers do not seed a held deck, and unpublish one that was
// published; a preview server (dev, test, stage) seeds every deck so each can be walked there first. Add a slug to
// hold a new deck on previews; drop it to publish everywhere. Empty since 2026-12-06: the owner greenlit publishing
// everything that was on TEST ("greenlight to publishing everything from test"), so every deck publishes on
// production and self-hosted installs too (wave 1 and wave 2).
import { PREVIEW_ENVS } from '../learn/library-courses/index.mjs'
import { P1_LAPSUS } from './p1-lapsus.mjs'
import { P2_PASSKEYS } from './p2-passkeys.mjs'
import { P3_CSF } from './p3-csf.mjs'
import { P4_TOP10 } from './p4-top10.mjs'
import { P6_GOVUK } from './p6-govuk.mjs'
import { P7_SCRUM } from './p7-scrum.mjs'
import { P8_MCP } from './p8-mcp.mjs'
import { P9_LLM_TOP10 } from './p9-llm-top10.mjs'
import { P10_POSTMORTEM } from './p10-postmortem.mjs'
import { P11_ZERO_TRUST } from './p11-zero-trust.mjs'
import { P12_RETRIEVAL } from './p12-retrieval.mjs'
import { P13_FORMATIVE } from './p13-formative.mjs'
import { P14_RETRO } from './p14-retro.mjs'

/**
 * In the order the plan ranks them. Wave 1: the Lapsus$ story, the CSF wheel, then passkeys (the fix half of the
 * story). Wave 2 (2026-12-05): the 2025 web app security risks (CC BY-SA 4.0), GOV.UK's design principles (OGL v3.0)
 * and the Scrum Guide (CC BY-SA 4.0). Wave 3 (2026-12-06, owner-greenlit with no per-item review): MCP in 10 minutes (the
 * MCP docs, CC BY 4.0), the 2025 LLM app security risks (CC BY-SA 4.0), running a blameless postmortem (NIST SP 800-61
 * Rev. 3) and zero trust (NIST SP 800-207, CISA ZTMM 2.0). Wave 4 (2026-12-08, the corpus audit's demand gaps: teachers
 * and teams): retrieval practice (Roediger and Karpicke 2006, Dunlosky et al. 2013), formative assessment (Black and
 * Wiliam, Leahy et al., Butler, Kingston and Nash) and team retrospectives (Derby and Larsen 2006, Kerth 2001): copyrighted
 * research and books reported as facts in our own words with one short attributed quote each, so each deck stays CC BY
 * 4.0. A deck adapted from a share-alike source names its license (entry.license) and
 * is stored and listed under it, never under the library's default CC BY 4.0.
 */
export const CATALOG_DECKS = Object.freeze([P1_LAPSUS, P3_CSF, P2_PASSKEYS, P4_TOP10, P6_GOVUK, P7_SCRUM, P8_MCP, P9_LLM_TOP10, P10_POSTMORTEM, P11_ZERO_TRUST, P12_RETRIEVAL, P13_FORMATIVE, P14_RETRO])
export const HELD_CATALOG_DECKS = Object.freeze(new Set([]))

/** The decks a server seeds, by its settings.public.env: every deck on a preview, the unheld ones elsewhere. */
export function seededCatalogDecks(env) {
  if (PREVIEW_ENVS.has(env)) return Object.freeze([...CATALOG_DECKS])
  return Object.freeze(CATALOG_DECKS.filter((entry) => !HELD_CATALOG_DECKS.has(entry.slug)))
}
