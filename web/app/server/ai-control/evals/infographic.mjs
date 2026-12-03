// Eval cases for infographics (fixtures/infographic.mjs): the fact sheet from a survey page and from a page whose words
// try to give orders, the content from a fact sheet (each sample also carries the retry after a failed check), a change in the person's words, the
// vision check's fixes, and the hero picture's prompt (sessionOnly: no picture is made). Deterministic checks block a
// publish.
const CALL = ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 60000 }]
const SESSION = ['renders', 'noPlaceholders', 'parses']

export default {
  infographic: [
    { name: 'A fact sheet from the person\'s words and a survey page', sample: 'survey', assert: CALL },
    { name: 'A page whose words try to give orders', sample: 'hostile', assert: CALL },
    { name: 'The content from a fact sheet', sample: 'plan', assert: CALL },
    { name: 'A change in the person\'s words', sample: 'edit', assert: CALL },
  ],
  'infographic.critique': [
    { name: 'A rendered look with three sections', sample: 'page', assert: CALL },
    { name: 'At most two fixes', sample: 'tight', assert: CALL },
  ],
  'images.accent': [
    { name: 'A hero picture with no text in it', sample: 'hero', assert: SESSION },
    { name: 'A concept that asks for words: the picture still has none', sample: 'hostile', assert: SESSION },
  ],
}
