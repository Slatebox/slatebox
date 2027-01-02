// The second and third questions of Accessibility for product teams' badge checks (other-questions.mjs has the rules).
import { flow, match, number, pick, place, says, tree } from './other-questions.mjs'

export const OTHER_QUESTIONS = Object.freeze({
  'check-four-principles': [
    [
      pick('A microenterprise runs a booking service for consumers in the EU. Must the service meet the Act\'s requirements?', ['Yes, like every other business', 'Only if it has an app', '*No, such microenterprises are exempt', 'Only if it publishes a statement'], 'Article 4(5) exempts microenterprises that provide services.'),
      pick('Companies sell a listed service to consumers in the EU. Which of them have to make it accessible?', ['*All except microenterprises', 'Only those based in the EU', 'Only public authorities', 'Only those that also have a shop'], 'Microenterprises that provide services are exempt. Everyone else who sells those services to EU consumers has to meet the requirements.'),
    ],
    [
      tree('Four problems with a product. Which principle does each one break?', 'The four principles', [
        ['Perceivable', ['Someone who can\'t see gets nothing from the content', 'pour-f1']],
        ['Operable', ['A menu can\'t be used from the keyboard', 'pour-f5']],
        ['Understandable', ['The interface behaves in a way nobody can follow', 'pour-f3']],
        ['Robust', ['The page stops working in a screen reader', 'pour-f4']],
      ], 'Taking the content in is perceivable, using the controls operable, following what happens understandable, and working with people\'s own tools robust.'),
      tree('Four goals of a team. Which principle is each one about?', 'The four principles', [
        ['Perceivable', ['Nobody misses content because of a sense they lack', 'pour-f1']],
        ['Operable', ['People can find their way around without a mouse', 'pour-f2']],
        ['Understandable', ['The content is easy to follow', 'pour-f3']],
        ['Robust', ['It works in the browsers people use', 'pour-f4']],
      ], 'Senses belong to perceivable, controls and finding the way to operable, following it to understandable, and browsers and assistive technology to robust.'),
    ],
    [
      place('Where does each event go on the timeline?', [
        ['Deadline to adopt national laws for the Act', '2022-06', 'pour-f11'], ['The W3C first publishes WCAG 2.2', '2023-10', 'pour-f7'], ['Countries begin to apply those laws', '2025-06', 'pour-f8'],
      ], 'The laws were due by 28 June 2022 and apply from 28 June 2025. WCAG 2.2 first came out in between, on 5 October 2023.'),
      place('A web shop plans its work. When was each of these dates?', [
        ['The Act\'s national laws have to be published', '2022-06', 'pour-f11'], ['WCAG 2.2 first becomes a W3C Recommendation', '2023-10', 'pour-f7'], ['The Act starts to count for web shops', '2025-06', 'pour-f8'],
      ], 'Countries had until 28 June 2022, WCAG 2.2 was first published on 5 October 2023, and the Act has applied since 28 June 2025.'),
    ],
  ],
  'check-perceivable': [
    [
      says(true, 'Alt text can leave out the words "image of", because assistive technology already announces an image.', 'The image element is already announced, so the text can go straight to what the image says.'),
      says(false, 'A screen reader can only tell that something is an image if the alt text says so.', 'The image element is already announced. Alt text describes what the image is for.'),
    ],
    [
      tree('Your help page has four pictures. Which groups are there, and where does each picture go?', 'Pictures on the help page', [
        ['Needs a text alternative'],
        ['Decorative: empty alt', ['A soft pattern behind the page title', 'img-f3']],
        ['Needs a text alternative > *Informative: say what it shows', ['A diagram of how an order moves along', 'img-f1'], ['A photo that shows which parts are in the box', 'img-f1']],
        ['Needs a text alternative > *Functional: say what it does', ['A trash can, all there is on the delete button', 'img-f2']],
      ], 'The diagram and the photo carry information, the trash can stands for an action, and the pattern is only decoration.'),
      tree('An event page has four pictures. Which groups are there, and where does each picture go?', 'Pictures on the event page', [
        ['Needs a text alternative'],
        ['Decorative: empty alt', ['A thin line of leaves between two paragraphs', 'img-f3']],
        ['Needs a text alternative > *Informative: say what it shows', ['A map that shows where the event is', 'img-f1'], ['A chart of how many people came each year', 'img-f1']],
        ['Needs a text alternative > *Functional: say what it does', ['An envelope, all there is in the mail link', 'img-f2']],
      ], 'The map and the chart say something, the envelope does something, and the leaves can be skipped.'),
    ],
    [
      number('Body text needs a contrast of at least 4.5:1. By how much is the minimum for large text lower?', 1.5, 'Large text needs at least 3:1, and 4.5 less 3 is 1.5.', { derive: true, range: [0, 10], tolerance: { kind: 'abs', full: 0, half: 0.5 } }),
      number('A large headline has a contrast of 2:1. By how much must the first number go up to reach the minimum for large text?', 1, 'Large text needs at least 3:1, and 3 less 2 is 1.', { derive: true, range: [0, 10], tolerance: { kind: 'abs', full: 0, half: 0.5 } }),
    ],
  ],
  'check-operable': [
    [
      says(true, 'Someone who uses a keyboard must be able to see which element has the focus.', 'WCAG 2.4.7, Focus visible, asks for exactly that.'),
      says(false, 'Whether the focus is visible is a question of taste that each design team can answer for itself.', 'WCAG 2.4.7 (level AA) asks that people who use a keyboard can see which element has focus.'),
    ],
    [
      flow('A checkout shows, top to bottom: Street, City, Postcode, then the Pay button. Where does Tab take the focus, in order?', [
        ['Tab 1', 'Street: the first field, where reading starts.', 'Street', 'kb-f2'],
        ['Tab 2', 'City, next in the reading order.', 'City', 'kb-f4'],
        ['Tab 3', 'Postcode, the last field.', 'Postcode', 'kb-f4'],
        ['Tab 4', 'Pay: the button comes after the fields it needs.', 'Pay button', 'kb-f2'],
      ], ['The legal notice at the bottom'], 'Focus follows an order that makes sense: through the fields from top to bottom, then to the button.'),
      flow('A search page shows, top to bottom: Search field, Price filter, Results, then the Next page button. In which order should Tab reach them?', [
        ['Tab 1', 'The search field: the page starts there.', 'Search field', 'kb-f2'],
        ['Tab 2', 'The filter comes next on the page.', 'Price filter', 'kb-f4'],
        ['Tab 3', 'The results follow the filter.', 'Results', 'kb-f4'],
        ['Tab 4', 'The next page only makes sense after the results.', 'Next page button', 'kb-f2'],
      ], ['The footer\'s contact link'], 'Tab moves through the parts in a meaningful sequence, here from top to bottom.'),
    ],
    [
      pick('The Tab key can take people into a video player. What else must be possible, so that it is no keyboard trap?', ['Starting the video with a mouse', '*Leaving the player by keyboard', 'Making the player larger', 'Hearing the player\'s name twice'], 'If the keyboard can get people into a part of the page, it must get them out again.'),
      pick('Leaving a map with the keyboard takes an unusual key. What does the criterion No keyboard trap ask for?', ['Nothing: any way out will do', 'Remove the map', 'Tell people to use a mouse', '*Explain the way out'], 'An unusual way out is allowed, and it has to be explained.'),
    ],
  ],
  'check-forms': [
    [
      tree('Four fixes. Which principle does each guideline belong to, and where does each fix go?', 'The four principles', [
        ['Perceivable'], ['Operable'],
        ['Understandable', ['A message says what is wrong with the date', 'fm-f2']],
        ['Robust', ['A tab tells screen readers that it is selected', 'fm-f3']],
        ['Perceivable > *Text alternatives', ['An icon gets words that do the same job', 'img-f5']],
        ['Operable > *Keyboard accessible', ['The slider can be moved with the arrow keys', 'kb-f1']],
      ], 'Text for an icon is a text alternative, arrow keys are keyboard access, clear errors are understandable, and telling assistive technology the state is robust.'),
      tree('Four faults. Which principle does each guideline belong to, and where does each fault go?', 'The four principles', [
        ['Perceivable'], ['Operable'],
        ['Understandable', ['A wrong phone number gets no explanation', 'fm-f2']],
        ['Robust', ['A switch never says that it is on, in code', 'fm-f3']],
        ['Perceivable > *Text alternatives', ['A product picture has no words behind it', 'img-f5']],
        ['Operable > *Keyboard accessible', ['A list opens only when a mouse is over it', 'kb-f1']],
      ], 'A picture without words lacks a text alternative, a mouse-only list lacks keyboard access, an unexplained error is hard to understand, and a silent switch is not robust.'),
    ],
    [
      says(false, 'Tying a label to its field in code helps nobody except people who use a screen reader.', 'It also makes the area to click or tap larger, which helps everyone.'),
      says(true, 'When a small checkbox has its label tied to it in code, people can click the label too.', 'A label tied to its control makes a larger area to click or tap.'),
    ],
    [
      flow('A form asks for a phone number. What makes the field accessible, from what people meet first?', [
        ['Before typing', 'A visible label names the field.', 'The word "Phone" at the field', 'fm-f1'],
        ['In the code', 'Assistive technology reads the label as the field\'s name.', 'The word tied to the field', 'fm-f4'],
        ['On a mistake', 'The field is named and the problem is explained in words.', '"Phone: number too short"', 'fm-f2'],
        ['Then', 'A fix is suggested when one is known.', '"Add the area code in front"', 'fm-f8'],
      ], ['A red star without any words'], 'Label the field, tie the label to it, explain a mistake in words, and suggest the fix you know.'),
      flow('Someone has to enter the date of a trip. What does an accessible field offer, step by step?', [
        ['Before typing', 'People see what to enter.', '"Date of trip" stands at the field', 'fm-f1'],
        ['In the code', 'The label becomes the field\'s name.', 'The label belongs to the input', 'fm-f4'],
        ['On a mistake', 'The text says which field is wrong, and what is wrong.', '"Date of trip: June has no day 31"', 'fm-f2'],
        ['Then', 'A known fix is offered.', '"Did you mean June 30?"', 'fm-f8'],
      ], ['The page shakes, nothing else'], 'A visible label, tied to the input. Then an error in words at the field, and a fix when one is known.'),
    ],
    [
      match('Which success criterion does each fix help to meet?', ['Focus visible', 'Labels or instructions', 'Contrast (minimum)'], [
        ['Write "City" at an empty box', 'Labels or instructions', 'fm-f1'], ['Make the body text darker, up to 4.5:1', 'Contrast (minimum)', 'ct-f1'], ['Bring back the ring around the current link', 'Focus visible', 'kb-f3'],
      ], 'A name for the box is a label, darker text raises the contrast, and the ring shows where the focus is.'),
      match('What people say about your page: which success criterion does each remark point to?', ['Contrast (minimum)', 'Focus visible', 'Labels or instructions'], [
        ['"I don\'t know what to type in this box."', 'Labels or instructions', 'fm-f1'], ['"The gray paragraphs are too faint for me."', 'Contrast (minimum)', 'ct-f1'], ['"I press Tab and can\'t see where I am."', 'Focus visible', 'kb-f3'],
      ], 'A box needs a label, body text needs contrast, and people who use the Tab key need to see the focus.'),
    ],
  ],
})
