// A library course for product owners, designers and developers: the four principles of accessibility and why the
// European Accessibility Act makes them a sales question, images and their text alternatives, contrast people can read,
// keyboard use and visible focus, and form fields that tell everyone what they are and what went wrong. Seven short
// lessons, four knowledge checks, a team exercise to pick this sprint's fixes, and a certificate of completion.
// Catalog plan 2026-12-05, Track G, course G2.
//
// Rights (catalog plan 6.1, 6.3 G2, 6.6), each license read on its own page on 2026-12-05:
//   - BUILT ON the W3C WAI Curricula on Web Accessibility (foundation, developer, designer and content author modules).
//     Each module page's footer: "This work is licensed under a Creative Commons Attribution 4.0 International License",
//     and the WAI reuse policy (w3.org/WAI/about/using-wai-material/#cc) lets CC material be edited if the URI,
//     copyright and status are kept, it is attributed, and no W3C or WAI endorsement is suggested. Our facts from it are
//     our own wording of what the modules teach, each naming its module page.
//   - QUOTED ONLY: WCAG 2.2 (W3C Recommendation, 12 December 2024) under the W3C Document License, which grants "No
//     right to create modifications or derivatives". Every WCAG fact is our own explanation; the course's quotes from it
//     are word for word, 15 words or fewer, with its address, copyright notice and status.
//   - The European Accessibility Act, Directive (EU) 2019/882, from EUR-Lex (reuse policy, Decision 2011/833/EU).
//   - LINK ONLY, never adapted: WAI Tutorials, Understanding WCAG and the Fundamentals pages (their license is unclear).
// "W3C", "WCAG" and "WAI" stay out of the title and the badge name; no W3C or WAI logo. Plain words, US spelling.
import { estimateQuestion, placeQuestion, slotQuestion, treeQuestion, ym } from './interactions.mjs'
import { accessibilityScript, WCAG, WAI_CURRICULA, EAA } from './accessibility-for-product-teams.script.mjs'
import { OTHER_QUESTIONS } from './accessibility-for-product-teams.questions.mjs'
import { withOtherQuestions } from './other-questions.mjs'

const sc = (anchor) => `${WCAG}#${anchor}`
const eaa = (n) => `${EAA}#art_${n}`
const WAI = {
  principles: WAI_CURRICULA + 'foundation-modules/principles-standards-and-checks/',
  what: WAI_CURRICULA + 'foundation-modules/what-is-web-accessibility/',
  authorImages: WAI_CURRICULA + 'content-author-modules/images/',
  devImages: WAI_CURRICULA + 'developer-modules/images/',
  visual: WAI_CURRICULA + 'designer-modules/visual-design/',
  interaction: WAI_CURRICULA + 'designer-modules/interaction-design/',
  devForms: WAI_CURRICULA + 'developer-modules/forms/',
  designForms: WAI_CURRICULA + 'designer-modules/forms-design/',
}

const lesson = (stepId, title, notes, facts) => ({ stepId, kind: 'read', title, notes, facts })
const check = (stepId, title, questions) => ({ stepId, kind: 'check', title, passMark: 80, questions })

const steps = [
  lesson('four-principles', 'Four principles', [
    'Accessibility has four principles: people must be able to perceive your product, operate it, understand it, and use it with their own tools.',
    'They are not extras for a few people: accessibility features benefit all users, as well as people with disabilities.',
  ], [
    { id: 'pour-f1', text: 'The first principle, perceivable: people must be able to take in your content and controls, whichever senses they rely on.', source: sc('perceivable'), check: 'Information and user interface components must be presentable to users in ways they can perceive' },
    { id: 'pour-f2', text: 'The second, operable: people must be able to use every control and find their way around, whatever they use to do it.', source: sc('operable'), check: 'User interface components and navigation must be operable' },
    { id: 'pour-f3', text: 'The third, understandable: people must be able to follow both your content and how your interface behaves.', source: sc('understandable'), check: 'Information and the operation of the user interface must be understandable' },
    { id: 'pour-f4', text: 'The fourth, robust: your product has to keep working in the browsers and assistive technologies people use, such as screen readers.', source: sc('robust'), check: 'Content must be robust enough that it can be interpreted by a wide variety of user agents' },
    { id: 'pour-f5', text: 'The WAI Curricula\'s own example: functionality available from the keyboard belongs under operable, and helps keyboard users and people using speech recognition.', source: WAI.principles, check: 'belongs to the principle Operable and helps keyboard users as well as people using speech recognition software' },
    { id: 'pour-f6', text: 'Accessibility features benefit all users as well as people with disabilities.', source: WAI.what, check: 'accessibility features benefit all users as well as those with disabilities' },
    { id: 'pour-f7', text: 'The four principles come from the Web Content Accessibility Guidelines (WCAG), the W3C\'s standard. WCAG 2.2 was first published as a W3C Recommendation on 5 October 2023; this course cites its update of 12 December 2024.', source: WCAG, check: 'since its original publication on 05 October 2023' },
  ]),
  lesson('accessibility-act', 'The European Accessibility Act', [
    'Since 28 June 2025 the European Accessibility Act has applied to listed products and to services sold to consumers in the EU, online shops among them.',
    'Microenterprises that provide services are exempt. Everyone else selling those services to EU consumers needs them to be accessible, and buyers ask for proof.',
  ], [
    { id: 'pour-f8', text: 'European Accessibility Act (Directive (EU) 2019/882), Article 31: member states adopt their laws by 28 June 2022 and apply them from 28 June 2025.', source: eaa(31), check: 'They shall apply those measures from 28 June 2025' },
    { id: 'pour-f9', text: 'Article 2: the Act covers listed services provided to consumers after 28 June 2025, among them e-commerce services: selling to a consumer at a distance through a website or mobile app.', source: eaa(2), check: 'this Directive applies to the following services provided to consumers after 28 June 2025' },
    { id: 'pour-f10', text: 'Article 4(5): microenterprises that provide services are exempt from its accessibility requirements.', source: eaa(4), check: 'Microenterprises providing services shall be exempt from complying with the accessibility requirements' },
    { id: 'pour-f11', text: 'Member states had to adopt and publish their laws for the Act by 28 June 2022.', source: eaa(31), check: 'Member States shall adopt and publish, by 28 June 2022' },
  ]),
  check('check-four-principles', 'Check: principles and the Act', [
    { type: 'single', prompt: 'Which business does the European Accessibility Act exempt from its requirements for services?', choices: ['A microenterprise providing services', 'Any company outside the EU', 'Any company with an accessibility statement', 'Any service sold through an app'], answer: 'A microenterprise providing services', explain: 'Article 4(5) exempts microenterprises providing services; the rest are covered when they sell listed services to EU consumers.', factId: 'pour-f10' },
    // the four principles as this lesson teaches them (teach before you test, owner 2026-12-08): the tree of
    // guidelines and fixes rests on the later lessons, so it is asked in the last check
    treeQuestion('Which principle does each need belong to?', {
      root: 'The four principles',
      parents: [
        { id: 'perceivable', label: 'Perceivable' },
        { id: 'operable', label: 'Operable' },
        { id: 'understandable', label: 'Understandable' },
        { id: 'robust', label: 'Robust' },
      ],
      cards: [
        { id: 'senses', label: 'Content people can take in, whichever senses they rely on', under: 'perceivable', factId: 'pour-f1' },
        { id: 'keyboard', label: 'Everything works from the keyboard', under: 'operable', factId: 'pour-f5' },
        { id: 'follow', label: 'People can follow how the interface behaves', under: 'understandable', factId: 'pour-f3' },
        { id: 'readers', label: 'It keeps working with screen readers', under: 'robust', factId: 'pour-f4' },
      ],
      explain: 'Perceivable: people can take in the content. Operable: they can use every control, from the keyboard too. Understandable: they can follow the content and how the interface behaves. Robust: it keeps working with assistive technologies such as screen readers.', factId: 'pour-f2',
    }),
    placeQuestion('When did each of these happen?', {
      unit: 'month', range: [ym(2022, 1), ym(2026, 6)], tolerance: { full: 0, half: 2 },
      chips: [
        { id: 'laws', label: 'EU member states must have their laws for the Act', at: ym(2022, 6), factId: 'pour-f11' },
        { id: 'wcag22', label: 'WCAG 2.2 is first published as a W3C Recommendation', at: ym(2023, 10), factId: 'pour-f7' },
        { id: 'applies', label: 'The European Accessibility Act applies', at: ym(2025, 6), factId: 'pour-f8' },
      ],
      explain: 'Laws adopted by 28 June 2022; WCAG 2.2 first published 5 October 2023; the Act applied from 28 June 2025.', factId: 'pour-f8',
    }),
  ]),
  lesson('images', 'Images: say what they are for', [
    'A screen reader cannot see a picture. The text alternative is what it reads instead, so it has to carry the picture\'s job.',
    'The same picture can need different words, or none, depending on what it does on the page.',
  ], [
    { id: 'img-f1', text: 'Informative images need a description that conveys their information.', source: WAI.authorImages, check: 'require descriptions that convey their information' },
    { id: 'img-f2', text: 'Functional images, like an icon in a link or button, need a text alternative that describes the action, not the picture.', source: WAI.devImages, check: 'require text alternatives that describe the purpose of the function rather than to describe the image itself' },
    { id: 'img-f3', text: 'Decorative images need an empty text alternative, so assistive technology skips them.', source: WAI.authorImages, check: 'require empty alternative text that convey their ornamental purpose' },
    { id: 'img-f4', text: 'Do not start alt text with "image of": the image element is already announced.', source: WAI.devImages, check: 'State why it is not necessary to include the word' },
    { id: 'img-f5', text: 'WCAG 1.1.1, under the guideline Text alternatives: every picture, icon or other non-text item that carries meaning needs text that does the same job for someone who cannot see it.', source: sc('non-text-content'), check: 'has a text alternative that serves the equivalent purpose' },
    { id: 'img-f6', text: 'The same image can be informative on one page and decorative on another: context decides.', source: WAI.authorImages, check: 'images that can be both informative and decorative based on context' },
  ]),
  lesson('contrast', 'Contrast you can read', [
    'Faint gray text on white looks elegant in a mockup and fails many readers in daylight, on old screens, or with low vision.',
    'Contrast is a number you can check. Body text, large text and controls each have their own minimum.',
  ], [
    { id: 'ct-f1', text: 'WCAG 1.4.3 Contrast (minimum) (level AA): body text, including text shown as a picture, needs a contrast of 4.5:1 or more with what is behind it.', source: sc('contrast-minimum'), check: 'of at least 4.5:1, except for the following' },
    { id: 'ct-f2', text: 'Big text gets a lower bar: 3:1 is enough.', source: sc('contrast-minimum'), check: 'text and images of large-scale text have a contrast ratio of at least 3:1' },
    { id: 'ct-f3', text: 'Big here means 18 point or larger, or 14 point or larger in bold.', source: sc('dfn-large-scale'), check: 'with at least 18 point or 14 point bold' },
    { id: 'ct-f4', text: 'WCAG 1.4.11: the edges and states of controls, and the parts of a chart or icon you need to make sense of it, need 3:1 or more against the colors next to them.', source: sc('non-text-contrast'), check: 'of at least 3:1 against adjacent color(s)' },
    { id: 'ct-f5', text: 'Logos, and text that is part of a brand name, are exempt from the contrast minimum.', source: sc('contrast-minimum'), check: 'Text that is part of a logo or brand name has no contrast requirement' },
    { id: 'ct-f6', text: 'The WAI designer module asks designers to give buttons, links and other interactive components a contrast ratio of at least 3:1.', source: WAI.visual, check: 'design user interface components and graphics that have a contrast ratio of at least 3:1' },
  ]),
  check('check-perceivable', 'Check: images and contrast', [
    { type: 'truefalse', prompt: 'Alt text for a picture should start with "image of".', answer: false, explain: 'The image element is already announced, so "image of" only adds noise.', factId: 'img-f4' },
    // alt text's real family tree: informative and functional images both need words (the learner places them under
    // "needs a text alternative"), decorative ones get an empty alt; a card under the right family earns half
    treeQuestion('What kinds of image are there, and which group does each picture fall under?', {
      root: 'Images on our page',
      parents: [
        { id: 'needs-words', label: 'Needs a text alternative' },
        { id: 'decorative', label: 'Decorative: empty alt' },
        { id: 'informative', label: 'Informative: say what it shows', under: 'needs-words', place: true },
        { id: 'functional', label: 'Functional: say what it does', under: 'needs-words', place: true },
      ],
      cards: [
        { id: 'chart', label: 'A chart of this quarter\'s sign-ups', under: 'informative', factId: 'img-f1' },
        { id: 'search-icon', label: 'A magnifier icon that is the only content of the search button', under: 'functional', factId: 'img-f2' },
        { id: 'swirl', label: 'A swirl between two sections', under: 'decorative', factId: 'img-f3' },
        { id: 'product', label: 'A photo showing the product\'s color options', under: 'informative', factId: 'img-f1' },
      ],
      explain: 'Informative images describe what they show and functional ones what they do; decorative ones get an empty alt so screen readers skip them.', factId: 'img-f6',
    }),
    estimateQuestion('Large text (18 point, or 14 point bold) needs less contrast than body text. What ratio must it reach?', {
      range: [1, 21], unit: 'number', format: 'plain', answer: 3, tolerance: { kind: 'abs', full: 0, half: 1 },
      explain: 'Large-scale text needs at least 3:1; body text needs 4.5:1.', factId: 'ct-f2',
    }),
  ]),
  lesson('keyboard', 'Keyboard and focus', [
    'Many people never touch a mouse: they use a keyboard, a switch, or their voice, which all lean on keyboard support.',
    'If you cannot see where you are, you cannot use the page. Focus must move in a sensible order and always be visible.',
  ], [
    { id: 'kb-f1', text: 'WCAG 2.1.1 Keyboard (level A), under the guideline Keyboard accessible: everything the product does can be done from a keyboard, with no need to time key presses; only tasks that depend on the path you draw, like freehand drawing, are exempt.', source: sc('keyboard'), check: 'without requiring specific timings for individual keystrokes' },
    { id: 'kb-f2', text: 'WCAG 2.4.3 (level A): when the order you move through a page matters, keyboard focus has to follow an order that still makes sense and still works.', source: sc('focus-order'), check: 'focus in an order that preserves meaning and operability' },
    { id: 'kb-f3', text: 'WCAG 2.4.7 Focus visible (level AA): when people use a keyboard, they must be able to see which element has focus.', source: sc('focus-visible'), check: 'Any keyboard operable user interface has a mode of operation where the keyboard' },
    { id: 'kb-f4', text: 'The Tab key moves through interface parts in a meaningful sequence; designers keep standard keys working in custom widgets.', source: WAI.interaction, check: 'the use of the tab key to move through user interface components in a meaningful sequence' },
    { id: 'kb-f5', text: 'Keyboard support also serves other ways of interacting, including speech.', source: WAI.interaction, check: 'keyboard support benefits other ways of interacting, including speech interaction' },
    { id: 'kb-f6', text: 'WCAG 2.1.2 No keyboard trap (level A): if the keyboard can get people into a part of the page, it must get them out again, and any unusual way out has to be explained.', source: sc('no-keyboard-trap'), check: 'then focus can be moved away from that component using only a keyboard interface' },
  ]),
  check('check-operable', 'Check: keyboard and focus', [
    { type: 'truefalse', prompt: 'Removing the focus outline is fine as long as the page works with a mouse.', answer: false, explain: 'Anything operable by keyboard needs a mode where the focus indicator is visible.', factId: 'kb-f3' },
    // the tab order as a flow: where focus goes next, with the tempting skip-ahead as the decoy
    slotQuestion('A signup form shows, top to bottom: Name, Email, Password, then the Sign up button. Where does Tab take focus, in order?', {
      slots: [
        { id: 'first', label: 'Tab 1', caption: 'Name: the first field, where reading starts.' },
        { id: 'second', label: 'Tab 2', caption: 'Email, next in the reading order.' },
        { id: 'third', label: 'Tab 3', caption: 'Password.' },
        { id: 'fourth', label: 'Tab 4', caption: 'Sign up: the button comes after the fields it submits.' },
      ],
      pieces: [
        { id: 'p-name', label: 'Name', slot: 'first', factId: 'kb-f2' },
        { id: 'p-email', label: 'Email', slot: 'second', factId: 'kb-f4' },
        { id: 'p-password', label: 'Password', slot: 'third', factId: 'kb-f4' },
        { id: 'p-submit', label: 'Sign up button', slot: 'fourth', factId: 'kb-f2' },
      ],
      decoys: ['The footer links'],
      explain: 'Focus follows the order that keeps the form\'s meaning: the reading order, top to bottom, then the button.', factId: 'kb-f2',
    }),
    { type: 'single', prompt: 'A modal opens and Tab keeps cycling inside it, with no keyboard way to close it. Which criterion does it fail?', choices: ['No keyboard trap', 'Contrast (minimum)', 'Non-text content', 'Labels or instructions'], answer: 'No keyboard trap', explain: 'If focus can move into a component by keyboard, it must be able to move away by keyboard too.', factId: 'kb-f6' },
  ]),
  lesson('forms', 'Forms that say what they need', [
    'A field without a label is a blank box to a screen reader, and placeholder text disappears as soon as you type.',
    'Each field needs a visible label tied to it in code, so everyone, and every assistive technology, gets its name.',
  ], [
    { id: 'fm-f1', text: 'WCAG 3.3.2 (level A): whenever you ask people to enter something, tell them what it is with a label or instructions.', source: sc('labels-or-instructions'), check: 'Labels or instructions are provided when content requires user input' },
    { id: 'fm-f3', text: 'WCAG 4.1.2 (level A), under the fourth principle, robust: every control tells assistive technology what it is called and what kind of control it is, and lets it know when its state changes.', source: sc('name-role-value'), check: 'can be programmatically determined' },
    { id: 'fm-f4', text: 'Developers tie each label to its control in code, so assistive technology reads the label as the field\'s name.', source: WAI.devForms, check: 'write code that supports clear association between controls and labels in form controls' },
    { id: 'fm-f5', text: 'A label tied to its control also makes a larger area to click or tap.', source: WAI.devForms, check: 'for example to create larger activation areas for controls' },
  ]),
  lesson('errors', 'Errors that say how to fix them', [
    'An error shown only as a red border is invisible to some people and meaningless to others.',
    'Say which field is wrong and what went wrong, in text tied to the field, and suggest a fix when you know one.',
  ], [
    { id: 'fm-f2', text: 'WCAG 3.3.1 Error identification (level A), under the third principle, understandable: when your product spots a mistake in what someone entered, it points to the field and explains the problem in words.', source: sc('error-identification'), check: 'the item that is in error is identified and the error is described to the user in text' },
    { id: 'fm-f6', text: 'Error messages identify the field in error and suggest a correction when possible.', source: WAI.designForms, check: 'provide suggestions for correction when possible' },
    { id: 'fm-f7', text: 'Tying an error message to its field in code lets assistive technology relate the message to the field as people move around.', source: WAI.devForms, check: 'relate error messages to their specific field as users move around' },
    { id: 'fm-f8', text: 'WCAG 3.3.3 (level AA): if your product spots a mistake and knows how to fix it, it suggests the fix, unless that would weaken security or defeat the purpose of the form.', source: sc('error-suggestion'), check: 'is automatically detected and suggestions for correction are known' },
  ]),
  check('check-forms', 'Check: forms', [
    // asked last, once images, keyboard and forms were taught (teach before you test, course-teach.mjs): a real tree:
    // guidelines sit under their principle (the learner places two of them), then each fix under the
    // closest group; a fix under the right principle but not its guideline earns half
    treeQuestion('Which principle does each guideline belong to, and which group does each fix fall under?', {
      root: 'The four principles',
      parents: [
        { id: 'perceivable', label: 'Perceivable' },
        { id: 'operable', label: 'Operable' },
        { id: 'understandable', label: 'Understandable' },
        { id: 'robust', label: 'Robust' },
        { id: 'text-alternatives', label: 'Text alternatives', under: 'perceivable', place: true },
        { id: 'keyboard', label: 'Keyboard accessible', under: 'operable', place: true },
      ],
      cards: [
        { id: 'alt', label: 'A product photo gets alt text', under: 'text-alternatives', factId: 'img-f5' },
        { id: 'tab', label: 'The date picker works with the Tab key', under: 'keyboard', factId: 'kb-f1' },
        { id: 'error', label: 'An error says which field and what went wrong', under: 'understandable', factId: 'fm-f2' },
        { id: 'name', label: 'A custom toggle exposes its name and role', under: 'robust', factId: 'fm-f3' },
      ],
      explain: 'Text alternatives and contrast are perceivable; keyboard use and visible focus are operable; clear errors are understandable; a component that tells assistive technology its name and role is robust.', factId: 'pour-f4',
    }),
    { type: 'truefalse', prompt: 'Tying a label to its input in code also gives people a larger area to click or tap.', answer: true, explain: 'Clicking an associated label activates its control, so the target is larger.', factId: 'fm-f5' },
    // the life of one field, from first sight to a fixed mistake, with the tempting shortcut as the decoy
    slotQuestion('What makes one email field accessible, from what people meet first?', {
      slots: [
        { id: 'label', label: 'Before typing', caption: 'A visible label, "Email", names the field.' },
        { id: 'name', label: 'In the code', caption: 'The label is tied to the input, so assistive technology reads it as the field\'s name.' },
        { id: 'error', label: 'On a mistake', caption: 'The field in error is identified and the error is described in text.' },
        { id: 'fix', label: 'Then', caption: 'A fix is suggested when one is known, such as a missing @.' },
      ],
      pieces: [
        { id: 'p-label', label: 'A visible label', slot: 'label', factId: 'fm-f1' },
        { id: 'p-name', label: 'Label tied to the input', slot: 'name', factId: 'fm-f4' },
        { id: 'p-error', label: 'Error text naming the field', slot: 'error', factId: 'fm-f2' },
        { id: 'p-fix', label: 'A suggested correction', slot: 'fix', factId: 'fm-f8' },
      ],
      decoys: ['Turn the border red, nothing else'],
      explain: 'Name the field with a label, tie it to the input in code, describe the error in text at the field, and suggest a fix when known.', factId: 'fm-f2',
    }),
    { type: 'match', prompt: 'Which success criterion does each problem fail?', targets: ['Labels or instructions', 'Contrast (minimum)', 'Focus visible'], pairs: [{ item: 'A search box with no label or instructions', target: 'Labels or instructions', factId: 'fm-f1' }, { item: 'Light gray body text on white at 2:1', target: 'Contrast (minimum)', factId: 'ct-f1' }, { item: 'The focus outline removed from every link', target: 'Focus visible', factId: 'kb-f3' }], explain: 'An unlabeled input fails labels or instructions; 2:1 body text is below the 4.5:1 minimum; a hidden focus ring fails focus visible.', factId: 'fm-f1' },
  ]),
  {
    stepId: 'sprint-fixes', kind: 'exercise', title: 'Team exercise: this sprint\'s accessibility fixes', required: false,
    exercise: {
      template: 'private-round', mode: 'live', minPeople: 2,
      title: 'This sprint\'s accessibility fixes',
      prompt: 'Each of you tries one key task in your own product with only the keyboard, then writes, privately, every barrier you hit. Reveal them together, group the ones that agree, and choose up to three fixes for this sprint.',
      roles: [], injects: [],
    },
  },
]

export const ACCESSIBILITY_FOR_PRODUCT_TEAMS = Object.freeze({
  slug: 'accessibility-for-product-teams',
  title: 'Accessibility for product teams',
  summary: 'For product owners, designers and developers: the four principles, alt text, contrast, keyboard and focus, and forms that work for everyone.',
  description: 'Seven short lessons, four knowledge checks, and a team exercise to choose this sprint\'s fixes. Every fact links to the page it comes from. Pass each check to earn a certificate of completion. This course is based on the W3C Web Accessibility Initiative (WAI) Curricula on Web Accessibility: A Framework to Build Your Own Courses, Daniel Montalvo and Shadi Abou-Zahra, eds. Copyright © 2026 World Wide Web Consortium (W3C®). Date: Updated 31 August 2022 (modules updated 4 March 2021 to 29 September 2022). https://www.w3.org/WAI/curricula/. Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/). Changes: restructured as an interactive Slatebox course, rewritten in our own words, with new questions and visuals. Short quotations, unmodified, from Web Content Accessibility Guidelines (WCAG) 2.2, W3C Recommendation 12 December 2024, https://www.w3.org/TR/WCAG22/, Copyright © 2020-2024 World Wide Web Consortium, under the W3C Document License (https://www.w3.org/copyright/document-license/). European Accessibility Act: Directive (EU) 2019/882, © European Union, https://eur-lex.europa.eu; only the Official Journal text is authentic. This course is general information, not legal advice. Slatebox is not affiliated with or endorsed by W3C, WAI or the European Union. Course text: CC BY 4.0.',
  course: {
    title: 'Accessibility for product teams',
    summary: 'The four principles of accessibility, text alternatives for images, contrast people can read, keyboard use and visible focus, and forms that name their fields and explain their errors. Pass each check to earn the badge.',
    level: 'intro',
    minutes: 40,
    completion: { passMark: 80 },
    badge: { name: 'Accessibility for product teams', color: '#1d4ed8', criteria: 'Finished every lesson and passed each knowledge check at 80%.' },
    recertMonths: 0,
  },
  steps: withOtherQuestions(steps, OTHER_QUESTIONS),
  // the guided player plays this (course v2, camera 2): each lesson's exhibit, the learner's answers, and its check
  script: accessibilityScript(steps),
})
