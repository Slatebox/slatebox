// The second and third questions of Check before you share's badge checks (other-questions.mjs has the rules).
import { flow, match, number, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-easily-duped': [
    [
      pick('A box on a news site says "sponsored content". What are you looking at?', ['The site\'s main story', '*An ad', 'A checked fact', 'A letter from a reader'], '"Sponsored content" labels an ad. More than 80 percent of the middle schoolers took it for a real news story.'),
      pick('What did more than 80 percent of the middle schoolers get wrong?', ['They took news for an ad', 'They could not open the page', '*They took an ad for news', 'They trusted no site at all'], 'They believed an ad labeled "sponsored content" was a real news story.'),
    ],
    [
      says(true, 'A .com site can deserve your trust, and a .org site can mislead you.', 'The old rules about .org and .com have not been true since the days of dial-up modems.'),
      says(false, 'The end of a web address tells you whether you can believe the site.', 'Rules such as "trust .org, be suspicious of .com" have not been true for a long time.'),
    ],
    [
      number('What share of the high schoolers did not recognize and explain the blue checkmark on a verified account?', 75, 'Only a quarter (25 percent) did, so 75 percent did not.', { derive: true }),
      number('A class of 40 is like the high schoolers in the study. About how many of them would recognize and explain the blue checkmark?', 10, 'A quarter of the students did, and a quarter of 40 is 10.', { derive: true, range: [0, 40], unit: 'number', format: 'plain', tolerance: { kind: 'abs', full: 1, half: 4 } }),
    ],
  ],
  'check-fact-checkers': [
    [
      pick('A fact checker lands on a site they don\'t know. What do they do in the first minute?', ['Read it from top to bottom', 'Judge its logo', '*Scan it, then open new tabs', 'Check that it ends in .org'], 'Fact checkers read laterally: a quick scan, then new tabs to see what other sites say about it.'),
      pick('What did the fact checkers do less of than the historians and the students?', ['*Reading on the site itself', 'Opening new tabs', 'Looking over search results', 'Asking who is behind a site'], 'They left the site sooner, to find out from others who was behind it.'),
    ],
    [
      tree('Four people judge a site they don\'t know. Who reads laterally, and who vertically?', 'Judging an unfamiliar site', [
        ['Lateral: leave the page', ['Ana looks up elsewhere who pays for the site', 'lr-f9'], ['Ben reads all the search results, then picks one', 'lr-f12']],
        ['Vertical: stay on the page', ['Cleo trusts it because its name sounds official', 'lr-f11'], ['Dev looks at how professional the logo is', 'lr-f11']],
      ], 'Ana and Ben left the page and chose their next click with care. Cleo and Dev judged the site by its own looks.'),
      tree('What people say while they check a site: is it lateral or vertical reading?', 'Judging an unfamiliar site', [
        ['Lateral: leave the page', ['"What do others say about this group?"', 'lr-f9'], ['"I\'ll compare the results before I click."', 'lr-f12']],
        ['Vertical: stay on the page', ['"It has a nonprofit address, so it\'s fine."', 'lr-f11'], ['"So many scholarly references!"', 'lr-f11']],
      ], 'Looking elsewhere and click restraint are lateral. An address and a list of references are part of the page\'s own looks.'),
    ],
    [
      says(false, 'In the study, the historians were hardly ever deceived by unreliable sources.', 'Historians and students were easily deceived. The fact checkers did best.'),
      says(true, 'In the study, the fact checkers were faster than the historians, and more accurate.', 'The fact checkers were the fastest and most accurate group.'),
    ],
  ],
  'check-read-laterally': [
    [
      pick('Dana studies a site\'s design, its references and its own claims, and never leaves the page. What is she doing?', ['Reading laterally', 'Tracing a claim', 'Showing click restraint', '*Reading vertically'], 'Vertical reading is staying on a single webpage.'),
      pick('Which of these ends vertical reading?', ['Scrolling back to the top', '*Opening a new tab about the source', 'Reading the page more slowly', 'Printing the page'], 'Vertical reading is staying on a single webpage. Lateral reading leaves it to see what others say.'),
    ],
    [
      match('Which question does each step help to answer?', ['What do other sources say?', 'Who\'s behind it?', 'What\'s the evidence?'], [
        ['Search for the site\'s name in a new tab', 'Who\'s behind it?', 'lr-f19'], ['Read the original study, not the summary', 'What\'s the evidence?', 'lr-f20'], ['See whether news sites report the same claim', 'What do other sources say?', 'lr-f17'],
      ], 'A search for the site shows who runs it, the original study is the evidence, and news coverage shows what others say.'),
      match('What do you do about each doubt?', ['Open the original study', 'Look for news and fact checks', 'Look the site up in a new tab'], [
        ['"Who runs this page, and who pays for it?"', 'Look the site up in a new tab', 'lr-f19'], ['"Does the study really say that?"', 'Open the original study', 'lr-f20'], ['"Does anyone else report this?"', 'Look for news and fact checks', 'lr-f17'],
      ], 'Look up the source, check the original for accuracy, and find what news and fact-checking sites say.'),
    ],
    [
      says(true, 'What other sites say about a group is a better guide than what the group says about itself.', 'Checking what others say about a source is the better strategy.'),
      says(false, 'If a site calls itself independent and honest, you don\'t need to look any further.', 'What other websites say about a source counts for more than what it says about itself.'),
    ],
  ],
  'check-sift': [
    [
      flow('A friend sends you a shocking quote. What do you do, by the four SIFT moves?', [
        ['First', 'Stop until you know what it is.', 'Hold off: don\'t pass it on yet', 'lr-f22'],
        ['Then', 'Investigate the source.', 'Find out who posted it, and why', 'lr-f26'],
        ['Next', 'Find better coverage.', 'See what trusted news reports', 'lr-f24'],
        ['Finally', 'Trace it to the original.', 'Find the speech it was cut from', 'lr-f25'],
      ], ['Pass it on with a question mark'], 'Stop, investigate the source, find better coverage, trace the quote back to its context.'),
      flow('You see an alarming video clip about milk. Which step comes when, by SIFT?', [
        ['First', 'Stop.', 'Don\'t share the clip yet', 'lr-f22'],
        ['Then', 'Investigate the source.', 'Learn that a dairy group made it', 'lr-f26'],
        ['Next', 'Find better coverage.', 'Look for other reports on the claim', 'lr-f24'],
        ['Finally', 'Trace the original context.', 'Watch the full, uncut video', 'lr-f25'],
      ], ['Count how many people liked it'], 'Stop, then the source and its agenda, then better coverage of the claim, then the original.'),
    ],
    [
      number('You make five quick checks, one after the other. About how many minutes does that take?', 5, 'Each quick check takes about sixty seconds, so five take about 5 minutes.', { derive: true, range: [0, 20], format: 'plain', tolerance: { kind: 'abs', full: 1, half: 3 } }),
      number('About how many quick checks fit into half an hour?', 30, 'Each quick check takes about sixty seconds, so about 30 fit into 30 minutes.', { derive: true, range: [0, 100], format: 'plain', tolerance: { kind: 'abs', full: 5, half: 12 } }),
    ],
    [
      says(true, 'Most of the checks we do on the web can be quick and shallow.', 'Quick and shallow checks will be most of what we do. The deep digging is for claims that matter to you.'),
      says(false, 'A quick check is worth nothing unless you also do deep research.', 'Quick and shallow checks are most of what we do on the web.'),
    ],
  ],
  'check-teach-it': [
    [
      pick('Can people be taught to judge what they read online, going by the district-wide study?', ['No, it is a talent', 'Only people who are over eighteen', '*Yes, taught students got better', 'Only outside of school'], 'Students in the experimental classrooms grew significantly in judging the credibility of digital content.'),
      pick('Where did the study teach students to judge digital content?', ['*In classrooms across a school district', 'In a newspaper\'s office', 'At one private university', 'Online, with volunteers'], 'It was a study across an urban school district, with experimental classrooms.'),
    ],
    [
      place('When did each of these happen?', [
        ['The study of students is reported', '2016-11', 'lr-f34'], ['The study of fact checkers is reported', '2017-10', 'lr-f35'], ['Mike Caulfield posts the four moves', '2019-06', 'lr-f36'], ['The lessons\' makers leave Stanford', '2024-01', 'lr-f33'],
      ], 'November 2016, October 2017, June 2019, and January 2024, when the Digital Inquiry Group spun out of Stanford.'),
      place('Where on the line does each event belong?', [
        ['News: students fall for ads and fake posts', '2016-11', 'lr-f34'], ['News: fact checkers beat historians', '2017-10', 'lr-f35'], ['SIFT is posted', '2019-06', 'lr-f36'], ['The Digital Inquiry Group becomes a nonprofit', '2024-01', 'lr-f33'],
      ], 'The student study was reported in November 2016 and the fact checker study in October 2017. SIFT followed in June 2019, the nonprofit in January 2024.'),
    ],
    [
      match('Which critical ignoring strategy does each person use?', ['Lateral reading', 'Do not feed the trolls', 'Self-nudging'], [
        ['Gil deletes the game that keeps pulling him in', 'Self-nudging', 'lr-f38'], ['Hana asks what others say about a site first', 'Lateral reading', 'lr-f30'], ['Ivo leaves an insulting comment unanswered', 'Do not feed the trolls', 'lr-f39'],
      ], 'Gil removes a temptation, Hana checks the source elsewhere, and Ivo gives the provocation no attention.'),
      match('Which strategy of critical ignoring helps in each case?', ['Do not feed the trolls', 'Self-nudging', 'Lateral reading'], [
        ['Your phone keeps lighting up while you work', 'Self-nudging', 'lr-f38'], ['You land on a site you have never heard of', 'Lateral reading', 'lr-f30'], ['A post is made to make you angry', 'Do not feed the trolls', 'lr-f39'],
      ], 'Remove the temptation, look the site up elsewhere, and don\'t reward the angry post with your attention.'),
    ],
  ],
})
