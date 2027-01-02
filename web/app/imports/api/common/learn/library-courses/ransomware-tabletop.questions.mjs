// The second and third questions of Ransomware tabletop's badge checks (other-questions.mjs has the rules).
import { flow, number, pick, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-prepare': [
    [
      flow('What does NIST want done with an incident response plan, step by step?', [
        ['First', 'The plan is established.', 'Write the plan', 'rw-f20'],
        ['Then', 'It is communicated, so people know it.', 'Tell people what is in it', 'rw-f20'],
        ['Finally', 'It is maintained and improved.', 'Keep it current and better', 'rw-f20'],
      ], ['Put it away until an incident'], 'Incident response plans are established, communicated, maintained and improved.'),
      flow('You rehearse an incident together with a supplier. What follows, step by step?', [
        ['First', 'Exercises can include suppliers and other outside parties.', 'Talk through the incident together', 'rw-f2'],
        ['Then', 'Improvements are identified from the exercise.', 'List what did not work well', 'rw-f19'],
        ['Finally', 'The plan is maintained and improved.', 'Change the plan to match', 'rw-f20'],
      ], ['Leave the plan as it was'], 'Exercises, also those with suppliers, show what to improve, and the plan is improved with it.'),
    ],
    [
      says(false, 'NIST says incident response exercises prepare only your own staff, not outside partners.', 'Exercises help prepare staff and outside partners for the next incident.'),
      says(true, 'Incident response exercises help you evaluate the program, not only train the people in it.', 'Exercises and tests help evaluate the program and prepare staff and partners.'),
    ],
    [
      pick('A new colleague must handle an account takeover and asks what to do. What do you hand over?', ['The organization\'s risk strategy', '*The playbook for that situation', 'The report on last year\'s incident', 'The contract with the supplier'], 'Playbooks give people actionable steps to take in particular situations.'),
      pick('Which of these belongs in a ransomware playbook?', ['A history of ransomware since the first case', 'The budget for next year\'s security work', '*The steps to take when a computer is infected', 'A list of everyone who made a mistake'], 'A playbook holds steps people can act on in one particular situation.'),
    ],
  ],
  'check-during': [
    [
      tree('Sort each move by what it achieves.', 'Moves in a ransomware incident', [
        ['Stops it from spreading', ['Cut the infected laptop off from the network', 'rw-f8']],
        ['Removes the attacker\'s foothold', ['Turn off the account the attacker took over', 'rw-f9'], ['Remove the malicious program', 'rw-f9']],
        ['Meets a legal or contract duty', ['Tell a partner that its data was copied', 'rw-f11']],
      ], 'Isolating a computer contains the incident. Removing malware and disabling breached accounts clean it out. Telling affected parties follows laws and contracts.'),
      tree('Which part of the response does each person work on?', 'The team, one hour in', [
        ['Contain it', ['Ana puts a compromised computer on an isolated network', 'rw-f8']],
        ['Clean it out (eradicate)', ['Ben disables the accounts that were breached', 'rw-f9']],
        ['Tell people', ['Cleo notifies a customer, as the contract requires', 'rw-f11'], ['Dev reports a data breach the law says to report', 'rw-f11']],
      ], 'An isolated network contains, disabling breached accounts eradicates, and notices go out as laws and contracts require.'),
    ],
    [
      number('Your plan covers coordination and notification. How many of NIST\'s other kinds of incident communication does it still miss?', 2, 'Two: public communication and voluntary information sharing. NIST names four kinds in all.', { derive: true, range: [0, 10] }),
      number('Your plan covers coordination, notification and public communication. How many of NIST\'s kinds of incident communication does it still miss?', 1, 'One: voluntary information sharing. NIST names four kinds in all.', { derive: true, range: [0, 10] }),
    ],
    [
      pick('How often should senior leadership hear about a major incident?', ['Once, when it is over', 'Only if a ransom is paid', '*Regularly, while it goes on', 'Only when they ask'], 'Senior leadership gets regular updates on the status of major incidents.'),
      pick('What do the regular updates to senior leadership tell them?', ['Which employee is to blame', '*Where the major incident stands', 'Which passwords were changed', 'What the attackers do next'], 'The updates are about the status of the major incident.'),
    ],
  ],
  'check-after': [
    [
      tree('Respond or Recover: which function is each task part of?', 'Tasks after ransomware is found', [
        ['Respond', ['Delete the malware', 'rw-f9'], ['Put a compromised laptop on an isolated network', 'rw-f8']],
        ['Recover', ['Rebuild a server', 'rw-f14'], ['Look for corruption in the backup files', 'rw-f15'], ['Tell the public how the recovery is going', 'rw-f24']],
      ], 'Respond contains, cleans out and notifies. Recover checks backups, restores or rebuilds, and gives public updates on recovery.'),
      tree('Your team splits the work by function. Who takes each task?', 'Two crews', [
        ['The Respond crew', ['Coordinate the people handling the incident', 'rw-f23'], ['Notify the partners it affected', 'rw-f11'], ['Turn off the breached accounts', 'rw-f9']],
        ['The Recover crew', ['Replace compromised files with clean ones', 'rw-f14'], ['Look for signs of compromise in the backups', 'rw-f15']],
      ], 'Coordinating, notifying and disabling breached accounts are Respond. Checking backups and replacing files are Recover.'),
    ],
    [
      flow('The newest backup turns out to be corrupted. How does the recovery go from here?', [
        ['First', 'Backups are checked for compromise and corruption before use.', 'Check an older backup', 'rw-f15'],
        ['Then', 'Systems are restored from a clean backup.', 'Restore from it once it proves clean', 'rw-f14'],
        ['Next', 'Restored systems are checked before production.', 'Look for signs of compromise in the result', 'rw-f21'],
        ['Finally', 'A lessons-learned meeting comes as recovery winds down.', 'Meet to review what happened', 'rw-f18'],
      ], ['Restore the bad one anyway'], 'Only a checked, clean backup is restored. The restored systems are checked too, and the review comes at the end.'),
      flow('Bring one server back. What is the order?', [
        ['First', 'The backup is checked before it is used.', 'Make sure its backup is clean', 'rw-f15'],
        ['Then', 'The server is restored from the clean backup.', 'Restore the server', 'rw-f14'],
        ['Next', 'Root causes are fixed and the restored server is checked.', 'Fix the root cause and check the server', 'rw-f21'],
        ['Finally', 'Only then does it go back into production.', 'Put it back into production', 'rw-f21'],
      ], ['Go live now, check later'], 'The backup is checked first, and the restored server is checked and its root cause fixed before it goes live.'),
    ],
    [
      says(false, 'Today, recovering from an incident is usually done within one working day.', 'Recovering from today\'s incidents often takes weeks or months.'),
      says(true, 'A team should expect that recovering from an incident today may take months.', 'Today, recovering from incidents often takes weeks or months.'),
    ],
    [
      number('A recovery today takes three weeks, 21 days. About how many days more is that than the most it usually took when NIST wrote its previous guide?', 19, 'It usually took a day or two then: 21 days less 2 is 19.', { derive: true }),
      number('In NIST\'s previous guide, response and recovery usually took at most about how many hours?', 48, 'A day or two, so at most about 48 hours.', { derive: true, range: [0, 240], tolerance: { kind: 'abs', full: 6, half: 24 } }),
    ],
  ],
})
