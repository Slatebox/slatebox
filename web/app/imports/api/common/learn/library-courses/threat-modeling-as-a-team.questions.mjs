// The second and third questions of Threat modeling as a team's badge checks (other-questions.mjs has the rules).
import { flow, match, number, pick, picks, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-what-it-is': [
    [
      match('Which word belongs to each description?', ['Threats', 'Anti-pattern', 'Threat modeling'], [
        ['A team studies a diagram for security concerns', 'Threat modeling', 'tm-f1'], ['What comes out, and guides design and testing', 'Threats', 'tm-f4'], ['A way of working the Manifesto warns about', 'Anti-pattern', 'tm-f7'],
      ], 'Threat modeling analyzes representations of a system, its output is known as threats, and anti-patterns should be avoided.'),
      match('Which word fills each gap?', ['Anti-pattern', 'Threat modeling', 'Threats'], [
        ['Later design decisions build on the ...', 'Threats', 'tm-f4'], ['An ... is something a team should avoid', 'Anti-pattern', 'tm-f7'], ['... looks at representations of a system', 'Threat modeling', 'tm-f1'],
      ], 'Threats inform later decisions, anti-patterns should be avoided, and threat modeling analyzes representations of a system.'),
    ],
    [
      flow('A team works through the four questions for its sign-up page. What does it do, in order?', [
        ['First', 'What are we working on?', 'Draw the sign-up page and its data', 'tm-f2'],
        ['Then', 'What can go wrong?', 'List how it could be abused', 'tm-f2'],
        ['Next', 'What are we going to do about it?', 'Choose a fix for each problem', 'tm-f2'],
        ['Finally', 'Did we do a good enough job?', 'Look back: is it good enough?', 'tm-f2'],
      ], ['Find out who is to blame'], 'Describe the system, find what can go wrong, decide what to do, then judge the result.'),
      flow('Four notes from one session: put them in the order of the four questions.', [
        ['First', 'What are we working on?', '"We are building file sharing."', 'tm-f2'],
        ['Then', 'What can go wrong?', '"A stranger could guess a link."', 'tm-f2'],
        ['Next', 'What are we going to do about it?', '"Links will expire after a week."', 'tm-f2'],
        ['Finally', 'Did we do a good enough job?', '"Yes, the main risks are covered."', 'tm-f2'],
      ], ['"Dana caused this problem."'], 'The questions go from the system to its threats, to the response, to whether the job was good enough.'),
    ],
    [
      says(true, 'A team can use the Manifesto\'s ideas with whichever method it already follows.', 'The Manifesto is methodology-agnostic.'),
      says(false, 'The Manifesto tells you which method you have to follow.', 'It contains ideas, is not a how-to, and is methodology-agnostic.'),
    ],
  ],
  'check-values-principles': [
    [
      match('Which value does each team need to hear?', ['Doing threat modeling', 'Finding and fixing design issues', 'People and collaboration'], [
        ['"We ticked every box, so we are done."', 'Finding and fixing design issues', 'val-f1'], ['"The new tool will do it, no need to meet."', 'People and collaboration', 'val-f2'], ['"We plan to talk about starting it soon."', 'Doing threat modeling', 'val-f4'],
      ], 'Fixing design issues beats checkboxes, people beat tools, and doing it beats talking about it.'),
      match('Which value does each team live by?', ['People and collaboration', 'Doing threat modeling', 'Finding and fixing design issues'], [
        ['It holds a session today, not a discussion about one', 'Doing threat modeling', 'val-f4'], ['It repairs a weak design that no form asks about', 'Finding and fixing design issues', 'val-f1'], ['It gathers everyone before it picks a tool', 'People and collaboration', 'val-f2'],
      ], 'Doing over talking, fixing design issues over compliance, and people over processes and tools.'),
    ],
    [
      pick('What is key to a common understanding, according to the Manifesto?', ['A longer document', '*Dialog', 'A better tool', 'The opinion of one expert'], 'Dialog is key to establishing common understandings. Documents record them.'),
      pick('A team writes down what it came to understand. What does that make possible, besides a record?', ['Skipping the next session', 'Doing without dialog', '*Measurement', 'Perfect security'], 'Documents record the understandings and enable measurement.'),
    ],
    [
      number('You remember three of the Manifesto\'s values. How many have you forgotten?', 2, 'It lists five values, and 5 less 3 is 2.', { derive: true }),
      number('Each value in the Manifesto is a pair: one thing over another. How many sides do all the pairs have together?', 10, 'There are five pairs with two sides each.', { derive: true, range: [0, 20], tolerance: { kind: 'abs', full: 0, half: 2 } }),
    ],
  ],
  'check-patterns': [
    [
      match('Which anti-pattern is each team stuck in?', ['Perfect representation', 'Hero threat modeler', 'Admiration for the problem'], [
        ['"Only Mia can do it, so we wait for Mia."', 'Hero threat modeler', 'anti-f1'], ['"Let us analyze the problem once more."', 'Admiration for the problem', 'anti-f2'], ['"We start when the diagram is flawless."', 'Perfect representation', 'anti-f4'],
      ], 'Waiting for one person is the hero, endless analysis is admiration, and waiting for the ideal diagram is perfect representation.'),
      match('Which advice does each team need?', ['Draw a second, different view', 'Let everyone take part', 'Choose a practical solution'], [
        ['A long report on the problem, and no action', 'Choose a practical solution', 'anti-f2'], ['Months of work on one ideal diagram', 'Draw a second, different view', 'anti-f4'], ['One specialist does all of it alone', 'Let everyone take part', 'anti-f1'],
      ], 'Go beyond analysis to solutions, make several representations, and let everyone do threat modeling.'),
    ],
    [
      tree('Which advice is in line with the Manifesto\'s values, and which is an anti-pattern?', 'Advice from colleagues', [
        ['Values', ['Put working together before the choice of tool', 'val-f2'], ['Refine the model again and again', 'val-f5']],
        ['Anti-patterns', ['Leave it to the one with a gift for it', 'anti-f1'], ['Look for the single ideal view', 'anti-f4']],
      ], 'Collaboration and continuous refinement are values. The hero and the perfect representation are anti-patterns.'),
      tree('Four teams, four habits. Does each one live a value, or is it in an anti-pattern?', 'Four teams', [
        ['Values', ['It improves its threat model every month', 'val-f5'], ['It solves things together, whatever the tool', 'val-f2']],
        ['Anti-patterns', ['It waits until its star is back from vacation', 'anti-f1'], ['It keeps polishing the only diagram it has', 'anti-f4']],
      ], 'Steady refinement and collaboration are values. Depending on one person or one diagram are anti-patterns.'),
    ],
    [
      says(false, 'Threat modeling works best when only security experts are in the room.', 'The pattern is varied viewpoints: a diverse team that works across functions.'),
      says(true, 'Inviting people from different functions to a session follows one of the Manifesto\'s patterns.', 'Varied viewpoints calls for a diverse team, the right experts and cross-functional collaboration.'),
    ],
  ],
  'check-team-habit': [
    [
      picks('Which of these keep a threat model useful over time?', ['Treat it as finished after one meeting', '*Keep a version of each model', '*Agree in advance when the work is done', '*Go back to old threats after a change'], 'Models are versioned, the team agrees when the work is done, and a change triggers a new look.'),
      picks('Your team adds payments to its app. What does a good habit look like now?', ['*Go through the earlier threats again', '*Save the result as a new version', 'Keep the old model, since it was approved', '*Say in advance when this round is done'], 'A change to the system triggers analysis of earlier threats. The new model is versioned, and done is agreed in advance.'),
    ],
    [
      number('Your program covers strategy, education and creating threat models. How many of the catalog\'s process areas are left?', 4, 'The catalog has seven process areas, and 7 less 3 is 4.', { derive: true, range: [0, 12] }),
      number('A team has checked five of the catalog\'s process areas. How many has it still to check?', 2, 'The catalog has seven process areas, and 7 less 5 is 2.', { derive: true, range: [0, 12] }),
    ],
    [
      says(true, 'A program that reaches a reasonable level of security and privacy has reached its goal.', 'An organization should not aim for perfection: "reasonable" is the goal.'),
      says(false, 'If any risk is left at the end, the threat modeling program has failed.', 'The goal is reasonable security and privacy, not perfect security.'),
    ],
  ],
})
