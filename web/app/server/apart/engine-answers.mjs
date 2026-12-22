// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// What a reader's program needs of the engine, which it does not have (no-engine.mjs), answered here before its job is sent.
import { DEFAULT_FONTS, notePos } from 'slateboxjs/operations'

/** The fonts a note may name. */
export const fonts = DEFAULT_FONTS
/** Notes with their place in x and y. */
export const placed = (nodes) => (nodes || []).map((node) => (node?.options ? { ...node, options: { ...node.options, ...notePos(node.options) } } : node))
