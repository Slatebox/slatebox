// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How the library lists Slatebox's own presentations (the 13 catalog decks, library-decks/, and the 9 showcase decks,
// server/library/showcase/presentations.mjs), beside what the decks themselves say (corpus audit 2026-12-08):
//   - PRESENTATION_CATEGORIES: each deck's library category, so the library and slatebox.com/gallery/presentations/
//     group them (all 19 sat in one "More" group before);
//   - SHOWCASE_DESCRIPTIONS: what each showcase deck is for and how to use it, and that its company, names and numbers
//     are made up (the showcase decks are examples, never research or results);
//   - PRESENTATION_NEXT: where a deck leads when it ends (the item page's "Keep going" and the player's last step): the
//     next deck, the infographic or the course on the same subject. Slugs only: the titles are read from the library
//     when the page opens (library.list), so a renamed or unpublished item never shows a stale or dead link.
import { LIBRARY_CATEGORIES } from '../library-model.mjs'

export const PRESENTATION_CATEGORIES = Object.freeze({
  // the catalog decks: reference content people learn from
  'lapsus-how-a-breach-happens': 'learn',
  'nist-csf-2-in-10-minutes': 'learn',
  'passkeys-explained': 'learn',
  'web-app-security-risks-2025': 'learn',
  'eleven-design-principles-govuk': 'learn',
  'scrum-guide-in-10-minutes': 'learn',
  'mcp-in-10-minutes': 'learn',
  'llm-app-security-risks-2025': 'learn',
  'running-a-blameless-postmortem': 'meetings',
  'zero-trust-explained': 'learn',
  'retrieval-practice-in-10-minutes': 'learn',
  'formative-assessment-in-10-minutes': 'learn',
  'running-a-team-retrospective': 'meetings',
  // the showcase decks: examples of a team's own deck, by what the team uses it for
  'launch-war-room': 'track',
  'checkout-postmortem': 'meetings',
  'investor-update': 'track',
  'trial-research': 'decide',
  'roadmap-bets': 'plan',
  'first-month': 'plan',
  'night-shift': 'decide',
  'trail-crew': 'plan',
  'self-host': 'plan',
})

/** The line every showcase description ends on: the deck is an example, so its facts are too. */
export const ILLUSTRATIVE_LINE = 'An illustrative example: the company, the people and every number in it are made up.'

export const SHOWCASE_DESCRIPTIONS = Object.freeze({
  'launch-war-room': `A launch day run from one slate: the countdown, the signals the team watches, who owns what and what could break, in the Neon style. Open a copy, swap in your own launch and present it at the morning standup. ${ILLUSTRATIVE_LINE}`,
  'checkout-postmortem': `An incident review that replays a checkout outage minute by minute, then why it broke, what held and what changes, in the Blueprint style. Use its shape for your own blameless review. ${ILLUSTRATIVE_LINE}`,
  'investor-update': `A quarterly update: growth, the runway as the headline, the team, a pilot customer's words and the asks, in the Editorial style. Open a copy and put your own numbers in before the board meeting. ${ILLUSTRATIVE_LINE}`,
  'trial-research': `A research readout: survey answers sorted into three piles, each with a quote and a count, and what the team tests next, in the Sketchbook style. Use it to turn your own interview notes into a story. ${ILLUSTRATIVE_LINE}`,
  'roadmap-bets': `A roadmap told as three bets, each with the quarters it ships in, and what is not happening this year, in the Voyage style. Open a copy and write your own team's bets. ${ILLUSTRATIVE_LINE}`,
  'first-month': `A new teammate's first 30 days drawn as a route, week by week: meet the team, ship something small, sit with customers, own a project, in the Journey style. Make it your team's onboarding map. ${ILLUSTRATIVE_LINE}`,
  'night-shift': `A research readout from interviews: three findings, each with a quote and a count, and the pilots they led to, in the Sketchbook style. Use it to show what you heard and what you will try. ${ILLUSTRATIVE_LINE}`,
  'trail-crew': `A volunteer crew's season as a trail: six weeks, four camps and the work at each, in the Journey style. Use it for any season, camp or event plan. ${ILLUSTRATIVE_LINE}`,
  'self-host': 'How your own Slatebox runs: one command, your team address through a secure tunnel, one container with the app, live editing and the database, and a backup every night, in the Neon style. Open a copy to plan your install with your team. The people and the quote in it are made up.',
})

/** Where each deck leads: [{ kind: 'presentation' | 'infographic' | 'course', slug }], the strongest next step first. */
export const PRESENTATION_NEXT = Object.freeze({
  'lapsus-how-a-breach-happens': [{ kind: 'presentation', slug: 'passkeys-explained' }, { kind: 'infographic', slug: 'phishing-kill-chain' }, { kind: 'course', slug: 'security-awareness' }],
  'passkeys-explained': [{ kind: 'presentation', slug: 'zero-trust-explained' }, { kind: 'infographic', slug: 'phishing-kill-chain' }, { kind: 'course', slug: 'security-awareness' }],
  'nist-csf-2-in-10-minutes': [{ kind: 'presentation', slug: 'zero-trust-explained' }, { kind: 'infographic', slug: 'soc-2-path-in-8-steps' }, { kind: 'course', slug: 'incident-response' }],
  'web-app-security-risks-2025': [{ kind: 'presentation', slug: 'llm-app-security-risks-2025' }, { kind: 'course', slug: 'threat-modeling-as-a-team' }, { kind: 'infographic', slug: 'c4-model-for-architecture' }],
  'eleven-design-principles-govuk': [{ kind: 'course', slug: 'accessibility-for-product-teams' }, { kind: 'infographic', slug: 'wcag-color-contrast-at-a-glance' }, { kind: 'presentation', slug: 'scrum-guide-in-10-minutes' }],
  'scrum-guide-in-10-minutes': [{ kind: 'infographic', slug: 'a-sprint-one-page' }, { kind: 'presentation', slug: 'running-a-team-retrospective' }, { kind: 'infographic', slug: 'retro-formats-at-a-glance' }],
  'mcp-in-10-minutes': [{ kind: 'infographic', slug: 'how-mcp-works' }, { kind: 'presentation', slug: 'llm-app-security-risks-2025' }, { kind: 'infographic', slug: 'prompt-injection-how-it-works' }],
  'llm-app-security-risks-2025': [{ kind: 'infographic', slug: 'prompt-injection-how-it-works' }, { kind: 'presentation', slug: 'mcp-in-10-minutes' }, { kind: 'course', slug: 'evals-for-llm-apps' }],
  'running-a-blameless-postmortem': [{ kind: 'presentation', slug: 'checkout-postmortem' }, { kind: 'infographic', slug: 'incident-response-life-cycle-nist' }, { kind: 'course', slug: 'incident-response' }],
  'zero-trust-explained': [{ kind: 'presentation', slug: 'passkeys-explained' }, { kind: 'presentation', slug: 'nist-csf-2-in-10-minutes' }, { kind: 'course', slug: 'threat-modeling-as-a-team' }],
  'retrieval-practice-in-10-minutes': [{ kind: 'presentation', slug: 'formative-assessment-in-10-minutes' }, { kind: 'course', slug: 'ai-literacy-at-work' }, { kind: 'presentation', slug: 'running-a-team-retrospective' }],
  'formative-assessment-in-10-minutes': [{ kind: 'presentation', slug: 'retrieval-practice-in-10-minutes' }, { kind: 'course', slug: 'ai-literacy-at-work' }, { kind: 'presentation', slug: 'running-a-team-retrospective' }],
  'running-a-team-retrospective': [{ kind: 'infographic', slug: 'retro-formats-at-a-glance' }, { kind: 'presentation', slug: 'running-a-blameless-postmortem' }, { kind: 'infographic', slug: 'a-sprint-one-page' }],
  'launch-war-room': [{ kind: 'presentation', slug: 'checkout-postmortem' }, { kind: 'infographic', slug: 'dora-four-keys' }, { kind: 'presentation', slug: 'running-a-blameless-postmortem' }],
  'checkout-postmortem': [{ kind: 'presentation', slug: 'running-a-blameless-postmortem' }, { kind: 'infographic', slug: 'incident-response-life-cycle-nist' }, { kind: 'course', slug: 'incident-response' }],
  'investor-update': [{ kind: 'presentation', slug: 'roadmap-bets' }, { kind: 'infographic', slug: 'okrs-vs-kpis' }, { kind: 'presentation', slug: 'launch-war-room' }],
  'trial-research': [{ kind: 'presentation', slug: 'night-shift' }, { kind: 'presentation', slug: 'roadmap-bets' }, { kind: 'infographic', slug: 'okrs-vs-kpis' }],
  'roadmap-bets': [{ kind: 'presentation', slug: 'investor-update' }, { kind: 'infographic', slug: 'okrs-vs-kpis' }, { kind: 'presentation', slug: 'trial-research' }],
  'first-month': [{ kind: 'course', slug: 'git-for-teams' }, { kind: 'course', slug: 'security-awareness' }, { kind: 'presentation', slug: 'scrum-guide-in-10-minutes' }],
  'night-shift': [{ kind: 'presentation', slug: 'trial-research' }, { kind: 'presentation', slug: 'eleven-design-principles-govuk' }, { kind: 'course', slug: 'accessibility-for-product-teams' }],
  'trail-crew': [{ kind: 'presentation', slug: 'first-month' }, { kind: 'infographic', slug: 'retro-formats-at-a-glance' }, { kind: 'presentation', slug: 'launch-war-room' }],
  'self-host': [{ kind: 'presentation', slug: 'mcp-in-10-minutes' }, { kind: 'infographic', slug: 'how-mcp-works' }, { kind: 'presentation', slug: 'zero-trust-explained' }],
})

/** A deck's category, or null (a person's own deck keeps whatever it was given). */
export function presentationCategory(slug) {
  const category = PRESENTATION_CATEGORIES[slug]
  return LIBRARY_CATEGORIES.includes(category) ? category : null
}

/** Where a deck leads (slugs, kinds), or [] for one with no list (the page falls back to other presentations). */
export function presentationNext(slug) {
  return [...(PRESENTATION_NEXT[slug] || [])]
}
