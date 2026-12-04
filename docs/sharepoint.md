# Use SharePoint and OneDrive with Slatebox

Turn the diagrams your team keeps in SharePoint and OneDrive into slates you can work on together,
and keep a slate up to date when the file changes. Free on Slatebox Cloud and on every self-hosted
install whose admin has added the Microsoft app.

## Bring a diagram in

1. Open **Import a diagram** (the + menu, or the slate's menu to draw it beside what the slate holds).
2. Under **Import from SharePoint or OneDrive**, choose **Connect Microsoft** and sign in with your
   work or school account. Microsoft asks you to let Slatebox read files you can open: choose
   **Accept**. You do this once.
3. Pick the file:
   - **Recent**: the files you opened lately, wherever they are.
   - **Search**: type part of a file's name or content.
   - **Sites** (only where your administrator allowed Slatebox to list sites): find a SharePoint
     site, open one of its document libraries, then its folders.
   - Or paste the file's link (in SharePoint or OneDrive: **Copy link**).
4. Slatebox draws it as notes, lines and frames you can edit, where its shapes were drawn. The new
   slate links back to the file (**Open original**).

You can also ask in **Ask Slatebox** on a slate: "import my Visio from SharePoint" or "bring in the diagram
from OneDrive". The chat shows your recent diagrams, with a search box. Pick one and it is drawn on the slate
for you to keep or discard. If you are not connected yet, the chat shows **Connect Microsoft**. Microsoft's page
opens in the same tab and then brings you back to the chat.

Slatebox draws Visio (`.vsdx`, `.vssx`, `.vstx`), draw.io, Mermaid, PlantUML, Graphviz, XMind,
FreeMind, OPML, Excalidraw and tldraw files, a Lucidchart CSV export, and Markdown or text outlines,
up to 5 MB. Word documents, spreadsheets and PDFs are not read yet; Slatebox says so if you pick one.
An older Visio file (`.vsd`) needs saving as `.vsdx` first.

## Keep a slate in sync with a file

Add the **SharePoint diagram, kept in sync** recipe to a project (Add a recipe) and paste the links
of up to 20 diagram files. Each becomes a slate. When someone saves the file in SharePoint or
OneDrive, the slate is drawn again within a few minutes. Notes you move, restyle or edit on the slate
stay yours. The recipe only reads: it never changes anything in Microsoft 365.

## What Slatebox reads

Slatebox reads only the files you pick under Import from SharePoint or OneDrive, and the files you
give a recipe. It reads them as you, so it can open only what your own Microsoft 365 access allows.
Microsoft's permission covers every file you can open, because Microsoft has no permission for "just
the files picked in another app". That limit is kept by Slatebox itself: only you, in Slatebox, can
look through your files or import one. Agents, API tokens and connected apps can't. Slatebox never
keeps a sign-in that carries any permission beyond reading files and your name.

What is drawn from a file becomes part of the slate. Everyone who can see the slate (or its project)
can see it, even people who can't open the file in SharePoint or OneDrive.

Your sign-in is kept encrypted on the server for you alone. It never reaches your browser, another
person, an agent's prompt or a log.

## "Need admin approval"

Many organizations let only an administrator approve apps from other companies. If Microsoft says
**Need admin approval**, send your Microsoft 365 administrator the **Approve Slatebox for your
organization** link shown under Import from SharePoint or OneDrive. They approve once, for everyone;
after that you connect without asking. Administrators can also approve or remove Slatebox in
Microsoft Entra › Enterprise applications.

Personal Microsoft accounts have no SharePoint: sign in with your work or school account.

## Disconnect

Choose **Disconnect** under Import from SharePoint or OneDrive. Slatebox forgets your sign-in.
Microsoft has no way for an app to end a sign-in itself, so to remove Slatebox from your Microsoft
account as well, open [myapps.microsoft.com](https://myapps.microsoft.com). Slates you imported stay
as they are; recipes that read your files wait until you connect again.

## The Microsoft 365 card

The **Microsoft 365** card in the agent gallery is different: it asks Microsoft's Work IQ about your
mail, meetings, Teams chats and files and puts the answers on the slate as linked notes. It needs
your organization to turn Work IQ on, and Microsoft bills your organization for each question. Bringing
diagrams in from SharePoint and OneDrive needs neither.

## For administrators

On a self-hosted install, an administrator registers one Microsoft Entra app and enters it in
Admin › AI control › Integration apps › Microsoft, then turns it on with
`settings.connectors.microsoftImport.enabled` (off by default). The steps are in
[Integrations › Self-hosting: setting up SharePoint and OneDrive](integrations.md#self-hosting-setting-up-sharepoint-and-onedrive).
Until then, nothing about SharePoint or OneDrive shows.
