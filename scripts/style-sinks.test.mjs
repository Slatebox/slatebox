// Every place the app's pages write a value that is not fixed in the code into a style, a sheet, markup or an address
// (scripts/style-sinks.mjs reads them from the syntax tree) is on this list, with why it is safe. A new one fails: check
// the value where it is written (plainColor, plainBackground, plainFont, cssUrl: imports/api/common/svg-values.mjs), and
// it is no longer found. Emotion writes sx as text, so a value there can end its rule and start another.
import assert from 'node:assert/strict'
import test from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { analysis } from './style-sinks.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const ROOTS = ['web/app/imports', 'web/app/client', 'enterprise/client', 'enterprise/common']
const named = (sink) => [sink.file, sink.kind, sink.name, sink.value.replace(/\s+/g, ' ').slice(0, 90)].join(' | ')

const SAFE = {
  'email library: poster accepts bounded inline PNGs or a checked /tips GIF filename. Preview accepts the same filenames or a local GIF Blob': [
    'web/app/imports/ui/pages/admin/EmailLibrary.jsx | address | src | poster(item)',
    'web/app/imports/ui/pages/admin/EmailLibrary.jsx | address | src | url',
  ],
  'an address to go to or a file made in the page: a link the page follows loads nothing by being written': [
    'web/app/imports/api/client/connect-signin.js | address | href | url',
    'web/app/imports/api/client/exportWindow.mjs | attribute | href | href',
    'web/app/imports/api/client/offlineCanvas.js | address | href | URL.createObjectURL(new Blob([waitingAsText(entries)], { type: \'text/plain;charset=utf-8\' ',
    'web/app/imports/ui/common/LeftOut.jsx | address | href | url',
    'web/app/imports/ui/components/billing/pay/manage-view.mjs | address | href | open.url',
    'web/app/imports/ui/components/chat-cards/DownloadCard.jsx | address | href | file.url',
    'web/app/imports/ui/components/chat-cards/MermaidCard.jsx | address | href | url',
    'web/app/imports/ui/components/infographics/InfographicExportCard.jsx | address | href | dataUrl',
    'web/app/imports/ui/components/infographics/InfographicExportCard.jsx | address | href | made.url',
    'web/app/imports/ui/components/library/packages/DownloadPackageButton.jsx | address | href | url',
    'web/app/imports/ui/components/profile/AboutYou.jsx | address | href | url',
    'web/app/imports/ui/components/projects/CourseLearners.jsx | address | href | url',
    'web/app/imports/ui/components/selfhost/moveParts.jsx | address | href | url',
    'web/app/imports/ui/components/selfhost/UpgradeCheckout.jsx | address | href | link',
    'web/app/imports/ui/components/slate/MermaidDialog.jsx | address | href | url',
    'web/app/imports/ui/components/slate/SlateExport.jsx | address | href | dataUrl',
    'web/app/imports/ui/components/slate/SlateExport.jsx | address | href | file.url',
    'web/app/imports/ui/components/slate/SlateExport.jsx | address | href | svgUrl',
    'web/app/imports/ui/components/slate/slatePdf.js | address | href | url',
    'web/app/imports/ui/components/teams/security/SsoConnectionsCard.jsx | address | href | out.url',
    'web/app/imports/ui/components/workshop/gridPrint.js | address | href | url',
    'web/app/imports/ui/pages/Classes.jsx | address | href | url',
    'web/app/imports/ui/pages/admin/ai/Audit.jsx | address | href | URL.createObjectURL(blob)',
    'enterprise/client/TeamLearningReport.jsx | address | href | url',
    'enterprise/client/TrainingEvidence.jsx | address | href | url',
    'enterprise/client/recipes/ProjectRecipes.jsx | address | href | url',
    'web/app/imports/ui/components/presentations/video/open.jsx | address | href | url',
  ],
  'one fixed host, and an id from the server\'s own list': [
    'web/app/imports/ui/common/VideoHelpGuides.jsx | address | src | `https://embed.app.guidde.com/playbooks/${g.id}`',
  ],
  'set through CSSOM on a color: the canvas\'s computed color, or the color the element wore': [
    'web/app/imports/ui/common/canvasTheme.mjs | style | \'color\' | el.dataset.sbInkColor',
    'web/app/imports/ui/common/drillVeil.js | style | background | color || \'#ffffff\'',
  ],
  'set through CSSOM: a color worked out there (#rrggbb), or the board\'s own standard one, matched whole': [
    'web/app/imports/ui/common/boardGround.mjs | style | \'fill\' | look && !look.behind ? look.ink : own',
  ],
  'set through CSSOM, a property from a fixed list that loads nothing: how the drawing sets its words, on an unseen copy they are measured on': [
    'web/app/imports/ui/components/design/pageWords.mjs | style | name | value',
  ],
  'set through CSSOM: how the browser itself says it smooths the canvas\'s type': [
    'web/app/imports/ui/components/presentations/liftStage.mjs | style | \'-webkit-font-smoothing\' | rules(canvas.querySelector(\'svg\'), \'-webkit-font-smoothing\')',
  ],
  'the element\'s own style put back as it was': [
    'web/app/imports/ui/common/canvasTheme.mjs | attribute | style | style',
  ],
  'a file made in the page, or one it has already read': [
    'web/app/imports/api/client/uploadPhoto.js | address | src | address',
    'web/app/imports/ui/components/shapes/DrawingImage.jsx | address | src | drawingUrl(drawing.svg)',
    'web/app/imports/ui/components/design/SwapPanel.jsx | address | src | drawingUrl(painted)',
    'web/app/imports/ui/common/exportPictures.mjs | address | src | url',
    'web/app/imports/ui/common/slatePicture.mjs | address | src | url',
    'web/app/imports/ui/components/design/pageWords.mjs | address | src | url',
    'web/app/imports/ui/components/solid/SolidPicture.jsx | address | src | url',
    'web/app/imports/ui/components/presentations/NotePicker.jsx | address | src | picture',
    'web/app/imports/ui/components/presentations/SceneEditor.jsx | style | backgroundImage | `url(${thumbs[k]})`',
    'web/app/imports/ui/components/presentations/SceneEditor.jsx | style | backgroundImage | `url(${shown[k]})`',
    'web/app/imports/ui/components/presentations/SceneEditor.jsx | style | --sb-flat | `url(${thumbs[k]})`',
    'web/app/imports/ui/components/presentations/video/paint.mjs | address | src | url',
  ],
  'written in the code: a table, a helper or a package\'s own sheet': [
    'web/app/imports/ui/components/CanvasCornerDock.jsx | css | order | order',
    'web/app/imports/ui/components/VendorLogo.jsx | css | bgcolor | bg',
    'web/app/imports/ui/components/billing/pay/ChoiceGroup.jsx | css | bgcolor | `color-mix(in srgb, ${sheetTone.selected(theme)} 45%, ${theme.palette.background.paper})`',
    'web/app/imports/ui/components/billing/pay/ManagePane.jsx | css | bgcolor | sheetTone.selected(theme)',
    'web/app/imports/ui/components/billing/pay/ManagePane.jsx | css | bgcolor | sheetTone.offset(theme)',
    'web/app/imports/ui/components/billing/pay/TopUpPane.jsx | css | bgcolor | sheetTone.offset(theme)',
    'web/app/imports/ui/components/learn/CoursePoster.jsx | css | sx | CLAMP(3)',
    'web/app/imports/ui/components/learn/CoursePoster.jsx | css | sx | CLAMP(2)',
    'web/app/imports/ui/components/workshop/boardChromeStyles.js | css | textContent | css',
    'enterprise/client/GoogleIntegration.jsx | css | sx | dockLinkSx(dark)',
    'enterprise/client/live/PastMeetingImport.jsx | css | sx | dockLinkSx(dark)',
    'enterprise/client/live/StartListenTile.jsx | css | sx | sx.card',
    'enterprise/client/live/StartListenTile.jsx | css | sx | sx.icon',
    'enterprise/client/live/StartListenTile.jsx | css | sx | sx.title',
    'enterprise/client/live/StartListenTile.jsx | css | sx | sx.line',
    'enterprise/client/live/ZoomInviteEntry.jsx | css | sx | dockLinkSx(dark)',
  ],
  'a picture or a sound by its address, which a slate, a kit or a search may have': [
    'web/app/imports/ui/components/chat-cards/CutOutCard.jsx | address | src | pictureOnly(photo.image)',
    'web/app/imports/ui/components/chat-cards/PicturesCard.jsx | address | src | picture.preview',
    'web/app/imports/ui/components/photos/LinkPhotos.jsx | address | src | photo.url',
    'web/app/imports/ui/components/photos/PhotoLayer.jsx | address | src | picture',
    'web/app/imports/ui/components/PresentSlate.jsx | address | src | surface.backgroundImage',
    'web/app/imports/ui/components/SlateAudioPlayer.jsx | address | src | audioSrc',
    'web/app/imports/ui/components/brand/pullColors.js | address | src | src',
    'web/app/imports/ui/components/feedback/capture.mjs | address | src | src',
    'web/app/imports/ui/components/presentations/BasePresent.jsx | address | src | curPresentation.logoUrl || \'/images/sb_yellow_boxes.svg\'',
    'web/app/imports/ui/components/slate/StyleBackground.jsx | address | src | item.thumbnail',
    'web/app/imports/ui/components/stylebar/PicturePanel.jsx | address | src | item.thumbnail',
    'web/app/imports/ui/components/stylebar/NoteBar.jsx | address | src | e.src',
  ],
  'a file made in the page: a photo of the slate, by the address its note has; a part of the same drawing, by an id with no quote or bracket': [
    'web/app/imports/ui/common/designSvg.mjs | attribute | href | href',
    'web/app/imports/ui/common/designSvg.mjs | attribute | filter | `url(#${id})`',
  ],
  'a picture already written into the file, drawn on a canvas': [
    'web/app/imports/ui/common/designSvg.mjs | address | src | href',
  ],
  'numbers read from a picture\'s pixels': [
    'web/app/imports/ui/components/PresentSlate.jsx | style | background | getDominantColor(image)',
  ],
  'one of three plain colors (liftMoves.mjs inkOver), and the canvas\'s own color put back': [
    'web/app/imports/ui/components/presentations/liftStills.mjs | attribute | fill | inks.get(String(node.id ?? node.options?.id))',
    'web/app/imports/ui/components/presentations/liftStills.mjs | attribute | fill | was',
  ],
  'answers one of two colors': [
    'web/app/imports/ui/components/PresentSlate.jsx | attribute | stroke | Slatebox.utils.whiteOrBlack( slate?.options?.containerStyle?.backgroundColor )',
  ],
  'a component\'s prop; plainColor and plainBackground check it where it is drawn': [
    'web/app/imports/ui/components/brand/BrandKitEditor.jsx | style | style | style',
    'web/app/imports/ui/components/brand/BrandKitView.jsx | style | style | style',
    'web/app/imports/ui/components/brand/BrandPreview.jsx | style | style | style',
  ],
  'the preview canvas\'s own drawing, copied': [
    'web/app/imports/ui/components/brand/BrandPreview.jsx | markup | dangerouslySetInnerHTML | picture ? { __html: picture } : undefined',
  ],
  'the kit\'s own drawing; paintTokens writes six-digit hex colors only': [
    'web/app/imports/ui/components/learn/coursePage/CourseHeroArt.jsx | markup | dangerouslySetInnerHTML | { __html: markup }',
  ],
  'a built-in entry\'s own static file; a person\'s item has no looping picture (library.mjs entryOfItem)': [
    'web/app/imports/ui/components/library/LibraryView.jsx | markup | dangerouslySetInnerHTML | { __html: text }',
  ],
  'set through CSSOM (style=) on a background color': [
    'web/app/imports/ui/components/node/NodeShape.jsx | style | style | slateDefaultIconBgStyle',
    'web/app/imports/ui/components/node/NodeShape.jsx | style | style | slateBgStyle',
  ],
  'slateDrawing writes it again from the allowlist': [
    'web/app/imports/ui/components/presentations/BasePresent.jsx | markup | dangerouslySetInnerHTML | { __html: drawing }',
  ],
  'readableInk\'s answer: one of a list of plain colors': [
    'web/app/imports/ui/components/presentations/StyleSheet.jsx | paint | fill | chip.fg',
    'web/app/imports/ui/components/slate/SlateStyle.jsx | paint | fill | chip.fg',
  ],
  'loadsNothing tests it on the line above, and it is set through CSSOM': [
    'web/app/imports/ui/components/presentations/livePresenter.mjs | style | \'--slatebox-board-display-font\' | display',
  ],
  'loadsNothing tests it on the line above, and photo-shapes.mjs clipFor wrote it from numbers': [
    'web/app/imports/ui/components/make/StarterPage.jsx | style | clipPath | frame',
  ],
  'the person\'s color, checked by plainColor above it in the same component; colors.ring (CallCorner.jsx) only mixes white into it': [
    'web/app/imports/ui/components/VideoParticipant.jsx | css | boxShadow | rings(size, colors.ring?.(color) ?? color, colors, speaking)',
  ],
  'numbers worked out in the code': [
    'web/app/imports/ui/common/smallPictures.mjs | address | src | `data:image/svg+xml,${encodeURIComponent(svg)}`',
    'web/app/imports/ui/components/ArchitectureViewerBar.jsx | style | style | reserve',
    'web/app/imports/ui/components/ink/InkTools.jsx | style | style | reserve',
    'web/app/imports/ui/components/rooms/RoomChrome.jsx | style | style | reserve',
    'web/app/imports/ui/components/rooms/RoomChrome.jsx | css | right | `${f.left}%`',
    'web/app/imports/ui/components/rooms/RoomChrome.jsx | css | animation | `sbRoomFloat 3.2s ease-out ${f.delay}ms both`',
    'web/app/imports/ui/components/stylebar/StyleBar.jsx | style | style | style',
  ],
  'a component\'s prop (selectionStyle); plainColor and plainBackground check it where it is drawn': [
    'web/app/imports/ui/components/stylebar/NoteBar.jsx | style | style | style',
  ],
  'every id in it is letters, digits and dashes, every color a plain one (answer-view.mjs answerStyle, learn-one-answer.test.mjs)': [
    'web/app/imports/ui/components/learn/answerBoards.mjs | css | textContent | css',
  ],
  'every name is escaped; the sheet is written in the code': [
    'web/app/imports/ui/common/hiddenNotes.mjs | css | textContent | notes.map((note) => `[data-node-id=${CSS.escape(note)}]:not([${MARK}]){visibility:hidden!i',
    'web/app/imports/ui/common/hiddenNotes.mjs | css | textContent | rules',
    'web/app/imports/ui/common/quietPlaces.mjs | css | textContent | rule',
    'web/app/imports/ui/common/suggestedNote.mjs | css | textContent | ids.map((id) => `[data-suggestion=${CSS.escape(id)}] [data-suggestion-outline]`).join() + ',
    'web/app/imports/ui/common/suggestedNote.mjs | css | textContent | `[data-node-id=${CSS.escape(item.nodeId)}]{opacity:${Number(to)}!important}`',
    'web/app/imports/ui/pages/Classes.jsx | markup | write | win.document.write(`<!doctype html><title>Sign-in cards</title><style>body{font-family:sys',
  ],
  'an archived email, in a frame with no permissions and a policy that loads only our own pictures (plain-text-pages.test.mjs)': [
    'web/app/imports/ui/pages/admin/AdminEmail.jsx | address | srcDoc | source',
  ],
  'a sheet of this app\'s own files, or of the place its server names; the family\'s name is only letters, digits and dashes (hostFonts.mjs fontSheet)': [
    'web/app/imports/ui/components/presentations/slateFaces.mjs | address | href | href',
  ],
  'a plan\'s own key, never an element\'s style: the engine reads it as data': [
    'web/app/imports/api/common/design-art/plan.mjs | style | design | { page, slot: target.slot, ...(target.partName && { part: target.partName }) }',
  ],
  'one of two numbers written in Canvas.jsx (52 or 12), the only page that draws it; QuestionHere hands them on (learn-check-canvas.test.mjs)': [
    'web/app/imports/ui/components/learn/QuestionStrip.jsx | css | top | top',
  ],
  'the router\'s own redirect, checked there': [
    'web/app/imports/ui/router.vendor.mjs | address | href | target',
  ],
}

test('every value a page writes into a style, a sheet, markup or an address is fixed, checked, or listed here with why', () => {
  const from = process.cwd()
  process.chdir(root)
  let found
  try { found = analysis(ROOTS.filter((dir) => fs.existsSync(dir))) } finally { process.chdir(from) }
  const safe = new Set(Object.values(SAFE).flat())
  const here = new Set(found.map(named))
  assert.deepEqual(found.filter((sink) => !safe.has(named(sink))).map((sink) => `${sink.file}:${sink.line} ${sink.name} = ${sink.value.slice(0, 80)} (${sink.why})`), [], 'check each value where it is written')
  assert.deepEqual([...safe].filter((line) => fs.existsSync(path.join(root, line.split(' | ')[0])) && !here.has(line)), [], 'no longer written: take it off the list')
})

const HEAD = `import { Box } from '@mui/material'\nimport { plainColor } from './checks.mjs'\n`
const sinksOf = (body, more = {}) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'style-sinks-'))
  try {
    for (const [name, text] of Object.entries({ 'a.jsx': HEAD + body, 'checks.mjs': 'export const plainColor = (value) => value', ...more })) fs.writeFileSync(path.join(dir, name), text)
    return analysis([dir]).map((sink) => sink.value)
  } finally { fs.rmSync(dir, { recursive: true, force: true }) }
}

test('a value from outside is found wherever it is written', () => {
  for (const [body, value] of [
    ['export const A = ({ person }) => <Box sx={{ bgcolor: person.color }} />', 'person.color'],
    ['export const A = ({ person }) => <Box bgcolor={person.color} />', 'person.color'],
    ['export const A = ({ person }) => <Box sx={{ boxShadow: `0 0 0 2px ${person.color}` }} />', '`0 0 0 2px ${person.color}`'],
    ['export const A = ({ person }) => <span style={{ background: person.color }} />', 'person.color'],
    ['export const A = ({ person }) => <Box sx={{ "&:hover": { background: person.color } }} />', 'person.color'],
    ['export const A = ({ person }) => <img src={person.picture} />', 'person.picture'],
    ['export const paint = (el, person) => { el.style.background = person.color }', 'person.color'],
  ]) assert.deepEqual(sinksOf(body), [value], body)
  // through a constant, a function's answer and another file's component
  assert.equal(sinksOf(`const toneOf = (person) => person.color || 'red'\nexport const A = ({ person }) => { const tone = toneOf(person); return <Box sx={{ color: tone }} /> }`).length, 1)
  assert.equal(sinksOf(`import Dot from './dot.jsx'\nexport const A = ({ person }) => <Dot tone={person.color} />`, { 'dot.jsx': `import { Box } from '@mui/material'\nexport default function Dot({ tone }) { return <Box sx={{ color: tone }} /> }` }).length, 1)
})

test('a fixed value, a number, the theme and a checked value are not', () => {
  assert.deepEqual(sinksOf(`const TONES = { up: 'green', down: '#c00' }
export const A = ({ person, up }) => <Box sx={{ color: up ? TONES.up : TONES.down, bgcolor: plainColor(person.color), width: Number(person.width), borderColor: (t) => t.palette.divider }} onClick={() => person.go()}>{person.color}<a href={person.site}>x</a></Box>`), [])
})
