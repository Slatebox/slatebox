// "Secure your startup: the founder's decisions" (catalog B1, 2026-12-05): a library course for the founder or the
// person who answers a company's security questionnaires. Seven short lessons on the decisions a 5 to 50 person company
// actually makes: the Cybersecurity Framework's six areas, what Govern and Identify ask of a founder, the Protect basics
// (multi-factor authentication, passwords, updates, off-network backups), plans you test, ransomware, the web host and
// email, and cyber insurance. A check after each part, a reflection on the company's top three gaps, an optional team
// vote on the one gap to close first, and a certificate of completion that lapses after 12 months.
//
// Rights (catalog plan 2026-12-05, B1; license pages read 2026-12-05): the FTC's "Cybersecurity for Small Business"
// page (https://www.ftc.gov/business-guidance/small-businesses/cybersecurity, September 2025) is a work of the US
// government, public domain (17 U.S.C. 105). The FTC website policy asks for "Source: United States Federal Trade
// Commission, www.ftc.gov", the 17 U.S.C. 403 notice on a work made mostly of government material, no implied FTC
// endorsement or affiliation, and no seal; its photos and graphics may be third-party and are not used. ftc.gov answers
// 404 to automated fetches (the app's verifier too), so the page was read through a reader proxy that returned the
// page's own text; every check phrase below was matched against that text. The Cybersecurity Framework facts the FTC
// does not word come from NIST CSWP 29 (CSF 2.0), not subject to copyright in the US, NIST's worldwide grant covering
// derivative works; "Republished courtesy of the National Institute of Standards and Technology" after the citation, as NIST asks. No NIST figure: the wheel is described in words. No logos or seals.
//
// Every fact names the page it comes from and `check`, a phrase copied from that page. Plain words, US spelling.
import { estimateQuestion, slotQuestion, treeQuestion } from './interactions.mjs'
import { startupScript, FTC_PAGE, CSF_PAPER } from './secure-your-startup.script.mjs'
import { OTHER_QUESTIONS } from './secure-your-startup.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const FTC = FTC_PAGE
const CSWP = CSF_PAPER

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('six-areas', 'One wheel, six areas', [
    'The Cybersecurity Framework is built for businesses of all sizes, whatever their sector or maturity. It is free and voluntary, and it helps you decide where to spend your time and money.',
    'It sorts everything into six areas, and none of them waits for another: you work on all six at once, a little at a time.',
  ], [
    { id: 'csf-f1', text: 'The latest version of the NIST Cybersecurity Framework, 2.0, is free, voluntary and flexible, and it helps businesses of all sizes manage and reduce their cybersecurity risk.', source: FTC, check: 'The latest CSF 2.0 is free, voluntary, and flexible' },
    { id: 'csf-f2', text: 'It works in six areas: Govern, Identify, Protect, Detect, Respond and Recover. Considered together, they give a comprehensive view of managing cybersecurity risk.', source: FTC, check: 'Govern, Identify, Protect, Detect, Respond, and Recover' },
    { id: 'csf-f3', text: 'It is not a one-size-fits-all approach, but an outline of best practices that helps you decide where to focus your time and money.', source: FTC, check: 'decide where to focus your time and money' },
    { id: 'csf-f4', text: 'NIST draws the six Functions as a wheel because all of them relate to one another.', source: CSWP, check: 'shows the CSF Functions as a wheel because all of the Functions relate to one another' },
    { id: 'csf-f5', text: 'Govern sits in the center of the wheel because it informs how an organization carries out the other five.', source: CSWP, check: 'is in the center of the wheel because it informs how an organization will implement the other five Functions' },
    { id: 'csf-f6', text: 'The framework does not prescribe how outcomes should be achieved; it links to resources with practices and controls that could be used.', source: CSWP, check: 'does not prescribe how outcomes should be achieved' },
    { id: 'csf-f7', text: 'The Functions should be addressed concurrently, not one after another.', source: CSWP, check: 'The Functions should be addressed concurrently' },
    { id: 'csf-f8', text: 'Identify: understand what assets your business relies on and identify cybersecurity risks.', source: FTC, check: 'Understand what assets your business relies on and identify cybersecurity risks' },
    { id: 'csf-f9', text: 'Detect: find and analyze possible cybersecurity attacks or compromises.', source: FTC, check: 'Find and analyze possible cybersecurity attacks or compromises' },
    { id: 'csf-f10', text: 'Recover: after an attack, restore the assets and operations an incident affected.', source: FTC, check: 'restore assets and operations that were impacted by a cybersecurity incident' },
  ]),
  check('check-six-areas', 'Check: one wheel, six areas', [
    { type: 'match', prompt: 'What does each area ask of you?', targets: ['Know what you rely on and the risks to it', 'Find and analyze possible attacks', 'Restore what an incident affected'], pairs: [{ item: 'Identify', target: 'Know what you rely on and the risks to it', factId: 'csf-f8' }, { item: 'Detect', target: 'Find and analyze possible attacks', factId: 'csf-f9' }, { item: 'Recover', target: 'Restore what an incident affected', factId: 'csf-f10' }], explain: 'Identify is understanding your assets and risks, Detect is finding and analyzing attacks, Recover is restoring what was affected.', factId: 'csf-f8' },
    estimateQuestion('Into how many areas does the framework sort a company\'s security work?', {
      range: [0, 12], unit: 'number', format: 'plain', answer: 6, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Six: Govern, Identify, Protect, Detect, Respond and Recover, worked on together.', factId: 'csf-f2',
    }),
    { type: 'truefalse', prompt: 'The framework prescribes exactly how each outcome must be achieved.', answer: false, explain: 'It does not prescribe how outcomes should be achieved; it points to resources with practices you could use.', factId: 'csf-f6' },
  ]),
  lesson('govern-identify', 'Govern and Identify: what you owe, what you run', [
    'Govern is the founder\'s job: know the legal and contract duties you have, decide on insurance, check suppliers before you sign, and keep a policy people actually follow.',
    'Identify is the list nobody keeps until an incident: every laptop, phone, app and service, the data you hold, and the risks to each.',
  ], [
    { id: 'gov-f1', text: 'Govern: establish and monitor your business\'s cybersecurity risk management strategy, expectations and policy.', source: FTC, check: 'cybersecurity risk management strategy, expectations, and policy' },
    { id: 'gov-f2', text: 'Understand, document and track your legal, regulatory and contractual cybersecurity requirements.', source: FTC, check: 'Document and track your legal, regulatory, and contractual cybersecurity requirements' },
    { id: 'gov-f3', text: 'Decide whether cybersecurity insurance is appropriate for your business.', source: FTC, check: 'Determine whether cybersecurity insurance is appropriate for your business' },
    { id: 'gov-f4', text: 'Assess the cybersecurity risks that suppliers and other third parties bring before you enter into formal relationships with them.', source: FTC, check: 'Assess cybersecurity risks posed by suppliers and other third parties before entering into formal relationships' },
    { id: 'gov-f5', text: 'Create, communicate, update and enforce the company\'s cybersecurity policy.', source: FTC, check: 'Create, communicate, update, and enforce the company' },
    { id: 'id-f1', text: 'Identify: keep an inventory of the hardware, software, data and services your company uses, including laptops, smartphones, apps and data collected from staff and customers.', source: FTC, check: 'Create, categorize, and maintain an inventory of hardware, software, data, and services your company uses' },
    { id: 'id-f2', text: 'Identify and document cybersecurity risks to the business, its assets and individuals.', source: FTC, check: 'Identify and document cybersecurity risks to the business, assets, and individuals' },
    { id: 'id-f3', text: 'Create a cybersecurity incident response plan.', source: FTC, check: 'Create a cybersecurity incident response plan' },
    { id: 'id-f4', text: 'Securely sanitize and destroy data and storage devices once they are no longer needed.', source: FTC, check: 'Securely sanitize and destroy data and data storage devices' },
  ]),
  lesson('protect', 'Protect: the basics that stop most trouble', [
    'Most of Protect is a short list you can finish this month: multi-factor authentication for everyone, long passwords, automatic updates, and backups that live off the network.',
    'The rest is who can see what: sensitive data only for the people who need it, encrypted on devices and on its way out.',
  ], [
    { id: 'pr-f1', text: 'Require multi-factor authentication for all employees, contractors and others who access your network and devices.', source: FTC, check: 'Require multi-factor authentication for all employees, contractors, and others who access your network and devices' },
    { id: 'pr-f2', text: 'Multi-factor authentication asks for more than a password: a time-sensitive code from an authenticator app, a hardware token, or a smartcard.', source: FTC, check: 'Entering a time-sensitive code that appears on an authenticator app' },
    { id: 'pr-f3', text: 'A strong password is at least 12 characters: when it comes to passwords, the longer, the stronger.', source: FTC, check: 'A strong password is at least 12 characters' },
    { id: 'pr-f4', text: 'Never reuse passwords, and limit unsuccessful login attempts to protect against password-guessing attacks.', source: FTC, check: 'limiting the number of unsuccessful login attempts' },
    { id: 'pr-f5', text: 'Set a schedule for updating programs, apps, browsers and operating systems, and turn on automatic updates.', source: FTC, check: 'Turn on automatic updates' },
    { id: 'pr-f6', text: 'Back up your data regularly and make sure those backups are not connected to the network.', source: FTC, check: 'make sure those backups are not connected to the network' },
    { id: 'pr-f7', text: 'Limit access to sensitive information to only those who need it to do their jobs.', source: FTC, check: 'Restrict sensitive information access to only those who need it to do their jobs' },
    { id: 'pr-f8', text: 'Encrypt devices and other media that hold sensitive personal information, and any sensitive data you send outside the company.', source: FTC, check: 'Encrypt devices and other media that contain sensitive personal information' },
    { id: 'pr-f9', text: 'Change default manufacturer passwords.', source: FTC, check: 'Change default manufacturer passwords' },
    { id: 'pr-f10', text: 'Train everyone who uses your computers, devices and network to recognize common attacks.', source: FTC, check: 'Train everyone who uses your computers, devices, and network to recognize common attacks' },
  ]),
  check('check-govern-protect', 'Check: govern, identify, protect', [
    { type: 'multi', prompt: 'Which of these are a second factor, beyond the password?', choices: ['A code from an authenticator app', 'A hardware token', 'A smartcard', 'A longer password'], answer: ['A code from an authenticator app', 'A hardware token', 'A smartcard'], explain: 'Multi-factor authentication adds a step beyond the password: an app code, a hardware token or a smartcard. A longer password is still one factor.', factId: 'pr-f2' },
    // the founder's decisions really do sort into the areas: each card is a line of the FTC's Govern or Protect list
    // (four cards, so the board reads at 12.5 px or more at 1440; Identify is checked in part 1)
    treeQuestion('Govern or Protect: which area does each founder decision fall under?', {
      root: 'Founder decisions',
      parents: [
        { id: 'govern', label: 'Govern' },
        { id: 'protect', label: 'Protect' },
      ],
      cards: [
        { id: 'insurance', label: 'Decide whether cyber insurance fits', under: 'govern', factId: 'gov-f3' },
        { id: 'supplier', label: 'Check a supplier before signing', under: 'govern', factId: 'gov-f4' },
        { id: 'mfa', label: 'Turn on multi-factor for everyone', under: 'protect', factId: 'pr-f1' },
        { id: 'defaults', label: 'Change default passwords', under: 'protect', factId: 'pr-f9' },
      ],
      explain: 'Insurance and suppliers are Govern decisions; multi-factor and default passwords are Protect.', factId: 'gov-f4',
    }),
    estimateQuestion('At least how many characters long is a strong password?', {
      range: [0, 30], unit: 'number', format: 'plain', answer: 12, tolerance: { kind: 'abs', full: 0, half: 2 },
      explain: 'At least 12 characters: the longer, the stronger. A passphrase of random words works well.', factId: 'pr-f3',
    }),
  ]),
  lesson('plans', 'Detect, Respond, Recover: plans you test', [
    'You will not stop everything. Detect is noticing in time: watch for unauthorized access and look into anything unusual.',
    'Respond and Recover are three plans written before you need them and tested regularly: incident response, disaster recovery and business continuity. Keep customers and staff informed, and feed the lessons back into the policy.',
  ], [
    { id: 'de-f1', text: 'Detect: monitor your computers, devices and software for unauthorized access, and investigate unusual activity on your network or by your staff.', source: FTC, check: 'Monitor your computers, devices, and software for unauthorized access' },
    { id: 'rs-f1', text: 'Respond: have plans in place before an incident happens, and test them regularly.', source: FTC, check: 'Have plans in place before an incident happens' },
    { id: 'rs-f2', text: 'An incident response plan answers: how will your business respond to a security incident?', source: FTC, check: 'How will your business respond to a security incident?' },
    { id: 'rs-f3', text: 'A disaster recovery plan answers: how will your business respond to an unplanned event and resume operations?', source: FTC, check: 'respond to an unplanned event and resume operations' },
    { id: 'rs-f4', text: 'A business continuity plan answers: how will your business continue to operate during and after a disruption?', source: FTC, check: 'continue to operate during and after a disruption' },
    { id: 'rc-f1', text: 'Recover: keep employees, customers and other key stakeholders informed of your response and recovery activities.', source: FTC, check: 'Keep employees, customers, and other key stakeholders informed of your response and recovery activities' },
    { id: 'rc-f2', text: 'Update your cybersecurity policy and plan with lessons learned.', source: FTC, check: 'Update your cybersecurity policy and plan with lessons learned' },
  ]),
  check('check-plans', 'Check: plans you test', [
    { type: 'match', prompt: 'Which question does each plan settle?', targets: ['How do we respond to a security incident?', 'How do we resume operations after an unplanned event?', 'How do we keep operating during a disruption?'], pairs: [{ item: 'Incident response plan', target: 'How do we respond to a security incident?', factId: 'rs-f2' }, { item: 'Disaster recovery plan', target: 'How do we resume operations after an unplanned event?', factId: 'rs-f3' }, { item: 'Business continuity plan', target: 'How do we keep operating during a disruption?', factId: 'rs-f4' }], explain: 'Incident response is the security incident, disaster recovery is resuming operations, business continuity is operating through the disruption.', factId: 'rs-f3' },
    // the FTC's own order: plans in place and tested before an incident, people kept informed while you recover,
    // lessons back into the policy and plan after
    slotQuestion('What is the life of a plan, step by step?', {
      slots: [
        { id: 'write', label: 'First', caption: 'Have the plans in place before an incident happens.' },
        { id: 'test', label: 'Then', caption: 'Test them regularly, still before any incident.' },
        { id: 'inform', label: 'While recovering', caption: 'Keep employees, customers and other key stakeholders informed.' },
        { id: 'learn', label: 'Afterward', caption: 'Update the policy and plan with lessons learned.' },
      ],
      pieces: [
        { id: 'p-write', label: 'Write the plans', slot: 'write', factId: 'rs-f1' },
        { id: 'p-test', label: 'Test them', slot: 'test', factId: 'rs-f1' },
        { id: 'p-inform', label: 'Keep people informed', slot: 'inform', factId: 'rc-f1' },
        { id: 'p-learn', label: 'Feed back the lessons', slot: 'learn', factId: 'rc-f2' },
      ],
      decoys: ['Write the plan after the incident'],
      explain: 'Plans come before the incident and are tested; while you recover, people are kept informed; afterward the lessons go back into the policy and plan.', factId: 'rs-f1',
    }),
    { type: 'truefalse', prompt: 'Once the plans are written down, testing them is optional.', answer: false, explain: 'Have the plans in place before an incident happens, and test them regularly.', factId: 'rs-f1' },
  ]),
  lesson('ransomware', 'Ransomware: before and during', [
    'One click on a link in a convincing email can lock everyone out. Most attacks start that way, so the defense is a plan, a full backup the attacker cannot reach, and staff who know the signs.',
    'If it happens: cut infected machines off the network but leave them on, bring in investigators, report it, and run the business from the plan. Paying guarantees nothing.',
  ], [
    { id: 'rw-f0', text: 'An email looks legitimate, but one click on a link or attachment downloads software that holds your data hostage, and everyone is locked out of the network.', source: FTC, check: 'The link or attachment downloaded software that holds your data hostage' },
    { id: 'rw-f1', text: 'Most ransomware attacks start with phishing or scam emails with links and attachments.', source: FTC, check: 'Most ransomware attacks start with phishing or scam emails' },
    { id: 'rw-f2', text: 'Attackers can also get in through server vulnerabilities, infected websites, malicious online ads and remote access tools such as remote desktop.', source: FTC, check: 'Cybercriminals can also exploit server vulnerabilities to access your network' },
    { id: 'rw-f3', text: 'Regularly save important files and a full backup of your environment (files, programs, the current operating system) to a drive or server that is not connected to your network.', source: FTC, check: 'a full backup of your environment' },
    { id: 'rw-f4', text: 'Have a plan to keep your business up and running after a ransomware attack, and share it with everyone who needs to know.', source: FTC, check: 'Have a plan to keep your business up and running after a ransomware attack' },
    { id: 'rw-f5', text: 'If you are attacked, immediately disconnect infected devices from the network without powering them down: information useful to the investigation may be lost if you do.', source: FTC, check: 'Immediately disconnect infected devices from your network without powering them down' },
    { id: 'rw-f6', text: 'Use experienced security staff, or contract a third-party cybersecurity company, to investigate who got in, how, and what they reached.', source: FTC, check: 'contract a third-party cybersecurity company to investigate the breach' },
    { id: 'rw-f7', text: 'Report the attack to your local FBI office and the appropriate industry regulators.', source: FTC, check: 'Report the attack to your local FBI office and appropriate industry regulators' },
    { id: 'rw-f8', text: 'Law enforcement does not recommend paying, and paying the ransom does not guarantee you get your data back.', source: FTC, check: 'paying ransom does not guarantee you get your data back' },
    { id: 'rw-f9', text: 'Even if you pay, the attackers may keep your data or destroy your files.', source: FTC, check: 'Even if you pay, the attackers may keep your data or destroy your files' },
    { id: 'rw-f11', text: 'In a ransomware attack, cybercriminals ask for money or cryptocurrency.', source: FTC, check: 'In a ransomware attack, cybercriminals ask for money or cryptocurrency' },
  ]),
  check('check-ransomware', 'Check: ransomware', [
    { type: 'single', prompt: 'How do most ransomware attacks start?', choices: ['With phishing or scam emails', 'With a stolen laptop', 'With a power failure', 'With an expired software license'], answer: 'With phishing or scam emails', explain: 'Most ransomware attacks start with phishing or scam emails with links and attachments.', factId: 'rw-f1' },
    treeQuestion('Before or during an attack: when does each step belong?', {
      root: 'Ransomware',
      parents: [
        { id: 'before', label: 'Before an attack' },
        { id: 'during', label: 'If you are attacked' },
      ],
      cards: [
        { id: 'backup', label: 'Keep a full backup off the network', under: 'before', factId: 'rw-f3' },
        { id: 'plan', label: 'Write a plan to keep the business running', under: 'before', factId: 'rw-f4' },
        { id: 'disconnect', label: 'Disconnect infected devices, leave them on', under: 'during', factId: 'rw-f5' },
        { id: 'report', label: 'Report it to the FBI and your regulators', under: 'during', factId: 'rw-f7' },
      ],
      explain: 'The backup and the plan come first; disconnecting and reporting are what you do once you are hit.', factId: 'rw-f5',
    }),
    { type: 'truefalse', prompt: 'Paying the ransom guarantees you get your data back.', answer: false, explain: 'Paying does not guarantee you get your data back, and the attackers may keep or destroy it anyway.', factId: 'rw-f8' },
  ]),
  lesson('web-host-email', 'Your web host and your email', [
    'Choosing a web host is a security decision: encryption included, software kept current, and a clear answer to who can change the site and how they sign in.',
    'If your email uses your own domain, three tools stop scammers sending mail in your name: SPF lists the servers allowed to send for your domain, DKIM signs each message, and DMARC checks the From address and says what to do with suspicious mail. Ask for them by name.',
  ], [
    { id: 'wh-f1', text: 'Ask whether TLS is included in the hosting plan. The service you choose should include the latest version of TLS: your address begins with https:// and what is sent to the site is encrypted.', source: FTC, check: 'Is TLS included in the hosting plan?' },
    { id: 'wh-f2', text: 'Use the latest software versions with up-to-date security patches, and know how to keep the website\'s software up to date.', source: FTC, check: 'use the latest versions with up-to-date security patches' },
    { id: 'wh-f3', text: 'Clarify from the beginning who will manage your website after it is built.', source: FTC, check: 'Clarify from the beginning who will manage your website after it' },
    { id: 'wh-f4', text: 'If you can log in to make changes to the site, ask whether multi-factor authentication is available.', source: FTC, check: 'is multi-factor authentication available?' },
    { id: 'wh-f5', text: 'Ask whether the provider has had any recent breaches, and how it handled them.', source: FTC, check: 'Has the provider experienced any recent breaches?' },
    { id: 'wh-f6', text: 'If your website collects visitors\' data, ask where it is stored, whether it is encrypted, and who can access it.', source: FTC, check: 'where is that data stored? Is it encrypted? Who can access it?' },
    { id: 'em-f1', text: 'SPF verifies that a mail server is allowed to send email for a given domain.', source: FTC, check: 'SPF verifies that a mail server is allowed to send email for a given domain' },
    { id: 'em-f2', text: 'DKIM puts a digital signature on outgoing mail so servers can verify it was sent from your organization\'s servers and was not tampered with on the way.', source: FTC, check: 'DKIM puts a digital signature on outgoing mail' },
    { id: 'em-f3', text: 'DMARC verifies that the address servers use behind the scenes matches the "from" address you see, and tells other servers what to do with mail that looks suspicious.', source: FTC, check: 'DMARC verifies that this address matches the' },
    { id: 'em-f4', text: 'Without these protections, scammers can use your domain name to send phishing emails that look like they are from your business.', source: FTC, check: 'scammers can use your domain name to send phishing emails' },
    { id: 'em-f5', text: 'Certain well-known email services guarantee that the email system comes with SPF, DKIM and DMARC.', source: FTC, check: 'guarantee that the email system comes with SPF, DKIM, and DMARC' },
  ]),
  check('check-web-host-email', 'Check: web host and email', [
    { type: 'match', prompt: 'Match each email tool to what it does.', targets: ['Checks a server may send mail for your domain', 'Signs outgoing mail so it can be checked', 'Checks the hidden address matches the From line'], pairs: [{ item: 'SPF', target: 'Checks a server may send mail for your domain', factId: 'em-f1' }, { item: 'DKIM', target: 'Signs outgoing mail so it can be checked', factId: 'em-f2' }, { item: 'DMARC', target: 'Checks the hidden address matches the From line', factId: 'em-f3' }], explain: 'SPF says which servers may send for your domain, DKIM signs the mail, DMARC checks the From address and says what to do with suspicious mail.', factId: 'em-f3' },
    { type: 'truefalse', prompt: 'Some well-known email services come with SPF, DKIM and DMARC.', answer: true, explain: 'Certain well-known email services guarantee the email system comes with all three.', factId: 'em-f5' },
    { type: 'multi', prompt: 'Which are questions to ask a web host before you sign?', choices: ['Is TLS included in the hosting plan?', 'Has the provider had any recent breaches?', 'Where is visitor data stored, and is it encrypted?', 'How many page themes does the site builder include?'], answer: ['Is TLS included in the hosting plan?', 'Has the provider had any recent breaches?', 'Where is visitor data stored, and is it encrypted?'], explain: 'Ask about TLS, recent breaches and how visitor data is stored and encrypted. Page themes are a design question, not a security one.', factId: 'wh-f5', factIds: ['wh-f1', 'wh-f6'] },
  ]),
  lesson('insurance', 'Cyber insurance: what a policy covers', [
    'Recovering from an attack is expensive, and insurance can carry part of it. The first question for your agent is which kind you need: first-party, third-party, or both.',
    'Then read the details: does the insurer defend you in a lawsuit, help with ransom demands, run a hotline that never closes, and cover attacks on data your vendors hold?',
  ], [
    { id: 'ins-f1', text: 'Recovering from a cyberattack can be costly, and cyber insurance can help protect your business against losses.', source: FTC, check: 'Cyber insurance can help protect your business against losses' },
    { id: 'ins-f2', text: 'First-party coverage protects your data, including employee and customer information.', source: FTC, check: 'cyber coverage protects your data, including employee and customer information' },
    { id: 'ins-f3', text: 'First-party coverage typically pays for legal counsel on notification duties, recovering lost or stolen data, customer notification and call centers, lost income from business interruption, crisis management, cyberextortion, forensics, and fees, fines and penalties.', source: FTC, check: 'Lost income due to business interruption' },
    { id: 'ins-f4', text: 'Third-party coverage generally protects you from liability if a third party brings claims against you.', source: FTC, check: 'generally protects you from liability if a third party brings claims against you' },
    { id: 'ins-f5', text: 'Third-party coverage typically pays people affected by the breach, claims and settlement costs, litigation and regulatory inquiries, other settlements and judgments, and accounting costs.', source: FTC, check: 'Claims and settlement expenses relating to disputes or lawsuits' },
    { id: 'ins-f6', text: 'Find out whether the insurer will defend you in a lawsuit or regulatory investigation: look for "duty to defend" language.', source: FTC, check: 'Defend you in a lawsuit or regulatory investigation' },
    { id: 'ins-f7', text: 'Find out whether the insurer offers a 24-hour breach hotline, available every day of the year.', source: FTC, check: '24-hour breach hotline' },
    { id: 'ins-f8', text: 'Make sure the policy covers different kinds of attacks, including network breaches, theft of personal information, and attacks on data held by vendors and third parties.', source: FTC, check: 'attacks on data held by vendors and third parties' },
    { id: 'ins-f9', text: 'Discuss with your insurance agent whether you need first-party coverage, third-party coverage, or both.', source: FTC, check: 'third-party coverage, or both' },
    { id: 'ins-f10', text: 'First-party coverage includes the recovery and replacement of lost or stolen data.', source: FTC, check: 'Recovery and replacement of lost or stolen data' },
    { id: 'ins-f11', text: 'Find out whether the insurer will help you pay ransom demands in case of a ransomware attack.', source: FTC, check: 'Help you pay ransom demands in case of ransomware attacks' },
  ]),
  check('check-insurance', 'Check: cyber insurance', [
    { type: 'match', prompt: 'Three details to read in a policy. What does each one tell you?', targets: ['They defend you in a lawsuit or investigation', 'Help at any hour, every day of the year', 'They help you pay a ransom demand'], pairs: [{ item: 'Duty to defend', target: 'They defend you in a lawsuit or investigation', factId: 'ins-f6' }, { item: '24-hour breach hotline', target: 'Help at any hour, every day of the year', factId: 'ins-f7' }, { item: 'Ransom demand cover', target: 'They help you pay a ransom demand', factId: 'ins-f11' }], explain: 'Look for "duty to defend" language, a 24-hour breach hotline every day of the year, and whether the insurer helps with ransom demands.', factId: 'ins-f6' },
    treeQuestion('First-party or third-party: which coverage typically pays each cost?', {
      root: 'Cyber insurance',
      parents: [
        { id: 'first', label: 'First-party' },
        { id: 'third', label: 'Third-party' },
      ],
      cards: [
        { id: 'lost-income', label: 'Income lost while the business is down', under: 'first', factId: 'ins-f3' },
        { id: 'data', label: 'Recovering lost or stolen data', under: 'first', factId: 'ins-f10' },
        { id: 'payments', label: 'Payments to people affected', under: 'third', factId: 'ins-f5' },
        { id: 'settle', label: 'Settling a lawsuit over the breach', under: 'third', factId: 'ins-f5' },
      ],
      explain: 'First-party coverage pays your own costs; third-party coverage pays when others bring claims against you.', factId: 'ins-f4',
    }),
    { type: 'truefalse', prompt: 'A cyber policy can cover attacks on your data while a vendor holds it.', answer: true, explain: 'A policy should cover attacks on data held by vendors and third parties: check that yours does.', factId: 'ins-f8' },
  ]),
  {
    stepId: 'gap-vote', kind: 'exercise', title: 'Team exercise: the one gap we close first', required: false,
    exercise: {
      template: 'dot-vote', mode: 'live', minPeople: 2,
      title: 'Dot vote: the one gap we close first',
      prompt: 'Each of you adds the gaps you wrote at the end of the course as options. Put your dots on the ones that matter most, shortlist three, then agree on the one you close this month and who owns it.',
      roles: [], injects: [],
    },
  },
]

export const SECURE_YOUR_STARTUP = Object.freeze({
  slug: 'secure-your-startup',
  title: 'Secure your startup: the founder\'s decisions',
  summary: 'For founders: the framework\'s six areas, multi-factor, backups, tested plans, ransomware, your web host and email, and cyber insurance.',
  description: 'Seven short lessons on the security decisions a 5 to 50 person company actually makes, each part followed by a short check, then your top three gaps and an optional team vote on the one to close first. Every fact links to the page it comes from. Pass each check to earn a certificate of completion; take it again every 12 months.\n\nRelevant to the questions SOC 2 and ISO 27001 auditors and customer security questionnaires ask a founder. A training record, not a compliance guarantee.\n\nSource: United States Federal Trade Commission, www.ftc.gov. Portions adapted from U.S. Federal Trade Commission materials, which are not subject to copyright in the United States. Not endorsed by the FTC. NIST Cybersecurity Framework content summarized from National Institute of Standards and Technology (2024), The NIST Cybersecurity Framework (CSF) 2.0, NIST Cybersecurity White Paper 29. Republished courtesy of the National Institute of Standards and Technology. Changes: rewritten in our own words with new visuals and checks; no agency logo, seal or figure. Slatebox is not affiliated with or endorsed by the agencies or organizations whose public materials this course adapts. Course text: CC BY 4.0.',
  course: {
    title: 'Secure your startup: the founder\'s decisions',
    summary: 'The security decisions a small company makes, sorted by the Cybersecurity Framework\'s six areas: what to fund first, what to ask a web host, how to meet ransomware, and what cyber insurance covers. Pass each check to earn the badge.',
    level: 'core',
    minutes: 45,
    completion: { passMark: 80 },
    badge: { name: 'Startup security decisions', color: '#2b59c3', criteria: 'Finished every lesson and passed each knowledge check at 80%. Taken again every 12 months.' },
    recertMonths: 12,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2, camera 2): each lesson's exhibit, the learner's answers, and its check
  script: startupScript(steps),
})
