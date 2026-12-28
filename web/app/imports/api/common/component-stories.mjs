// The story each smart component tells in the library: one team's real piece of work, part way through, so the board's
// rule is seen at work. The library page, its card, its link picture and the copy it opens all show this board
// (library.mjs catalogSample). A new board, and one added from the chat, starts nearly empty and never wears a story
// (the engine's catalogPreset).
//
// `lanes`: columns renamed, by id. `outcomes`: what a map's step says when one stands there. `cards`: [column id, words, more?], in the order they stand. `say`: what a person would
// say to this very board; component-stories.test.mjs says each of them to it.
// No person's name, no other company's name, nothing that is not so.

export const COMPONENT_STORIES = Object.freeze({
  'team-board': {
    title: 'Website team, this week',
    cards: [
      ['todo', 'Shrink the home page pictures'], ['todo', 'Add prices in euros'], ['todo', 'Fix the footer links on phones'],
      ['doing', 'Rebuild the sign-up form'], ['doing', 'Move the blog to the new design'], ['doing', 'Test checkout on a slow phone'],
      ['review', 'Friendlier “not found” page'], ['done', 'Update the cookie notice'], ['done', 'Renew the certificate'],
      ['wont', 'Autoplay video on the home page'],
    ],
    say: [['Limit a column', 'Let Review hold 2'], ['Move a card', 'Move Friendlier “not found” page to Done'], ['Add a card', 'Add a card called Check the search page to To do'], ['Send cards one way', 'From Review cards go only to Done'], ['Rename a column', 'Rename Done to Live']],
  },
  retro: {
    title: 'Retro: the spring release',
    cards: [
      ['well', 'Release notes went out the same day'], ['well', 'New teammates paired from day one'], ['well', 'No late nights before launch'],
      ['change', 'Tests take 40 minutes'], ['change', 'Two planning meetings on one day'],
      ['try', 'Split the slow tests in two'], ['try', 'One demo for both teams'],
    ],
    say: [['Add a card', 'Add a card called Write the test plan first to Try'], ['Limit a column', 'Let Try hold 2'], ['Rename a column', 'Rename Change to What slowed us down'], ['Move a card', 'Move Two planning meetings on one day to Try']],
  },
  'quick-poll': {
    title: 'Release day', ask: 'Which day should we release from now on?',
    lanes: { 'option-a': 'Tuesday', 'option-b': 'Wednesday', 'option-c': 'Thursday' },
    say: [['Vote', 'Move My vote to Tuesday'], ['Rename a choice', 'Rename Wednesday to Monday'], ['Rename the board', 'Rename the board to Demo day']],
  },
  'confidence-scale': {
    title: 'How sure are we of the date?', ask: 'Payments team: how sure are you that we can ship by March 5?',
    say: [['Answer', 'Move My answer to Fairly sure'], ['Rename a choice', 'Rename Certain to I would bet on it'], ['Rename the board', 'Rename the board to The April date']],
  },
  predict: {
    title: 'Which sign-up page wins?', ask: 'Half of our visitors saw each page for two weeks. Before we open the numbers: what do you expect?',
    lanes: { 'choice-a': 'One short form', 'choice-b': 'Three small steps', 'choice-c': 'No difference' },
    say: [['Guess', 'Move My guess to Three small steps'], ['Rename a choice', 'Rename No difference to Too close to call'], ['Rename the board', 'Rename the board to Best subject line']],
  },
  reflect: {
    title: 'After the outage drill', ask: 'Think of the last drill. What will you do differently the next time you are on call?',
    cards: [['reflection-lane', 'Next time, I will …']],
    say: [['Rename the board', 'Rename the board to After the customer visit'], ['Rename the column', 'Rename Your reflection to Just for you']],
  },
  'graded-sort': {
    title: 'Does it wake someone up?', ask: 'New on call? Sort each report: call someone tonight, or leave it for the morning.',
    lanes: { 'sort-tray': 'Reports', 'group-a': 'Call tonight', 'group-b': 'In the morning' },
    cards: [['group-a', 'Nobody can sign in'], ['sort-tray', 'Card payments fail for everyone'], ['sort-tray', 'A typo on the pricing page'],
      ['sort-tray', 'Customers see each other’s files'], ['group-b', 'Someone asks for a new report']],
    say: [['Sort a card', 'Move A typo on the pricing page to In the morning'], ['Rename a group', 'Rename Call tonight to Page the on-call engineer'], ['Rename the board', 'Rename the board to Refund or replacement']],
  },
  estimate: {
    title: 'Questions after the release', ask: 'Support team: how many questions will the new version bring in its first week?',
    axis: { scale: 'linear', min: 0, max: 400, tick: 50, unit: 'number', format: undefined, anchors: [{ label: 'Last release: 180', at: 180 }] }, step: 10,
    say: [['Set your estimate', 'Set my guess to 240'], ['Rename the board', 'Rename the board to Calls after the price change']],
  },
  spectrum: {
    title: 'Ready to open the new checkout?', ask: 'Checkout team: how ready are we to turn it on for every customer?',
    axis: { labels: ['Not ready yet', 'Ready today'] },
    say: [['Say where you stand', 'Set my answer to 70'], ['Rename the board', 'Rename the board to Ready for a second team']],
  },
  pipeline: {
    title: 'How a fix reaches customers', ask: 'New on the team? Put each step where it belongs. One is in place.',
    cards: [['slot-1', 'Write the fix and a test'], ['pieces', 'Watch it with a few customers'], ['pieces', 'A teammate reads it'], ['pieces', 'Open it to everyone']],
    say: [['Place a piece', 'Move A teammate reads it to Step 2'], ['Rename a step', 'Rename Step 4 to Last step'], ['Rename the board', 'Rename the board to How a refund is paid out']],
  },
  'now-next-later': {
    title: 'Mobile team: what comes first',
    cards: [['now', 'Sign in with a passkey'], ['now', 'Fix the crash on older phones'], ['next', 'Work without a connection'], ['next', 'Share a file from any screen'],
      ['next', 'Bigger text in lists'], ['later', 'A tablet layout'], ['later', 'Widgets for the home screen']],
    say: [['Move a card', 'Move Work without a connection to Now'], ['Add a card', 'Add a card called Quieter notifications to Later'], ['Limit a column', 'Let Now hold 2'], ['Rename a column', 'Rename Later to Not this year']],
  },
  'must-should-could': {
    title: 'First version of the booking page',
    cards: [['must', 'Pick a day and a time'], ['must', 'Pay by card'], ['must', 'A confirmation by email'], ['should', 'Move a booking yourself'], ['should', 'Reminder the day before'],
      ['could', 'Pick your room'], ['wont', 'Gift cards']],
    say: [['Move a card', 'Move Reminder the day before to Could'], ['Add a card', 'Add a card called Book for a group to Should'], ['Limit a column', 'Let Should hold 3'], ['Rename a column', 'Rename Could to If there is time']],
  },
  triage: {
    title: 'Support desk, Monday morning',
    cards: [['new', 'Export stops at 1,000 rows'], ['new', 'Wrong total on an invoice'], ['new', 'How do I add a teammate?'],
      ['today', 'Sign-in email never arrives'], ['today', 'Search is slow since Friday'], ['today', 'Refund for a double charge'],
      ['waiting', 'Blurry logo, screenshot asked for'], ['done', 'Password reset link fixed']],
    say: [['Move a card', 'Move Refund for a double charge to Done'], ['Add a card', 'Add a card called Cannot change my email to New'], ['Limit a column', 'Let Waiting hold 5'], ['Rename a column', 'Rename Waiting to Waiting for the customer']],
  },
  rank: {
    title: 'What should we fix first?', ask: 'Help center: which three fixes help the most people?',
    cards: [['ranked', 'Search finds old answers'], ['rank-tray', 'Pictures show the old menu'], ['rank-tray', 'No page on refunds'], ['rank-tray', 'Too many steps to reach us'], ['rank-tray', 'Titles nobody searches for']],
    say: [['Rank a card', 'Move No page on refunds to Your top 3'], ['Rename a column', 'Rename Your top 3 to This month'], ['Rename the board', 'Rename the board to Topics for the offsite']],
  },
  'decision-path': {
    title: 'Repair or replace the van?',
    lanes: { question: 'Repair or replace?', 'option-a': 'Repair it', 'option-b': 'Buy a used one', decide: 'Decide by Friday' },
    outcomes: { question: 'The delivery van needs a new gearbox.', 'option-a': 'Back on the road in a week, and older every year.', 'option-b': 'Costs more now, with fewer days in the garage.', decide: 'Write down what you chose and why.' },
    say: [['Take a step', 'Move Our choice to Repair it'], ['Rename a step', 'Rename Buy a used one to Lease a new one'], ['Rename the board', 'Rename the board to Which office?']],
  },
})

/** The board a component's story shows: its preset with the story's own words and cards; the preset itself when it has none. */
export function storyBoard(id, preset) {
  const story = COMPONENT_STORIES[id]
  if (!story) return null
  // A card keeps the preset's id where the board's own rules name it (a poll's vote, a quiz's pieces, a private card).
  const named = story.cards && preset.quiz?.questions?.[0]?.cards, one = preset.cards.length === 1 ? preset.cards[0].id : null
  const cards = story.cards ? story.cards.map(([laneId, label, more], index) => ({ id: named?.length ? 'story-' + (index + 1) : one ?? 'story-' + (index + 1), label, laneId, ...more })) : preset.cards
  return {
    ...preset, title: story.title, cards,
    lanes: preset.lanes.map(lane => ({ ...lane, ...(story.lanes?.[lane.id] && { label: story.lanes[lane.id] }), ...(story.outcomes?.[lane.id] && { station: { ...lane.station, outcome: story.outcomes[lane.id] } }) })),
    ...(story.ask && { callout: { ...preset.callout, text: story.ask } }),
    ...(preset.quiz && { quiz: { ...preset.quiz, questions: preset.quiz.questions.map((question, index) => index ? question : { ...question, ...(story.ask && { prompt: story.ask }), ...(story.cards && { cards: cards.map(card => card.id) }) }) } }),
    ...(story.axis && { axis: Object.fromEntries(Object.entries({ ...preset.axis, ...story.axis }).filter(([, value]) => value !== undefined)) }),
    ...(story.step && { behaviour: { ...preset.behaviour, rules: preset.behaviour.rules.map(rule => rule.kind === 'axisSnap' ? { ...rule, step: story.step } : rule) } }),
  }
}

/** What to say to a board that is still a component's story (its title and its cards as the story has them): [{ words, text }]. */
export function storySayings(id, board) {
  const story = COMPONENT_STORIES[id]
  if (!story || board?.title !== story.title) return []
  const labels = new Set(board.cards.map(card => card.label))
  return (story.cards ?? []).every(([, label]) => labels.has(label)) ? story.say.map(([words, text]) => ({ words, text })) : []
}
