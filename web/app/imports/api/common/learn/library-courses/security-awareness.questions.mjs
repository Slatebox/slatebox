// The second and third questions of Security awareness basics' badge checks (other-questions.mjs has the rules).
import { flow, number, pick, picks, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-phishing': [
    [
      picks('A colleague shows you a message. Which details should make you suspicious?', ['*It says the account closes in one hour', 'It is about a meeting you both planned', '*The sender\'s address has one letter wrong', '*It asks for a card number'], 'Urgency, a slightly wrong address and a request for financial information are common signs of phishing.'),
      picks('Which of these lines sound like phishing?', ['"See you at the team lunch tomorrow."', '*"Act now or lose access today!"', '*"Confirm your bank details here."', '*"Open this shortened link."'], 'Urgent language, requests for financial information and untrusted shortened links are common signs.'),
    ],
    [
      says(true, 'Writing tools can give a phishing email perfect spelling.', 'Some phishing emails written with chatbots or other writing tools have perfect spelling and grammar.'),
      says(false, 'If a message has no spelling mistakes, you can skip the other checks.', 'Good grammar is no longer a safe sign: some phishing emails have perfect spelling.'),
    ],
    [
      flow('A text says your package is held and gives a number to call. It might be real. What do you do?', [
        ['First', 'Leave the message\'s links and phone numbers alone.', 'Don\'t call the number in the text', 'phishing-f4'],
        ['Then', 'Look for another way to reach the company.', 'Find the delivery company\'s own website', 'phishing-f4'],
        ['Finally', 'Contact the company that way.', 'Ask there about the package', 'phishing-f4'],
      ], ['Call the number to hear what they say', 'Open the link on another device'], 'Don\'t use the message\'s own links or numbers. Reach the company another way, such as its official website.'),
      flow('A message that seems to be from your manager has an urgent link. What do you do?', [
        ['First', 'Leave the message\'s links alone.', 'Leave the link closed', 'phishing-f4'],
        ['Then', 'Look for another way to reach the person.', 'Look up the number you already have', 'phishing-f4'],
        ['Finally', 'Contact the person that way.', 'Call your manager on it and ask', 'phishing-f4'],
      ], ['Reply to the message and ask', 'Open the link, because it is urgent'], 'Contact the person another way, never through the message itself.'),
    ],
  ],
  'check-passwords-mfa': [
    [
      number('Your password has 11 characters. At least how many more does it need to follow CISA\'s advice?', 5, 'CISA advises at least 16 characters, and 16 less 11 is 5.', { derive: true, range: [0, 20] }),
      number('You join two words of seven letters each into one password. How many characters short of CISA\'s advice is it?', 2, 'It has 14 characters, and CISA advises at least 16.', { derive: true, range: [0, 16] }),
    ],
    [
      says(true, 'NIST\'s guidance says a password used on its own must be at least 15 characters.', 'NIST sets 15 characters as the least for a password used on its own.'),
      says(false, 'NIST\'s guidance says services should force people to mix capitals, numbers and symbols.', 'NIST says services should not force rules about mixing character types.'),
    ],
    [
      flow('You sign in to a service that uses multifactor sign-in. What happens, step by step?', [
        ['First', 'The password is one proof of who you are.', 'You type your password', 'passwords-f3'],
        ['Then', 'Multifactor sign-in asks for two or more proofs.', 'The service asks for another proof', 'passwords-f3'],
        ['Next', 'You give it, such as a code on your phone.', 'You give the second proof', 'passwords-f3'],
        ['Finally', 'With both proofs, the service knows it is you.', 'You are signed in', 'passwords-f3'],
      ], ['The password alone lets you in'], 'Multifactor sign-in asks for two or more proofs before it lets anyone in.'),
      flow('You turn on multifactor sign-in. Later your password leaks. What is the story, from start to end?', [
        ['First', 'From now on, two or more proofs are needed.', 'You add a second proof', 'passwords-f3'],
        ['Then', 'Someone now has one of the proofs.', 'Your password leaks', 'passwords-f3'],
        ['Next', 'The service asks for a proof they don\'t have.', 'A stranger tries your password', 'passwords-f3'],
        ['Finally', 'A stolen password alone is not enough.', 'The stranger is kept out', 'passwords-f3'],
      ], ['The stranger reads your email'], 'With multifactor sign-in, a stolen password alone does not open the account.'),
    ],
    [
      pick('What does the NCSC say a password manager can do, besides keeping your passwords?', ['Remove viruses from your computer', 'Stand in for multifactor sign-in', '*Help protect you against phishing', 'Hide your address from attackers'], 'The NCSC notes that password managers can help protect against phishing.'),
      pick('Which password is made the way the NCSC suggests?', ['P@55w0rd!', 'Rex2019', 'qwertyuiop', '*candle river violin'], 'The NCSC suggests three random words, such as candle, river and violin.'),
    ],
  ],
  'check-social-engineering': [
    [
      says(false, 'Vishing is phishing that arrives by email.', 'Vishing is phishing by voice, over a phone call.'),
      says(false, 'If your phone shows your bank\'s number, the caller is your bank.', 'Caller ID can be spoofed, so the number on the screen proves nothing.'),
    ],
    [
      tree('Which kind of social engineering is each one?', 'Social engineering', [
        ['Phishing', ['An email that seems to come from your boss', 'phishing-f1'], ['A text about a prize, with a link', 'phishing-f1']],
        ['In person', ['A stranger at the desk who says they are new here', 'social-f1'], ['Someone with a toolbox who wants into the server room', 'social-f1']],
        ['Phishing > *Vishing (by voice)', ['A caller who says they are from your bank', 'social-f3']],
      ], 'Emails and texts are phishing, and vishing is phishing by voice. Posing as a new employee or a repair person works in person.'),
      tree('Where does each attack belong, and where does vishing belong?', 'Social engineering', [
        ['Phishing', ['A fake invoice in your inbox', 'phishing-f1'], ['A direct message from a copied profile', 'phishing-f1']],
        ['In person', ['A "researcher" who asks questions in the lobby', 'social-f1']],
        ['Phishing > *Vishing (by voice)', ['Someone on the phone who asks for a code', 'social-f3'], ['A call from a spoofed number', 'social-f3']],
      ], 'Phishing comes by email, text or direct message, and vishing is its form by phone. Someone posing as a researcher comes in person.'),
    ],
    [
      says(true, 'A caller who mentions your colleague by name may have learned it from someone else at your company.', 'An attacker may contact several people and use what one said to seem believable to the next.'),
      says(false, 'A caller who knows details about your team must work there.', 'Attackers collect details from one person to seem believable to the next.'),
    ],
  ],
  'check-data-handling': [
    [
      flow('An email asks you to update your tax details online. In what order do you do these?', [
        ['First', 'Don\'t use the message\'s own links.', 'Leave the email\'s link alone', 'phishing-f4'],
        ['Then', 'Reach the organization through its official website.', 'Open the official website yourself', 'phishing-f4'],
        ['Finally', 'Share sensitive information only on official, secure websites.', 'See https:// there, then fill it in', 'data-f1'],
      ], ['Use the link, because it is faster', 'Send the details in a reply'], 'Go to the official website yourself, make sure the connection is secure, and only then share the details.'),
      flow('You have to enter customer details in a web form. In what order do you do these?', [
        ['First', 'Use only the official website.', 'Go to the organization\'s official site', 'data-f1'],
        ['Then', 'A lock or https:// means you are connected safely.', 'Check the address for https://', 'data-f1'],
        ['Finally', 'Now the details can be shared.', 'Enter the customer details', 'data-f1'],
      ], ['Enter the details, then check the address', 'Take the first site that looks right'], 'Sensitive information goes only to official, secure websites, so both checks come first.'),
    ],
    [
      says(true, 'A password manager is a better place for passwords than a file on your computer.', 'Don\'t keep passwords in a file. Use a password manager instead.'),
      says(false, 'Keeping passwords in a file is fine as long as you are the only one who uses the computer.', 'Don\'t keep passwords in a file on your computer at all. Use a password manager.'),
    ],
    [
      pick('What does it mean to sanitize a drive?', ['To move its files to the trash', '*To make getting its data back not feasible', 'To wipe the dust off its case and its cables', 'To give the drive a new name'], 'Sanitizing means that getting the data back is not feasible.'),
      pick('When should the data on a drive be sanitized?', ['Each time you lock your screen', 'Only after a data breach has happened to you', 'Once a year, on any computer', '*Before the drive is reused or thrown away'], 'Sanitize the data before a device or drive is reused or thrown away.'),
    ],
  ],
  'check-incident-reporting': [
    [
      flow('A text with a strange link lands on your phone. What do you do, step by step?', [
        ['First', 'Urgent language is a common sign.', 'Notice the pushy, urgent tone', 'phishing-f2'],
        ['Then', 'Reporting protects you and others.', 'Use the report spam button', 'report-f4'],
        ['Finally', 'Delete it once it is reported.', 'Delete the text', 'report-f4'],
      ], ['Forward it to a friend to ask'], 'See the signs, report the text, and then delete it.'),
      flow('A fake invoice arrives by email. What do you do, step by step?', [
        ['First', 'A slightly wrong address is a common sign.', 'See that the address is slightly wrong', 'phishing-f2'],
        ['Then', 'The report option is often next to the sender\'s address.', 'Use the report option by the sender', 'report-f4'],
        ['Finally', 'Delete it once it is reported.', 'Delete the email', 'report-f4'],
      ], ['Reply that you know it is fake'], 'Recognize it, report it to protect yourself and others, then delete it.'),
    ],
    [
      says(true, 'If you clicked a phishing link, telling your team helps to warn the others.', 'Reports act as an early warning, also about messages someone already clicked.'),
      says(true, 'People should feel comfortable reporting a phishing message even after they clicked it.', 'The NCSC advises a culture where people are comfortable reporting, including messages they clicked.'),
    ],
    [
      pick('When does CISA take reports of unusual cyber activity?', ['On weekdays, from nine to five', '*At any time, day or night', 'Only after the police agree', 'Once a month'], 'CISA asks for reports any time, day or night.'),
      pick('It is 3 a.m. and a US company sees unusual activity on its network. What can it do right away?', ['Wait until its offices open', 'Post a warning on social media', '*Report it to CISA by phone or email', 'Ask its customers for advice'], 'CISA takes reports day and night, at report@cisa.gov or 1-844-Say-CISA.'),
    ],
  ],
})
