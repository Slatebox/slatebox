// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// In a reader's program, this stands where the Mermaid modules import the engine (scripts/repo-reading-program.mjs). A
// reader draws nothing, and the engine, which moves on its own, is not part of it: where a note is was answered by the
// app's engine before the slate was sent (engine-answers.mjs).

/** Where a note is: the app's engine put it in x and y (null: it has no place). */
export const notePos = (options, fallback = NaN) => ({ x: options?.x ?? fallback, y: options?.y ?? fallback })
/** The fonts a note may name: the app sends its engine's with the job (takeFonts). */
export const DEFAULT_FONTS = []
export const takeFonts = (fonts) => { DEFAULT_FONTS.splice(0, DEFAULT_FONTS.length, ...fonts) }
