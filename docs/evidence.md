# Evidence: sending signed-off diagrams to compliance tools

A signed-off (attested) diagram version records who reviewed it, when, the source commit and a
content hash. This page says how that record reaches the compliance tool your auditor reads.
**Send to Vanta** shows on a signed-off version once your server's admin has set up Vanta. It shows
on the versions whose files you may download: every version for people who can edit the slate or are
in its team, and the current version for other readers.

## Vanta

Slatebox is a public Vanta integration. It sends a signed-off version's PDF into the Vanta document
you pick.

**What Slatebox may do in Vanta:** upload documents (the `self:write-document` scope), and only when
you send one. It reads nothing else there and changes nothing else.

### Connect

1. Open **Integrations** and find **Vanta evidence**. It shows once your server's admin has set up
   Vanta (on Slatebox Cloud, Slatebox does this).
2. Pick the region your Vanta account is in: United States, Europe or Australia. Vanta Gov is a
   separate deployment and is not offered.
3. Click **Connect Vanta**, then **Allow** on Vanta's page.

### Send a signed-off version

1. In Vanta, open the document that should hold the diagram (for example your system architecture
   or network diagram document) and copy its address.
2. In Slatebox, open the signed-off version and use **Send to Vanta**. Paste the address and click
   **Send**.
3. In Vanta, check the file and submit the document. Slatebox lists where each version went and when.

Vanta's API has no way for an integration to list your documents, so you paste the link. An id such
as `access-requests` works too.

### Disconnect

**Integrations › Vanta evidence › Disconnect** ends Slatebox's access at Vanta at once. Files you sent
stay in Vanta.

### For admins

Setup steps are in [integrations.md](integrations.md#self-hosting-setting-up-vanta-for-evidence). How it works:

- Sign-in is Vanta's authorization code grant on your region's Vanta page. The token is sealed with
  `SLATEBOX_KEY_ENCRYPTION_KEY`. It never reaches a browser, an agent or a log. It lasts an hour and
  is renewed under a lease, so two server processes never spend one refresh token.
- Uploads go to `POST https://api.vanta.com/v1/documents/{id}/uploads` as multipart, with the file,
  a description and the date it took effect. The server calls only Vanta's API host.
- A version whose stored file no longer matches its hash is not sent.
- Disconnect calls Vanta's Suspend API.
- The activity log records a connect when Vanta's Allow finishes (a connect you start and leave is
  not recorded), each disconnect, and each send: the slate, the signed-off version, the Vanta
  document and the file type.

## Hyperproof

Slatebox has no Hyperproof step of its own. Two ways work today:

- **By hand:** in Slatebox, open **Versions**, download the signed-off version's **PDF**, and upload
  it in Hyperproof as proof on the control (for example your system description or network diagram
  control).
- **From a folder, with Zapier:** save the PDF to a Google Drive, Dropbox or Box folder. In Zapier,
  use a ready-made "new file in folder → **Hyperproof › Upload Proof to Control**" Zap: pick the
  folder, map the file to the proof, and pick the control. Each PDF you save there then lands in
  Hyperproof.

## Sprinto and Drata

Both accept a diagram link or file as evidence for their architecture checks. Upload the signed-off
PDF, or link to the slate.
