// Advice that would break teach before you test (owner rule, 2026-12-13: a course never asks before it teaches).
// A guess (a prediction, an estimate, a timeline) comes right after the lesson that teaches its answer, like any
// question; only a poll, a confidence check or a spectrum may come first. The r6 TEST walk (C7) saw the quality review
// tell an author to "move the Saturn V height prediction before the launch exhibit", and the builder's own teachFirst
// would then move it back. advisesAskingFirst finds that kind of sentence, so the builder never passes it on to an
// author (public-builder.mjs drops such review findings) and a test holds every author-facing text and tool
// description to it. Pure.

// what asks the learner something with an answer (a poll, a confidence check and a spectrum may come first)
const ASKS = /\b(guess(es)?|predictions?|predict|questions?|estimates?|timelines?|quiz(zes)?|checks?|badge checks?)\b/i
// a step that teaches (what a question must come after)
const TEACHES = /\bbefore\b[^.;:,]{0,60}?\b(exhibits?|lessons?|teach(es|ing)?|taught|explains?|explanation|chapters?|moments?|steps? that|the step|stops? that|reading|readings?)\b/i
// words that turn a clause into a rule against it, or a report of it, never advice to do it
const AGAINST = /\b(never|not|no|nothing|don't|doesn't|isn't|aren't|cannot|can't|finds?|found|finding|caps?|refus\w*|wrong|breaks?|instead of|unless|counts? too|holds? next)\b/i
// the kinds that may come before the teaching, named as such
const MAY_COME_FIRST = /\b(polls?|confidence (checks?|scales?)|spectrums?)\b/gi

/** The clauses of a text: split at sentence ends, semicolons, colons and commas, the way advice is phrased. */
export const clausesOf = (text) => String(text || '').split(/(?<=[.!?])\s+|[;:,]\s+|\s+(?:and|but|then)\s+/i).map((c) => c.trim()).filter(Boolean)

/**
 * Whether `text` advises asking something before the step that teaches it: a clause that names a question or a guess,
 * puts it before an exhibit, a lesson or what teaches it, and does not say never, not or no. → boolean
 */
export function advisesAskingFirst(text) {
  return clausesOf(text).some((clause) => {
    // what is asked stands before the word before ("move the guess before the exhibit"); a clause that puts something
    // before a check ("before any exhibit or check") says where the check is, not that it comes first
    const at = clause.search(/\bbefore\b/i)
    if (at < 0) return false
    const asks = clause.slice(0, at).replace(MAY_COME_FIRST, '')
    return ASKS.test(asks) && TEACHES.test(clause) && !AGAINST.test(clause)
  })
}

/** The review findings an author may see: never one that says to ask before teaching. */
export const teachFirstFindings = (findings) => (Array.isArray(findings) ? findings : []).filter((f) => !advisesAskingFirst(f?.text))
