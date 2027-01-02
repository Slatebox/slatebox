// The second and third questions of Your first week here's badge checks (other-questions.mjs has the rules).
import { match, number, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-first-weeks': [
    [
      number('A company hires 20 people. At the highest turnover SHRM names, how many of them have left after 18 months?', 10, 'Turnover can be as much as 50% in the first 18 months, and half of 20 is 10.', { derive: true, range: [0, 20], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 1, half: 3 } }),
      number('A company hires 60 people. At the highest turnover SHRM names, how many of them are still there after 18 months?', 30, 'Turnover can be as much as 50% in the first 18 months, so half of 60 are left: 30.', { derive: true, range: [0, 60], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 3, half: 9 } }),
    ],
    [
      says(true, 'By SHRM\'s estimate, replacing someone can cost more than half of their yearly salary.', 'It estimates six to nine months of the employee\'s salary, and six months are half a year.'),
      says(false, 'By SHRM\'s estimate, finding and onboarding a replacement costs next to nothing.', 'SHRM estimates six to nine months of the employee\'s salary.'),
    ],
    [
      match('Which of the three does each scene show?', ['A series of firsts', 'Onboarding', 'Sink or swim'], [
        ['"Here is your desk. You\'ll work it out!"', 'Sink or swim', 'ob-f6'], ['A plan that brings knowledge, skills and contacts', 'Onboarding', 'ob-f5'], ['Meeting the manager for the first time', 'A series of firsts', 'ob-f4'],
      ], 'No plan is sink or swim, a plan that makes someone an insider is onboarding, and the newcomer lives it as a series of firsts.'),
      match('Three people talk about a first week. What does each one describe?', ['Onboarding', 'Sink or swim', 'A series of firsts'], [
        ['"We help new people become insiders."', 'Onboarding', 'ob-f5'], ['"Nobody had planned anything for me."', 'Sink or swim', 'ob-f6'], ['"My first day, my first project!"', 'A series of firsts', 'ob-f4'],
      ], 'Helping people become insiders is onboarding, leaving them alone is sink or swim, and first days and projects are the series of firsts.'),
    ],
  ],
  'check-four-signs': [
    [
      pick('Which change shows that a new hire\'s self-efficacy is growing?', ['She knows more colleagues by name', 'She has learned the company\'s history', '*She trusts herself with the work', 'She has a new title'], 'Self-efficacy is how capable new employees feel of doing their job.'),
      pick('How is self-efficacy different from role clarity?', ['*It is about feeling able to do the job', 'It is about being liked', 'It is about how the company works', 'There is no difference'], 'Role clarity is knowing your responsibilities. Self-efficacy is feeling capable of meeting them.'),
    ],
    [
      match('Three new hires after a month. Which sign does each one show?', ['Social acceptance', 'Role clarity', 'Self-efficacy'], [
        ['Lea can list what she is responsible for', 'Role clarity', 'ob-f7'], ['Max is sure that he is up to the work', 'Self-efficacy', 'ob-f9'], ['Noor feels part of the group', 'Social acceptance', 'ob-f10'],
      ], 'Knowing the responsibilities is role clarity, feeling capable is self-efficacy, and fitting in is social acceptance.'),
      match('Which sign is still missing behind each thought?', ['Self-efficacy', 'Social acceptance', 'Role clarity'], [
        ['"What exactly is my job here?"', 'Role clarity', 'ob-f7'], ['"I don\'t think I can do this."', 'Self-efficacy', 'ob-f9'], ['"I don\'t really belong here."', 'Social acceptance', 'ob-f10'],
      ], 'An unclear job lacks role clarity, doubt in your own ability lacks self-efficacy, and not belonging lacks social acceptance.'),
    ],
    [
      says(false, 'Role clarity is linked to productivity, but not to how satisfied people are.', 'It is linked to productivity, and to both job satisfaction and organizational commitment.'),
      says(true, 'People who understand their role tend to be more committed to the organization.', 'Role clarity is linked to job satisfaction and organizational commitment.'),
    ],
  ],
  'check-buddy-and-mentor': [
    [
      pick('Every new hire has a mentor, and onboarding is still slow. What is most likely missing?', ['A second mentor', '*A buddy', 'A thicker handbook', 'A stricter schedule'], 'What often separates fast onboarding from slow is not the availability of a mentor but the presence of a buddy.'),
      pick('A team has time for only one of these. Which one most often goes with fast onboarding?', ['A welcome speech', 'A tour of the building', 'A list of rules', '*A peer who answers any question'], 'The presence of a buddy often separates fast onboarding from slow.'),
    ],
    [
      match('Where does each question belong?', ['A mentor', 'A realistic job preview', 'A buddy'], [
        ['"Whose opinion really matters here?"', 'A buddy', 'ob-f14'], ['"Can you help me know this organization well?"', 'A mentor', 'ob-f15'], ['"What is the job really like, before I say yes?"', 'A realistic job preview', 'ob-f17'],
      ], 'A buddy takes the small and the delicate questions, a mentor builds knowledge of the organization, and a preview comes before the start.'),
      match('Who or what is each line about?', ['Realistic job preview', 'Buddy', 'Mentor'], [
        ['A peer for trivial and for delicate questions', 'Buddy', 'ob-f14'], ['Helps you know the organization, over months', 'Mentor', 'ob-f15'], ['An honest look at the work before you start', 'Realistic job preview', 'ob-f17'],
      ], 'The buddy is a peer you can ask anything, the mentor builds knowledge over months, and the preview shows the real job.'),
    ],
    [
      says(false, 'New hires settle in better when they know little about the job before they start.', 'New employees who get a great deal of information before they start tend to adjust better.'),
      says(true, 'Telling people plenty about the job before day one tends to make the start easier for them.', 'New employees who get a great deal of information before they start tend to adjust better.'),
    ],
  ],
  'check-secure-day-one': [
    [
      tree('Four tips on a welcome sheet. Which are among CISA\'s core steps, and which is out of date?', 'Security advice for a new teammate', [
        ['One of the 4 core steps', ['Use a password manager', 'ob-f20'], ['Install software updates', 'ob-f20'], ['Tell the team about a suspicious email', 'ob-f20']],
        ['Out-of-date advice', ['Stay away from coffee shop wi-fi for shopping', 'ob-f23']],
      ], 'Phishing, passwords, MFA and updates are the core steps. Shopping on cafe wi-fi is not how people are compromised today.'),
      tree('Four people say how they stay safe. Who follows a core step of CISA\'s, and who follows old advice?', 'Security advice for a new teammate', [
        ['One of the 4 core steps', ['"I sign in with a password and a code."', 'ob-f20'], ['"I reported a strange message today."', 'ob-f20'], ['"My laptop always has the latest version."', 'ob-f20']],
        ['Out-of-date advice', ['"I never buy anything online in a cafe."', 'ob-f23']],
      ], 'A second factor, reporting phishing and updates are core steps. The rule about cafes is a decade old.'),
    ],
    [
      pick('How do you find new accounts that still have no MFA?', ['Wait for an attack', '*Look for accounts that skipped it', 'Trust that nobody forgot', 'Ask one person in each team'], 'Require MFA by technical controls, and look for the accounts that skipped it.'),
      pick('The handbook "recommends" MFA. What does CISA\'s advice ask for instead?', ['Write it in larger letters', 'Mention it again next year', 'Leave it to each person', '*Make the system require it'], 'MFA should be required by technical controls, not faith.'),
    ],
    [
      says(true, 'If text-message codes are the only kind of MFA you can get, turn them on.', 'Any form of MFA is better than no MFA.'),
      says(false, 'MFA only helps if it is the strongest kind. Otherwise you can leave it off.', 'Any form of MFA is better than no MFA.'),
    ],
  ],
  'check-make-it-yours': [
    [
      pick('A learning program has worked, by NIST\'s idea of it. What do you see?', ['Everyone has clicked to the end', 'The slides have got longer', '*People behave differently', 'Nobody has any questions'], 'The program should encourage behavior change.'),
      pick('Besides new behavior, what should a learning program build, says NIST?', ['*A privacy and security culture', 'A list of people who failed', 'A larger library of slides', 'A team that does it all alone'], 'The program should encourage behavior change and build a privacy and security culture.'),
    ],
    [
      place('Which came out when?', [
        ['SP 800-16, which NIST later replaced', '1998-04', 'ob-f31'], ['The first SP 800-50', '2003-10', 'ob-f31'], ['Gallup writes about keeping new hires', '2018-02', 'ob-f33'], ['SP 800-50 Rev. 1 replaces the older two', '2024-09', 'ob-f30'],
      ], 'SP 800-16 in April 1998, SP 800-50 in October 2003, Gallup\'s post in February 2018, and the revision in September 2024.'),
      place('Put four texts on training new people on the line.', [
        ['The older of the two texts NIST replaced', '1998-04', 'ob-f31'], ['The newer of the two texts NIST replaced', '2003-10', 'ob-f31'], ['Gallup on onboarding and retention', '2018-02', 'ob-f33'], ['NIST\'s guidance as it is today', '2024-09', 'ob-f30'],
      ], 'NIST replaced SP 800-16 (April 1998) and SP 800-50 (October 2003) in September 2024. Gallup\'s post came out in February 2018.'),
    ],
    [
      says(true, 'A small company without any program yet can use NIST\'s guidance.', 'The approach is meant for large and small organizations, and for those that build a program from nothing.'),
      says(false, 'NIST\'s guidance only suits organizations that already have a program.', 'It is also meant for those building a program from nothing.'),
    ],
  ],
})
