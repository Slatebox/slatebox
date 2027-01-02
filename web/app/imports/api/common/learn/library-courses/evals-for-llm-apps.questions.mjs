// The second and third questions of Evals for LLM apps' badge checks (other-questions.mjs has the rules).
import { flow, match, number, order, pick, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-beyond-vibes': [
    [
      pick('Every prompt change breaks something else in a team\'s product. What is most likely missing, by the practitioner\'s experience?', ['A larger model', 'A longer prompt', '*Robust evaluations', 'More users'], 'Unsuccessful LLM products almost always share a root cause: a failure to create robust evaluation systems.'),
      pick('What would the practitioner build, to keep an LLM product from failing the way most do?', ['*A robust evaluation system', 'A second product', 'A bigger team', 'A model of its own'], 'The failure to create robust evaluation systems is the root cause he sees again and again.'),
    ],
    [
      says(true, 'Evals made for your users\' tasks can show you things that a public benchmark can\'t.', 'Product evals measure something different from general model benchmarks.'),
      says(false, 'An app needs no evals of its own if its model leads the public benchmarks.', 'A benchmark says how a model does on someone else\'s tasks, not on your users\' tasks.'),
    ],
    [
      match('Which part of the improvement loop is each team in?', ['Changing the system', 'Evaluating quality', 'Debugging issues'], [
        ['It runs its tests on the new version', 'Evaluating quality', 'e-f5'], ['It reads the logs of the bad answers', 'Debugging issues', 'e-f5'], ['It rewrites the prompt', 'Changing the system', 'e-f5'],
      ], 'Tests evaluate quality, logs help to debug, and a new prompt changes the system.'),
      match('Which part of the improvement loop answers each question?', ['Debugging issues', 'Changing the system', 'Evaluating quality'], [
        ['How good are the answers now?', 'Evaluating quality', 'e-f5'], ['What went wrong in this one?', 'Debugging issues', 'e-f5'], ['What do we do differently from now on?', 'Changing the system', 'e-f5'],
      ], 'Evaluating says how good it is, debugging finds what went wrong, and changing the system fixes it.'),
    ],
  ],
  'check-assertions': [
    [
      pick('Why can Level 1 assertions run every time the code changes?', ['Experts write them', '*They are fast and cheap', 'They replace all other evals', 'They never fail'], 'These assertions should run fast and cheaply, so they can run on every change.'),
      pick('You change one line of code in your LLM app. Which evals run right away?', ['An A/B test with real users', 'A round of grading by experts', 'None until the next launch', '*The Level 1 assertions'], 'Assertions are fast and cheap, so they run on every code change.'),
    ],
    [
      tree('A shop\'s assistant answers a customer. Which checks can a plain assertion make, and which need judgment?', 'A check on a reply', [
        ['An assertion can', ['The order number field is filled in', 'e-f6'], ['The tool it calls really exists', 'e-f6']], ['Needs judgment', ['The apology sounds sincere', 'e-f2'], ['The advice helps this customer', 'e-f2']],
      ], 'Code can test a field and a tool\'s name exactly. Whether an apology or advice is good takes judgment.'),
      tree('An app explains a contract to people. Which checks can a plain assertion make, and which need judgment?', 'A check on a reply', [
        ['An assertion can', ['It has fewer than 500 characters', 'e-f6'], ['The date is written in the agreed format', 'e-f6']], ['Needs judgment', ['A beginner can follow the explanation', 'e-f2'], ['Nothing important is left out', 'e-f2']],
      ], 'Length and format can be tested exactly in code. Clear and complete take a person, or a judge checked against one.'),
    ],
    [
      says(false, 'Level 1 assertions should be so thorough that they run for hours, once a month.', 'They should run fast and cheaply, every time the code changes.'),
      says(true, 'A check that is slow and costly is a poor fit for Level 1.', 'Level 1 assertions run on every code change, so they have to be fast and cheap.'),
    ],
  ],
  'check-look-at-data': [
    [
      pick('Reading one trace takes your team two logins and a long search. What would the practitioner tell you?', ['Read fewer traces', 'Let only managers read them', 'Wait until a customer complains', '*Make looking at them easy'], 'You must remove all friction from the process of looking at data.'),
      pick('A team builds a page where every trace is one click away. What is that good for?', ['It replaces the tests', '*It removes friction from looking at data', 'It makes the model faster', 'It hides the failures'], 'You must remove all friction from the process of looking at data.'),
    ],
    [
      order('A travel app gives wrong answers. How does its team analyze the errors, in order?', ['Keep a full record of every run', 'Read through some of the records', 'Count: dates 12 times, prices 4 times', 'Repair the dates, then check again'], 'Log, read a sample, name and count the kinds of failure, then fix the most common one and check again.'),
      order('Four notes from one error analysis. In which order were they written?', ['"All runs are being recorded now."', '"I have read fifty of them."', '"Wrong names are the most common failure."', '"Names are fixed, let\'s look again."'], 'Records come first, then reading, then naming and counting, then the fix and another look.'),
    ],
    [
      match('Which word names each of these?', ['Error analysis', 'A trace', 'An assertion'], [
        ['One run\'s input, prompts, tool calls and output', 'A trace', 'e-f10'], ['Code that fails when the JSON is broken', 'An assertion', 'e-f6'], ['A count: 12 wrong dates, 5 rude replies', 'Error analysis', 'e-f12'],
      ], 'A trace records one run, an assertion checks something exactly, and error analysis sorts and counts the failures.'),
      match('What do you need in each case?', ['An assertion', 'Error analysis', 'A trace'], [
        ['See all that happened in one run', 'A trace', 'e-f10'], ['Catch a missing field on every change', 'An assertion', 'e-f6'], ['Learn which kind of failure is most common', 'Error analysis', 'e-f12'],
      ], 'A trace shows one run, an assertion catches exact faults, and error analysis shows which failures matter most.'),
    ],
  ],
  'check-pass-fail': [
    [
      pick('Three colleagues grade the same outputs and never agree. What does the guide suggest?', ['Add three more graders', '*Go by one principal domain expert', 'Take the average of all three', 'Let the model decide'], 'The first step is to find the principal domain expert. One clear voice beats a committee that never agrees.'),
      pick('Your app helps lawyers with contracts. Who should be the first to grade its answers?', ['The newest engineer', 'Ten people from the street', '*The lawyer whose judgment counts most', 'The model that wrote them'], 'Find the principal domain expert: the one person whose judgment defines good for this product.'),
    ],
    [
      says(true, 'With a scale from 1 to 5, graders often can\'t say what makes a 3 rather than a 4.', 'Uncalibrated 1 to 5 scales are a common mistake for that reason.'),
      says(false, 'The more dimensions you score from 1 to 5, the clearer your first results are.', 'Uncalibrated scales across many dimensions are a common mistake. Start with pass or fail.'),
    ],
    [
      match('One graded answer. Which part of the grade is each of these?', ['The critique', 'The expert', 'The judgment'], [
        ['"Fail."', 'The judgment', 'e-f14'], ['"It promises a refund that we don\'t give."', 'The critique', 'e-f16'], ['The head of customer support, who graded it', 'The expert', 'e-f13'],
      ], 'The judgment is pass or fail, the critique says why, and the domain expert is the one who decides.'),
      match('Three teams each left something out. What is missing?', ['Pass or fail', 'A critique', 'A principal expert'], [
        ['Nobody knows why an answer was rejected', 'A critique', 'e-f16'], ['Every grade is a long "it depends"', 'Pass or fail', 'e-f14'], ['Everyone goes by a different idea of good', 'A principal expert', 'e-f13'],
      ], 'Critiques give the reason, pass or fail gives a clear answer, and one expert gives one idea of good.'),
    ],
  ],
  'check-llm-judge': [
    [
      pick('Your LLM judge agrees with your expert in only half of the cases. What do you do?', ['Trust the judge, since it is faster', 'Stop asking the expert', 'Stop comparing them', '*Don\'t rely on it yet, and improve it'], 'The agreement between the two tells you how much you can rely on automatic evaluation. Half is too little.'),
      pick('On which cases do you test whether an LLM judge agrees with your expert?', ['The ones in its prompt', '*Ones it was not shown before', 'The easiest ones', 'Ones that nobody has graded'], 'Compare the two on cases the judge was not shown. Agreement on its own examples proves little.'),
    ],
    [
      number('A strong judge agrees with people as often as in the 2023 study. On about how many of 50 answers is that?', 40, 'The study found about 80% agreement, and 80% of 50 is 40.', { derive: true, range: [0, 50], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 2, half: 6 } }),
      number('A strong judge agrees with people as often as in the 2023 study. On about how many of 100 answers do they still disagree?', 20, 'They agree on about 80 of 100, so they disagree on about 20.', { derive: true, unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 4, half: 12 } }),
    ],
    [
      tree('Three judges at work. Which bias does each one show?', 'A judge\'s habit', [
        ['Position bias', ['It picks the first answer, even after the two trade places', 'e-f18']], ['Verbosity bias', ['It calls the wordier answer better', 'e-f18']], ['Self-enhancement', ['It rates text from its own model highest', 'e-f18']],
      ], 'Position is about the order, verbosity about the length, and self-enhancement about its own text.'),
      tree('Three precautions. Which bias does each one guard against?', 'A precaution', [
        ['Position bias', ['Swap the two answers and ask again', 'e-f18']], ['Verbosity bias', ['Compare answers of the same length', 'e-f18']], ['Self-enhancement', ['Let a different model do the judging', 'e-f18']],
      ], 'Swapping helps against position bias, equal length against verbosity bias, and another judge against self-enhancement.'),
    ],
  ],
  'check-criteria-drift': [
    [
      pick('After thirty answers, your expert wants to change the rubric. What is going on?', ['The expert was the wrong choice', 'The judge has a position bias', '*Criteria drift, which is normal', 'The app has got worse'], 'Grading outputs helps people define their criteria, so the rubric moves.'),
      pick('Why can\'t you finish your criteria before you start to grade?', ['*Grading shows you what you care about', 'Criteria only work for one day', 'Graders should not know them', 'The judge has to write them'], 'Users need criteria to grade outputs, but grading outputs helps them define the criteria.'),
    ],
    [
      flow('A travel app gets a judge by critique shadowing. What happens, step by step?', [
        ['First', 'Find the principal domain expert.', 'Ask the top travel agent', 'e-f13'],
        ['Then', 'Pass or fail, with critiques.', 'She grades trips and says why', 'e-f16'],
        ['Next', 'The judge learns from the graded examples.', 'Her grades go into the prompt', 'e-f25'],
        ['Finally', 'Compare, revise, repeat.', 'Compare the judge with her, adjust', 'e-f24'],
      ], ['The judge grades only itself'], 'The expert comes first, then her graded critiques, then a judge prompted with them, then rounds of comparison.'),
      flow('What does each step of critique shadowing leave you with? Put the results in order.', [
        ['First', 'One clear voice.', 'A person who defines good', 'e-f13'],
        ['Then', 'Real outputs, graded.', 'Pass/fail calls with reasons', 'e-f16'],
        ['Next', 'An LLM that has seen them.', 'A judge prompted with those calls', 'e-f25'],
        ['Finally', 'Another round follows.', 'An agreement rate to improve', 'e-f24'],
      ], ['Scores from 1 to 5 for nine traits'], 'First the expert, then critiques, then the judge, then a measure of agreement that starts the next round.'),
    ],
    [
      says(true, 'Grading real outputs helps people find out what their criteria are.', 'That is criteria drift: you need criteria to grade, and grading helps you define them.'),
      says(true, 'It is normal that a rubric changes while the grading goes on.', 'Grading outputs helps users define their criteria, so plan for a rubric that moves.'),
    ],
  ],
  'check-three-levels': [
    [
      pick('What happens at Level 3?', ['Unit tests', 'Grading by people and judges', 'Reading traces', '*A/B testing'], 'Level 1 is unit tests, Level 2 human and model eval, and Level 3 A/B testing.'),
      pick('Who takes part in a Level 3 evaluation?', ['Only the code', 'One expert and a judge', '*Real users', 'Nobody: it runs by itself'], 'Level 3 is A/B testing with real users.'),
    ],
    [
      order('This time from costliest to cheapest:', ['A/B tests', 'Human and model grading', 'Assertions'], 'Each level costs more than the one before, and A/B tests are Level 3.'),
      order('Three ways to evaluate. Put them in order, the cheapest first.', ['A test in code that the reply is valid JSON', 'An expert and a judge grade traces', 'Two versions compared with real users'], 'Assertions are the cheapest, grading costs more, and A/B tests cost the most.'),
    ],
    [
      match('Which level is due in each case?', ['Level 2', 'Level 3', 'Level 1'], [
        ['Someone has changed a line of code', 'Level 1', 'e-f8'], ['It is the day set for grading traces', 'Level 2', 'e-f8'], ['The product has changed in a big way', 'Level 3', 'e-f8'],
      ], 'Level 1 runs on every code change, Level 2 on a set cadence, Level 3 after significant product changes.'),
      match('How often does each level run?', ['Only after a big product change', 'Every time the code changes', 'On fixed days'], [
        ['Level 1', 'Every time the code changes', 'e-f8'], ['Level 2', 'On fixed days', 'e-f8'], ['Level 3', 'Only after a big product change', 'e-f8'],
      ], 'The cheaper a level is, the more often it can run.'),
    ],
  ],
})
