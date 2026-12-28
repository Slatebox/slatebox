// Every design action, once: what a hand presses, what somebody says, what both end in, and how it lands. The bars, Ask
// Slatebox (chat-intents/design.mjs), the agent's own list and the API read this table, and conversational-parity.table.mjs has a
// row for each. A new action needs a control, a sentence and a call, or scripts/design-actions.test.mjs fails. Imports nothing:
// what an action does is worked out in act.mjs, which a page loads only once there is a design to change.
//
//   lands: 'now' (on the slate, with Undo) | 'takes' (three to choose) | 'keep' (waits for Keep) | 'card' (a person presses)
//   call:  the action the operations or the card end in (server/actions); tool: the MCP tool an agent has for it
//   run:   made by the agent first (server/design), then kept by the same call
const OPS = 'slates.applyOperations'
const TOOLS = { [OPS]: 'edit_slate', 'brand.get': 'get_brand_kit', 'pictures.search': 'find_pictures', 'slates.addPhoto': 'add_photo', 'pictures.cutOut': 'cut_out_picture', 'designs.check': 'check_design', 'exports.slate': 'export_slate',
  'slates.issueInvite': 'create_slate_invite', 'presentations.create': 'create_presentation', 'slates.saveToCanva': 'run_place_action', 'slates.undo': 'undo_my_edit' }
const row = (id, hand, says, call, lands, more = {}) => Object.freeze({ id, hand, says: Object.freeze(says), call, lands, tool: TOOLS[call], ...more })
export const DESIGN_ACTIONS = Object.freeze([
  row('start', 'New: a design tile', ['make a wedding invitation for Wren and Otis'], OPS, 'takes', { run: true, on: 'slate' }),
  row('pick', 'Use this one, on the three', ['the first one', 'the second one, in green'], OPS, 'now', { run: true, on: 'choose' }),
  row('more', 'Three more, on the three', ['three more', 'more like the second'], OPS, 'takes', { run: true, on: 'choose' }),
  row('size', 'Page bar: Size', ['make it A5', 'make it square'], OPS, 'now', { on: 'page' }),
  row('sizes', 'Page bar: Size, Also as', ['a post, a story and a poster of this'], OPS, 'keep', { on: 'page' }),
  row('addPage', 'Page bar: Add page', ['add a back', 'add a page for directions'], OPS, 'now', { on: 'page' }),
  row('copyPage', 'Page bar: More, Duplicate', ['copy this page'], OPS, 'now', { on: 'page' }),
  row('renamePage', 'Page bar: its name', ['call this page Front window'], OPS, 'now', { on: 'page' }),
  row('removePage', 'Page bar: More, Delete, or the Delete key', ['delete the back'], OPS, 'now', { on: 'page' }),
  row('pageOrder', 'Page bar: More, Move earlier or Move later', ['put the map page second'], OPS, 'now', { on: 'page' }),
  row('words', 'Double-click the words', ['it starts at three', 'change "in the orchard" to "at the farm"'], OPS, 'now', { on: 'words' }),
  row('rewrite', 'Text bar: Ask', ['shorter', 'friendlier', 'in Spanish'], OPS, 'takes', { run: true, on: 'words' }),
  row('addWords', 'Add: Text', ['add "Dinner to follow"', 'add the address under the date'], OPS, 'now', { on: 'page' }),
  row('font', 'Text bar: Font', ['set the names in Gloock', 'another font'], OPS, 'now', { on: 'words' }),
  row('textSize', 'Text bar: Size, or drag a corner', ['bigger', 'make this 24 pt'], OPS, 'now', { on: 'words' }),
  row('textStyle', 'Text bar: More, Font', ['bold', 'all capitals', 'more space between letters'], OPS, 'now', { on: 'words' }),
  row('fitWords', 'Text bar: Size, or a larger box', ['make the words fit'], OPS, 'now', { on: 'words' }),
  row('color', 'Text bar: Color', ['make the names red', 'match the apples'], OPS, 'now', { on: 'words' }),
  row('colors', 'Page bar: Look, Colors', ['try some other colors', 'make it warmer'], OPS, 'takes', { on: 'page' }),
  row('look', 'Page bar: Look, Colors, Another look', ['bolder', 'quieter', 'more formal'], OPS, 'takes', { run: true, on: 'page' }),
  row('brand', 'Page bar: Look, Colors, Our brand', ['use our brand'], 'brand.get', 'now', { on: 'page' }),
  row('background', 'Page bar: Look, Colors, Page color', ['put it on dark green'], OPS, 'now', { on: 'page' }),
  row('findPicture', 'More: Picture', ['find a picture of an orchard'], 'pictures.search', 'card', { on: 'page' }),
  row('ownPhoto', 'Drop a file, or Add: Photos', ['use our photo', 'put our photo behind it'], 'slates.addPhoto', 'card', { on: 'page' }),
  row('swap', 'Photo bar: Swap', ['swap it for another', 'swap it for the one with the dog'], 'slates.addPhoto', 'card', { on: 'photo' }),
  row('crop', 'Photo bar: Crop', ['crop it closer', 'crop to a square'], OPS, 'now', { on: 'photo' }),
  row('photoShape', 'Photo bar: Crop, a shape', ['put the photo in a circle', 'give it rounded corners', 'give it torn edges'], OPS, 'now', { on: 'photo' }),
  row('mirror', 'Photo bar: Crop, Mirror', ['mirror it'], OPS, 'now', { on: 'photo' }),
  row('straighten', 'Photo bar: Crop, Straighten', ['straighten it a little'], OPS, 'now', { on: 'photo' }),
  row('fillPage', 'Photo bar: More, Fill the page', ['fill the page with it'], OPS, 'now', { on: 'photo' }),
  row('cutOut', 'Photo bar: Cut out', ['cut out the background'], 'pictures.cutOut', 'now', { on: 'photo', needs: 'cutOut' }),
  row('fade', 'Photo or drawing bar: More, See-through', ['fade it'], OPS, 'now', { on: 'thing' }),
  row('draw', 'Ask Slatebox, with the page selected', ['draw two chairs under the tree'], OPS, 'keep', { run: true, on: 'page' }),
  row('redraw', 'Drawing bar: Swap', ['draw it again, simpler', 'swap the drawing for a double scoop cone'], OPS, 'card', { run: true, on: 'drawing' }),
  row('recolorDrawing', 'Drawing bar: Colors', ['make the bird blue'], OPS, 'now', { on: 'drawing' }),
  row('move', 'Drag it, or the arrow keys', ['move it up a little', 'put it in the middle'], OPS, 'now', { on: 'thing' }),
  row('resize', 'Drag a corner', ['make it twice as big'], OPS, 'now', { on: 'drawing' }),
  row('turn', 'The turn handle', ['tilt it a little'], OPS, 'now', { on: 'thing' }),
  row('order', 'More: Order', ['put it behind the words'], OPS, 'now', { on: 'thing' }),
  row('align', 'Drag it to a guide, or Arrange', ['line these up on the left', 'center it'], OPS, 'now', { on: 'several' }),
  row('space', 'Arrange: Space evenly', ['space these evenly'], OPS, 'now', { on: 'several' }),
  row('group', 'Several things: Group', ['group these', 'let go of the group'], OPS, 'now', { on: 'several' }),
  row('lock', 'More: Locked', ['lock the background'], OPS, 'now', { on: 'thing' }),
  row('copyThing', 'More: Duplicate', ['another one of these on the right'], OPS, 'now', { on: 'thing' }),
  row('remove', 'The Delete key', ['take out the bird'], OPS, 'now', { on: 'thing' }),
  row('check', 'Page bar: Download shows what it finds', ['is it ready to print?'], 'designs.check', 'card', { on: 'page' }),
  row('download', 'Page bar: Download', ['download it', 'download it as a PDF'], 'exports.slate', 'card', { on: 'page' }),
  row('print', 'Page bar: Download, PDF', ['get it ready to print', 'six on a sheet'], 'exports.slate', 'card', { on: 'page' }),
  row('share', 'Share', ['send me a link', 'let anyone see it'], 'slates.issueInvite', 'card', { on: 'slate' }),
  row('present', 'Present', ['show the pages as slides'], 'presentations.create', 'card', { on: 'page' }),
  row('sendOut', 'More: Send to', ['send it to Canva'], 'slates.saveToCanva', 'card', { on: 'page' }),
  row('undo', 'Undo, or Cmd+Z', ['undo that', 'put it back'], 'slates.undo', 'now', { on: 'slate' }),
])
export const actionOf = (id) => DESIGN_ACTIONS.find((one) => one.id === id) ?? null
