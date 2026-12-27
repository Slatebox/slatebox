// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The browser half of outside agent connections. Loaded with import() as its own chunk where the
// server says enterprise code is unlocked (web/app/client/enterprise.js). It fills the app's named slots
// (<EnterpriseSlot name="..."/>) through api.fill(name, Component).
// context: { edition, via, features, agentInvite }; the invite UI fills its slots unless the
// server's kill switch took invited agents away (agentInvite false).
import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import AgentsOnSlate, { InvitedAgentControls } from './AgentsOnSlate'
import IntegrationsPage from './StudentIntegrations'
import { ChatGooglePick, GoogleImport } from './GoogleIntegration'
import PlaceEntries from './places/PlaceEntries'
import ChatSaveTo from './places/ChatSaveTo'
import ChatPendingPlaces from './places/ChatPendingPlaces'
import { GALLERY, NATIVE_CARDS } from '../common/gallery.mjs'
import { entriesFor } from '../common/places.mjs'
import { registerSaveToNames } from '/imports/api/common/chat-intents/export.mjs'
import TeamAddressesAdmin from './TeamAddressesAdmin'
import SendToCompliance from './SendToCompliance'
import ProjectRecipes, { AddRecipeButton, RecipesTab } from './recipes/ProjectRecipes'
import ProjectsLive from './recipes/ProjectsLive'
import RecipesAdmin from './recipes/RecipesAdmin'
import TeamRecipes from './recipes/TeamRecipes'
import ProfileRecipes from './recipes/ProfileRecipes'
import CanvasRecipes from './recipes/CanvasRecipes'
import SelectionRecipeNotice from './recipes/SelectionRecipeNotice'
import InstallWizard from './recipes/install/InstallWizard'
import ChatRecipeCard from './recipes/ChatRecipeCard'
import MakeRecipeMenuItem from './recipes/MakeRecipeMenuItem'
import SyncedCardsDialog from './SyncedCardsDialog'
import { registerLive, ZoomImportEntry, ZoomInviteEntry } from './live/index.js'
import SlackInstalled from './SlackInstalled'
import ZoomInstalled from './ZoomInstalled'
import MicrosoftImport, { connectMicrosoftFromChat } from './MicrosoftImport'
import ImportPicks from './places/ImportPicks'
import { chatImportSources, chatImportUnavailable } from './places/chat-import-sources.mjs'
import { microsoftImportHere } from '/imports/api/common/microsoft-import/flag.mjs'
import MiroImport, { connectMiro } from './MiroImport'
import AgentPolicy from './AgentPolicy'
import TeamLearningReport from './TeamLearningReport'
import { runChatSignIn } from './chat-connect'
import usePhoneView from '/imports/ui/common/usePhoneView'

export const manifest = Object.freeze({ name: 'slatebox-enterprise', features: ['agents.invite'] })

// The + menu's imports from connected tools: each shows only where it can run.
function ImportMenu(props) {
  return (
    <>
      <GoogleImport {...props} />
      <ZoomInviteEntry {...props} />
      <ZoomImportEntry {...props} />
    </>
  )
}

// Import entries that have their own component where a host draws them (by the entry's pick, from the gallery's
// data): the dialog's own pickers (Miro's sign-in, the one picker for Canva and the rest) and the + menu's past
// Zoom meeting (ZoomImportEntry). The import.from place's rows leave those out, so nothing shows twice.
const IMPORT_ENTRIES = entriesFor([...GALLERY, ...NATIVE_CARDS.filter((n) => !GALLERY.some((c) => c.id === n.id))], 'import.from')
const importIdsWhere = (test) => IMPORT_ENTRIES.filter(({ entry }) => test(entry)).map(({ entryId }) => entryId)
const DIALOG_OWN = importIdsWhere((entry) => Boolean(entry.pick))
const MENU_OWN = importIdsWhere((entry) => entry.pick === 'live.zoom.meetings')
const MIRO_ENTRY = IMPORT_ENTRIES.find(({ entry }) => entry.pick === 'miro.boards')?.entryId || null

// Import a diagram's other sources: SharePoint and OneDrive (only where the Microsoft import is switched
// on and the server has the Microsoft app), Miro's own import, every Import entry that picks from a
// connected tool (Import from Canva), from the gallery's data, and the import.from place's other rows (an
// administrator's or a confirmed custom tool's lookups: "From your connected tools"). source: the entry a
// + menu row opened the dialog on, scrolled to and marked.
function ImportSources({ source = null, shareId = null, ...props }) {
  // not on a phone, as the Present menu's rows
  const phone = usePhoneView()
  useEffect(() => {
    if (!source) return undefined
    const found = setTimeout(() => {
      const at = document.querySelector(`[data-import-pick="${CSS.escape(source)}"]`)
      if (!at) return
      at.setAttribute('data-import-pick-focus', '')
      at.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }, 250)
    return () => clearTimeout(found)
  }, [source])
  return (
    <>
      <MicrosoftImport {...props} />
      {MIRO_ENTRY ? <Box data-import-pick={MIRO_ENTRY}><MiroImport {...props} /></Box> : <MiroImport {...props} />}
      <ImportPicks {...props} />
      {shareId && !phone && <PlaceEntries place="import.from" variant="list" shareId={shareId} omit={DIALOG_OWN} />}
    </>
  )
}

// Agent places: one renderer for every place the app leaves (place.<id>), fed by the server's entries.
const PresentMenuPlace = (props) => <PlaceEntries place="present.menu" {...props} />
const SaveToPlace = (props) => <PlaceEntries place="export.saveTo" {...props} />
const AskSuggestPlace = (props) => <PlaceEntries place="ask.suggest" variant="suggest" {...props} />
// Slice 3: + menu › Import (rows in the dock, beside its own imports), Make infographic / picture (rows in its menu),
// the note menu (small buttons on the stylebar while notes are selected) and Library › Recipes (a short list).
const ImportFromPlace = (props) => <PlaceEntries place="import.from" omit={MENU_OWN} {...props} />
const MakePicturePlace = (props) => <PlaceEntries place="make.picture" {...props} />
const NoteMenuPlace = (props) => <PlaceEntries place="note.menu" variant="bar" {...props} />
const LibraryRecipePlace = (props) => <PlaceEntries place="library.recipe" variant="list" {...props} />

export function register(api, context) {
  // Admin tools › Team addresses: Slatebox Cloud only (the server refuses everywhere else too).
  if (context?.via === 'cloud') api.fill('admin.teamAddresses', TeamAddressesAdmin)
  // Team settings › Agents & AI › Agent policy: what agents may do for the team's members. Not behind the
  // invited agents' switch (it governs the app's own agent and members' tokens too).
  api.fill('team.agentPolicy', AgentPolicy)
  // Team settings › Data › Team learning report: every course of the team, who is assigned, started and finished,
  // their scores, and a CSV (learn.teamReport: the team's owner and admins).
  api.fill('team.learningReport', TeamLearningReport)
  // Recipes: agents that keep a project's slates up to date. Each piece shows only where the server
  // says recipes are on (a server admin sees the one switch where they are off).
  api.fill('project.recipesTab', RecipesTab)
  api.fill('project.recipes', ProjectRecipes)
  api.fill('project.addRecipe', AddRecipeButton)
  // the live dot beside each project in the sidebar and on /projects: which keep themselves up to date
  api.fill('projects.live', ProjectsLive)
  api.fill('canvas.recipes', CanvasRecipes)
  api.fill('note.recipes', SelectionRecipeNotice)
  api.fill('admin.recipes', RecipesAdmin)
  api.fill('team.recipes', TeamRecipes)
  api.fill('profile.recipes', ProfileRecipes)
  // The recipe install wizard (/recipes/install/:key): every recipe and every way in; the card Ask Slatebox
  // answers with and Make this a recipe hand their draft to it.
  api.fill('recipes.install', InstallWizard)
  api.fill('chat.recipeCard', ChatRecipeCard)
  api.fill('slate.makeRecipe', MakeRecipeMenuItem)
  // Import from Miro (only where the server has the Miro app) and from connected tools such as Canva, in
  // the app's Import a diagram dialog.
  api.fill('diagramimport.sources', ImportSources)
  // Ask Slatebox's import cards (conversational parity): the same import.from entries as data for the chat's
  // picker card, and Google's Picker from the person's click. SharePoint and OneDrive only where their switch is on
  // (settings.connectors.microsoftImport.enabled); off, the chat says plainly they are not turned on here.
  const microsoftOn = microsoftImportHere()
  api.fill('chat.importSources', chatImportSources(undefined, { connects: { 'miro.boards': connectMiro }, microsoft: microsoftOn ? { connect: connectMicrosoftFromChat } : null }))
  api.fill('chat.importUnavailable', chatImportUnavailable({ microsoftOn }))
  api.fill('chat.googlePicker', ChatGooglePick)
  // Slatebox Live: the agent that builds a slate from a call (./live). Not behind the invited agents' switch.
  registerLive(api, context)
  // /integrations/slack/installed: Add to Slack begun at Slack, finished here once signed in
  api.fill('page.slackInstalled', SlackInstalled)
  // /integrations/zoom/installed: Slatebox added from Zoom's side, finished here once signed in
  api.fill('page.zoomInstalled', ZoomInstalled)
  if (!context?.agentInvite) return
  // The slate's invited agents: each one chip on the app's roster, "+ Invite agent" and the walkthrough.
  api.fill('canvas.agents', AgentsOnSlate)
  // Inside an invited agent's roster chip: its summary, Ask in chat (Ask Slatebox, replying to it), Sign in again, Remove.
  api.fill('agents.chip', InvitedAgentControls)
  // /integrations: everything a person connected once (agents and Google), and the standing rules.
  api.fill('integrations.page', IntegrationsPage)
  // Ask Slatebox's Connect card ("connect to PostHog"): the same sign-in window, started by the person's click.
  api.fill('chat.connectSignIn', runChatSignIn)
  // A board's "Linear cards" (slate menu): cards that are live Linear issues, both ways.
  api.fill('canvas.syncedCards', SyncedCardsDialog)
  // Agent places: the Present menu's "Make with an agent" rows and the Export dialog's Save to, each entry's
  // card beside it. Entries come from the agents the person connected (the server's places.list), so a
  // place with nothing connected draws nothing.
  api.fill('place.present.menu', PresentMenuPlace)
  api.fill('place.export.saveTo', SaveToPlace)
  // Ask Slatebox (conversational parity): "export to Canva" shows that entry's own card in the chat; a save
  // into the person's own account an agent asked for waits there for them; ask.suggest's entries follow a reply.
  // "make Google Slides" is read as a Save to only for the entries' own names, from the gallery's data.
  registerSaveToNames(entriesFor([...GALLERY, ...NATIVE_CARDS.filter((n) => !GALLERY.some((c) => c.id === n.id))], 'export.saveTo').map(({ entry }) => entry.label))
  api.fill('chat.saveTo', ChatSaveTo)
  api.fill('chat.pendingPlaces', ChatPendingPlaces)
  api.fill('place.ask.suggest', AskSuggestPlace)
  // Agent places slice 3: the four places left. Each draws nothing until an entry there is ready or offered.
  api.fill('place.import.from', ImportFromPlace)
  api.fill('place.make.picture', MakePicturePlace)
  api.fill('place.note.menu', NoteMenuPlace)
  api.fill('place.library.recipe', LibraryRecipePlace)
  // Send to compliance tool beside a signed-off version (Drata, Sprinto, Vanta and the rest)
  api.fill('attestation.sendEvidence', SendToCompliance)
  // and Slatebox Live's "Invite Slatebox to a Zoom meeting" and "Turn a past Zoom meeting into a
  // slate" (it reads the person's Zoom connection)
  api.fill('addmenu.import', ImportMenu)
}
