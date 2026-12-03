// Infographic content fixtures for the AppA tests and render checks: the three bake-off briefs as
// content (words and facts only). The figures are illustrative test data, and their sources say so.
const doc = (title) => ({ kind: 'document', title })
const fact = (id, text, value, display, extra = {}) => ({ id, text, value, display, source: doc('Design test sample data'), status: 'sourced', ...extra })

export const REMOTE_WORK = {
  v: 1,
  title: 'State of Remote Work',
  subtitle: 'How 4,200 teams across 31 countries work now',
  kicker: 'The 2026 report',
  keyMessage: 'Most knowledge workers are hybrid now, and they meet less.',
  facts: [
    fact('f-hybrid', 'Share of knowledge workers who now work hybrid', 62, '62%', { unit: '%' }),
    fact('f-days', 'Average office days a week for hybrid staff', 2.4, '2.4'),
    fact('f-meet23', 'Meeting hours per person per week, 2023', 11.2, '11.2 h'),
    fact('f-meet26', 'Meeting hours per person per week, 2026', 8.6, '8.6 h'),
    { id: 'f-meetchange', text: 'Change in meeting hours, 2023 to 2026', value: -23, display: '-23%', unit: '%', source: { kind: 'computed', from: ['f-meet23', 'f-meet26'], method: 'percent change from f-meet23 to f-meet26' }, status: 'computed' },
    fact('f-commute', 'Yearly commute savings per remote worker', 4200, '$4.2k'),
    fact('f-food', 'Yearly food and gear savings per remote worker', 5100, '$5.1k'),
    fact('f-other', 'Other yearly savings per remote worker', 1700, '$1.7k'),
    { id: 'f-save', text: 'Total yearly savings per remote worker', value: 11000, display: '$11k', source: { kind: 'computed', from: ['f-commute', 'f-food', 'f-other'], method: 'sum of f-commute, f-food and f-other' }, status: 'computed' },
  ],
  sections: [
    { id: 'hero', kind: 'hero', data: { concept: 'a calm home desk at sunset with a video call', mode: 'vector' } },
    { id: 'c1', kind: 'callout', data: { text: 'Flexible hours', note: 'work when you focus best', number: 1 } },
    { id: 'c2', kind: 'callout', data: { text: 'Calls go async', note: 'meeting hours since 2023', value: { fact: 'f-meetchange' }, number: 2 } },
    { id: 'c3', kind: 'callout', data: { text: 'Real breaks', note: 'and no commute', number: 3 } },
    { id: 'model', kind: 'ring', heading: 'Work model', icon: 'briefcase', data: { items: [{ label: 'now work hybrid', note: 'share of knowledge workers', value: { fact: 'f-hybrid' } }] } },
    { id: 'office', kind: 'stat', heading: 'Office time', icon: 'building', data: { items: [{ label: 'office days a week', note: 'average for hybrid staff', value: { fact: 'f-days' } }] } },
    { id: 'meetings', kind: 'bar', heading: 'Meetings', icon: 'calendar', data: { highlight: 1, items: [{ label: '2023', value: { fact: 'f-meet23' } }, { label: '2026', value: { fact: 'f-meet26' } }] } },
    { id: 'savings', kind: 'segmented', heading: 'Savings', icon: 'wallet', data: { total: { fact: 'f-save' }, items: [{ label: 'Commute', value: { fact: 'f-commute' } }, { label: 'Food and gear', value: { fact: 'f-food' } }, { label: 'Other', value: { fact: 'f-other' } }] } },
    { id: 'footer', kind: 'footer', data: { note: 'Illustrative figures for a design test, not survey results.', sources: true, credit: true } },
  ],
}

export const BILL = {
  v: 1,
  title: 'How a Bill Becomes Law',
  subtitle: 'Five stops on a federal bill’s journey, from idea to the statute books.',
  kicker: 'Civics 101',
  keyMessage: 'A bill passes both chambers in identical text, then the president signs or vetoes it.',
  facts: [
    { id: 'f-days', text: 'Days the president has to act on a bill, Sundays excepted', value: 10, display: '10 days', source: { kind: 'url', ref: 'https://www.congress.gov/help/learn-about-the-legislative-process/how-our-laws-are-made', title: 'congress.gov' }, status: 'sourced' },
    { id: 'f-cloture', text: 'Senate votes needed to end debate', value: 60, display: '60 votes', source: { kind: 'document', title: 'U.S. Senate Rule XXII' }, status: 'sourced' },
    { id: 'f-override', text: 'Share of both chambers needed to override a veto', value: 66.7, display: 'two-thirds', source: { kind: 'document', title: 'U.S. Constitution, Article I, Section 7' }, status: 'sourced' },
  ],
  sections: [
    { id: 'steps', kind: 'process', heading: 'The journey', icon: 'flag', data: { steps: [
      { label: 'Introduced', note: 'A member of Congress files the bill.', icon: 'document' },
      { label: 'Committee', note: 'Hearings, then a markup vote.', icon: 'search' },
      { label: 'Floor vote', note: 'Debate, amend and vote.', icon: 'check' },
      { label: 'Other chamber', note: 'Steps one to three again.', icon: 'swap' },
      { label: 'President', note: 'Signs it or vetoes it.', icon: 'pen' },
    ] } },
    { id: 'when', kind: 'timeline', heading: 'After it reaches the president', icon: 'calendar', data: { orientation: 'horizontal', events: [
      { when: 'Day 0', label: 'Presented', note: 'Both chambers passed the same text.' },
      { when: 'Day 1 to 10', label: 'Decision', note: 'Sign or veto, Sundays excepted.', value: { fact: 'f-days' } },
      { when: 'After a veto', label: 'Override', note: 'A two-thirds vote of both chambers.' },
    ] } },
    { id: 'rules', kind: 'stat', heading: 'Numbers that matter', icon: 'gavel', data: { items: [
      { label: 'to end Senate debate', value: { fact: 'f-cloture' } },
      { label: 'to override a veto', value: { fact: 'f-override' } },
    ] } },
    { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
  ],
}

export const COMPARE = {
  v: 1,
  title: 'Two ways to plan together',
  subtitle: 'A whiteboard you rent, or a canvas you own',
  kicker: 'Side by side',
  keyMessage: 'Both are visual canvases; one is free and open source.',
  facts: [
    { id: 'f-top', text: 'People who opened the invite', value: 1200, display: '1,200', source: { kind: 'slate', ref: 'demo', title: 'Workshop sign-ups slate' }, status: 'sourced' },
    { id: 'f-mid', text: 'People who joined the session', value: 540, display: '540', source: { kind: 'slate', ref: 'demo', title: 'Workshop sign-ups slate' }, status: 'sourced' },
    { id: 'f-end', text: 'People who shared a slate after', value: 210, display: '210', source: { kind: 'none' }, status: 'unsourced' },
    { id: 'f-share', text: 'Share who joined', value: 45, display: '45%', unit: '%', source: { kind: 'computed', from: ['f-mid', 'f-top'], method: 'share of f-mid in f-top' }, status: 'computed' },
  ],
  sections: [
    { id: 'table', kind: 'comparison', heading: 'What you get', icon: 'check', data: {
      columns: [{ label: 'Rented whiteboard' }, { label: 'Slatebox', highlight: true }],
      rows: [
        { label: 'Infinite canvas', cells: [{ mark: 'yes' }, { mark: 'yes' }] },
        { label: 'Open source', cells: [{ mark: 'no' }, { mark: 'yes' }] },
        { label: 'Self-host', cells: [{ mark: 'partial' }, { mark: 'yes' }] },
        { label: 'Price', cells: [{ mark: 'text', text: 'Per seat' }, { mark: 'text', text: 'Free' }] },
      ],
    } },
    { id: 'funnel', kind: 'funnel', heading: 'From invite to shared slate', icon: 'mail', data: { stages: [
      { label: 'Opened the invite', value: { fact: 'f-top' } },
      { label: 'Joined the session', value: { fact: 'f-mid' } },
      { label: 'Shared a slate after', value: { fact: 'f-end' } },
    ] } },
    { id: 'joined', kind: 'ring', heading: 'Turnout', icon: 'users', emphasis: 'minor', data: { items: [{ label: 'of invitees joined', value: { fact: 'f-share' } }] } },
    { id: 'footer', kind: 'footer', data: { sources: true, credit: true } },
  ],
}

export const FIXTURES = { REMOTE_WORK, BILL, COMPARE }
