// The second and third questions of Incident response for teams' badge checks (other-questions.mjs has the rules).
import { flow, number, pick, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-incidents': [
    [
      tree('Sort one week on your systems.', 'This week', [
        ['An ordinary event', ['An app answers a request', 'inc-f1'], ['A new version of an app is installed', 'inc-f1']],
        ['An adverse event that is not an incident', ['A storm cuts the power to the server room', 'inc-f2']],
        ['An incident', ['Phishing takes over an account to steal money', 'inc-f4'], ['Ransomware copies files out and blocks computers', 'inc-f4']],
      ], 'Requests and updates are events. A storm is adverse but attacks nobody. Ransomware and accounts taken over for fraud are incidents.'),
      tree('What does each report on your desk describe?', 'Reports on your desk', [
        ['An ordinary event', ['A user signed in', 'inc-f1']],
        ['An adverse event that is not an incident', ['Flood water stopped a server', 'inc-f2'], ['A power failure stopped the phones', 'inc-f2']],
        ['An incident', ['An account taken over by phishing sent false invoices', 'inc-f4'], ['Ransomware stopped people using their computers', 'inc-f4']],
      ], 'A sign-in is an event. Floods and power failures are adverse, but nobody acted without lawful authority. Fraud and ransomware are incidents.'),
    ],
    [
      says(true, 'Your team may have to analyze adverse events further before it can call them an incident.', 'More analysis is often needed to tell whether adverse events mean an incident has happened.'),
      says(false, 'As soon as something bad happens on a system, you know that it is an incident.', 'Adverse events are not always incidents, and it often takes more analysis to tell.'),
    ],
    [
      pick('Which of these is an incident because it breaks a security policy?', ['A planned test of the backups', 'A new laptop joining the network', '*A worker taking secret files home against the rules', 'A user changing their own password'], 'An incident can also be something that breaks security policies or acceptable use policies.'),
      pick('An attacker is inside a system and about to delete records. Nothing is gone yet. Is it an incident?', ['No, because nothing has been lost', '*Yes, because the records are at risk right now', 'No, because only stolen data counts', 'Only once the press asks about it'], 'An incident puts information actually or imminently at risk, so nothing has to be lost first.'),
    ],
  ],
  'check-life-cycle': [
    [
      tree('Six people each work in one function. Who prepares, and who does the incident response itself?', 'The six people', [
        ['Works on preparation', ['Ana works in Govern', 'life-f2'], ['Cleo works in Protect', 'life-f2'], ['Eli works in Identify', 'life-f2']],
        ['Works on the response itself', ['Ben works in Detect', 'life-f2'], ['Dev works in Recover', 'life-f2'], ['Fay works in Respond', 'life-f2']],
      ], 'Govern, Identify and Protect are preparation. Detect, Respond and Recover are the incident response.'),
      tree('Sort next year\'s budget: preparation, or the incident response itself?', 'Next year\'s budget', [
        ['Preparation', ['Money for Identify', 'life-f2'], ['Money for Protect', 'life-f2'], ['Money for Govern', 'life-f2']],
        ['Incident response itself', ['Money for Respond', 'life-f2'], ['Money for Detect', 'life-f2'], ['Money for Recover', 'life-f2']],
      ], 'Govern, Identify and Protect support the response from outside it. Detect, Respond and Recover are the response.'),
    ],
    [
      number('How many of the CSF 2.0 functions help you prevent and prepare for incidents, rather than handle them?', 3, 'Three: Govern, Identify and Protect. Detect, Respond and Recover handle the incident.', { derive: true }),
      number('Your plan names people for Detect and Respond only. How many functions with a role in incident response have nobody yet?', 4, 'All six functions have a role, so Govern, Identify, Protect and Recover are still open.', { derive: true }),
    ],
    [
      says(true, 'You learn something useful on day two of a long response. Sharing it right then is good practice.', 'Lessons learned should often be shared as soon as they are found.'),
      says(false, 'Lessons learned should be kept back for the last report, so that nobody is distracted.', 'They should often be shared as soon as they are found, not held until recovery ends.'),
    ],
  ],
  'check-roles': [
    [
      tree('Who is part of your own organization, and who comes from outside?', 'The people on the call', [
        ['Inside your organization', ['The managers who fund the response', 'roles-f1'], ['The owner of the customer database', 'roles-f5'], ['The incident handlers on your payroll', 'roles-f2']],
        ['Outside parties', ['Your internet service provider', 'roles-f7'], ['A security company on contract', 'roles-f2'], ['The police unit you call when needed', 'roles-f2']],
      ], 'Leadership, asset owners and staff handlers are inside. Providers, contractors and law enforcement are outside.'),
      tree('Which work do the incident handlers do, and which belongs to someone else?', 'Work in an incident response', [
        ['Incident handlers', ['Verify that an incident happened', 'roles-f2'], ['Collect and analyze the evidence', 'roles-f2'], ['Find the root causes', 'roles-f2']],
        ['Leadership, legal or asset owners', ['Decide to shut down a critical service', 'roles-f1'], ['Check the plan against privacy laws', 'roles-f3'], ['Say what to restore first', 'roles-f5']],
      ], 'Handlers verify, analyze and find causes. Leadership decides on high-impact actions, legal reviews the plan, and asset owners know what to restore first.'),
    ],
    [
      pick('What is leadership\'s part in incident response?', ['To collect and analyze the evidence', 'To write every notice to customers', '*To oversee it, fund it and make the big calls', 'To stay out of it until it is over'], 'Leadership oversees incident response, funds it, and may decide on high-impact actions.'),
      pick('Rebuilding the payment service would stop sales for a day. Who may have the authority to decide on it?', ['The engineer who found the problem', 'The provider\'s help desk', 'The customer who complained', '*Your leadership'], 'Leadership may have the authority to decide on high-impact actions such as rebuilding critical services.'),
    ],
    [
      says(true, 'A law enforcement agency can be one of the incident handlers you turn to when needed.', 'Handlers may be on staff, on contract, or available when needed, such as a law enforcement agency.'),
      says(false, 'Incident handlers restore systems. Collecting evidence is not part of their work.', 'Handlers also collect and analyze evidence, set priorities and find root causes.'),
    ],
  ],
  'check-respond': [
    [
      flow('Two sets of alerts meet your incident criteria on the same day. What do you do, step by step?', [
        ['First', 'They meet the criteria you defined in advance.', 'Declare both incidents', 'resp-f1'],
        ['Then', 'Incidents are put in line by risk.', 'Decide which one is riskier', 'resp-f3'],
        ['Next', 'Containment prevents more damage.', 'Stop the riskier one from spreading', 'resp-f4'],
        ['Finally', 'Eradication follows containment.', 'Remove what the attacker left behind', 'resp-f5'],
      ], ['Start with the one that came in first'], 'Declare, prioritize by risk, contain, then eradicate. The order of arrival does not decide.'),
      flow('You have just declared an incident. What comes next, step by step?', [
        ['First', 'Triage starts with a quick review.', 'Check that the report is valid', 'resp-f2'],
        ['Then', 'Then comes an estimate of severity and urgency.', 'Judge how severe and urgent it is', 'resp-f2'],
        ['Next', 'Containment keeps it from spreading.', 'Keep it from spreading', 'resp-f4'],
        ['Finally', 'Eradication removes malware and fixes weaknesses.', 'Delete the malware, fix the weakness', 'resp-f5'],
      ], ['Wait until older incidents are closed'], 'Triage validates the report and sizes the incident. Containment comes next, then eradication.'),
    ],
    [
      tree('Which kind of incident communication is each message?', 'Messages sent this week', [
        ['Coordination', ['A call to agree who checks which server', 'resp-f7']],
        ['Notification', ['A formal letter to people whose data was exposed', 'resp-f7']],
        ['Public communication', ['A statement to the media about the outage', 'resp-f7']],
        ['Information sharing', ['A tip to other companies about the attack method', 'resp-f7']],
      ], 'Responders coordinate, affected people are notified, the media hears public statements, and threat details are shared by choice.'),
      tree('Who is each message for?', 'Incident messages', [
        ['The people responding', ['Tonight\'s list of who does what', 'resp-f7']],
        ['The people affected', ['A formal notice that their records were stolen', 'resp-f7']],
        ['The public', ['An answer to a journalist', 'resp-f7']],
        ['Others who face the same threat', ['Details of the malware, given of your own will', 'resp-f7']],
      ], 'These are the four kinds: coordination, notification, public communication and voluntary information sharing.'),
    ],
    [
      pick('Your plan\'s criteria say to notify a regulator. What else does NIST name?', ['The attacker\'s real name', '*Management approval', 'A finished recovery', 'A vote by all staff'], 'Regulators are notified based on the plan\'s criteria and with management approval.'),
      pick('Where do you look to see whether law enforcement should hear about an incident?', ['In the news coverage', 'In the backup schedule', '*In the criteria of your incident response plan', 'In the list of who reported it first'], 'Law enforcement is notified based on the criteria in your incident response plan, with management approval.'),
    ],
  ],
  'check-recover': [
    [
      flow('Payroll and email are both down. How do you bring them back, step by step?', [
        ['First', 'Backups are checked before they are used.', 'Look for signs of compromise in the backups', 'rec-f2'],
        ['Then', 'Essential services come back in the appropriate order.', 'Restore the most essential service first', 'rec-f3'],
        ['Next', 'The system owners say whether it is back to normal.', 'Confirm with the system owners', 'rec-f3'],
        ['Finally', 'Recovery ends with an after-action report.', 'Write up what happened', 'rec-f5'],
      ], ['Restore whatever is quickest'], 'Check the backups, restore in the right order, confirm with the owners, and end with the after-action report.'),
      flow('Your web shop has to come back online. How do you do it, step by step?', [
        ['First', 'Backups are checked for corruption and compromise.', 'Check the backup for file corruption', 'rec-f2'],
        ['Then', 'The service is restored.', 'Restore the shop from the backup', 'rec-f3'],
        ['Next', 'Restored systems are checked and root causes fixed.', 'Check the shop and fix the root cause', 'rec-f4'],
        ['Finally', 'Only then does it go back into production.', 'Open the shop to customers', 'rec-f4'],
      ], ['Open the shop, then check it'], 'Check what you restore from, restore it, check the result and fix the cause, and only then go live.'),
    ],
    [
      says(false, 'Exercises train people, but they tell you nothing about the incident response program itself.', 'Exercises and tests also help evaluate the program.'),
      says(true, 'An exercise can prepare outside partners for the next incident, not only your staff.', 'Exercises help prepare staff and outside partners.'),
    ],
    [
      pick('What marks the end of recovery?', ['The first restored backup', 'A new security budget', 'The last news story about it', '*An after-action report'], 'Recovery ends with an after-action report.'),
      pick('Your after-action report covers what happened and what was done. What is still missing?', ['The names of those to blame', '*The lessons learned', 'The attacker\'s home address', 'The price of new laptops'], 'The report covers what happened, what was done to respond and recover, and the lessons learned.'),
    ],
  ],
})
