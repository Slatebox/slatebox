// The second and third questions of AI literacy at work's badge checks (other-questions.mjs has the rules).
import { number, pick, picks, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-article-4': [
    [
      says(true, 'A company that uses an AI tool for its work counts as a deployer under the Act.', 'A deployer is any person or organization that uses an AI system under its authority, except for personal use.'),
      says(false, 'Only organizations can be deployers under the Act, never a single person.', 'A deployer is any person or organization that uses an AI system under its authority in professional work.'),
    ],
    [
      place('In which month does each part of the Act begin to count?', [
        ['The text appears in the Official Journal', '2024-07', 'lit-f8'], ['The ban on some AI practices applies', '2025-02', 'lit-f5'],
        ['The Regulation applies in general', '2026-08', 'lit-f6'], ['The rules for Annex III systems apply', '2027-12', 'lit-f7'],
      ], 'The text came out in July 2024, the bans apply from February 2025, the Regulation in general from August 2026, and the Annex III rules from December 2027.'),
      place('A team makes a calendar of the Act. Where does each entry go?', [
        ['The EU publishes the Regulation', '2024-07', 'lit-f8'], ['AI literacy measures have to begin', '2025-02', 'lit-f5'],
        ['Most of the remaining rules apply', '2026-08', 'lit-f6'], ['High-risk systems of Annex III get their rules', '2027-12', 'lit-f7'],
      ], 'It was published in July 2024. Article 4 on literacy applies from February 2025, most rules from August 2026, and the Annex III rules from December 2027.'),
    ],
    [
      pick('Your company uses AI tools at work. Whose AI literacy do its measures have to support?', ['Every customer\'s', '*Its staff\'s, and others\' who use the tools for it', 'Only its programmers\'', 'Only that of the managers who buy the tools'], 'Article 4 covers staff and others who operate or use AI systems on the company\'s behalf.', { factId: 'lit-f1' }),
      pick('A company has an AI tool built for it and sells the tool under its own name. What is it under the Act?', ['Not covered, because others built it', 'A supervisory authority', 'Only a customer of the builder', '*A provider'], 'A provider develops an AI system, or has one developed, and puts it on the market under its own name.', { factId: 'lit-f12' }),
    ],
  ],
  'check-risk-tiers': [
    [
      says(false, 'A system used only to detect financial fraud is high-risk under Annex III.', 'Annex III lists credit scoring as high-risk, except for systems that detect financial fraud.'),
      says(true, 'A system that evaluates whether a person is creditworthy is high-risk under Annex III.', 'Annex III names systems that evaluate creditworthiness or set a credit score.'),
    ],
    [
      tree('Your company lists four ideas. Which does the Act ban, and which carry a duty to tell people?', 'Four ideas', [
        ['Banned (Article 5)', ['Watch workers\' faces for signs of anger', 'risk-f1'], ['Collect faces from the web to recognize anyone', 'risk-f2']],
        ['A duty to tell (Article 50)', ['An assistant that chats with customers', 'risk-f7'], ['A made-up voice of a real person in a film', 'risk-f8']],
      ], 'Inferring emotions at work and scraping faces are banned. People must be told about assistants they talk to and about deep fakes.'),
      tree('Which article speaks about each use?', 'Two articles of the Act', [
        ['Article 5: banned', ['Read students\' emotions during class', 'risk-f1'], ['Scrape camera footage for faces', 'risk-f2']],
        ['Article 50: tell people', ['A deep fake picture in a campaign', 'risk-f8'], ['A phone assistant that speaks with callers', 'risk-f7']],
      ], 'Article 5 bans inferring emotions in education and scraping faces. Article 50 asks for openness about deep fakes and AI that people talk to.'),
    ],
    [
      tree('Which areas are high-risk, and which tool falls under each?', 'High-risk (Annex III)', [
        ['*Employment', ['A tool that places targeted job ads', 'risk-f4']],
        ['*Education', ['A tool that marks students\' exams', 'risk-f5']],
      ], 'Placing targeted job ads belongs to employment and evaluating learning outcomes to education. Both areas are in Annex III.', { factIds: ['risk-f10'] }),
      tree('Your group uses two tools. Which area of Annex III is each one in?', 'High-risk (Annex III)', [
        ['*Employment', ['A tool that evaluates job candidates', 'risk-f4']],
        ['*Education', ['A tool that scores what trainees learned', 'risk-f5']],
      ], 'Evaluating candidates belongs to employment. Evaluating what people learned in vocational training belongs to education.', { factIds: ['risk-f10'] }),
    ],
    [
      number('For a small company, 7% of turnover may be very little. Up to how many million euros can its fine for a banned practice still be?', 35, 'The limit is 35 million euros or 7% of worldwide annual turnover, whichever is higher.', { range: [0, 100], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 0, half: 10 } }),
      number('A company turns over 1,000 million euros a year worldwide. Up to how many million euros can its fine for a banned practice be?', 70, '7% of 1,000 million is 70 million, and that is higher than 35 million.', { derive: true, range: [0, 200], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 0, half: 20 } }),
    ],
  ],
  'check-human-oversight': [
    [
      picks('What must the person who oversees a high-risk AI system be able to do?', ['*Decide not to use it in a given case', 'Accept every result it gives', '*Watch for unexpected performance', '*Bring it to a halt in a safe state'], 'The overseer watches for anomalies, may decide not to use the system, and can stop it safely.'),
      picks('A high-risk system gives a result that looks wrong. What may its overseer do?', ['*Disregard the result', '*Reverse what the system put out', 'Let it stand, because the system sounds sure', '*Interrupt the system'], 'The overseer can disregard, override or reverse the output, and can interrupt the system.'),
    ],
    [
      tree('A shop plans to use a high-risk system on its staff. When does each duty fall?', 'The shop\'s duties', [
        ['Before it goes live', ['Give the overseers training and authority', 'over-f6'], ['Inform the workers\' representatives', 'dep-f1']],
        ['While it runs', ['Watch how it operates', 'dep-f2']],
        ['Afterwards', ['Hold on to the logs it made', 'dep-f3']],
      ], 'Overseers and workers\' representatives come first. The system is monitored while it runs, and its logs are kept.'),
      tree('Where does each item go on a deployer\'s checklist?', 'Checklist for a high-risk system', [
        ['Before the first day', ['Tell the workers who will be subject to it', 'dep-f1']],
        ['Every day it runs', ['Use it the way its instructions say', 'dep-f2'], ['Check that it still works as it should', 'dep-f2']],
        ['Afterwards', ['Keep its logs for six months or more', 'dep-f3']],
      ], 'Tell the workers first, follow the instructions and monitor the system while it runs, and keep its logs for at least six months.'),
    ],
    [
      says(true, 'Approving whatever a system suggests, without a second look, can be a sign of automation bias.', 'Automation bias is the tendency to rely, or over-rely, automatically on what the system produces.'),
      says(false, 'Automation bias means that people trust an AI system too little.', 'It is the opposite: relying on the system\'s output too much, automatically.'),
    ],
  ],
  'check-people-and-data': [
    [
      says(false, 'A customer chatbot may say it is a human as long as its answers are right.', 'People must be told that they are interacting with an AI system, unless that is obvious.'),
      says(true, 'When it is obvious to people that they are talking to an AI system, the Act does not ask for an extra notice.', 'The duty to tell in Article 50 has an exception for cases where it is obvious.'),
    ],
    [
      tree('Who owes each duty, and where does an employer belong?', 'Duties in the Act', [
        ['The provider (builds it)', ['Put a machine-readable mark on made-up audio', 'ppl-f6'], ['Develop it so that people can oversee it', 'ppl-f7']],
        ['The deployer (uses it)', ['Make sure its input data is relevant', 'ppl-f5'], ['Hold on to the system\'s logs', 'dep-f3']],
        ['The deployer (uses it) > *An employer using it at work', ['Inform workers\' representatives first', 'dep-f1']],
      ], 'Providers mark generated content and design for oversight. Deployers look after input data and logs. An employer is a deployer that also informs its workers.'),
      tree('Sort the to-do lists: who has to do what, and which role is an employer a kind of?', 'To-do lists under the Act', [
        ['The provider (builds it)', ['Mark generated video for machines to detect', 'ppl-f6'], ['Build in ways for people to oversee it', 'ppl-f7']],
        ['The deployer (uses it)', ['Check that the data it feeds in fits the purpose', 'ppl-f5'], ['Store the logs it controls for six months', 'dep-f3']],
        ['The deployer (uses it) > *An employer using it at work', ['Tell its staff that they will be subject to it', 'dep-f1']],
      ], 'Marking and designing are the provider\'s part. Input data and logs are the deployer\'s, and an employer also tells its staff.'),
    ],
    [
      pick('An Annex III system helps a bank decide who gets a loan. Who has to tell the applicants that it is used on them?', ['The company that built the system', '*The bank', 'The applicants\' own advisers', 'Nobody, if the decision is fair'], 'The bank is the deployer, and deployers of Annex III systems tell the people that decisions are about.'),
      pick('An Annex III system only helps, and a person makes each final decision. Must the people it is used on still be told?', ['No, because a person decides', 'Only if they are turned down', '*Yes, because it helps make the decision', 'Only if they ask in writing'], 'The duty covers systems that make decisions about people and systems that help make them.'),
    ],
  ],
})
