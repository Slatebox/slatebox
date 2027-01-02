// The second and third questions of Secure your startup's badge checks (other-questions.mjs has the rules).
import { flow, match, number, pick, picks, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-six-areas': [
    [
      match('Which area does each task belong to?', ['Recover', 'Identify', 'Detect'], [
        ['List every app and account you rely on', 'Identify', 'csf-f8'], ['Look into a sign-in that seems odd', 'Detect', 'csf-f9'], ['Bring the web shop back after an attack', 'Recover', 'csf-f10'],
      ], 'Knowing your assets is Identify, finding possible attacks is Detect, and restoring what was hit is Recover.'),
      match('Which question does each area ask?', ['Could this be an attack?', 'How do we restore what was hit?', 'What do we rely on, and what threatens it?'], [
        ['Detect', 'Could this be an attack?', 'csf-f9'], ['Recover', 'How do we restore what was hit?', 'csf-f10'], ['Identify', 'What do we rely on, and what threatens it?', 'csf-f8'],
      ], 'Identify looks at assets and risks, Detect at possible attacks, and Recover at what an incident affected.'),
    ],
    [
      number('Your company has worked on Protect and Detect so far. How many of the framework\'s areas are still open?', 4, 'There are six areas, so Govern, Identify, Respond and Recover are still open.', { derive: true }),
      number('A slide on the framework shows Govern, Identify, Protect, Respond and Recover. How many areas did the author forget?', 1, 'One of the six is missing: Detect.', { derive: true }),
    ],
    [
      says(true, 'The framework names outcomes and leaves it to you how to reach them.', 'It does not prescribe how outcomes should be achieved.'),
      says(true, 'The framework links to resources with practices and controls that you could use.', 'It links to such resources, and it does not prescribe how to reach an outcome.'),
    ],
  ],
  'check-govern-protect': [
    [
      picks('Someone has typed the right password. Which of these could be the second factor?', ['The same password again', '*A smartcard', '*A time-sensitive code from an app', '*A hardware token'], 'An app code, a hardware token and a smartcard each add something to the password.'),
      picks('Which of these sign-ins use multi-factor authentication?', ['*A password, then a hardware token', '*A password, then a smartcard', 'A password, then a second password', '*A password, then a code from an app'], 'The second step has to be something other than a password: a token, a smartcard or an app code.'),
    ],
    [
      tree('Which area does each item on your to-do list belong to?', 'Your to-do list', [
        ['Govern', ['Compare offers for insurance against attacks', 'gov-f3'], ['Weigh the risks a new payroll provider brings', 'gov-f4']],
        ['Protect', ['Make contractors use a second factor too', 'pr-f1'], ['Replace the router\'s factory password', 'pr-f9']],
      ], 'Insurance and supplier risks are Govern. Multi-factor sign-in and changing default passwords are Protect.'),
      tree('The team has four questions for its Monday meeting. Which area is each one about?', 'Monday\'s questions', [
        ['Govern', ['Is this vendor safe enough to sign with?', 'gov-f4'], ['Should we be insured?', 'gov-f3']],
        ['Protect', ['Do any devices still have default passwords?', 'pr-f9'], ['Does everyone sign in with a second factor?', 'pr-f1']],
      ], 'Vendors and insurance are decisions of Govern. Default passwords and second factors are basics of Protect.'),
    ],
    [
      number('A password has 8 characters. At least how many more does it need to be a strong one?', 4, 'A strong password has at least 12 characters, and 12 less 8 is 4.', { derive: true, range: [0, 20], tolerance: { kind: 'abs', full: 0, half: 1 } }),
      number('You need two different strong passwords. At least how many characters is that in all?', 24, 'Each has at least 12 characters, so two have at least 24.', { derive: true, range: [0, 50], tolerance: { kind: 'abs', full: 0, half: 4 } }),
    ],
  ],
  'check-plans': [
    [
      match('Which plan do you open?', ['Business continuity plan', 'Disaster recovery plan', 'Incident response plan'], [
        ['Someone has broken into your mail server', 'Incident response plan', 'rs-f2'], ['The flood is over: resume operations', 'Disaster recovery plan', 'rs-f3'], ['Keep selling while the systems are down', 'Business continuity plan', 'rs-f4'],
      ], 'A security incident needs the response plan, resuming operations the recovery plan, and working through a disruption the continuity plan.'),
      match('What is each plan for?', ['Resuming after an unplanned event', 'Working on through a disruption', 'Reacting to a security incident'], [
        ['Business continuity plan', 'Working on through a disruption', 'rs-f4'], ['Incident response plan', 'Reacting to a security incident', 'rs-f2'], ['Disaster recovery plan', 'Resuming after an unplanned event', 'rs-f3'],
      ], 'Continuity keeps you operating, incident response reacts to a security incident, and disaster recovery resumes operations.'),
    ],
    [
      flow('A company is well prepared, and one day it is attacked. What does it do, step by step?', [
        ['First', 'The plans exist before any incident.', 'Agree on the plans', 'rs-f1'],
        ['Then', 'They are tested regularly.', 'Try the plans out in a drill', 'rs-f1'],
        ['While recovering', 'Employees, customers and others are kept informed.', 'Tell customers how the recovery goes', 'rc-f1'],
        ['Afterward', 'Lessons learned go into policy and plan.', 'Change the plan with what it learned', 'rc-f2'],
      ], ['Decide who does what once it happens'], 'Plans are made and tested ahead of time, people are kept informed, and the lessons improve the plan.'),
      flow('Order the notes from one company\'s year.', [
        ['First', 'Have plans in place before an incident happens.', '"The plan is written."', 'rs-f1'],
        ['Then', 'Test the plans regularly.', '"The test showed two gaps."', 'rs-f1'],
        ['While recovering', 'Keep key stakeholders informed.', '"Staff get news twice a day."', 'rc-f1'],
        ['Afterward', 'Update policy and plan with the lessons.', '"The lessons are in the policy."', 'rc-f2'],
      ], ['"No one may know we had an incident."'], 'Write, test, keep people informed while you recover, then update the policy and the plan.'),
    ],
    [
      says(true, 'An incident response plan should exist before the first incident happens.', 'Have plans in place before an incident happens, and test them regularly.'),
      says(false, 'Testing a plan once, when it is new, is enough.', 'Plans should be tested regularly.'),
    ],
  ],
  'check-ransomware': [
    [
      pick('What do the scam emails that start most ransomware attacks carry?', ['A bill you can only pay by check', '*Links and attachments', 'A phone number and nothing else', 'A copy of your own password'], 'Most attacks start with phishing or scam emails with links and attachments.'),
      pick('You want to stop most ransomware where it begins. What do you teach your staff to spot?', ['Weak batteries', 'Slow computers', 'Expired licenses', '*Phishing emails'], 'Most ransomware attacks start with phishing or scam emails.'),
    ],
    [
      tree('Which list does each task go on?', 'Two lists', [
        ['Before an attack', ['Save important files to a drive kept offline', 'rw-f3'], ['Tell people about the plan to keep working', 'rw-f4']],
        ['If you are attacked', ['Take the infected laptop off the network', 'rw-f5'], ['Call the local FBI office', 'rw-f7']],
      ], 'The offline copy and the plan have to be there before. Disconnecting devices and reporting come once you are hit.'),
      tree('When does a small company do each of these?', 'A small company and ransomware', [
        ['Before an attack', ['Back up files, programs and system offline', 'rw-f3'], ['Work out how to run without the systems', 'rw-f4']],
        ['If you are attacked', ['Leave infected devices switched on, but offline', 'rw-f5'], ['Inform the regulators of its industry', 'rw-f7']],
      ], 'Backups and plans are made ahead of time. Infected devices stay on but offline, and regulators are told, once it happens.'),
    ],
    [
      says(false, 'Law enforcement recommends paying the ransom when the locked files are important.', 'Law enforcement does not recommend paying.'),
      says(true, 'A company can pay the ransom and still not get its data back.', 'Paying the ransom does not guarantee you get your data back.'),
    ],
  ],
  'check-web-host-email': [
    [
      match('Which tool answers each question?', ['DMARC', 'SPF', 'DKIM'], [
        ['May this server send mail for this domain?', 'SPF', 'em-f1'], ['Was this mail changed on the way?', 'DKIM', 'em-f2'], ['Does the hidden address match the From line?', 'DMARC', 'em-f3'],
      ], 'SPF verifies the server, DKIM\'s signature shows tampering, and DMARC compares the addresses.'),
      match('Which tool catches each problem?', ['DKIM', 'DMARC', 'SPF'], [
        ['A From line that hides another address', 'DMARC', 'em-f3'], ['A server with no right to send for you', 'SPF', 'em-f1'], ['A message tampered with on its way', 'DKIM', 'em-f2'],
      ], 'DMARC checks the From address, SPF the sending server, and DKIM the signature on the message.'),
    ],
    [
      says(false, 'No email service comes with SPF, DKIM and DMARC. You always have to set them up yourself.', 'Certain well-known email services guarantee that all three come with the system.'),
      says(true, 'When you choose an email service, you can pick one that guarantees SPF, DKIM and DMARC.', 'Certain well-known email services guarantee all three.'),
    ],
    [
      picks('What should you find out about a web host\'s security?', ['*Who can access your visitors\' data', 'How many fonts it offers', '*How it handled its last breach', '*Whether the latest version of TLS is included'], 'Ask about visitors\' data, past breaches and TLS. Fonts are a design question.'),
      picks('Which answers from a web host should worry you?', ['*"TLS? We don\'t offer that."', '*"We can\'t say where visitors\' data is stored."', '*"We had a breach, but we won\'t discuss it."', '"Our office is closed on Sundays."'], 'TLS, the storage of visitors\' data and recent breaches are what you ask a host about.'),
    ],
  ],
  'check-insurance': [
    [
      match('Which detail of a policy helps in each situation?', ['24-hour breach hotline', 'Ransom demand cover', 'Duty to defend'], [
        ['A customer sues you over a breach', 'Duty to defend', 'ins-f6'], ['You find a breach at 2 a.m. on a holiday', '24-hour breach hotline', 'ins-f7'], ['Attackers want money for your files', 'Ransom demand cover', 'ins-f11'],
      ], 'Duty to defend covers lawsuits, the hotline answers at any hour, and ransom cover helps with demands.'),
      match('You read a policy. Which detail answers each question?', ['Ransom demand cover', 'Duty to defend', '24-hour breach hotline'], [
        ['Can we call you on New Year\'s Day?', '24-hour breach hotline', 'ins-f7'], ['Do you help if attackers demand payment?', 'Ransom demand cover', 'ins-f11'], ['Will you defend us if a regulator investigates?', 'Duty to defend', 'ins-f6'],
      ], 'The hotline is open every day of the year, ransom cover is about demands, and duty to defend covers lawsuits and investigations.'),
    ],
    [
      tree('Which coverage typically pays each bill after a breach?', 'Bills after a breach', [
        ['First-party', ['A call center for worried customers', 'ins-f3'], ['Experts who trace how it happened', 'ins-f3']],
        ['Third-party', ['Claims from people whose data leaked', 'ins-f5'], ['Going to court over the breach', 'ins-f5']],
      ], 'Call centers and forensics are your own costs, so first-party. Claims and litigation are third-party.'),
      tree('Whose cost is it: yours, or one that others bring against you? Sort by coverage.', 'Cyber insurance claims', [
        ['First-party', ['Replacing data that was stolen', 'ins-f10'], ['Sales missed while the shop was closed', 'ins-f3']],
        ['Third-party', ['A settlement with a partner who sued', 'ins-f5'], ['A court judgment against you', 'ins-f5']],
      ], 'Lost data and lost income are your own losses: first-party. Settlements and judgments are third-party.'),
    ],
    [
      says(false, 'What happens to your data at a vendor can never be part of your own cyber policy.', 'A policy should cover attacks on data held by vendors and third parties.'),
      says(true, 'Before you buy a cyber policy, check that it covers theft of personal information.', 'Make sure the policy covers different kinds of attacks, theft of personal information among them.'),
    ],
  ],
})
