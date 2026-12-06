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
// everything that was on TEST ("greenlight to publishing everything from test"), so all three decks publish on
// production and self-hosted installs too.
import { PREVIEW_ENVS } from '../learn/library-courses/index.mjs'
import { P1_LAPSUS } from './p1-lapsus.mjs'
import { P2_PASSKEYS } from './p2-passkeys.mjs'
import { P3_CSF } from './p3-csf.mjs'

/** In the order the plan ranks them: the Lapsus$ story, the CSF wheel, then passkeys (the fix half of the story). */
export const CATALOG_DECKS = Object.freeze([P1_LAPSUS, P3_CSF, P2_PASSKEYS])
export const HELD_CATALOG_DECKS = Object.freeze(new Set([]))

/** The decks a server seeds, by its settings.public.env: every deck on a preview, the unheld ones elsewhere. */
export function seededCatalogDecks(env) {
  if (PREVIEW_ENVS.has(env)) return Object.freeze([...CATALOG_DECKS])
  return Object.freeze(CATALOG_DECKS.filter((entry) => !HELD_CATALOG_DECKS.has(entry.slug)))
}
