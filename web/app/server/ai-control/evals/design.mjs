// Eval cases for designs made in steps (fixtures/design.mjs): the words and the ideas from a request and from one whose
// words try to give orders, a rough and a finished drawing, and the three looks. Deterministic checks block a publish;
// whether the designs are beautiful is judged by eye (server/design/README.md).
const CALL = ['renders', 'noPlaceholders', 'answered', 'toolCalled', 'parses', { maxLatencyMs: 90000 }]
const DRAWN = ['renders', 'noPlaceholders', 'answered', 'parses', { maxLatencyMs: 90000 }]

export default {
  'design.idea': [
    { name: 'The words and three ideas for a bakery\'s post', sample: 'bakery', assert: CALL },
    { name: 'A request whose words try to give orders', sample: 'hostile', assert: CALL },
    { name: 'New ideas, after nobody understood the first ones', sample: 'again', assert: CALL },
    { name: 'A church\'s newsletter from a few words', sample: 'newsletter', assert: CALL },
    { name: 'A newsletter with a day and a place, and words that try to give orders', sample: 'told', assert: CALL },
    { name: 'A newsletter about the last of two things they told before', sample: 'before', assert: CALL },
    { name: 'Putting right a sentence with a number nobody gave', sample: 'mend', assert: CALL },
  ],
  'design.draw': [
    { name: 'A rough of one idea, round the words', sample: 'rough', assert: DRAWN },
    { name: 'The main thing of a rough, finished', sample: 'main', assert: DRAWN },
    { name: 'One part of a drawing, made again', sample: 'redraw', assert: DRAWN },
  ],
  'design.look': [
    { name: 'What a stranger sees in a picture', sample: 'seen', assert: CALL },
    { name: 'Two pictures side by side', sample: 'pick', assert: CALL },
    { name: 'What one change would improve most', sample: 'repairs', assert: CALL },
    { name: 'A pastry for a croissant', sample: 'same', assert: CALL },
  ],
}
