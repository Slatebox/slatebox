// The story each smart component tells in the library: one team's real piece of work, part way through, so the board's
// rule is seen at work. The library page, its card, its link picture and the copy it opens all show this board
// (library.mjs catalogSample). A new board, and one added from the chat, starts nearly empty and never wears a story
// (the engine's catalogPreset).
//
// `lanes`: columns renamed, by id. `cards`: [column id, words, more?], in the order they stand. `say`: what a person would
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
    lanes: preset.lanes.map(lane => story.lanes?.[lane.id] ? { ...lane, label: story.lanes[lane.id] } : lane),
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
