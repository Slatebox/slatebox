// The second and third questions of Personal data at work's badge checks (other-questions.mjs has the rules).
import { match, number, order, pick, picks, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-what-is-personal-data': [
    [
      says(true, 'Replacing names with numbers you can link back is a security measure. The data stays personal data.', 'Pseudonymized data is still personal data, and pseudonymization is a security measure.'),
      says(false, 'A list with customer numbers in place of names is not personal data, even if you keep the key.', 'If the numbers can be linked back to people, the list is still personal data.'),
    ],
    [
      tree('Which group does each record fall under, and where does special category data belong?', 'Records in one office', [
        ['Personal data', ['A worker\'s bank details', 'pd-f7']],
        ['Not personal data', ['A limited company\'s order history', 'pd-f3'], ['Notes about a customer who died (UK GDPR)', 'pd-f5']],
        ['Personal data > *Special category data', ['A customer\'s political opinions', 'pd-f6'], ['Notes on an employee\'s mental health', 'pd-f9']],
      ], 'Bank details are personal but not special. Political opinions and health are special category data. A company, and under the UK GDPR someone who has died, are not covered.'),
      tree('Sort what the new system will hold. Where does special category data belong?', 'What the system will hold', [
        ['Personal data', ['An employee\'s pay slip', 'pd-f7']],
        ['Not personal data', ['The turnover of a supplier company', 'pd-f3']],
        ['Personal data > *Special category data', ['Fingerprints that identify staff at the door', 'pd-f6'], ['A customer\'s religious beliefs', 'pd-f6'], ['An email about a client\'s broken arm', 'pd-f9']],
      ], 'Pay is personal but not special. Biometrics that identify someone, beliefs and health are special category data. A company\'s turnover is not personal data.'),
    ],
    [
      match('Which rule fits each kind of data under the UK GDPR?', ['Personal, but not special category', 'Covered by separate rules', 'Special category: extra protection'], [
        ['Genetic data', 'Special category: extra protection', 'pd-f6'], ['A salary', 'Personal, but not special category', 'pd-f7'], ['A criminal allegation', 'Covered by separate rules', 'pd-f8'],
      ], 'Genetic data is special category data, a salary is personal only, and criminal allegations have separate rules.'),
      match('You check a personnel file. How does the UK GDPR treat each entry?', ['Covered by separate rules', 'Special category: extra protection', 'Personal, but not special category'], [
        ['A past conviction', 'Covered by separate rules', 'pd-f8'], ['Trade union membership', 'Special category: extra protection', 'pd-f6'], ['An account number for wages', 'Personal, but not special category', 'pd-f7'],
      ], 'Convictions have separate rules, union membership is special category data, and bank details are personal only.'),
    ],
  ],
  'check-collect-and-basis': [
    [
      picks('A shop sends a parcel to a customer. Which of these does it not need for that?', ['Delivery address', '*Marital status', '*Job title', '*Religion'], 'A parcel needs an address. The rest would be collected on the off-chance that it might be useful.'),
      picks('A form books a table at a restaurant. Which fields should go?', ['*Home address', '*Nationality', 'A name for the booking', '*Employer'], 'A booking needs a name. You must not collect the rest in case it is useful one day.'),
    ],
    [
      match('Which lawful basis fits each use?', ['Consent', 'Contract', 'Legal obligation'], [
        ['Preparing a quote that a customer asked for', 'Contract', 'lb-f2'], ['Keeping records that the law demands', 'Legal obligation', 'lb-f3'], ['Showing a customer\'s photo after they said yes', 'Consent', 'lb-f4'],
      ], 'Steps someone asks for before a contract fall under contract. The law\'s demands are a legal obligation, and a yes to one purpose is consent.'),
      match('Three teams explain why they use personal data. Which basis is each one?', ['Legal obligation', 'Consent', 'Contract'], [
        ['"The court order says we have to."', 'Legal obligation', 'lb-f3'], ['"They bought it, so we have to deliver it."', 'Contract', 'lb-f2'], ['"They agreed to get our offers."', 'Consent', 'lb-f4'],
      ], 'A court order is a legal obligation, delivery is needed for the contract, and agreeing to offers is consent.'),
    ],
    [
      number('How many lawful bases does the EU GDPR list, without the one the UK has added?', 6, 'The EU GDPR lists six. The UK GDPR has added a seventh.'),
      number('You can name contract, consent and legal obligation. How many more lawful bases does the UK GDPR have today?', 4, 'The UK GDPR now has seven, and 7 less 3 is 4.', { derive: true }),
    ],
    [
      says(true, 'Your lawful basis should be decided and written down before you use the data.', 'Decide your lawful basis before you start using personal information, and document it.'),
      says(false, 'You only need to document your lawful basis once a regulator asks about it.', 'Document it when you decide it, before you start using the data.'),
    ],
  ],
  'check-subject-access': [
    [
      says(false, 'Someone who asks for their data has to name the law, or the request does not count.', 'No particular words are needed, and nobody has to name the law.'),
      says(true, 'A request counts even when it reaches a colleague who never deals with such requests.', 'A person does not need to send the request to a particular contact.'),
    ],
    [
      place('A worker asks for their data in September 2026. When does each deadline fall?', [
        ['The request arrives', '2026-09', 'sar-f2'], ['The normal deadline for the reply', '2026-10', 'sar-f2'], ['The latest date after a full extension', '2026-12', 'sar-f2'],
      ], 'One month from September is October. Two further months for a complex request make it December.', { derive: true, range: ['2026-07', '2027-02'] }),
      place('A normal reply was due in June 2026. When did the request come in, and what would be the latest date?', [
        ['The request came in', '2026-05', 'sar-f2'], ['The normal deadline', '2026-06', 'sar-f2'], ['The latest date after a full extension', '2026-08', 'sar-f2'],
      ], 'The normal deadline is one month after the request, so it came in May. Two further months lead to August.', { derive: true, range: ['2026-03', '2026-10'] }),
    ],
    [
      order('A request comes in, and you can\'t tell who wrote it. What is the right order?', ['You notice that the sender is unclear', 'You ask at once for proof of identity', 'You receive the proof', 'You answer within a month of that'], 'Ask for proof as soon as possible. The month starts when you receive it.'),
      order('When does the clock run on a request that needs proof of identity? Order the moments.', ['Someone asks for their data', 'You ask them who they are', 'The time limit starts with their proof', 'The time limit ends'], 'The time limit starts when you receive the proof of identity, not when the request arrives.'),
    ],
  ],
  'check-breaches': [
    [
      pick('Why would the theft of a customer database normally have to be reported to the ICO?', ['Every lost file has to be reported', '*It could be used for identity fraud', 'Databases are expensive to replace', 'The police always ask for a report'], 'The ICO\'s example is a stolen customer database that could be used for identity fraud: a likely risk to people.'),
      pick('A list with staff telephone numbers gets lost. What does the ICO\'s example say about it?', ['It must be reported within the hour', 'It does not count as a breach', '*It normally need not be reported', 'Every customer must be told'], 'The loss of a staff telephone list normally would not need to be notified. You still record it.'),
    ],
    [
      number('You become aware of a reportable breach on Friday at noon. Within how many full days must the regulator hear of it, where feasible?', 3, '72 hours are three full days, weekends included.', { derive: true, range: [0, 10], tolerance: { kind: 'abs', full: 0, half: 1 } }),
      number('You became aware of a reportable breach 24 hours ago. How many hours are left to tell the regulator, where feasible?', 48, 'The limit is 72 hours after becoming aware, and 72 less 24 is 48.', { derive: true, range: [0, 100], tolerance: { kind: 'abs', full: 0, half: 12 } }),
    ],
    [
      match('How far does the news of each breach have to go?', ['To the regulator and the people affected', 'Into your own breach record only', 'To the regulator'], [
        ['Harm to people is unlikely', 'Into your own breach record only', 'br-f7'], ['Harm is likely, but the risk is not high', 'To the regulator', 'br-f4'], ['The risk to people is high', 'To the regulator and the people affected', 'br-f6'],
      ], 'Every breach is recorded. A likely risk goes to the regulator, and a likely high risk also to the people affected.'),
      match('Three teams each report a breach. What do you tell them to do?', ['Tell the regulator within 72 hours', 'Write it down, with the reason', 'Tell the regulator and the people too'], [
        ['"People could lose their savings over this."', 'Tell the regulator and the people too', 'br-f6'], ['"Some risk to people is likely, not a high one."', 'Tell the regulator within 72 hours', 'br-f4'], ['"A risk to anyone is unlikely."', 'Write it down, with the reason', 'br-f7'],
      ], 'High risk: the regulator and the people. Likely risk: the regulator. Unlikely risk: your own record, with the reason.'),
    ],
  ],
})
